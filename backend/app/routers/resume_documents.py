"""Endpoints for uploading, listing, deleting, reordering, and combining resume supporting documents."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.dependencies import require_role
from app.core.exceptions import rate_limited
from app.db.session import get_db
from app.models.user import User, UserRole
from app.routers.jobs import _ErrorResponse
from app.schemas.resume_document import (
    ResumeDocumentListRead,
    ResumeDocumentRead,
    ResumeDocumentReorderRequest,
    ResumeDocumentSection,
)
from app.services import resume_document_service
from app.services.rate_limiter import rate_limiter

_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": _ErrorResponse, "description": "Missing or invalid authentication"},
    403: {"model": _ErrorResponse, "description": "Forbidden (wrong role or owner)"},
    404: {"model": _ErrorResponse, "description": "Resume or document not found"},
    422: {"model": _ErrorResponse, "description": "Validation error"},
    429: {"model": _ErrorResponse, "description": "Rate limit exceeded"},
}

router = APIRouter(
    prefix="/resumes/{resume_id}/documents",
    tags=["resume-documents"],
    responses=_ERROR_RESPONSES,
)

DB = Annotated[AsyncSession, Depends(get_db)]
Actor = Annotated[User, Depends(require_role(UserRole.jobseeker))]


async def _enforce_rate(scope: str, user_id: uuid.UUID, limit: int, window: int) -> None:
    allowed = await rate_limiter.check(f"resume-doc:{scope}:{user_id}", limit, window)
    if not allowed:
        raise rate_limited()


@router.get(
    "",
    response_model=ResumeDocumentListRead,
    summary="List supporting documents for an owned resume",
)
async def list_resume_documents(
    resume_id: uuid.UUID, db: DB, user: Actor
) -> dict[str, Any]:
    settings = get_settings()
    await _enforce_rate(
        "read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS
    )
    items = await resume_document_service.list_documents(db, user, resume_id)
    return {"items": items, "total": len(items)}


@router.post(
    "",
    response_model=ResumeDocumentRead,
    status_code=201,
    summary="Upload a supporting document (PDF, JPG, PNG, max 10 MB)",
)
async def upload_resume_document(
    resume_id: uuid.UUID,
    db: DB,
    user: Actor,
    section: Annotated[ResumeDocumentSection, Form()],
    file: Annotated[UploadFile, File()],
    entry_id: Annotated[uuid.UUID | None, Form()] = None,
    label: Annotated[str | None, Form(max_length=160)] = None,
) -> ResumeDocumentRead:
    settings = get_settings()
    await _enforce_rate(
        "write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS
    )
    # Read bounded bytes (+1 byte to catch oversized uploads without unbounded buffering).
    raw_bytes = await file.read(resume_document_service.MAX_FILE_BYTES + 1)
    return await resume_document_service.upload_document(
        db,
        user,
        resume_id,
        section=section,
        entry_id=entry_id,
        label=label,
        raw_bytes=raw_bytes,
        file_name=file.filename,
        content_type=file.content_type,
    )


@router.patch(
    "/reorder",
    response_model=ResumeDocumentListRead,
    summary="Reorder supporting documents within a resume section/entry",
)
async def reorder_resume_documents(
    resume_id: uuid.UUID,
    payload: ResumeDocumentReorderRequest,
    db: DB,
    user: Actor,
) -> dict[str, Any]:
    settings = get_settings()
    await _enforce_rate(
        "write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS
    )
    items = await resume_document_service.reorder_documents(
        db,
        user,
        resume_id,
        section=payload.section,
        entry_id=payload.entry_id,
        document_ids=payload.document_ids,
    )
    return {"items": items, "total": len(items)}


@router.get(
    "/combined-pdf",
    response_class=Response,
    summary="Download all supporting documents as one ordered A4 PDF",
)
async def download_combined_pdf(
    resume_id: uuid.UUID, db: DB, user: Actor
) -> Response:
    settings = get_settings()
    await _enforce_rate(
        "read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS
    )
    pdf_bytes, filename = await resume_document_service.build_combined_pdf(db, user, resume_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.put(
    "/{document_id}",
    response_model=ResumeDocumentRead,
    summary="Replace an existing supporting document file in-place",
)
async def replace_resume_document(
    resume_id: uuid.UUID,
    document_id: uuid.UUID,
    db: DB,
    user: Actor,
    file: Annotated[UploadFile, File()],
    label: Annotated[str | None, Form(max_length=160)] = None,
) -> ResumeDocumentRead:
    settings = get_settings()
    await _enforce_rate(
        "write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS
    )
    raw_bytes = await file.read(resume_document_service.MAX_FILE_BYTES + 1)
    return await resume_document_service.replace_document(
        db,
        user,
        resume_id,
        document_id,
        raw_bytes=raw_bytes,
        file_name=file.filename,
        content_type=file.content_type,
        label=label,
    )


@router.delete(
    "/{document_id}",
    status_code=204,
    summary="Soft-delete a supporting document",
)
async def delete_resume_document(
    resume_id: uuid.UUID, document_id: uuid.UUID, db: DB, user: Actor
) -> Response:
    settings = get_settings()
    await _enforce_rate(
        "write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS
    )
    await resume_document_service.delete_document(db, user, resume_id, document_id)
    return Response(status_code=204)
