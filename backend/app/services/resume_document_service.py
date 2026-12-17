"""Business logic, validation, and combined-PDF builder for resume supporting documents."""

import asyncio
import hashlib
import io
import re
import uuid
import warnings
from datetime import UTC, datetime, timedelta
from pathlib import PurePosixPath
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps, UnidentifiedImageError
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from pypdf.errors import PdfReadError
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found, validation_error
from app.models.file import File, FileKind, ScanStatus, UploadStatus
from app.models.resume import Resume
from app.models.resume_document import ResumeDocument
from app.models.user import User
from app.schemas.resume_document import ResumeDocumentRead, ResumeDocumentSection
from app.services import resume_service
from app.services.storage_service import get_storage

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_DOCS_PER_ENTRY = 10
MAX_DOCS_PER_RESUME = 50
MAX_IMAGE_PIXELS = 20_000_000
MAX_COMBINED_INPUT_BYTES = 100 * 1024 * 1024
MAX_COMBINED_PAGES = 200

SECTION_ORDER: tuple[ResumeDocumentSection, ...] = (
    "experience",
    "education",
    "projects",
    "skills",
    "certifications",
)
_SECTION_RANK = {sec: idx for idx, sec in enumerate(SECTION_ORDER)}

_ALLOWED_MIMES = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
}
_EXT_TO_MIME = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}

# A4 portrait in PDF points (72 pt/in) and 150 DPI pixels for Pillow image pages.
_A4_PT_W = 595.0
_A4_PT_H = 842.0
_A4_PX_W = 1240
_A4_PX_H = 1754


def _sanitize_filename(raw_name: str | None, fallback_ext: str) -> str:
    name = PurePosixPath((raw_name or "").replace("\\", "/")).name.strip()
    name = re.sub(r"[\x00-\x1f\x7f]+", "", name)
    name = re.sub(r"[^A-Za-z0-9._ -]+", "_", name).strip(" .")
    if not name:
        return f"document{fallback_ext}"
    return name[:255]


def _detect_and_validate_bytes(
    data: bytes,
    declared_name: str | None,
    declared_mime: str | None,
) -> tuple[str, str, bytes]:
    """Validate real file type by content, reject encrypted/corrupt PDFs and huge images."""
    if not data:
        raise validation_error("Uploaded file is empty.")
    if len(data) > MAX_FILE_BYTES:
        raise validation_error("File exceeds the 10 MB per-file limit.")

    ext = PurePosixPath((declared_name or "").replace("\\", "/")).suffix.lower()
    if ext not in _EXT_TO_MIME:
        raise validation_error("Only PDF, JPG, and PNG files are allowed.")

    expected_mime = _EXT_TO_MIME[ext]
    if declared_mime and declared_mime.lower() not in {expected_mime, "application/octet-stream"}:
        raise validation_error("File extension does not match its content type.")

    if expected_mime == "application/pdf":
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise validation_error("File is not a valid PDF.")
        try:
            reader = PdfReader(io.BytesIO(data), strict=False)
            if reader.is_encrypted:
                raise validation_error("Encrypted or password-protected PDFs are not allowed.")
            if len(reader.pages) < 1:
                raise validation_error("PDF has no pages.")
            # Touch first page to catch corrupt page trees early.
            _ = reader.pages[0].mediabox
        except PdfReadError as exc:
            raise validation_error(f"Corrupt or unreadable PDF: {exc}") from None
        except Exception as exc:
            if getattr(exc, "code", None) == "VALIDATION_ERROR":
                raise
            raise validation_error("Corrupt or unreadable PDF.") from None
        return "application/pdf", ".pdf", data

    # Image validation (JPG or PNG)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as img:
                expected_pil = "JPEG" if expected_mime == "image/jpeg" else "PNG"
                if img.format != expected_pil:
                    raise validation_error("File content does not match its extension.")
                if img.width <= 0 or img.height <= 0 or img.width * img.height > MAX_IMAGE_PIXELS:
                    raise validation_error("Image dimensions exceed the maximum allowed size.")
                if getattr(img, "n_frames", 1) != 1:
                    raise validation_error("Animated images are not allowed.")
                img.verify()

            with Image.open(io.BytesIO(data)) as img:
                img.load()
                transposed = ImageOps.exif_transpose(img)
                out = io.BytesIO()
                if expected_pil == "JPEG":
                    transposed.convert("RGB").save(out, format="JPEG", quality=92)
                else:
                    transposed.save(out, format="PNG")
                return expected_mime, _ALLOWED_MIMES[expected_mime], out.getvalue()
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        OSError,
    ) as exc:
        raise validation_error(f"Invalid or oversized image: {exc}") from None


def _validate_section_and_entry(
    resume: Resume,
    section: ResumeDocumentSection,
    entry_id: uuid.UUID | None,
) -> None:
    if section == "skills":
        if entry_id is not None:
            raise validation_error("entry_id must be omitted for the 'skills' section.")
        return

    if entry_id is None:
        raise validation_error(f"entry_id is required for the '{section}' section.")

    items = (resume.content or {}).get(section) or []
    valid_ids = {str(item.get("entry_id")) for item in items if isinstance(item, dict) and item.get("entry_id")}
    if str(entry_id) not in valid_ids:
        raise validation_error(f"Entry '{entry_id}' was not found in '{section}'.")


def _to_read(doc: ResumeDocument) -> ResumeDocumentRead:
    return ResumeDocumentRead(
        id=doc.id,
        resume_id=doc.resume_id,
        section=doc.section,  # type: ignore[arg-type]
        entry_id=doc.entry_id,
        file_id=doc.file_id,
        label=doc.label,
        sort_order=doc.sort_order,
        file_name=doc.file.file_name,
        mime_type=doc.file.mime_type,
        byte_size=doc.file.byte_size,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


def _entry_order_and_titles(resume: Resume) -> dict[tuple[str, str | None], tuple[int, str]]:
    """Map (section, entry_id_str_or_None) -> (entry_index, human_title)."""
    mapping: dict[tuple[str, str | None], tuple[int, str]] = {("skills", None): (0, "Skills")}
    content = resume.content or {}

    for idx, item in enumerate(content.get("experience") or []):
        eid = item.get("entry_id")
        if eid:
            title = " — ".join(p for p in (item.get("position"), item.get("company")) if p) or f"Experience #{idx + 1}"
            mapping[("experience", str(eid))] = (idx, title)

    for idx, item in enumerate(content.get("education") or []):
        eid = item.get("entry_id")
        if eid:
            title = " · ".join(p for p in (item.get("degree"), item.get("institution")) if p) or f"Education #{idx + 1}"
            mapping[("education", str(eid))] = (idx, title)

    for idx, item in enumerate(content.get("projects") or []):
        eid = item.get("entry_id")
        if eid:
            title = item.get("name") or f"Project #{idx + 1}"
            mapping[("projects", str(eid))] = (idx, title)

    for idx, item in enumerate(content.get("certifications") or []):
        eid = item.get("entry_id")
        if eid:
            title = " · ".join(p for p in (item.get("name"), item.get("issuer")) if p) or f"Certification #{idx + 1}"
            mapping[("certifications", str(eid))] = (idx, title)

    return mapping


def _sort_documents(docs: list[ResumeDocument], resume: Resume) -> list[ResumeDocument]:
    entry_map = _entry_order_and_titles(resume)

    def _key(doc: ResumeDocument) -> tuple[int, int, int, datetime]:
        sec_rank = _SECTION_RANK.get(doc.section, 99)  # type: ignore[arg-type]
        eid_key = str(doc.entry_id) if doc.entry_id else None
        entry_rank = entry_map.get((doc.section, eid_key), (9999, ""))[0]
        return (sec_rank, entry_rank, doc.sort_order, doc.created_at)

    return sorted(docs, key=_key)


async def list_documents(
    db: AsyncSession, user: User, resume_id: uuid.UUID
) -> list[ResumeDocumentRead]:
    resume = await resume_service.get_owned_resume(db, user, resume_id)
    rows = list(
        (
            await db.execute(
                select(ResumeDocument).where(
                    ResumeDocument.resume_id == resume.id,
                    ResumeDocument.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    return [_to_read(d) for d in _sort_documents(rows, resume)]


async def _store_validated_file(
    db: AsyncSession,
    user: User,
    raw_bytes: bytes,
    file_name: str | None,
    content_type: str | None,
) -> File:
    mime, ext, normalized_bytes = await asyncio.to_thread(
        _detect_and_validate_bytes, raw_bytes, file_name, content_type
    )
    safe_name = _sanitize_filename(file_name, ext)

    file_id = uuid.uuid4()
    storage_key = f"personal/{user.id}/resume-docs/{file_id}{ext}"
    await get_storage().put(storage_key, normalized_bytes, mime)

    now = datetime.now(UTC)
    file_row = File(
        id=file_id,
        owner_org_id=None,
        uploaded_by=user.id,
        kind=FileKind.document.value if mime == "application/pdf" else FileKind.image.value,
        file_name=safe_name,
        storage_key=storage_key,
        mime_type=mime,
        byte_size=len(normalized_bytes),
        checksum_sha256=hashlib.sha256(normalized_bytes).hexdigest(),
        scan_status=ScanStatus.clean.value,
        upload_status=UploadStatus.ready.value,
        scanned_at=now,
        upload_expires_at=now + timedelta(minutes=5),
        confirmed_at=now,
    )
    db.add(file_row)
    await db.flush()
    return file_row


async def upload_document(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    *,
    section: ResumeDocumentSection,
    entry_id: uuid.UUID | None,
    label: str | None,
    raw_bytes: bytes,
    file_name: str | None,
    content_type: str | None,
) -> ResumeDocumentRead:
    resume = await resume_service.get_owned_resume(db, user, resume_id)
    _validate_section_and_entry(resume, section, entry_id)

    total_count = int(
        (
            await db.execute(
                select(func.count(ResumeDocument.id)).where(
                    ResumeDocument.resume_id == resume.id,
                    ResumeDocument.deleted_at.is_(None),
                )
            )
        ).scalar_one()
        or 0
    )
    if total_count >= MAX_DOCS_PER_RESUME:
        raise validation_error(f"Maximum {MAX_DOCS_PER_RESUME} documents allowed per resume.")

    entry_filter = [
        ResumeDocument.resume_id == resume.id,
        ResumeDocument.section == section,
        ResumeDocument.deleted_at.is_(None),
        ResumeDocument.entry_id.is_(None) if entry_id is None else ResumeDocument.entry_id == entry_id,
    ]
    entry_count = int(
        (await db.execute(select(func.count(ResumeDocument.id)).where(*entry_filter))).scalar_one() or 0
    )
    if entry_count >= MAX_DOCS_PER_ENTRY:
        raise validation_error(f"Maximum {MAX_DOCS_PER_ENTRY} documents allowed per entry.")

    file_row = await _store_validated_file(db, user, raw_bytes, file_name, content_type)

    doc = ResumeDocument(
        resume_id=resume.id,
        user_id=user.id,
        section=section,
        entry_id=entry_id,
        file_id=file_row.id,
        label=label.strip()[:160] if label and label.strip() else None,
        sort_order=entry_count,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)
    return _to_read(doc)


async def replace_document(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    document_id: uuid.UUID,
    *,
    raw_bytes: bytes,
    file_name: str | None,
    content_type: str | None,
    label: str | None = None,
) -> ResumeDocumentRead:
    await resume_service.get_owned_resume(db, user, resume_id)
    doc = (
        await db.execute(
            select(ResumeDocument).where(
                ResumeDocument.id == document_id,
                ResumeDocument.resume_id == resume_id,
                ResumeDocument.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if doc is None:
        raise not_found("Document not found.")

    new_file = await _store_validated_file(db, user, raw_bytes, file_name, content_type)
    old_file_id = doc.file_id
    now = datetime.now(UTC)
    doc.file_id = new_file.id
    if label is not None:
        doc.label = label.strip()[:160] if label.strip() else None
    doc.updated_at = now
    await db.execute(update(File).where(File.id == old_file_id).values(deleted_at=now))
    await db.commit()
    await db.refresh(doc)
    return _to_read(doc)


async def delete_document(
    db: AsyncSession, user: User, resume_id: uuid.UUID, document_id: uuid.UUID
) -> None:
    await resume_service.get_owned_resume(db, user, resume_id)
    doc = (
        await db.execute(
            select(ResumeDocument).where(
                ResumeDocument.id == document_id,
                ResumeDocument.resume_id == resume_id,
                ResumeDocument.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if doc is None:
        raise not_found("Document not found.")

    now = datetime.now(UTC)
    doc.deleted_at = now
    await db.execute(update(File).where(File.id == doc.file_id).values(deleted_at=now))
    await db.commit()


async def reorder_documents(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    *,
    section: ResumeDocumentSection,
    entry_id: uuid.UUID | None,
    document_ids: list[uuid.UUID],
) -> list[ResumeDocumentRead]:
    resume = await resume_service.get_owned_resume(db, user, resume_id)
    _validate_section_and_entry(resume, section, entry_id)

    rows = list(
        (
            await db.execute(
                select(ResumeDocument).where(
                    ResumeDocument.resume_id == resume.id,
                    ResumeDocument.section == section,
                    ResumeDocument.entry_id.is_(None)
                    if entry_id is None
                    else ResumeDocument.entry_id == entry_id,
                    ResumeDocument.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    by_id = {d.id: d for d in rows}
    if set(document_ids) != set(by_id.keys()) or len(document_ids) != len(by_id):
        raise validation_error("document_ids must match the exact active documents in this entry.")

    now = datetime.now(UTC)
    for idx, doc_id in enumerate(document_ids):
        by_id[doc_id].sort_order = idx
        by_id[doc_id].updated_at = now

    await db.commit()
    return await list_documents(db, user, resume_id)


def _render_caption_overlay_pdf(caption: str) -> PageObject:
    """Render a transparent-background A4 PDF page with a crisp top caption bar."""
    canvas = Image.new("RGBA", (_A4_PX_W, _A4_PX_H), (255, 255, 255, 0))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=22)
    draw.rectangle([0, 0, _A4_PX_W, 54], fill=(248, 250, 252, 235))
    draw.line([(0, 54), (_A4_PX_W, 54)], fill=(203, 213, 225, 255), width=2)
    draw.text((36, 15), caption[:110], fill=(31, 61, 51, 255), font=font)

    # Convert to 1-page PDF via Pillow (RGB white page when standalone, or PDF overlay)
    rgb = Image.new("RGB", canvas.size, (255, 255, 255))
    rgb.paste(canvas, mask=canvas.split()[3])
    buf = io.BytesIO()
    rgb.save(buf, format="PDF", resolution=150.0)
    buf.seek(0)
    return PdfReader(buf).pages[0]


def _image_to_a4_pdf_page(data: bytes, caption: str) -> PageObject:
    with Image.open(io.BytesIO(data)) as raw_img:
        img = ImageOps.exif_transpose(raw_img).convert("RGB")

    page = Image.new("RGB", (_A4_PX_W, _A4_PX_H), (255, 255, 255))
    draw = ImageDraw.Draw(page)
    font = ImageFont.load_default(size=22)
    draw.rectangle([0, 0, _A4_PX_W, 56], fill=(248, 250, 252))
    draw.line([(0, 56), (_A4_PX_W, 56)], fill=(203, 213, 225), width=2)
    draw.text((36, 16), caption[:110], fill=(31, 61, 51), font=font)

    margin_x = 48
    top_y = 76
    bottom_margin = 48
    avail_w = _A4_PX_W - 2 * margin_x
    avail_h = _A4_PX_H - top_y - bottom_margin
    scale = min(avail_w / img.width, avail_h / img.height)
    new_w = max(1, int(img.width * scale))
    new_h = max(1, int(img.height * scale))
    resized = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
    offset_x = (_A4_PX_W - new_w) // 2
    offset_y = top_y + (avail_h - new_h) // 2
    page.paste(resized, (offset_x, offset_y))

    buf = io.BytesIO()
    page.save(buf, format="PDF", resolution=150.0)
    buf.seek(0)
    return PdfReader(buf).pages[0]


def _build_combined_pdf_bytes(items: list[tuple[str, str, bytes]]) -> bytes:
    """Build combined A4 PDF from (caption, mime_type, raw_bytes) items."""
    writer = PdfWriter()
    total_pages = 0

    for caption, mime, raw_bytes in items:
        if mime == "application/pdf":
            reader = PdfReader(io.BytesIO(raw_bytes), strict=False)
            for src_page in reader.pages:
                total_pages += 1
                if total_pages > MAX_COMBINED_PAGES:
                    raise validation_error(
                        f"Combined PDF exceeds the {MAX_COMBINED_PAGES}-page limit."
                    )
                base_page = writer.add_page(_render_caption_overlay_pdf(caption))
                src_w = float(src_page.mediabox.width)
                src_h = float(src_page.mediabox.height)
                avail_w = _A4_PT_W - 36.0
                avail_h = _A4_PT_H - 48.0  # reserve top 36pt for caption + 12pt bottom
                scale = min(avail_w / src_w, avail_h / src_h)
                tx = (_A4_PT_W - src_w * scale) / 2.0
                ty = 12.0 + (avail_h - src_h * scale) / 2.0
                base_page.merge_transformed_page(
                    src_page,
                    Transformation().scale(scale, scale).translate(tx, ty),
                )
        else:
            total_pages += 1
            if total_pages > MAX_COMBINED_PAGES:
                raise validation_error(
                    f"Combined PDF exceeds the {MAX_COMBINED_PAGES}-page limit."
                )
            writer.add_page(_image_to_a4_pdf_page(raw_bytes, caption))

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


async def build_combined_pdf(
    db: AsyncSession, user: User, resume_id: uuid.UUID
) -> tuple[bytes, str]:
    resume = await resume_service.get_owned_resume(db, user, resume_id)
    rows = list(
        (
            await db.execute(
                select(ResumeDocument).where(
                    ResumeDocument.resume_id == resume.id,
                    ResumeDocument.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    ordered = _sort_documents(rows, resume)
    if not ordered:
        raise validation_error("No supporting documents uploaded for this resume.")

    total_bytes = sum(d.file.byte_size for d in ordered)
    if total_bytes > MAX_COMBINED_INPUT_BYTES:
        raise validation_error("Combined documents exceed the 100 MB download limit.")

    entry_map = _entry_order_and_titles(resume)
    storage = get_storage()
    payloads: list[tuple[str, str, bytes]] = []
    for doc in ordered:
        raw, _ = await storage.read(doc.file.storage_key, MAX_FILE_BYTES)
        eid_key = str(doc.entry_id) if doc.entry_id else None
        entry_title = entry_map.get((doc.section, eid_key), (0, doc.section.title()))[1]
        sec_label = doc.section.title()
        caption = f"{sec_label}  |  {entry_title}  |  {doc.label or doc.file.file_name}"
        payloads.append((caption, doc.file.mime_type, raw))

    pdf_bytes = await asyncio.to_thread(_build_combined_pdf_bytes, payloads)
    slug = re.sub(r"[^a-z0-9]+", "-", resume.title.lower()).strip("-")[:50] or "resume"
    return pdf_bytes, f"{slug}-documents.pdf"


async def soft_delete_for_resume(db: AsyncSession, resume_id: uuid.UUID) -> None:
    now = datetime.now(UTC)
    await db.execute(
        update(ResumeDocument)
        .where(ResumeDocument.resume_id == resume_id, ResumeDocument.deleted_at.is_(None))
        .values(deleted_at=now)
    )


async def soft_delete_for_removed_entries(
    db: AsyncSession,
    resume_id: uuid.UUID,
    old_content: dict[str, Any],
    new_content: dict[str, Any],
) -> None:
    now = datetime.now(UTC)
    for section in ("experience", "education", "projects", "certifications"):
        old_ids = {
            str(item["entry_id"])
            for item in (old_content.get(section) or [])
            if isinstance(item, dict) and item.get("entry_id")
        }
        new_ids = {
            str(item["entry_id"])
            for item in (new_content.get(section) or [])
            if isinstance(item, dict) and item.get("entry_id")
        }
        removed = old_ids - new_ids
        if removed:
            removed_uuids = []
            for r in removed:
                try:
                    removed_uuids.append(uuid.UUID(r))
                except ValueError:
                    continue
            if removed_uuids:
                await db.execute(
                    update(ResumeDocument)
                    .where(
                        ResumeDocument.resume_id == resume_id,
                        ResumeDocument.section == section,
                        ResumeDocument.entry_id.in_(removed_uuids),
                        ResumeDocument.deleted_at.is_(None),
                    )
                    .values(deleted_at=now)
                )
