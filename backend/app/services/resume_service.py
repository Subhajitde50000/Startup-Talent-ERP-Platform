"""Business logic for resume-engine resumes, PDF rendering, ATS checks, AI actions, and file export."""

import asyncio
import hashlib
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from langchain_groq import ChatGroq
from rendercv.exception import RenderCVUserValidationError
from resume_engine import (
    AIWriter,
    AtsReport,
    ContactInfo,
    SkillGroup,
    TailorResult,
    TemplateInfo,
    check_ats,
    list_templates,
    missing_fields,
    render_pdf,
)
from resume_engine import (
    Resume as EngineResume,
)
from sqlalchemy import ColumnElement, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppException, forbidden, not_found, validation_error
from app.models.file import File, FileKind, ScanStatus, UploadStatus
from app.models.profile import Skill
from app.models.resume import Resume
from app.models.talent import TalentProfile, TalentProfileSkill
from app.models.user import User
from app.schemas.resume import (
    ProfilePrefillRead,
    ResumeCreate,
    ResumeMode,
    ResumeSort,
    ResumeUpdate,
)
from app.services.storage_service import get_storage

_SORT_MAP: dict[str, ColumnElement] = {
    "updated_at_desc": Resume.updated_at.desc(),
    "updated_at_asc": Resume.updated_at.asc(),
    "created_at_desc": Resume.created_at.desc(),
    "title_asc": Resume.title.asc(),
}


def _valid_template_names() -> set[str]:
    return {t.name for t in list_templates()}


def _validate_template(template: str) -> str:
    if template not in _valid_template_names():
        raise validation_error(
            f"Unknown template '{template}'.",
            details=[{"loc": ["body", "template"], "msg": f"Unknown template '{template}'."}],
        )
    return template


def _strip_blank_strings(value: Any) -> Any:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    if isinstance(value, list):
        return [_strip_blank_strings(item) for item in value]
    if isinstance(value, dict):
        return {k: _strip_blank_strings(v) for k, v in value.items()}
    return value


def _build_engine_resume(resume: Resume) -> EngineResume:
    data: dict[str, Any] = _strip_blank_strings(dict(resume.content or {}))
    data["mode"] = resume.mode
    if resume.target_role and not data.get("target_role"):
        data["target_role"] = resume.target_role
    if resume.target_company and not data.get("target_company"):
        data["target_company"] = resume.target_company
    if resume.job_description and not data.get("job_description"):
        data["job_description"] = resume.job_description
    return EngineResume.model_validate(data)


def _raise_rendercv_validation(exc: RenderCVUserValidationError) -> None:
    details = [
        {"loc": ["content", *(str(p) for p in err.schema_location)], "msg": err.message}
        for err in exc.validation_errors
    ]
    summary = "; ".join(
        f"{'.'.join(str(p) for p in err.schema_location)}: {err.message}"
        for err in exc.validation_errors[:3]
    )
    raise validation_error(
        summary or "Resume content failed PDF validation.",
        details=details,
    ) from None


def _ensure_entry_ids(payload: dict[str, Any]) -> dict[str, Any]:
    for section in ("experience", "education", "projects", "certifications"):
        items = payload.get(section)
        if isinstance(items, list):
            for item in items:
                if isinstance(item, dict) and not item.get("entry_id"):
                    item["entry_id"] = str(uuid.uuid4())
    return payload


def _sync_content_metadata(
    content: EngineResume | dict[str, Any],
    *,
    mode: str,
    target_role: str | None,
    target_company: str | None,
    job_description: str | None,
) -> dict[str, Any]:
    raw = content if isinstance(content, dict) else content.model_dump(mode="json")
    payload = _strip_blank_strings(dict(raw))
    _ensure_entry_ids(payload)
    payload["mode"] = mode
    payload["target_role"] = target_role
    payload["target_company"] = target_company
    payload["job_description"] = job_description
    return payload


def _get_ai_writer() -> AIWriter:
    settings = get_settings()
    if not settings.GROQ_API_KEY:
        raise AppException(
            "AI_NOT_CONFIGURED",
            "AI writing features are not configured (missing GROQ_API_KEY).",
            503,
        )
    llm = ChatGroq(
        api_key=settings.GROQ_API_KEY,  # type: ignore[arg-type]
        model=settings.GROQ_MODEL,
        temperature=0.2,
    )
    return AIWriter(model=llm)


def get_templates() -> list[TemplateInfo]:
    return list_templates()


async def get_owned_resume(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
) -> Resume:
    stmt = select(Resume).where(Resume.id == resume_id, Resume.deleted_at.is_(None))
    resume = (await db.execute(stmt)).scalar_one_or_none()
    if resume is None:
        raise not_found("Resume not found.")
    if resume.user_id != user.id:
        raise forbidden("You do not have permission to access this resume.")
    return resume


async def get_profile_prefill(db: AsyncSession, user: User) -> ProfilePrefillRead:
    profile = (
        await db.execute(select(TalentProfile).where(TalentProfile.user_id == user.id))
    ).scalar_one_or_none()

    skill_rows = (
        await db.execute(
            select(Skill.name)
            .join(TalentProfileSkill, TalentProfileSkill.skill_id == Skill.id)
            .where(TalentProfileSkill.user_id == user.id)
            .order_by(Skill.name.asc())
        )
    ).scalars().all()

    website_val = (user.website_url or "").strip() or None
    contact = ContactInfo(
        full_name=(user.display_name or "").strip() or "Candidate",
        headline=(profile.headline if profile else None) or user.headline or None,
        email=user.primary_email or None,
        phone=user.phone or None,
        location=(profile.current_location if profile else None) or user.region or None,
        website=website_val,  # type: ignore[arg-type]
        linkedin=user.linkedin_url or None,
        github=user.github_url or None,
    )
    skills = [SkillGroup(category="Skills", items=list(skill_rows))] if skill_rows else []
    engine_resume = EngineResume(
        mode="candidate",
        target_role=(profile.headline if profile else None) or user.headline or None,
        contact=contact,
        summary=(profile.summary if profile else None) or user.bio or None,
        skills=skills,
    )
    gaps = missing_fields(engine_resume)
    return ProfilePrefillRead(content=engine_resume, missing_fields=gaps)


async def list_resumes(
    db: AsyncSession,
    user: User,
    *,
    search: str | None = None,
    mode: ResumeMode | None = None,
    template: str | None = None,
    sort: ResumeSort = "updated_at_desc",
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    filters: list[Any] = [Resume.user_id == user.id, Resume.deleted_at.is_(None)]
    if mode is not None:
        filters.append(Resume.mode == mode)
    if template is not None:
        filters.append(Resume.template == template)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(
            Resume.title.ilike(pattern)
            | Resume.target_role.ilike(pattern)
            | Resume.target_company.ilike(pattern)
        )

    total = int(
        (await db.execute(select(func.count(Resume.id)).where(*filters))).scalar_one() or 0
    )

    order_col = _SORT_MAP.get(sort, Resume.updated_at.desc())
    stmt = (
        select(Resume)
        .where(*filters)
        .order_by(Resume.is_default.desc(), order_col)
        .limit(limit)
        .offset(offset)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    return {"items": rows, "total": total, "limit": limit, "offset": offset}


async def _clear_default(
    db: AsyncSession, user_id: uuid.UUID, exclude_id: uuid.UUID | None = None
) -> None:
    stmt = (
        update(Resume)
        .where(Resume.user_id == user_id, Resume.deleted_at.is_(None), Resume.is_default.is_(True))
        .values(is_default=False)
    )
    if exclude_id is not None:
        stmt = stmt.where(Resume.id != exclude_id)
    await db.execute(stmt)


async def _sync_talent_profile_default(
    db: AsyncSession, user_id: uuid.UUID, resume_id: uuid.UUID | None
) -> None:
    await db.execute(
        update(TalentProfile)
        .where(TalentProfile.user_id == user_id)
        .values(resume_id=resume_id)
    )


async def create_resume(db: AsyncSession, user: User, payload: ResumeCreate) -> Resume:
    _validate_template(payload.template)
    if payload.is_default:
        await _clear_default(db, user.id)

    content_dict = _sync_content_metadata(
        payload.content,
        mode=payload.mode,
        target_role=payload.target_role,
        target_company=payload.target_company,
        job_description=payload.job_description,
    )
    resume = Resume(
        user_id=user.id,
        title=payload.title,
        mode=payload.mode,
        template=payload.template,
        target_role=payload.target_role,
        target_company=payload.target_company,
        job_description=payload.job_description,
        is_default=payload.is_default,
        content=content_dict,
    )
    db.add(resume)
    await db.flush()
    if payload.is_default:
        await _sync_talent_profile_default(db, user.id, resume.id)
    await db.commit()
    await db.refresh(resume)
    return resume


async def update_resume(
    db: AsyncSession, user: User, resume_id: uuid.UUID, payload: ResumeUpdate
) -> Resume:
    resume = await get_owned_resume(db, user, resume_id)

    updates = payload.model_dump(exclude_unset=True, exclude={"content"})
    if "template" in updates and updates["template"] is not None:
        _validate_template(updates["template"])

    if updates.get("is_default") is True:
        await _clear_default(db, user.id, exclude_id=resume.id)

    for field, value in updates.items():
        setattr(resume, field, value)

    old_content = dict(resume.content or {})
    raw_content: EngineResume | dict[str, Any] = (
        payload.content if payload.content is not None else old_content
    )
    new_content = _sync_content_metadata(
        raw_content,
        mode=resume.mode,
        target_role=resume.target_role,
        target_company=resume.target_company,
        job_description=resume.job_description,
    )
    resume.content = new_content
    if payload.content is not None:
        from app.services import resume_document_service

        await resume_document_service.soft_delete_for_removed_entries(
            db, resume.id, old_content, new_content
        )
    if "is_default" in updates:
        await _sync_talent_profile_default(
            db, user.id, resume.id if resume.is_default else None
        )

    resume.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(resume)
    return resume


async def delete_resume(db: AsyncSession, user: User, resume_id: uuid.UUID) -> None:
    resume = await get_owned_resume(db, user, resume_id)
    was_default = resume.is_default
    resume.deleted_at = datetime.now(UTC)
    resume.is_default = False
    resume.share_token = None
    if was_default:
        await _sync_talent_profile_default(db, user.id, None)
    from app.services import resume_document_service

    await resume_document_service.soft_delete_for_resume(db, resume.id)
    await db.commit()


async def set_default_resume(db: AsyncSession, user: User, resume_id: uuid.UUID) -> Resume:
    resume = await get_owned_resume(db, user, resume_id)
    await _clear_default(db, user.id, exclude_id=resume.id)
    resume.is_default = True
    resume.updated_at = datetime.now(UTC)
    await _sync_talent_profile_default(db, user.id, resume.id)
    await db.commit()
    await db.refresh(resume)
    return resume


async def share_resume(db: AsyncSession, user: User, resume_id: uuid.UUID) -> dict[str, str]:
    resume = await get_owned_resume(db, user, resume_id)
    if not resume.share_token:
        resume.share_token = secrets.token_urlsafe(32)
        await db.commit()
    return {
        "share_token": resume.share_token,
        "share_path": f"/resumes/share/{resume.share_token}",
    }


async def revoke_share(db: AsyncSession, user: User, resume_id: uuid.UUID) -> None:
    resume = await get_owned_resume(db, user, resume_id)
    if resume.share_token is not None:
        resume.share_token = None
        await db.commit()


async def get_public_resume(db: AsyncSession, share_token: str) -> Resume:
    stmt = select(Resume).where(Resume.share_token == share_token, Resume.deleted_at.is_(None))
    resume = (await db.execute(stmt)).scalar_one_or_none()
    if resume is None:
        raise not_found("Shared resume not found.")
    return resume


async def get_missing_fields(db: AsyncSession, user: User, resume_id: uuid.UUID) -> list[str]:
    resume = await get_owned_resume(db, user, resume_id)
    engine_resume = _build_engine_resume(resume)
    return missing_fields(engine_resume)


async def render_resume_pdf(
    db: AsyncSession, user: User, resume_id: uuid.UUID, template: str | None = None
) -> tuple[bytes, str]:
    resume = await get_owned_resume(db, user, resume_id)
    chosen_template = _validate_template(template or resume.template)
    engine_resume = _build_engine_resume(resume)
    try:
        pdf_bytes = await asyncio.to_thread(render_pdf, engine_resume, template=chosen_template)
    except RenderCVUserValidationError as exc:
        _raise_rendercv_validation(exc)
    slug = re.sub(r"[^a-z0-9]+", "-", resume.title.lower()).strip("-")[:64] or "resume"
    return pdf_bytes, f"{slug}.pdf"


async def run_ats_check(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    job_description: str | None = None,
) -> AtsReport:
    resume = await get_owned_resume(db, user, resume_id)
    engine_resume = _build_engine_resume(resume)
    effective_jd = job_description if job_description is not None else resume.job_description
    try:
        report = await asyncio.to_thread(check_ats, engine_resume, job_description=effective_jd)
    except RenderCVUserValidationError as exc:
        _raise_rendercv_validation(exc)
    resume.ats_score = report.score
    resume.ats_report = report.model_dump(mode="json")
    resume.updated_at = datetime.now(UTC)
    await db.commit()
    return report


async def ai_rewrite_bullet(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    bullet: str,
    context: str | None = None,
) -> str:
    resume = await get_owned_resume(db, user, resume_id)
    writer = _get_ai_writer()
    effective_context = context or resume.target_role
    return await asyncio.to_thread(writer.rewrite_bullet, bullet, effective_context)


async def ai_write_summary(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    target_role: str | None = None,
) -> str:
    resume = await get_owned_resume(db, user, resume_id)
    writer = _get_ai_writer()
    engine_resume = _build_engine_resume(resume)
    return await asyncio.to_thread(
        writer.write_summary, engine_resume, target_role or resume.target_role
    )


async def ai_tailor_resume(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    *,
    job_description: str | None = None,
    target_role: str | None = None,
    target_company: str | None = None,
) -> TailorResult:
    resume = await get_owned_resume(db, user, resume_id)
    effective_jd = (job_description or resume.job_description or "").strip()
    if not effective_jd:
        raise validation_error(
            "Provide a job description to tailor against.",
            details=[{"loc": ["body", "job_description"], "msg": "Provide a job description."}],
        )
    writer = _get_ai_writer()
    engine_resume = _build_engine_resume(resume)
    return await asyncio.to_thread(
        writer.tailor,
        engine_resume,
        effective_jd,
        target_role=target_role or resume.target_role,
        target_company=target_company or resume.target_company,
    )


async def export_resume_to_file(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    template: str | None = None,
) -> File:
    pdf_bytes, file_name = await render_resume_pdf(db, user, resume_id, template=template)
    file_id = uuid.uuid4()
    storage_key = f"personal/{user.id}/resumes/{file_id}.pdf"
    await get_storage().put(storage_key, pdf_bytes, "application/pdf")

    now = datetime.now(UTC)
    checksum = hashlib.sha256(pdf_bytes).hexdigest()
    file_row = File(
        id=file_id,
        owner_org_id=None,
        uploaded_by=user.id,
        kind=FileKind.resume.value,
        file_name=file_name[:255],
        storage_key=storage_key,
        mime_type="application/pdf",
        byte_size=len(pdf_bytes),
        checksum_sha256=checksum,
        scan_status=ScanStatus.clean.value,
        upload_status=UploadStatus.ready.value,
        scanned_at=now,
        upload_expires_at=now + timedelta(minutes=5),
        confirmed_at=now,
    )
    db.add(file_row)
    await db.commit()
    await db.refresh(file_row)
    return file_row
