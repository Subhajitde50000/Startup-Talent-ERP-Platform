"""Mentorship shared files service.

Participants (startup org members and the assigned mentor) can share ready,
clean files into a mentorship engagement. Mentors can view and download shared
files once the mentorship agreement is signed (``status == 'signed'``);
startups can stage/manage shared files at any time while active or paused.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import INVALID_STATE, conflict, forbidden, not_found
from app.models.agreement import AgreementStatus, MentorAgreement
from app.models.file import File
from app.models.mentorship import MentorshipFile, MentorshipStatus
from app.models.user import User
from app.schemas.file import FileDownloadRead
from app.schemas.mentorship_file import MentorshipFilePage, MentorshipFileRead
from app.services import file_service, mentorship_service
from app.services.storage_service import Storage

_SHAREABLE_STATUSES = frozenset({MentorshipStatus.active.value, MentorshipStatus.paused.value})


async def _has_signed_agreement(db: AsyncSession, mentorship_id: uuid.UUID) -> bool:
    row = (
        await db.execute(
            select(MentorAgreement.id)
            .where(
                MentorAgreement.mentorship_id == mentorship_id,
                MentorAgreement.status == AgreementStatus.signed.value,
                MentorAgreement.deleted_at.is_(None),
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    return row is not None


def _to_read(
    share: MentorshipFile, file: File, sharer: User | None
) -> MentorshipFileRead:
    return MentorshipFileRead(
        id=share.id,
        mentorship_id=share.mentorship_id,
        file_id=file.id,
        file_name=file.file_name,
        kind=file.kind,
        mime_type=file.mime_type,
        byte_size=file.byte_size,
        shared_by=share.shared_by,
        shared_by_name=sharer.display_name if sharer else None,
        created_at=share.created_at,
    )


async def list_files(
    db: AsyncSession, user: User, mentorship_id: uuid.UUID
) -> MentorshipFilePage:
    mentorship = await mentorship_service.get_row(db, mentorship_id)
    side, _ = await mentorship_service._resolve_viewer(db, mentorship, user)
    agreement_signed = await _has_signed_agreement(db, mentorship.id)
    if side == "mentor" and not agreement_signed:
        return MentorshipFilePage(items=[], total=0, agreement_signed=False)

    rows = (
        await db.execute(
            select(MentorshipFile, File, User)
            .join(File, File.id == MentorshipFile.file_id)
            .outerjoin(User, User.id == MentorshipFile.shared_by)
            .where(
                MentorshipFile.mentorship_id == mentorship.id,
                File.deleted_at.is_(None),
                File.purged_at.is_(None),
                File.upload_status == "ready",
                File.scan_status == "clean",
            )
            .order_by(MentorshipFile.created_at.desc(), MentorshipFile.id)
        )
    ).all()
    items = [_to_read(share, file, sharer) for share, file, sharer in rows]
    return MentorshipFilePage(items=items, total=len(items), agreement_signed=agreement_signed)


async def share_file(
    db: AsyncSession, user: User, mentorship_id: uuid.UUID, file_id: uuid.UUID
) -> MentorshipFileRead:
    mentorship = await mentorship_service.get_row(db, mentorship_id)
    side, _ = await mentorship_service._resolve_viewer(db, mentorship, user)
    if mentorship.status not in _SHAREABLE_STATUSES:
        raise conflict("Files can only be shared on an active or paused mentorship.", INVALID_STATE)

    # Verify the caller owns or has org access to this file, and it is ready/clean.
    file = await file_service.file_access(db, user, file_id)
    if file.owner_org_id is not None and side == "startup" and file.owner_org_id != mentorship.startup_org_id:
        raise not_found("File not found.")
    if file.upload_status != "ready" or file.scan_status != "clean":
        raise conflict("This file is not ready to be shared yet.", "FILE_NOT_READY")

    existing = (
        await db.execute(
            select(MentorshipFile).where(
                MentorshipFile.mentorship_id == mentorship.id,
                MentorshipFile.file_id == file.id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        sharer = await db.get(User, existing.shared_by) if existing.shared_by else None
        return _to_read(existing, file, sharer)

    share = MentorshipFile(
        id=uuid.uuid4(),
        mentorship_id=mentorship.id,
        file_id=file.id,
        shared_by=user.id,
    )
    db.add(share)
    await db.commit()
    await db.refresh(share)
    return _to_read(share, file, user)


async def unshare_file(
    db: AsyncSession, user: User, mentorship_id: uuid.UUID, share_id: uuid.UUID
) -> None:
    mentorship = await mentorship_service.get_row(db, mentorship_id)
    side, _ = await mentorship_service._resolve_viewer(db, mentorship, user)
    share = (
        await db.execute(
            select(MentorshipFile).where(
                MentorshipFile.id == share_id,
                MentorshipFile.mentorship_id == mentorship.id,
            )
        )
    ).scalar_one_or_none()
    if share is None:
        raise not_found("Shared file not found.")
    if share.shared_by != user.id and side != "startup":
        raise forbidden("Only the sharer or startup team can remove this file.")
    await db.delete(share)
    await db.commit()


async def download_url(
    db: AsyncSession,
    user: User,
    mentorship_id: uuid.UUID,
    share_id: uuid.UUID,
    storage: Storage,
    *,
    inline: bool = False,
) -> FileDownloadRead:
    mentorship = await mentorship_service.get_row(db, mentorship_id)
    side, _ = await mentorship_service._resolve_viewer(db, mentorship, user)
    if side == "mentor" and not await _has_signed_agreement(db, mentorship.id):
        raise forbidden("Mentorship agreement must be signed before accessing shared files.")

    row = (
        await db.execute(
            select(MentorshipFile, File)
            .join(File, File.id == MentorshipFile.file_id)
            .where(
                MentorshipFile.id == share_id,
                MentorshipFile.mentorship_id == mentorship.id,
                File.deleted_at.is_(None),
                File.purged_at.is_(None),
            )
        )
    ).first()
    if row is None:
        raise not_found("Shared file not found.")
    _, file = row
    settings = get_settings()
    await file_service.enforce_limit(f"file_download:{user.id}", settings.FILE_DOWNLOAD_LIMIT, 300)
    url, ttl = await file_service.sign_ready_download(file, "original", storage, inline=inline)
    return FileDownloadRead(
        url=url,
        expires_in=ttl,
        file_name=file.file_name,
        mime_type=file.mime_type,
    )
