"""Stage service (Steps 5i + 5j).

One source of truth (5i item 1): the 25 stage exit criteria are rows in
``readiness_criteria`` with ``is_exit_criterion=True``, and their per-org
status lives in ``startup_readiness`` — the same table, state machine,
evidence field and admin sign-off the six 5f readiness items use. This
module adds no second list; it filters the existing one by ``stage``.

Scoring is untouched (5i D1): ``readiness_service._recompute_score`` counts
``is_exit_criterion=False`` rows only, so bootstrapping 25 more criteria
cannot move a single readiness percentage.

Object-level rules (BUILD_PLAN Step 5 security):
- Startup organizations only; wrong-type / suspended / deleted orgs 404 via
  ``startup_org_or_404`` (no existence oracle).
- Every read needs an ACTIVE membership of any role (viewers read).
- Writes (stage change, tool progress) need owner/admin/member; viewers 403.
- Every lookup is scoped by ``org_id``. Tool keys come from a fixed
  vocabulary (D6), so an unknown key is a 404 and there is no global row id
  for a client to tamper with.
- Stage history is written in the SAME transaction as the stage change
  (5i item 4). A stage change never touches ``startup_readiness``, so
  sign-offs survive it.

Deferred on purpose (see the 5i/5j plan):
- Mentor sign-off of exit criteria waits for 8f; this module only reuses
  whatever the admin sign-off path in 5f already wrote.
- No jump guard on stage transitions (D4): exit criteria are advisory.
- Tools that need real structure (interview tracker, market sizing,
  customer persona) stay generic rows here; market sizing must later share
  its data with 5l rather than duplicate it (5j item 2).
- Co-founder search is a people-matching feature (Steps 6/13) and is
  deliberately absent from the vocabulary (D8).
- ``stage_tool_progress.data`` is never written in this step (D9).
"""

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import conflict, forbidden, not_found, rate_limited, validation_error
from app.models.investor_engagement import InvestorEngagementRequest, RequestStatus
from app.models.mentorship import Mentorship, MentorshipStatus
from app.models.organization import Organization, OrgRole
from app.models.readiness import ReadinessCriterion, ReadinessStatus, StartupReadiness
from app.models.stage import (
    StageChangeRequest,
    StageChangeRequestStatus,
    StageToolProgress,
    StartupStageHistory,
    ToolStatus,
)
from app.models.startup import StageVerificationStatus, StartupProfile, StartupStage
from app.models.user import User, UserRole
from app.schemas.readiness import ReadinessRead
from app.schemas.stage import (
    StageChange,
    StageChangeRequestCreate,
    StageChangeRequestOutcome,
    StageChangeRequestRead,
    StageChangeRequestReject,
    StageCriteriaBoard,
    StageHistoryPage,
    StageHistoryRead,
    StageSummary,
    StageToolBoard,
    StageToolRead,
    StageToolUpdate,
)
from app.services import organization_service, readiness_service
from app.services.notification_service import notify
from app.services.rate_limiter import rate_limiter
from app.workers.notification_worker import flush_email_outbox

logger = logging.getLogger(__name__)

# Viewer role is deliberately excluded from tool writes (5f/5a convention).
_WRITE_ROLES = frozenset({OrgRole.owner, OrgRole.admin, OrgRole.member})
# Official stage changes and stage-move requests are restricted to owner/admin.
_STAGE_CHANGE_ROLES = frozenset({OrgRole.owner, OrgRole.admin})
_STAGE_ORDER: tuple[StartupStage, ...] = (
    StartupStage.idea,
    StartupStage.prototype,
    StartupStage.early_revenue,
    StartupStage.growth,
    StartupStage.mature,
)
_MIN_REASON_LEN = 10


# 5j D6: the fixed tool vocabulary. Keys are stable; ``name`` and
# ``description`` mirror the demo copy in
# ``frontend/app/startup/stage/stage-page.jsx`` so the UI text is unchanged.
# An unknown key is a 404 — never an auto-created row.
TOOL_SPEC: dict[StartupStage, list[dict[str, Any]]] = {
    StartupStage.idea: [
        {
            "tool_key": "idea_canvas",
            "name": "Idea canvas",
            "description": "Map the essentials of your business idea.",
            "is_optional": False,
        },
        {
            "tool_key": "interview_tracker",
            "name": "Interview tracker",
            "description": "Log conversations and surface recurring customer needs.",
            "is_optional": False,
        },
        {
            "tool_key": "market_sizing",
            "name": "Market sizing",
            "description": "Estimate TAM, SAM and SOM with source-backed assumptions.",
            "is_optional": False,
        },
        # "Co-founder search" is deliberately NOT here (5j D8): it is a
        # people-matching feature that belongs to Steps 6/13, so it carries
        # no tool row and no progress until then.
        {
            "tool_key": "customer_persona",
            "name": "Customer persona",
            "description": "Create a clear picture of your target customer.",
            "is_optional": True,
        },
    ],
    StartupStage.prototype: [
        {
            "tool_key": "roadmap_sprint_board",
            "name": "Roadmap & sprint board",
            "description": "Plan milestones and move work from backlog to done.",
            "is_optional": False,
        },
        {
            "tool_key": "prototype_feedback_log",
            "name": "Prototype & feedback log",
            "description": "Track product versions and turn feedback into action.",
            "is_optional": False,
        },
        {
            "tool_key": "user_testing_tracker",
            "name": "User-testing tracker",
            "description": "Recruit testers, record sessions and learn from use.",
            "is_optional": False,
        },
        {
            "tool_key": "grants_incubators",
            "name": "Grants & incubators",
            "description": "Find curated programmes that fit your startup.",
            "is_optional": False,
        },
    ],
    StartupStage.early_revenue: [
        {
            "tool_key": "sales_pipeline",
            "name": "Customer & sales pipeline",
            "description": "Track leads from first contact to close.",
            "is_optional": False,
        },
        {
            "tool_key": "revenue_burn",
            "name": "Revenue & burn",
            "description": "Monitor MRR, cash balance, burn and runway.",
            "is_optional": False,
        },
        {
            "tool_key": "kpi_tracker",
            "name": "KPI tracker",
            "description": "Set targets and review the metrics that matter.",
            "is_optional": False,
        },
        {
            "tool_key": "hiring_requests",
            "name": "Hiring requests",
            "description": "Plan critical roles and publish jobs.",
            "is_optional": False,
        },
    ],
    StartupStage.growth: [
        {
            "tool_key": "growth_dashboard",
            "name": "Growth dashboard",
            "description": "Watch the metrics that drive expansion week to week.",
            "is_optional": False,
        },
        {
            "tool_key": "channel_experiments",
            "name": "Channel experiments",
            "description": "Run and score acquisition experiments in one place.",
            "is_optional": False,
        },
        {
            "tool_key": "hiring_plan",
            "name": "Hiring plan",
            "description": "Plan roles and publish jobs as the team grows.",
            "is_optional": False,
        },
        {
            "tool_key": "investor_updates",
            "name": "Investor updates",
            "description": "Share progress with supporters on a steady cadence.",
            "is_optional": False,
        },
    ],
    StartupStage.mature: [
        {
            "tool_key": "finance_cap_table",
            "name": "Finance & cap table",
            "description": "Review financial performance and model ownership.",
            "is_optional": False,
        },
        {
            "tool_key": "hr_payroll",
            "name": "HR & payroll basics",
            "description": "Keep employee, leave and compensation records organized.",
            "is_optional": False,
        },
        {
            "tool_key": "board_investor_reporting",
            "name": "Board & investor reporting",
            "description": "Prepare concise monthly updates and board packs.",
            "is_optional": False,
        },
        {
            "tool_key": "data_room",
            "name": "Data room",
            "description": "Organize secure diligence documents and permissions.",
            "is_optional": False,
        },
    ],
}

# Flat lookup: tool_key -> spec. Keys are globally unique by construction.
_TOOL_BY_KEY: dict[str, dict[str, Any]] = {
    entry["tool_key"]: entry
    for entries in TOOL_SPEC.values()
    for entry in entries
}
# tool_key -> the stage that owns it (a key belongs to exactly one stage).
_TOOL_STAGE: dict[str, StartupStage] = {
    entry["tool_key"]: stage
    for stage, entries in TOOL_SPEC.items()
    for entry in entries
}


async def _enforce_write_limit(user: User, action: str) -> None:
    """Per-actor throttle on stage writes (mirrors the 5f/5e pattern)."""
    settings = get_settings()
    if not await rate_limiter.check(
        f"stage:{action}:user:{user.id}",
        settings.STAGE_WRITE_LIMIT,
        settings.STAGE_WRITE_WINDOW_SECONDS,
    ):
        raise rate_limited("Too many stage updates. Please try again later.")


async def _profile_or_create(db: AsyncSession, org_id: uuid.UUID) -> StartupProfile:
    """The 5a ``_ensure_profile`` pattern, reused rather than re-written."""
    return await readiness_service._ensure_profile(db, org_id)


async def _stage_of(
    db: AsyncSession, org_id: uuid.UUID
) -> tuple[StartupProfile, StartupStage]:
    profile = await _profile_or_create(db, org_id)
    return profile, StartupStage(str(profile.stage))


def _stage_label(stage: StartupStage) -> str:
    return str(stage.value).replace("_", " ").title()


def _stage_index(stage: StartupStage) -> int:
    return _STAGE_ORDER.index(stage)


async def _user_names(db: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    rows = await db.execute(select(User.id, User.display_name).where(User.id.in_(ids)))
    return {uid: name for uid, name in rows.all()}


async def _active_mentorships(db: AsyncSession, org_id: uuid.UUID) -> list[Mentorship]:
    return list(
        (
            await db.execute(
                select(Mentorship).where(
                    Mentorship.startup_org_id == org_id,
                    Mentorship.status == MentorshipStatus.active,
                    Mentorship.deleted_at.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )


async def _exit_progress(
    db: AsyncSession, org_id: uuid.UUID, stage: StartupStage
) -> tuple[int, int]:
    total = (
        await db.execute(
            select(func.count(ReadinessCriterion.id)).where(
                ReadinessCriterion.is_active.is_(True),
                ReadinessCriterion.is_exit_criterion.is_(True),
                ReadinessCriterion.stage == stage,
            )
        )
    ).scalar_one()
    signed_off = (
        await db.execute(
            select(func.count(StartupReadiness.id))
            .join(
                ReadinessCriterion,
                ReadinessCriterion.id == StartupReadiness.criterion_id,
            )
            .where(
                StartupReadiness.org_id == org_id,
                StartupReadiness.status == ReadinessStatus.signed_off,
                ReadinessCriterion.is_active.is_(True),
                ReadinessCriterion.is_exit_criterion.is_(True),
                ReadinessCriterion.stage == stage,
            )
        )
    ).scalar_one()
    return total, signed_off


def _history_read(
    row: StartupStageHistory, names: dict[uuid.UUID, str]
) -> StageHistoryRead:
    return StageHistoryRead(
        id=row.id,
        from_stage=row.from_stage,
        to_stage=row.to_stage,
        changed_by=row.changed_by,
        changed_by_name=names.get(row.changed_by) if row.changed_by else None,
        approved_by=row.approved_by,
        approved_by_name=names.get(row.approved_by) if row.approved_by else None,
        verification_status=StageVerificationStatus(str(row.verification_status)),
        changed_at=row.changed_at,
        note=row.note,
    )


def _request_read(
    row: StageChangeRequest, names: dict[uuid.UUID, str]
) -> StageChangeRequestRead:
    return StageChangeRequestRead(
        id=row.id,
        org_id=row.org_id,
        from_stage=StartupStage(str(row.from_stage)),
        to_stage=StartupStage(str(row.to_stage)),
        requested_by=row.requested_by,
        requested_by_name=names.get(row.requested_by) if row.requested_by else None,
        reason=row.reason,
        status=StageChangeRequestStatus(str(row.status)),
        reviewed_by=row.reviewed_by,
        reviewed_by_name=names.get(row.reviewed_by) if row.reviewed_by else None,
        reviewed_mentorship_id=row.reviewed_mentorship_id,
        review_note=row.review_note,
        reviewed_at=row.reviewed_at,
        created_at=row.created_at,
    )


async def _notify_investors_stage_changed(
    db: AsyncSession,
    org: Organization,
    ctx: dict[str, str],
) -> bool:
    investor_org_ids = list(
        (
            await db.execute(
                select(InvestorEngagementRequest.investor_org_id)
                .where(
                    InvestorEngagementRequest.startup_org_id == org.id,
                    InvestorEngagementRequest.status == RequestStatus.accepted,
                )
                .distinct()
            )
        )
        .scalars()
        .all()
    )
    queued = False
    for inv_org_id in investor_org_ids:
        try:
            await notify(
                db,
                "stage_changed",
                org_id=inv_org_id,
                org_roles=[OrgRole.owner, OrgRole.admin],
                role=UserRole.investor,
                context=ctx,
                action_url="/investor/startups",
                entity_type="stage",
                entity_id=str(org.id),
            )
            queued = True
        except Exception:
            logger.exception(
                "Failed to notify investor org=%s for stage change startup=%s",
                inv_org_id,
                org.id,
            )
    return queued


async def _notify_stage_updated(
    db: AsyncSession,
    org: Organization,
    from_stage: StartupStage,
    to_stage: StartupStage,
    actor_id: uuid.UUID,
    active_mentorships: list[Mentorship],
) -> bool:
    ctx = {
        "org_name": org.name,
        "from_stage": _stage_label(from_stage),
        "to_stage": _stage_label(to_stage),
    }
    queued = False
    try:
        await notify(
            db,
            "stage_changed",
            org_id=org.id,
            org_roles=[OrgRole.owner, OrgRole.admin],
            exclude_user_ids=[actor_id],
            role=UserRole.startup,
            context=ctx,
            action_url="/startup/stage",
            entity_type="stage",
            entity_id=str(org.id),
        )
        queued = True
    except Exception:
        logger.exception("Failed to notify startup team for stage change org=%s", org.id)

    for m in active_mentorships:
        if m.mentor_id == actor_id:
            continue
        try:
            await notify(
                db,
                "stage_changed",
                user_ids=[m.mentor_id],
                org_id=None,
                role=UserRole.mentor,
                context=ctx,
                action_url=f"/mentor/startups/{m.id}/readiness",
                entity_type="stage",
                entity_id=str(org.id),
            )
            queued = True
        except Exception:
            logger.exception(
                "Failed to notify mentor=%s for stage change mentorship=%s",
                m.mentor_id,
                m.id,
            )

    if await _notify_investors_stage_changed(db, org, ctx):
        queued = True
    return queued


def _validate_reason_if_needed(
    current: StartupStage,
    target: StartupStage,
    total_criteria: int,
    signed_off: int,
    reason: str | None,
) -> None:
    is_forward = _stage_index(target) > _stage_index(current)
    is_incomplete = total_criteria > 0 and signed_off < total_criteria
    if is_forward and is_incomplete:
        cleaned = (reason or "").strip()
        if len(cleaned) < _MIN_REASON_LEN:
            msg = f"Provide a reason (at least {_MIN_REASON_LEN} characters) when moving forward with incomplete exit criteria."
            raise validation_error(
                msg,
                details=[{"loc": ["body", "reason"], "msg": msg, "type": "value_error"}],
            )


async def change_stage(
    db: AsyncSession,
    user: User,
    org_id: uuid.UUID,
    payload: StageChange,
    background_tasks: BackgroundTasks | None = None,
) -> StageSummary:
    """Direct stage update (owner/admin only).

    Refused with 409 if the startup has an active mentor — use
    ``request_stage_change`` instead so mentor approval cannot be bypassed.
    """
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(
        db, org.id, user, roles=set(_STAGE_CHANGE_ROLES)
    )
    await _enforce_write_limit(user, "change")

    profile = await _profile_or_create(db, org.id)
    current = StartupStage(str(profile.stage))
    queued_notification = False

    if current != payload.stage:
        mentorships = await _active_mentorships(db, org.id)
        if mentorships:
            raise conflict(
                "Active mentor approval is required. Submit a stage change request.",
                code="STAGE_APPROVAL_REQUIRED",
            )
        total, signed_off = await _exit_progress(db, org.id, current)
        _validate_reason_if_needed(current, payload.stage, total, signed_off, payload.note)

        profile.stage = payload.stage
        profile.stage_verification = StageVerificationStatus.self_reported
        db.add(
            StartupStageHistory(
                org_id=org.id,
                from_stage=current,
                to_stage=payload.stage,
                changed_by=user.id,
                approved_by=None,
                verification_status=StageVerificationStatus.self_reported,
                changed_at=datetime.now(UTC),
                note=payload.note,
            )
        )
        queued_notification = await _notify_stage_updated(
            db, org, current, payload.stage, user.id, mentorships
        )

    await db.commit()
    if queued_notification and background_tasks is not None:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(profile)
    return await get_summary(db, org.id)


async def request_stage_change(
    db: AsyncSession,
    user: User,
    org_id: uuid.UUID,
    payload: StageChangeRequestCreate,
    background_tasks: BackgroundTasks | None = None,
) -> StageChangeRequestOutcome:
    """Owner/admin requests a stage move.

    - Same stage -> unchanged no-op.
    - Active mentor exists -> creates pending ``StageChangeRequest`` and notifies mentors.
    - No active mentor -> applies directly as ``self_reported``.
    """
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(
        db, org.id, user, roles=set(_STAGE_CHANGE_ROLES)
    )
    await _enforce_write_limit(user, "change")

    profile = await _profile_or_create(db, org.id)
    current = StartupStage(str(profile.stage))
    if current == payload.stage:
        return StageChangeRequestOutcome(
            outcome="unchanged",
            summary=await get_summary(db, org.id),
            request=None,
        )

    total, signed_off = await _exit_progress(db, org.id, current)
    mentorships = await _active_mentorships(db, org.id)
    if not mentorships:
        _validate_reason_if_needed(current, payload.stage, total, signed_off, payload.reason)
        profile.stage = payload.stage
        profile.stage_verification = StageVerificationStatus.self_reported
        db.add(
            StartupStageHistory(
                org_id=org.id,
                from_stage=current,
                to_stage=payload.stage,
                changed_by=user.id,
                approved_by=None,
                verification_status=StageVerificationStatus.self_reported,
                changed_at=datetime.now(UTC),
                note=payload.reason,
            )
        )
        queued = await _notify_stage_updated(
            db, org, current, payload.stage, user.id, mentorships
        )
        await db.commit()
        if queued and background_tasks is not None:
            background_tasks.add_task(flush_email_outbox)
        await db.refresh(profile)
        return StageChangeRequestOutcome(
            outcome="updated_self_reported",
            summary=await get_summary(db, org.id),
            request=None,
        )

    is_forward = _stage_index(payload.stage) > _stage_index(current)
    if is_forward and total > 0 and signed_off < total:
        raise conflict(
            f"Complete all {total} exit criteria for {_stage_label(current)} before requesting mentor approval ({signed_off}/{total} approved).",
            code="EXIT_CRITERIA_INCOMPLETE",
        )

    existing_pending = (
        await db.execute(
            select(StageChangeRequest.id).where(
                StageChangeRequest.org_id == org.id,
                StageChangeRequest.status == StageChangeRequestStatus.pending,
            )
        )
    ).first()
    if existing_pending is not None:
        raise conflict(
            "A stage change request is already pending mentor approval.",
            code="STAGE_REQUEST_EXISTS",
        )

    req = StageChangeRequest(
        org_id=org.id,
        from_stage=current,
        to_stage=payload.stage,
        requested_by=user.id,
        reason=payload.reason,
        status=StageChangeRequestStatus.pending,
    )
    db.add(req)
    await db.flush()

    ctx = {
        "org_name": org.name,
        "from_stage": _stage_label(current),
        "to_stage": _stage_label(payload.stage),
    }
    queued = False
    for m in mentorships:
        if m.mentor_id == user.id:
            continue
        try:
            await notify(
                db,
                "stage_change_requested",
                user_ids=[m.mentor_id],
                org_id=None,
                role=UserRole.mentor,
                context=ctx,
                action_url=f"/mentor/startups/{m.id}/readiness",
                entity_type="stage_request",
                entity_id=str(req.id),
            )
            queued = True
        except Exception:
            logger.exception(
                "Failed to notify mentor=%s for stage request=%s", m.mentor_id, req.id
            )

    await db.commit()
    if queued and background_tasks is not None:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(req)
    names = await _user_names(db, {user.id})
    return StageChangeRequestOutcome(
        outcome="pending_mentor_approval",
        summary=await get_summary(db, org.id),
        request=_request_read(req, names),
    )


async def list_stage_requests(
    db: AsyncSession, user: User, org_id: uuid.UUID
) -> list[StageChangeRequestRead]:
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(db, org.id, user)
    rows = list(
        (
            await db.execute(
                select(StageChangeRequest)
                .where(StageChangeRequest.org_id == org.id)
                .order_by(StageChangeRequest.created_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )
    ids = {
        uid
        for r in rows
        for uid in (r.requested_by, r.reviewed_by)
        if uid is not None
    }
    names = await _user_names(db, ids)
    return [_request_read(r, names) for r in rows]


async def cancel_stage_request(
    db: AsyncSession,
    user: User,
    org_id: uuid.UUID,
    request_id: uuid.UUID,
    background_tasks: BackgroundTasks | None = None,
) -> StageChangeRequestRead:
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(
        db, org.id, user, roles=set(_STAGE_CHANGE_ROLES)
    )
    req = (
        await db.execute(
            select(StageChangeRequest).where(
                StageChangeRequest.id == request_id,
                StageChangeRequest.org_id == org.id,
            )
        )
    ).scalar_one_or_none()
    if req is None:
        raise not_found("Stage change request not found.")
    if req.status != StageChangeRequestStatus.pending:
        raise conflict("Only pending requests can be cancelled.", code="INVALID_STATE")

    req.status = StageChangeRequestStatus.cancelled
    req.reviewed_at = datetime.now(UTC)

    mentorships = await _active_mentorships(db, org.id)
    ctx = {
        "org_name": org.name,
        "from_stage": _stage_label(StartupStage(str(req.from_stage))),
        "to_stage": _stage_label(StartupStage(str(req.to_stage))),
    }
    queued = False
    for m in mentorships:
        try:
            await notify(
                db,
                "stage_change_cancelled",
                user_ids=[m.mentor_id],
                org_id=None,
                role=UserRole.mentor,
                context=ctx,
                action_url=f"/mentor/startups/{m.id}/readiness",
                entity_type="stage_request",
                entity_id=str(req.id),
            )
            queued = True
        except Exception:
            logger.exception("Failed to notify mentor=%s for cancel=%s", m.mentor_id, req.id)

    await db.commit()
    if queued and background_tasks is not None:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(req)
    ids = {uid for uid in (req.requested_by, req.reviewed_by) if uid is not None}
    return _request_read(req, await _user_names(db, ids))


async def _require_active_mentor_for_request(
    db: AsyncSession, mentorship_id: uuid.UUID, user: User
) -> Mentorship:
    m = (
        await db.execute(
            select(Mentorship).where(
                Mentorship.id == mentorship_id, Mentorship.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if m is None:
        raise not_found("Mentorship not found.")
    if m.mentor_id != user.id:
        raise forbidden("Only the mentor on this mentorship can review stage requests.")
    if m.status != MentorshipStatus.active:
        raise conflict("Stage review requires an active mentorship.", code="INVALID_STATE")
    return m


async def list_mentor_stage_requests(
    db: AsyncSession, user: User, mentorship_id: uuid.UUID
) -> list[StageChangeRequestRead]:
    m = await _require_active_mentor_for_request(db, mentorship_id, user)
    rows = list(
        (
            await db.execute(
                select(StageChangeRequest)
                .where(StageChangeRequest.org_id == m.startup_org_id)
                .order_by(StageChangeRequest.created_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )
    ids = {
        uid
        for r in rows
        for uid in (r.requested_by, r.reviewed_by)
        if uid is not None
    }
    names = await _user_names(db, ids)
    return [_request_read(r, names) for r in rows]


async def approve_stage_request(
    db: AsyncSession,
    user: User,
    mentorship_id: uuid.UUID,
    request_id: uuid.UUID,
    background_tasks: BackgroundTasks | None = None,
) -> StageChangeRequestRead:
    m = await _require_active_mentor_for_request(db, mentorship_id, user)
    req = (
        await db.execute(
            select(StageChangeRequest).where(
                StageChangeRequest.id == request_id,
                StageChangeRequest.org_id == m.startup_org_id,
            )
        )
    ).scalar_one_or_none()
    if req is None:
        raise not_found("Stage change request not found.")
    if req.status != StageChangeRequestStatus.pending:
        raise conflict("This stage change request is no longer pending.", code="INVALID_STATE")

    org = await organization_service.startup_org_or_404(db, m.startup_org_id)
    profile = await _profile_or_create(db, org.id)
    now = datetime.now(UTC)

    profile.stage = StartupStage(str(req.to_stage))
    profile.stage_verification = StageVerificationStatus.verified

    req.status = StageChangeRequestStatus.approved
    req.reviewed_by = user.id
    req.reviewed_mentorship_id = m.id
    req.reviewed_at = now

    db.add(
        StartupStageHistory(
            org_id=org.id,
            from_stage=StartupStage(str(req.from_stage)),
            to_stage=StartupStage(str(req.to_stage)),
            changed_by=req.requested_by,
            approved_by=user.id,
            verification_status=StageVerificationStatus.verified,
            changed_at=now,
            note=req.reason,
        )
    )

    ctx = {
        "org_name": org.name,
        "from_stage": _stage_label(StartupStage(str(req.from_stage))),
        "to_stage": _stage_label(StartupStage(str(req.to_stage))),
        "reviewer_name": user.display_name or "Your mentor",
    }
    queued = False
    try:
        await notify(
            db,
            "stage_change_approved",
            org_id=org.id,
            org_roles=[OrgRole.owner, OrgRole.admin],
            role=UserRole.startup,
            context=ctx,
            action_url="/startup/stage",
            entity_type="stage_request",
            entity_id=str(req.id),
        )
        queued = True
    except Exception:
        logger.exception("Failed to notify startup for stage approval req=%s", req.id)

    if await _notify_investors_stage_changed(db, org, ctx):
        queued = True

    await db.commit()
    if queued and background_tasks is not None:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(req)
    ids = {uid for uid in (req.requested_by, req.reviewed_by) if uid is not None}
    return _request_read(req, await _user_names(db, ids))


async def reject_stage_request(
    db: AsyncSession,
    user: User,
    mentorship_id: uuid.UUID,
    request_id: uuid.UUID,
    payload: StageChangeRequestReject,
    background_tasks: BackgroundTasks | None = None,
) -> StageChangeRequestRead:
    m = await _require_active_mentor_for_request(db, mentorship_id, user)
    req = (
        await db.execute(
            select(StageChangeRequest).where(
                StageChangeRequest.id == request_id,
                StageChangeRequest.org_id == m.startup_org_id,
            )
        )
    ).scalar_one_or_none()
    if req is None:
        raise not_found("Stage change request not found.")
    if req.status != StageChangeRequestStatus.pending:
        raise conflict("This stage change request is no longer pending.", code="INVALID_STATE")

    org = await organization_service.startup_org_or_404(db, m.startup_org_id)
    req.status = StageChangeRequestStatus.rejected
    req.reviewed_by = user.id
    req.reviewed_mentorship_id = m.id
    req.review_note = payload.reason
    req.reviewed_at = datetime.now(UTC)

    ctx = {
        "org_name": org.name,
        "from_stage": _stage_label(StartupStage(str(req.from_stage))),
        "to_stage": _stage_label(StartupStage(str(req.to_stage))),
        "reviewer_name": user.display_name or "Your mentor",
    }
    queued = False
    try:
        await notify(
            db,
            "stage_change_rejected",
            org_id=org.id,
            org_roles=[OrgRole.owner, OrgRole.admin],
            role=UserRole.startup,
            context=ctx,
            action_url="/startup/stage",
            entity_type="stage_request",
            entity_id=str(req.id),
        )
        queued = True
    except Exception:
        logger.exception("Failed to notify startup for stage reject req=%s", req.id)

    await db.commit()
    if queued and background_tasks is not None:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(req)
    ids = {uid for uid in (req.requested_by, req.reviewed_by) if uid is not None}
    return _request_read(req, await _user_names(db, ids))


async def get_summary(db: AsyncSession, org_id: uuid.UUID) -> StageSummary:
    """Current stage, when it started, and this stage's exit-criteria roll-up."""
    profile, stage = await _stage_of(db, org_id)

    since = (
        await db.execute(
            select(func.max(StartupStageHistory.changed_at)).where(
                StartupStageHistory.org_id == org_id,
                StartupStageHistory.to_stage == stage,
            )
        )
    ).scalar_one_or_none()
    if since is None:
        # No history at all: the startup has held this stage since the
        # profile existed. Never invent a date.
        has_any = (
            await db.execute(
                select(func.count(StartupStageHistory.id)).where(
                    StartupStageHistory.org_id == org_id
                )
            )
        ).scalar_one()
        since = profile.created_at if not has_any else None

    total, signed_off = await _exit_progress(db, org_id, stage)
    mentorships = await _active_mentorships(db, org_id)
    pending_id = (
        await db.execute(
            select(StageChangeRequest.id).where(
                StageChangeRequest.org_id == org_id,
                StageChangeRequest.status == StageChangeRequestStatus.pending,
            )
        )
    ).scalar_one_or_none()

    return StageSummary(
        org_id=org_id,
        stage=stage,
        stage_verification=StageVerificationStatus(str(profile.stage_verification)),
        in_stage_since=since,
        exit_criteria_total=total,
        exit_criteria_signed_off=signed_off,
        readiness_pct=profile.readiness_score,
        has_active_mentor=bool(mentorships),
        pending_request_id=pending_id,
    )


async def list_history(
    db: AsyncSession, user: User, org_id: uuid.UUID, *, limit: int, offset: int
) -> StageHistoryPage:
    """Newest first, stable tiebreak on id (offset pagination convention)."""
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(db, org.id, user)

    total = (
        await db.execute(
            select(func.count(StartupStageHistory.id)).where(
                StartupStageHistory.org_id == org.id
            )
        )
    ).scalar_one()
    rows = (
        (
            await db.execute(
                select(StartupStageHistory)
                .where(StartupStageHistory.org_id == org.id)
                .order_by(
                    StartupStageHistory.changed_at.desc(),
                    StartupStageHistory.id.desc(),
                )
                .limit(limit)
                .offset(offset)
            )
        )
        .scalars()
        .all()
    )
    actor_ids = {
        uid
        for row in rows
        for uid in (row.changed_by, row.approved_by)
        if uid is not None
    }
    names = await _user_names(db, actor_ids)
    return StageHistoryPage(
        items=[_history_read(row, names) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


async def _exit_criteria(
    db: AsyncSession, org_id: uuid.UUID, stage: StartupStage
) -> tuple[list[ReadinessCriterion], dict[uuid.UUID, StartupReadiness]]:
    criteria = list(
        (
            await db.execute(
                select(ReadinessCriterion)
                .where(
                    ReadinessCriterion.is_active.is_(True),
                    ReadinessCriterion.is_exit_criterion.is_(True),
                    ReadinessCriterion.stage == stage,
                )
                .order_by(
                    ReadinessCriterion.display_order, ReadinessCriterion.code
                )
            )
        )
        .scalars()
        .all()
    )
    existing = {
        row.criterion_id: row
        for row in (
            await db.execute(
                select(StartupReadiness).where(StartupReadiness.org_id == org_id)
            )
        )
        .scalars()
        .all()
    }
    return criteria, existing


async def get_stage_criteria(
    db: AsyncSession, user: User, org_id: uuid.UUID, stage: StartupStage
) -> StageCriteriaBoard:
    """The exit criteria of ONE stage with this org's state.

    State rows are created on demand (the 5f D5 pattern), so the caller
    always receives a complete checklist rather than a sparse map.
    """
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(db, org.id, user)
    profile, current = await _stage_of(db, org.id)

    criteria, existing = await _exit_criteria(db, org.id, stage)
    states: list[StartupReadiness] = []
    for criterion in criteria:
        state = existing.get(criterion.id)
        if state is None:
            state = await readiness_service.state_for(db, org.id, criterion)
        states.append(state)
    signer_names = await readiness_service._signer_names(db, states)
    file_names = await readiness_service._file_names(db, states)
    items: list[ReadinessRead] = [
        readiness_service.criterion_read(
            criterion,
            state,
            signer_names.get(state.signed_off_by) if state.signed_off_by else None,
            file_names.get(state.evidence_file_id) if state.evidence_file_id else None,
        )
        for criterion, state in zip(criteria, states, strict=True)
    ]
    await db.commit()

    return StageCriteriaBoard(
        org_id=org.id,
        stage=stage,
        is_current_stage=current == stage,
        items=items,
    )


def _tool_read(
    spec: dict[str, Any], row: StageToolProgress | None
) -> StageToolRead:
    return StageToolRead(
        tool_key=spec["tool_key"],
        name=spec["name"],
        description=spec["description"],
        is_optional=bool(spec["is_optional"]),
        status=ToolStatus(str(row.status)) if row is not None else ToolStatus.not_started,
        progress=row.progress if row is not None else 0,
        notes=row.notes if row is not None else None,
    )


async def get_tools(
    db: AsyncSession, user: User, org_id: uuid.UUID, stage: StartupStage
) -> StageToolBoard:
    """All tools for a stage, merged with this org's saved progress."""
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(db, org.id, user)

    rows = {
        row.tool_key: row
        for row in (
            await db.execute(
                select(StageToolProgress).where(
                    StageToolProgress.org_id == org.id,
                    StageToolProgress.stage == stage,
                )
            )
        )
        .scalars()
        .all()
    }
    specs = TOOL_SPEC[stage]
    items = [_tool_read(spec, rows.get(spec["tool_key"])) for spec in specs]
    return StageToolBoard(
        org_id=org.id,
        stage=stage,
        items=items,
        completed=sum(1 for item in items if item.status == ToolStatus.done),
        total=len(items),
    )


async def get_tool(
    db: AsyncSession, user: User, org_id: uuid.UUID, tool_key: str
) -> StageToolRead:
    """One tool. The stage comes from the vocabulary, never from the URL,
    so a key can never be addressed under the wrong stage."""
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(db, org.id, user)

    spec = _TOOL_BY_KEY.get(tool_key)
    if spec is None:
        raise not_found("Stage tool not found.")
    stage = _TOOL_STAGE[tool_key]
    row = (
        await db.execute(
            select(StageToolProgress).where(
                StageToolProgress.org_id == org.id,
                StageToolProgress.stage == stage,
                StageToolProgress.tool_key == tool_key,
            )
        )
    ).scalar_one_or_none()
    return _tool_read(spec, row)


def _reconcile(
    status: ToolStatus | None, progress: int | None
) -> tuple[ToolStatus | None, int | None]:
    """Keep status and progress from contradicting each other.

    ``done`` forces 100 and ``not_started`` forces 0. When only one of the
    two is sent, the other is derived so the stored pair is always
    consistent (the frontend never has to send both).
    """
    if status == ToolStatus.done:
        return ToolStatus.done, 100
    if status == ToolStatus.not_started:
        return ToolStatus.not_started, 0
    if status == ToolStatus.in_progress:
        return ToolStatus.in_progress, progress
    if progress is not None:
        # Progress without an explicit status: derive a sensible status.
        if progress == 0:
            return ToolStatus.not_started, 0
        if progress == 100:
            return ToolStatus.done, 100
        return ToolStatus.in_progress, progress
    return None, None


async def update_tool(
    db: AsyncSession,
    user: User,
    org_id: uuid.UUID,
    tool_key: str,
    payload: StageToolUpdate,
) -> StageToolRead:
    """Upsert one tool's progress (5j item 1).

    ``stage``/``tool_key``/``updated_by`` are server-controlled: the first
    two come from the vocabulary, the last from the token. A client can
    only ever move status, progress and notes.
    """
    org = await organization_service.startup_org_or_404(db, org_id)
    await organization_service.require_membership(
        db, org.id, user, roles=set(_WRITE_ROLES)
    )
    await _enforce_write_limit(user, "tool")

    spec = _TOOL_BY_KEY.get(tool_key)
    if spec is None:
        raise not_found("Stage tool not found.")
    stage = _TOOL_STAGE[tool_key]

    data = payload.model_dump(exclude_unset=True)
    status, progress = _reconcile(data.get("status"), data.get("progress"))

    await _profile_or_create(db, org.id)
    row = (
        await db.execute(
            select(StageToolProgress).where(
                StageToolProgress.org_id == org.id,
                StageToolProgress.stage == stage,
                StageToolProgress.tool_key == tool_key,
            )
        )
    ).scalar_one_or_none()

    if row is None:
        row = StageToolProgress(
            org_id=org.id,
            stage=stage,
            tool_key=tool_key,
            status=status or ToolStatus.not_started,
            progress=progress or 0,
            notes=data.get("notes"),
            updated_by=user.id,
        )
        db.add(row)
        try:
            await db.commit()
        except IntegrityError:
            # Concurrent first write: re-read the winner and apply to it.
            await db.rollback()
            row = (
                await db.execute(
                    select(StageToolProgress).where(
                        StageToolProgress.org_id == org.id,
                        StageToolProgress.stage == stage,
                        StageToolProgress.tool_key == tool_key,
                    )
                )
            ).scalar_one()
            return await _apply_and_commit(db, row, status, progress, data, user)
    else:
        return await _apply_and_commit(db, row, status, progress, data, user)

    await db.refresh(row)
    return _tool_read(spec, row)


async def _apply_and_commit(
    db: AsyncSession,
    row: StageToolProgress,
    status: ToolStatus | None,
    progress: int | None,
    data: dict[str, Any],
    user: User,
) -> StageToolRead:
    if status is not None:
        row.status = status
    if progress is not None:
        row.progress = progress
    if "notes" in data:
        row.notes = data["notes"]
    row.updated_by = user.id
    await db.commit()
    await db.refresh(row)
    spec = _TOOL_BY_KEY[row.tool_key]
    return _tool_read(spec, row)
