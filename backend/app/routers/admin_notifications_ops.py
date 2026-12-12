"""Admin notifications ops router (Step 12b): outbox deliveries and background jobs."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import require_role
from app.db.session import get_db
from app.models.profile import NotificationChannel
from app.models.user import UserRole
from app.schemas.notification import (
    BackgroundJobPage,
    BackgroundJobRead,
    NotificationDeliveryPage,
)
from app.services import notification_service

router = APIRouter(
    prefix="/admin/notifications",
    tags=["Admin Notifications Ops"],
    dependencies=[Depends(require_role(UserRole.admin))],
)

DB = Annotated[AsyncSession, Depends(get_db)]


@router.get(
    "/deliveries",
    response_model=NotificationDeliveryPage,
    summary="List notification deliveries",
)
async def list_deliveries(
    db: DB,
    status: str | None = None,
    channel: NotificationChannel | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> NotificationDeliveryPage:
    return await notification_service.list_deliveries(
        db,
        status=status,
        channel=channel,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/jobs",
    response_model=BackgroundJobPage,
    summary="List notification background jobs",
)
async def list_jobs(
    db: DB,
    status: str | None = None,
    job_type: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> BackgroundJobPage:
    return await notification_service.list_jobs(
        db,
        status=status,
        job_type=job_type,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/jobs/{job_id}/retry",
    response_model=BackgroundJobRead,
    summary="Retry a failed or dead background job",
)
async def retry_job(
    job_id: int,
    db: DB,
) -> BackgroundJobRead:
    return await notification_service.retry_job(db, job_id)
