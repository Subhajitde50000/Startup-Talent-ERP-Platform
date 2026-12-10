"""Opportunities router: startup/member read-only access to published listings."""

import uuid
from enum import Enum
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.opportunities import OpportunityCategory, VerificationSource
from app.models.startup import StartupStage
from app.models.user import User
from app.schemas.opportunities import PublicOpportunityPage, PublicOpportunityRead
from app.services import opportunities_service as svc

router = APIRouter(prefix="/opportunities")

DB = Annotated[AsyncSession, Depends(get_db)]
Actor = Annotated[User, Depends(get_current_user)]
RowId = Annotated[uuid.UUID, Path()]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]
Search = Annotated[str | None, Query(max_length=100)]

TAG: list[str | Enum] = ["opportunities"]


@router.get(
    "",
    response_model=PublicOpportunityPage,
    tags=TAG,
    summary="List published opportunities",
    description="Active opportunities (grants, accelerators, incubators, seed funds), newest first.",
    responses={401: {"description": "Not signed in"}},
)
async def list_active_opportunities(
    _user: Actor,
    db: DB,
    category: OpportunityCategory | None = None,
    verification_source: VerificationSource | None = None,
    stage: StartupStage | None = None,
    include_expired: bool = False,
    q: Search = None,
    limit: Limit = 50,
    offset: Offset = 0,
) -> PublicOpportunityPage:
    cleaned_q = (q.strip() or None) if q else None
    return await svc.list_active_opportunities(
        db,
        category=category,
        verification_source=verification_source,
        stage=stage,
        include_expired=include_expired,
        q=cleaned_q,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{opportunity_id}",
    response_model=PublicOpportunityRead,
    tags=TAG,
    summary="One published opportunity",
    responses={
        401: {"description": "Not signed in"},
        404: {"description": "Not found or not active"},
    },
)
async def get_active_opportunity(
    opportunity_id: RowId,
    _user: Actor,
    db: DB,
) -> PublicOpportunityRead:
    return await svc.get_active_opportunity(db, opportunity_id)
