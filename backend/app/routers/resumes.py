"""Resume builder, public share, ATS breakdown, and AI tailoring endpoints."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.dependencies import get_current_user
from app.core.exceptions import rate_limited
from app.db.session import get_db
from app.models.resume import Resume, ResumeAtsRun
from app.models.user import User
from app.routers.jobs import _ErrorResponse
from app.schemas.ats_run import AtsRunCreate, AtsRunListRead, AtsRunRead, TailorRequest
from app.schemas.resume import (
    ProfilePrefillRead,
    PublicResumeRead,
    ResumeCreate,
    ResumePage,
    ResumeRead,
    ResumeShareRead,
    ResumeSort,
    ResumeStatus,
    ResumeUpdate,
)
from app.services import ats_service, resume_service, tailor_service
from app.services.rate_limiter import rate_limiter

_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    401: {"model": _ErrorResponse, "description": "Missing or invalid authentication"},
    403: {"model": _ErrorResponse, "description": "Forbidden"},
    404: {"model": _ErrorResponse, "description": "Resume or job not found"},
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
Actor = Annotated[User, Depends(get_current_user)]


async def _enforce_rate(scope: str, user_id: uuid.UUID, limit: int, window: int) -> None:
    allowed = await rate_limiter.check(f"resume:{scope}:{user_id}", limit, window)
    if not allowed:
        raise rate_limited()


@router.get(
    "/profile-prefill",
    response_model=ProfilePrefillRead,
    summary="Get profile data to prefill a new resume",
)
async def get_profile_prefill(db: DB, user: Actor) -> ProfilePrefillRead:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await resume_service.get_profile_prefill(db, user)


@router.get(
    "",
    response_model=ResumePage,
    summary="List current user's resumes",
)
async def list_resumes(
    db: DB,
    user: Actor,
    search: Annotated[str | None, Query(max_length=120)] = None,
    status: ResumeStatus | None = None,
    sort: ResumeSort = "updated_at_desc",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await resume_service.list_resumes(
        db, user, search=search, status=status, sort=sort, limit=limit, offset=offset
    )


@router.post(
    "",
    response_model=ResumeRead,
    status_code=201,
    summary="Create a new resume with nested sections",
)
async def create_resume(payload: ResumeCreate, db: DB, user: Actor) -> Resume:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.create_resume(db, user, payload)


@router.get(
    "/{resume_id}",
    response_model=ResumeRead,
    summary="Get a resume by ID",
)
async def get_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> Resume:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await resume_service.get_owned_resume(db, user, resume_id)


@router.patch(
    "/{resume_id}",
    response_model=ResumeRead,
    summary="Update a resume and optionally replace nested sections",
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
    summary="Soft-delete a resume",
)
async def delete_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> Response:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    await resume_service.delete_resume(db, user, resume_id)
    return Response(status_code=204)


@router.post(
    "/{resume_id}/share",
    response_model=ResumeShareRead,
    summary="Generate or return public share link for a resume",
)
async def share_resume(resume_id: uuid.UUID, db: DB, user: Actor) -> dict[str, str]:
    settings = get_settings()
    await _enforce_rate("write", user.id, settings.RESUME_WRITE_LIMIT, settings.RESUME_WRITE_WINDOW_SECONDS)
    return await resume_service.share_resume(db, user, resume_id)


@router.post(
    "/{resume_id}/ats-runs",
    response_model=AtsRunRead,
    status_code=201,
    summary="Run an ATS compatibility scan (general or job-targeted)",
)
async def create_ats_run(
    resume_id: uuid.UUID, payload: AtsRunCreate, db: DB, user: Actor
) -> ResumeAtsRun:
    settings = get_settings()
    await _enforce_rate(
        "ats", user.id, settings.RESUME_ATS_WRITE_LIMIT, settings.RESUME_ATS_WRITE_WINDOW_SECONDS
    )
    return await ats_service.run_ats_check(db, user, resume_id, payload)


@router.get(
    "/{resume_id}/ats-runs",
    response_model=AtsRunListRead,
    summary="List ATS and tailoring runs for a resume",
)
async def list_ats_runs(resume_id: uuid.UUID, db: DB, user: Actor) -> dict:
    settings = get_settings()
    await _enforce_rate("read", user.id, settings.RESUME_READ_LIMIT, settings.RESUME_READ_WINDOW_SECONDS)
    return await ats_service.list_ats_runs(db, user, resume_id)


@router.post(
    "/{resume_id}/tailor",
    response_model=AtsRunRead,
    status_code=201,
    summary="Generate tailoring suggestions for a target job",
)
async def tailor_resume(
    resume_id: uuid.UUID, payload: TailorRequest, db: DB, user: Actor
) -> ResumeAtsRun:
    settings = get_settings()
    await _enforce_rate("tailor", user.id, settings.AI_TAILOR_LIMIT, settings.AI_TAILOR_WINDOW_SECONDS)
    return await tailor_service.tailor_resume(db, user, resume_id, payload)


@public_router.get(
    "/{share_token}",
    response_model=PublicResumeRead,
    summary="Public read-only view of a shared resume",
)
async def get_public_resume(share_token: str, db: DB) -> Resume:
    return await resume_service.get_public_resume(db, share_token)
