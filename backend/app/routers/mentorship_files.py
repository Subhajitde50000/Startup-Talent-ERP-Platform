"""Mentorship shared files router."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.file import FileDownloadRead
from app.schemas.mentorship_file import (
    MentorshipFileCreate,
    MentorshipFilePage,
    MentorshipFileRead,
)
from app.services import mentorship_file_service as svc
from app.services.storage_service import Storage, get_storage

router = APIRouter(prefix="/mentorships/{mentorship_id}/files", tags=["mentorship-files"])

DB = Annotated[AsyncSession, Depends(get_db)]
Actor = Annotated[User, Depends(get_current_user)]
Store = Annotated[Storage, Depends(get_storage)]


@router.get(
    "",
    response_model=MentorshipFilePage,
    summary="List files shared in a mentorship",
)
async def list_mentorship_files(
    mentorship_id: uuid.UUID, db: DB, user: Actor
) -> MentorshipFilePage:
    return await svc.list_files(db, user, mentorship_id)


@router.post(
    "",
    response_model=MentorshipFileRead,
    status_code=status.HTTP_201_CREATED,
    summary="Share a file into a mentorship",
)
async def share_mentorship_file(
    mentorship_id: uuid.UUID,
    payload: MentorshipFileCreate,
    db: DB,
    user: Actor,
) -> MentorshipFileRead:
    return await svc.share_file(db, user, mentorship_id, payload.file_id)


@router.delete(
    "/{share_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a shared file from a mentorship",
)
async def unshare_mentorship_file(
    mentorship_id: uuid.UUID,
    share_id: uuid.UUID,
    db: DB,
    user: Actor,
) -> None:
    await svc.unshare_file(db, user, mentorship_id, share_id)


@router.post(
    "/{share_id}/download-url",
    response_model=FileDownloadRead,
    summary="Get a signed download/preview URL for a shared mentorship file",
)
async def mentorship_file_download_url(
    mentorship_id: uuid.UUID,
    share_id: uuid.UUID,
    db: DB,
    user: Actor,
    storage: Store,
    inline: Annotated[bool, Query()] = False,
) -> FileDownloadRead:
    return await svc.download_url(db, user, mentorship_id, share_id, storage, inline=inline)
