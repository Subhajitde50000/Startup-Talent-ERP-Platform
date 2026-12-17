"""Resume builder, PDF render, ATS check, AI writing, sharing, and file export endpoints."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.dependencies import require_role
from app.core.exceptions import rate_limited
from app.db.session import get_db
from app.models.file import File
from app.models.resume import Resume
from app.models.user import User, UserRole
from app.routers.jobs import _ErrorResponse
from app.schemas.file import FileRead
from app.schemas.resume import (
    AiRewriteBulletRead,
    AiRewriteBulletRequest,
    AiTailorRequest,
    AiWriteSummaryRead,
    AiWriteSummaryRequest,
    AtsCheckRequest,
    AtsReport,
    MissingFieldsRead,
    ProfilePrefillRead,
    PublicResumeRead,
    ResumeCreate,
    ResumeMode,
    ResumePage,
    ResumeRead,
    ResumeShareRead,
    ResumeSort,
    ResumeUpdate,
    TailorResult,
    TemplateListRead,
)
from app.services import resume_service
from app.services.rate_limiter import rate_limiter

_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": _ErrorResponse, "description": "Missing or invalid authentication"},
    403: {"model": _ErrorResponse, "description": "Forbidden (wrong role or owner)"},
    404: {"model": _ErrorResponse, "description": "Resume not found"},
    422: {"model": _ErrorResponse, "description": "Validation error"},
    429: {"model": _ErrorResponse, "description": "Rate limit exceeded"},
}

router = APIRouter(prefix="/resumes", tags=["resumes"], responses=_ERROR_RESPONSES)
public_router = APIRouter(
    prefix="/public/resumes",
    tags=["public"],
    responses={404: {"model": _ErrorResponse, "description": "Shared resume not found"}},
)

DB = Annotated[AsyncSession, Depends(get_db)]
Actor = Annotated[User, Depends(require_role(UserRole.jobseeker))]


async def _enforce_rate(scope: str, user_id: uuid.UUID, limit: int, window: int) -> None:
    allowed = await rate_limiter.check(f"resume:{scope}:{user_id}", limit, window)
    if not allowed:
        raise rate_limited()


@router.get(
    "/templates",
    response_model=TemplateListRead,
    summary="List available resume templates",
)
async def list_templates(user: Actor) -> dict[str, Any]:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return {"items": resume_service.get_templates()}


@router.get(
    "/profile-prefill",
    response_model=ProfilePrefillRead,
    summary="Pre-fill a resume from the job seeker's profile and report missing fields",
)
async def get_profile_prefill(db: DB, user: Actor) -> ProfilePrefillRead:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await resume_service.get_profile_prefill(db, user)


@router.get(
    "",
    response_model=ResumePage,
    summary="List current job seeker's resumes",
)
async def list_resumes(
    db: DB,
    user: Actor,
    search: Annotated[str | None, Query(max_length=120)] = None,
    mode: ResumeMode | None = None,
    template: Annotated[str | None, Query(max_length=64)] = None,
    sort: ResumeSort = "updated_at_desc",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, Any]:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await resume_service.list_resumes(
        db, user, search=search, mode=mode, template=template, sort=sort, limit=limit, offset=offset
    )


@router.post(
    "",
    response_model=ResumeRead,
    status_code=201,
    summary="Create a new resume",
)
async def create_resume(payload: ResumeCreate, db: DB, user: Actor) -> Resume:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.create_resume(db, user, payload)


@router.get(
    "/{resume_id}",
    response_model=ResumeRead,
    summary="Get an owned resume by ID",
)
async def get_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> Resume:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await resume_service.get_owned_resume(db, user, resume_id)


@router.patch(
    "/{resume_id}",
    response_model=ResumeRead,
    summary="Update an owned resume",
)
async def update_resume(
    resume_id: uuid.UUID, payload: ResumeUpdate, db: DB, user: Actor
) -> Resume:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.update_resume(db, user, resume_id, payload)


@router.delete(
    "/{resume_id}",
    status_code=204,
    summary="Soft-delete an owned resume",
)
async def delete_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> Response:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    await resume_service.delete_resume(db, user, resume_id)
    return Response(status_code=204)


@router.post(
    "/{resume_id}/default",
    response_model=ResumeRead,
    summary="Set an owned resume as the default primary resume",
)
async def set_default_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> Resume:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.set_default_resume(db, user, resume_id)


@router.post(
    "/{resume_id}/share",
    response_model=ResumeShareRead,
    summary="Generate or return public share link for a resume",
)
async def share_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> dict[str, str]:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.share_resume(db, user, resume_id)


@router.delete(
    "/{resume_id}/share",
    status_code=204,
    summary="Revoke public share link for a resume",
)
async def revoke_share(resume_id: uuid.UUID, db: DB, user: Actor) -> Response:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    await resume_service.revoke_share(db, user, resume_id)
    return Response(status_code=204)


@router.get(
    "/{resume_id}/missing-fields",
    response_model=MissingFieldsRead,
    summary="Return missing required or recommended fields for a resume",
)
async def get_missing_fields(resume_id: uuid.UUID, db: DB, user: Actor) -> dict[str, list[str]]:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return {"missing_fields": await resume_service.get_missing_fields(db, user, resume_id)}


@router.post(
    "/{resume_id}/render-pdf",
    response_class=Response,
    summary="Render resume to PDF bytes",
)
async def render_resume_pdf(
    resume_id: uuid.UUID,
    db: DB,
    user: Actor,
    template: Annotated[str | None, Query(max_length=64)] = None,
) -> Response:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    pdf_bytes, filename = await resume_service.render_resume_pdf(
        db, user, resume_id, template=template
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )


@router.post(
    "/{resume_id}/ats",
    response_model=AtsReport,
    summary="Run deterministic ATS check on a resume",
)
async def check_resume_ats(
    resume_id: uuid.UUID, payload: AtsCheckRequest, db: DB, user: Actor
) -> AtsReport:
    settings = get_settings()
    await _enforce_rate(
        "ats", user.id, settings.RESUME_ATS_WRITE_LIMIT, settings.RESUME_ATS_WRITE_WINDOW_SECONDS
    )
    return await resume_service.run_ats_check(db, user, resume_id, payload.job_description)


@router.post(
    "/{resume_id}/ai/rewrite-bullet",
    response_model=AiRewriteBulletRead,
    summary="Rewrite a single experience bullet using AIWriter",
)
async def ai_rewrite_bullet(
    resume_id: uuid.UUID, payload: AiRewriteBulletRequest, db: DB, user: Actor
) -> dict[str, str]:
    settings = get_settings()
    await _enforce_rate("tailor", user.id, settings.AI_TAILOR_LIMIT, settings.AI_TAILOR_WINDOW_SECONDS)
    rewritten = await resume_service.ai_rewrite_bullet(
        db, user, resume_id, payload.bullet, payload.context
    )
    return {"bullet": rewritten}


@router.post(
    "/{resume_id}/ai/summary",
    response_model=AiWriteSummaryRead,
    summary="Generate a professional summary using AIWriter",
)
async def ai_write_summary(
    resume_id: uuid.UUID, payload: AiWriteSummaryRequest, db: DB, user: Actor
) -> dict[str, str]:
    settings = get_settings()
    await _enforce_rate("tailor", user.id, settings.AI_TAILOR_LIMIT, settings.AI_TAILOR_WINDOW_SECONDS)
    summary = await resume_service.ai_write_summary(db, user, resume_id, payload.target_role)
    return {"summary": summary}


@router.post(
    "/{resume_id}/ai/tailor",
    response_model=TailorResult,
    summary="Generate tailoring suggestions for a job description using AIWriter",
)
async def ai_tailor_resume(
    resume_id: uuid.UUID, payload: AiTailorRequest, db: DB, user: Actor
) -> TailorResult:
    settings = get_settings()
    await _enforce_rate("tailor", user.id, settings.AI_TAILOR_LIMIT, settings.AI_TAILOR_WINDOW_SECONDS)
    return await resume_service.ai_tailor_resume(
        db,
        user,
        resume_id,
        job_description=payload.job_description,
        target_role=payload.target_role,
        target_company=payload.target_company,
    )


@router.post(
    "/{resume_id}/export-file",
    response_model=FileRead,
    status_code=201,
    summary="Render resume PDF and save it to private files for job applications",
)
async def export_resume_file(
    resume_id: uuid.UUID,
    db: DB,
    user: Actor,
    template: Annotated[str | None, Query(max_length=64)] = None,
) -> File:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.export_resume_to_file(db, user, resume_id, template=template)


@public_router.get(
    "/{share_token}",
    response_model=PublicResumeRead,
    summary="Public read-only view of a shared resume",
)
async def get_public_resume(share_token: str, db: DB) -> Resume:
    return await resume_service.get_public_resume(db, share_token)
