"""Step 9f service: engagement requests and meetings.

Authorization mirrors the 9e/9i/9j precedent:

- **Investor side** (``/investors/requests``, ``/investors/meetings``):
  the caller's active ``investor_firm`` org is resolved server-side
  (``_investor_org_or_404``). Reads: any active member. Writes:
  owner/admin/member (viewer 403). Rows are org-scoped — another
  firm's request or meeting is a **404**, never 403 (no existence
  oracle).
- **Startup side** (``/organizations/{org_id}/investor-requests``,
  ``/investor-meetings``): org membership required; the target
  startup must be an active startup org; rows are scoped to that org
  (a foreign-org row is a 404).

Request lifecycle: ``pending -> accepted | declined | withdrawn |
expired``; terminal states reject further transitions (409). Withdraw
is investor-side; accept/decline is startup-side (D2). Expiry is lazy
on read, same pattern as 9i offers: due ``pending`` requests are
expired via a single bulk UPDATE before the read is served.

Meetings: ``proposed -> confirmed | cancelled | completed``;
cancelled and completed are terminal. A startup PATCH that changes
the datetime or duration of a ``confirmed`` meeting re-proposes it
(status returns to ``proposed``) — D5.

``decline_reason`` on a request is **investor-private**: the
startup-side read schema omits it, and it is never returned through
the startup routes.

Every mutation writes an ``activity_events`` row in the SAME
transaction (the 5i/9e pattern).
"""

import logging
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import BackgroundTasks
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import conflict, forbidden, not_found, rate_limited, validation_error
from app.models.activity import ActivityEventType
from app.models.investor_deal import InvestorDeal
from app.models.investor_engagement import (
    InvestorEngagementRequest,
    InvestorMeeting,
    MeetingStatus,
    MeetingType,
    RequestKind,
    RequestStatus,
)
from app.models.organization import (
    MemberStatus,
    Organization,
    OrganizationMember,
    OrgRole,
    OrgType,
)
from app.models.user import User, UserRole
from app.schemas.investor_engagement import (
    EngagementRequestCreate,
    EngagementRequestRead,
    EngagementRequestStartupRead,
    EngagementRequestUpdate,
    MeetingCreate,
    MeetingRead,
    MeetingUpdate,
)
from app.services import activity_service, organization_service, rate_limiter
from app.services.notification_service import notify
from app.workers.notification_worker import flush_email_outbox

logger = logging.getLogger(__name__)

WRITE_ROLES = {OrgRole.owner, OrgRole.admin, OrgRole.member}

_REQUEST_TRANSITIONS: dict[RequestStatus, frozenset[RequestStatus]] = {
    RequestStatus.pending: frozenset(
        {
            RequestStatus.accepted,
            RequestStatus.declined,
            RequestStatus.withdrawn,
            RequestStatus.expired,
        }
    ),
    # accepted/declined/withdrawn/expired are terminal.
    RequestStatus.accepted: frozenset(),
    RequestStatus.declined: frozenset(),
    RequestStatus.withdrawn: frozenset(),
    RequestStatus.expired: frozenset(),
}

_MEETING_TRANSITIONS: dict[MeetingStatus, frozenset[MeetingStatus]] = {
    MeetingStatus.proposed: frozenset(
        {
            MeetingStatus.confirmed,
            MeetingStatus.cancelled,
            MeetingStatus.completed,
        }
    ),
    MeetingStatus.confirmed: frozenset(
        {MeetingStatus.cancelled, MeetingStatus.completed}
    ),
    MeetingStatus.cancelled: frozenset(),
    MeetingStatus.completed: frozenset(),
}


async def _enforce_engagement_write_limit(user: User) -> None:
    settings = get_settings()
    if not await rate_limiter.rate_limiter.check(
        f"engagement_write:user:{user.id}",
        settings.ENGAGEMENT_WRITE_LIMIT,
        settings.ENGAGEMENT_WRITE_WINDOW_SECONDS,
    ):
        raise rate_limited("Too many engagement changes. Please slow down.")


async def _enforce_request_daily_limit(user: User) -> None:
    settings = get_settings()
    if not await rate_limiter.rate_limiter.check(
        f"engagement_request_daily:user:{user.id}",
        settings.INVESTOR_REQUEST_DAILY_LIMIT,
        settings.INVESTOR_REQUEST_DAILY_WINDOW_SECONDS,
    ):
        raise rate_limited(
            "You have reached the daily limit for investor requests."
        )


async def _investor_org_or_404(db: AsyncSession, user: User) -> Organization:
    """The caller's active ``investor_firm`` organization, or 404."""
    result = await db.execute(
        select(Organization)
        .join(OrganizationMember, OrganizationMember.org_id == Organization.id)
        .where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.deleted_at.is_(None),
            OrganizationMember.status == MemberStatus.active,
            Organization.type == OrgType.investor_firm,
            Organization.status == "active",
            Organization.deleted_at.is_(None),
        )
        .order_by(OrganizationMember.joined_at)
    )
    org = result.scalars().first()
    if org is None:
        raise not_found(
            "No investor organization found for this account.",
            code="INVESTOR_ORG_NOT_FOUND",
        )
    return org


async def _require_member(
    db: AsyncSession, org: Organization, user: User, *, write: bool
) -> None:
    if write:
        await organization_service.require_membership(
            db, org.id, user, roles=WRITE_ROLES
        )
    else:
        await organization_service.require_membership(db, org.id, user)


async def _validate_deal_ref(
    db: AsyncSession, investor_org_id: uuid.UUID, deal_id: uuid.UUID | None
) -> None:
    """A deal_id, if given, must be a live deal of THIS firm."""
    if deal_id is None:
        return
    result = await db.execute(
        select(InvestorDeal.id).where(
            InvestorDeal.id == deal_id,
            InvestorDeal.investor_org_id == investor_org_id,
            InvestorDeal.deleted_at.is_(None),
        )
    )
    if result.first() is None:
        raise validation_error(
            "deal_id must be a live deal of this firm.",
            details=[
                {"loc": ["body", "deal_id"], "msg": "Invalid deal.", "type": "value_error"}
            ],
        )


async def _validate_request_ref(
    db: AsyncSession, investor_org_id: uuid.UUID, request_id: uuid.UUID | None
) -> None:
    """A request_id, if given, must be a live request of THIS firm."""
    if request_id is None:
        return
    result = await db.execute(
        select(InvestorEngagementRequest.id).where(
            InvestorEngagementRequest.id == request_id,
            InvestorEngagementRequest.investor_org_id == investor_org_id,
            InvestorEngagementRequest.deleted_at.is_(None),
        )
    )
    if result.first() is None:
        raise validation_error(
            "request_id must be a live engagement request of this firm.",
            details=[
                {"loc": ["body", "request_id"], "msg": "Invalid request.", "type": "value_error"}
            ],
        )


def _check_request_transition(
    current: RequestStatus, target: RequestStatus
) -> None:
    if target not in _REQUEST_TRANSITIONS.get(current, frozenset()):
        raise conflict(f"Cannot move a request from {current.value} to {target.value}.")


def _check_meeting_transition(
    current: MeetingStatus, target: MeetingStatus
) -> None:
    if target not in _MEETING_TRANSITIONS.get(current, frozenset()):
        raise conflict(f"Cannot move a meeting from {current.value} to {target.value}.")


async def _expire_due_requests(db: AsyncSession, investor_org_id: uuid.UUID) -> None:
    """Lazy expiry: due pending requests of this firm -> expired."""
    now = datetime.now(UTC)
    result = await db.execute(
        select(InvestorEngagementRequest).where(
            InvestorEngagementRequest.investor_org_id == investor_org_id,
            InvestorEngagementRequest.status == RequestStatus.pending,
            InvestorEngagementRequest.expires_on.is_not(None),
            InvestorEngagementRequest.expires_on <= now,
        )
    )
    due = result.scalars().all()
    for request in due:
        activity_service.record(
            db,
            event_type=ActivityEventType.engagement_request_expired,
            summary=f"Engagement request expired: {request.ask}",
            org_id=investor_org_id,
            actor_id=request.created_by,
            entity_type="engagement_request",
            entity_id=request.id,
        )
        request.status = RequestStatus.expired
    if due:
        await db.commit()


async def _org_name_map(
    db: AsyncSession, org_ids: set[uuid.UUID]
) -> dict[uuid.UUID, tuple[str, str]]:
    """Map org id -> (name, slug) for the given orgs (empty when none)."""
    if not org_ids:
        return {}
    result = await db.execute(
        select(Organization.id, Organization.name, Organization.slug).where(
            Organization.id.in_(org_ids)
        )
    )
    return {row.id: (row.name, row.slug) for row in result}


def _as_request_read(
    request: InvestorEngagementRequest,
    names: dict[uuid.UUID, tuple[str, str]],
) -> EngagementRequestRead:
    startup_name, startup_slug = names.get(request.startup_org_id, ("", ""))
    return EngagementRequestRead(
        id=request.id,
        investor_org_id=request.investor_org_id,
        startup_org_id=request.startup_org_id,
        startup_name=startup_name,
        startup_slug=startup_slug,
        deal_id=request.deal_id,
        kind=request.kind.value,
        ask=request.ask,
        message=request.message,
        status=request.status.value,
        response_note=request.response_note,
        decline_reason=request.decline_reason,
        expires_on=request.expires_on,
        owner_id=request.owner_id,
        created_by=request.created_by,
        created_at=request.created_at,
        updated_at=request.updated_at,
    )


def _as_startup_request_read(
    request: InvestorEngagementRequest,
    names: dict[uuid.UUID, tuple[str, str]],
) -> EngagementRequestStartupRead:
    """Startup-side view — ``decline_reason`` is investor-private."""
    investor_name, investor_slug = names.get(request.investor_org_id, ("", ""))
    return EngagementRequestStartupRead(
        id=request.id,
        investor_org_id=request.investor_org_id,
        startup_org_id=request.startup_org_id,
        investor_name=investor_name,
        investor_slug=investor_slug,
        deal_id=request.deal_id,
        kind=request.kind.value,
        ask=request.ask,
        message=request.message,
        status=request.status.value,
        response_note=request.response_note,
        expires_on=request.expires_on,
        created_at=request.created_at,
        updated_at=request.updated_at,
    )


_MEETING_JOIN_LEAD_MINUTES = 10


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def _validate_meeting_future(scheduled_at: datetime) -> None:
    if _aware(scheduled_at) < datetime.now(UTC) - timedelta(minutes=1):
        raise validation_error("scheduled_at must be in the future.")


async def _check_meeting_overlap(
    db: AsyncSession,
    *,
    investor_org_id: uuid.UUID,
    startup_org_id: uuid.UUID,
    scheduled_at: datetime,
    duration_minutes: int,
    exclude_meeting_id: uuid.UUID | None = None,
) -> None:
    start = _aware(scheduled_at)
    end = start + timedelta(minutes=duration_minutes)
    stmt = select(InvestorMeeting).where(
        InvestorMeeting.deleted_at.is_(None),
        InvestorMeeting.status.in_([MeetingStatus.proposed, MeetingStatus.confirmed]),
        or_(
            InvestorMeeting.investor_org_id == investor_org_id,
            InvestorMeeting.startup_org_id == startup_org_id,
        ),
    )
    if exclude_meeting_id is not None:
        stmt = stmt.where(InvestorMeeting.id != exclude_meeting_id)
    for existing in (await db.execute(stmt)).scalars().all():
        ex_start = _aware(existing.scheduled_at)
        ex_end = ex_start + timedelta(minutes=existing.duration_minutes)
        if start < ex_end and ex_start < end:
            raise conflict(
                "Another meeting overlaps with the selected time.",
                code="SLOT_TAKEN",
            )


def _as_meeting_read(
    meeting: InvestorMeeting,
    names: dict[uuid.UUID, tuple[str, str]],
    *,
    viewer_side: str,
) -> MeetingRead:
    startup_name, startup_slug = names.get(meeting.startup_org_id, ("", ""))
    investor_name, investor_slug = names.get(meeting.investor_org_id, ("", ""))
    now = datetime.now(UTC)
    start = _aware(meeting.scheduled_at)
    can_confirm = meeting.status == MeetingStatus.proposed and (
        meeting.proposed_by_side is None or meeting.proposed_by_side != viewer_side
    )
    can_join = meeting.status == MeetingStatus.confirmed and now >= start - timedelta(
        minutes=_MEETING_JOIN_LEAD_MINUTES
    )
    return MeetingRead(
        id=meeting.id,
        investor_org_id=meeting.investor_org_id,
        startup_org_id=meeting.startup_org_id,
        startup_name=startup_name,
        startup_slug=startup_slug,
        investor_name=investor_name,
        investor_slug=investor_slug,
        request_id=meeting.request_id,
        deal_id=meeting.deal_id,
        meeting_type=meeting.meeting_type.value,
        scheduled_at=meeting.scheduled_at,
        duration_minutes=meeting.duration_minutes,
        agenda=meeting.agenda,
        status=meeting.status.value,
        location=meeting.location,
        room_name=meeting.room_name,
        organizer_org_id=meeting.organizer_org_id,
        created_by=meeting.created_by,
        proposed_by_side=meeting.proposed_by_side,  # type: ignore[arg-type]
        can_confirm=can_confirm,
        can_join=can_join,
        created_at=meeting.created_at,
        updated_at=meeting.updated_at,
    )


async def _request_or_404(
    db: AsyncSession, investor_org_id: uuid.UUID, request_id: uuid.UUID
) -> InvestorEngagementRequest:
    result = await db.execute(
        select(InvestorEngagementRequest).where(
            InvestorEngagementRequest.id == request_id,
            InvestorEngagementRequest.investor_org_id == investor_org_id,
            InvestorEngagementRequest.deleted_at.is_(None),
        )
    )
    request = result.scalar_one_or_none()
    if request is None:
        raise not_found("Engagement request not found.")
    return request


async def _startup_request_or_404(
    db: AsyncSession, startup_org_id: uuid.UUID, request_id: uuid.UUID
) -> InvestorEngagementRequest:
    result = await db.execute(
        select(InvestorEngagementRequest).where(
            InvestorEngagementRequest.id == request_id,
            InvestorEngagementRequest.startup_org_id == startup_org_id,
            InvestorEngagementRequest.deleted_at.is_(None),
        )
    )
    request = result.scalar_one_or_none()
    if request is None:
        raise not_found("Engagement request not found.")
    return request


async def _meeting_or_404(
    db: AsyncSession, investor_org_id: uuid.UUID, meeting_id: uuid.UUID
) -> InvestorMeeting:
    result = await db.execute(
        select(InvestorMeeting).where(
            InvestorMeeting.id == meeting_id,
            InvestorMeeting.investor_org_id == investor_org_id,
            InvestorMeeting.deleted_at.is_(None),
        )
    )
    meeting = result.scalar_one_or_none()
    if meeting is None:
        raise not_found("Meeting not found.")
    return meeting


async def _startup_meeting_or_404(
    db: AsyncSession, startup_org_id: uuid.UUID, meeting_id: uuid.UUID
) -> InvestorMeeting:
    result = await db.execute(
        select(InvestorMeeting).where(
            InvestorMeeting.id == meeting_id,
            InvestorMeeting.startup_org_id == startup_org_id,
            InvestorMeeting.deleted_at.is_(None),
        )
    )
    meeting = result.scalar_one_or_none()
    if meeting is None:
        raise not_found("Meeting not found.")
    return meeting


# ---------------------------------------------------------------------------
# Investor-side: requests
# ---------------------------------------------------------------------------
async def list_requests(
    db: AsyncSession,
    user: User,
    *,
    status: RequestStatus | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[EngagementRequestRead], int]:
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=False)
    await _expire_due_requests(db, org.id)

    filters = [InvestorEngagementRequest.investor_org_id == org.id]
    if status is not None:
        filters.append(InvestorEngagementRequest.status == status)
    total = (
        await db.execute(
            select(func.count())
            .select_from(InvestorEngagementRequest)
            .where(*filters, InvestorEngagementRequest.deleted_at.is_(None))
        )
    ).scalar_one()
    result = await db.execute(
        select(InvestorEngagementRequest)
        .where(*filters, InvestorEngagementRequest.deleted_at.is_(None))
        .order_by(InvestorEngagementRequest.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = result.scalars().all()
    names = await _org_name_map(
        db, {r.startup_org_id for r in rows}
    )
    return [_as_request_read(r, names) for r in rows], total


async def get_request(
    db: AsyncSession, user: User, request_id: uuid.UUID
) -> EngagementRequestRead:
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=False)
    await _expire_due_requests(db, org.id)
    request = await _request_or_404(db, org.id, request_id)
    names = await _org_name_map(db, {request.startup_org_id})
    return _as_request_read(request, names)


async def create_request(
    db: AsyncSession,
    user: User,
    payload: EngagementRequestCreate,
    *,
    background_tasks: BackgroundTasks | None = None,
) -> EngagementRequestRead:
    await _enforce_request_daily_limit(user)
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=True)
    await _validate_deal_ref(db, org.id, payload.deal_id)
    startup = await organization_service.startup_org_or_404(db, payload.startup_org_id)
    if startup.id == org.id:
        raise validation_error("An investor firm cannot request itself.")
    request = await _live_request_for_kind(
        db, org.id, startup.id, RequestKind(payload.kind)
    )
    if request is not None:
        raise conflict(
            "An open request of this kind already exists for this startup."
        )

    now = datetime.now(UTC)
    request = InvestorEngagementRequest(
        investor_org_id=org.id,
        startup_org_id=startup.id,
        deal_id=payload.deal_id,
        kind=RequestKind(payload.kind),
        ask=payload.ask,
        message=payload.message,
        status=RequestStatus.pending,
        expires_on=now + timedelta(days=payload.expires_in_days),
        owner_id=user.id,
        created_by=user.id,
    )
    db.add(request)
    await db.flush()
    activity_service.record(
        db,
        event_type=ActivityEventType.engagement_request_created,
        summary=f"Engagement request sent: {request.ask}",
        org_id=org.id,
        actor_id=user.id,
        entity_type="engagement_request",
        entity_id=request.id,
        data={"kind": request.kind.value, "startup_org_id": str(startup.id)},
    )

    should_flush_email = False
    if request.kind == RequestKind.intro:
        should_flush_email = await _notify_engagement_event(
            db,
            event_key="investor_intro_requested",
            request_id=request.id,
            org_id=startup.id,
            exclude_user_ids=[user.id],
            role=UserRole.startup,
            context={
                "investor_org_name": org.name,
                "startup_name": startup.name,
            },
            action_url="/startup/investors/pipeline",
            dedupe_key=f"investor_intro_requested:{request.id}",
        )

    await db.commit()
    if background_tasks is not None and should_flush_email:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(request)
    names = {startup.id: (startup.name, startup.slug)}
    return _as_request_read(request, names)


async def _live_request_for_kind(
    db: AsyncSession,
    investor_org_id: uuid.UUID,
    startup_org_id: uuid.UUID,
    kind: RequestKind,
) -> InvestorEngagementRequest | None:
    result = await db.execute(
        select(InvestorEngagementRequest).where(
            InvestorEngagementRequest.investor_org_id == investor_org_id,
            InvestorEngagementRequest.startup_org_id == startup_org_id,
            InvestorEngagementRequest.kind == kind,
            InvestorEngagementRequest.deleted_at.is_(None),
            InvestorEngagementRequest.status.in_(
                [
                    RequestStatus.pending,
                    RequestStatus.accepted,
                ]
            ),
        )
    )
    return result.scalar_one_or_none()


async def update_request(
    db: AsyncSession,
    user: User,
    request_id: uuid.UUID,
    payload: EngagementRequestUpdate,
) -> EngagementRequestRead:
    await _enforce_engagement_write_limit(user)
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=True)
    await _expire_due_requests(db, org.id)
    request = await _request_or_404(db, org.id, request_id)
    if request.status in (
        RequestStatus.declined,
        RequestStatus.withdrawn,
        RequestStatus.expired,
    ):
        raise conflict("A closed request cannot be edited.")

    changed = False
    if payload.ask is not None and payload.ask != request.ask:
        request.ask = payload.ask
        changed = True
    if payload.message is not None and payload.message != request.message:
        request.message = payload.message
        changed = True
    if changed:
        activity_service.record(
            db,
            event_type=ActivityEventType.engagement_request_updated,
            summary=f"Engagement request updated: {request.ask}",
            org_id=org.id,
            actor_id=user.id,
            entity_type="engagement_request",
            entity_id=request.id,
        )
        await db.commit()
        await db.refresh(request)
    names = await _org_name_map(db, {request.startup_org_id})
    return _as_request_read(request, names)


async def withdraw_request(
    db: AsyncSession, user: User, request_id: uuid.UUID
) -> EngagementRequestRead:
    await _enforce_engagement_write_limit(user)
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=True)
    await _expire_due_requests(db, org.id)
    request = await _request_or_404(db, org.id, request_id)
    _check_request_transition(request.status, RequestStatus.withdrawn)
    request.status = RequestStatus.withdrawn
    activity_service.record(
        db,
        event_type=ActivityEventType.engagement_request_withdrawn,
        summary=f"Engagement request withdrawn: {request.ask}",
        org_id=org.id,
        actor_id=user.id,
        entity_type="engagement_request",
        entity_id=request.id,
    )
    await db.commit()
    await db.refresh(request)
    names = await _org_name_map(db, {request.startup_org_id})
    return _as_request_read(request, names)


# ---------------------------------------------------------------------------
# Startup-side: requests
# ---------------------------------------------------------------------------
async def list_startup_requests(
    db: AsyncSession,
    org: Organization,
    user: User,
    *,
    status: RequestStatus | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[EngagementRequestStartupRead], int]:
    await organization_service.require_membership(db, org.id, user)
    filters = [InvestorEngagementRequest.startup_org_id == org.id]
    if status is not None:
        filters.append(InvestorEngagementRequest.status == status)
    total = (
        await db.execute(
            select(func.count())
            .select_from(InvestorEngagementRequest)
            .where(*filters, InvestorEngagementRequest.deleted_at.is_(None))
        )
    ).scalar_one()
    result = await db.execute(
        select(InvestorEngagementRequest)
        .where(*filters, InvestorEngagementRequest.deleted_at.is_(None))
        .order_by(InvestorEngagementRequest.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = result.scalars().all()
    names = await _org_name_map(db, {r.investor_org_id for r in rows})
    return [_as_startup_request_read(r, names) for r in rows], total


async def get_startup_request(
    db: AsyncSession, org: Organization, user: User, request_id: uuid.UUID
) -> EngagementRequestStartupRead:
    await organization_service.require_membership(db, org.id, user)
    request = await _startup_request_or_404(db, org.id, request_id)
    names = await _org_name_map(db, {request.investor_org_id})
    return _as_startup_request_read(request, names)


async def _notify_engagement_event(
    db: AsyncSession,
    *,
    event_key: str,
    request_id: uuid.UUID,
    user_ids: list[uuid.UUID] | None = None,
    org_id: uuid.UUID | None = None,
    exclude_user_ids: list[uuid.UUID] | None = None,
    role: UserRole,
    context: dict[str, str],
    action_url: str,
    dedupe_key: str,
    entity_type: str = "engagement_request",
) -> bool:
    """Send an engagement notification inside a savepoint so failures never abort the action."""
    try:
        async with db.begin_nested():
            notifs = await notify(
                db,
                event_key,
                user_ids=user_ids,
                org_id=org_id,
                exclude_user_ids=exclude_user_ids,
                role=role,
                context=context,
                action_url=action_url,
                entity_type=entity_type,
                entity_id=str(request_id),
                dedupe_key=dedupe_key,
            )
            return bool(notifs)
    except Exception:
        logger.exception(
            "Failed to send %s notification for request=%s",
            event_key,
            request_id,
        )
        return False


async def respond_to_request(
    db: AsyncSession,
    org: Organization,
    user: User,
    request_id: uuid.UUID,
    *,
    decision: str,
    response_note: str | None = None,
    decline_reason: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> EngagementRequestStartupRead:
    await _enforce_engagement_write_limit(user)
    await organization_service.require_membership(
        db, org.id, user, roles=WRITE_ROLES
    )
    request = await _startup_request_or_404(db, org.id, request_id)
    if decision == "accept":
        target = RequestStatus.accepted
        _check_request_transition(request.status, target)
        request.status = target
        event_type = ActivityEventType.engagement_request_accepted
        action = "accepted"
    else:
        target = RequestStatus.declined
        _check_request_transition(request.status, target)
        request.status = target
        request.decline_reason = decline_reason
        event_type = ActivityEventType.engagement_request_declined
        action = "declined"
    if response_note is not None:
        request.response_note = response_note
    activity_service.record(
        db,
        event_type=event_type,
        summary=f"Engagement request {action}: {request.ask}",
        org_id=org.id,
        actor_id=user.id,
        entity_type="engagement_request",
        entity_id=request.id,
    )

    should_flush_email = False
    recipient_id = request.owner_id or request.created_by
    if request.kind == RequestKind.intro and recipient_id is not None:
        resp_event = (
            "investor_intro_accepted"
            if target == RequestStatus.accepted
            else "investor_intro_declined"
        )
        should_flush_email = await _notify_engagement_event(
            db,
            event_key=resp_event,
            request_id=request.id,
            user_ids=[recipient_id],
            exclude_user_ids=[user.id],
            role=UserRole.investor,
            context={"startup_name": org.name},
            action_url="/investor/requests",
            dedupe_key=f"{resp_event}:{request.id}",
        )

    await db.commit()
    if background_tasks is not None and should_flush_email:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(request)
    names = await _org_name_map(db, {request.investor_org_id})
    return _as_startup_request_read(request, names)


# ---------------------------------------------------------------------------
# Meetings
# ---------------------------------------------------------------------------
async def list_meetings(
    db: AsyncSession,
    user: User,
    *,
    status: MeetingStatus | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[MeetingRead], int]:
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=False)
    filters = [InvestorMeeting.investor_org_id == org.id]
    if status is not None:
        filters.append(InvestorMeeting.status == status)
    total = (
        await db.execute(
            select(func.count())
            .select_from(InvestorMeeting)
            .where(*filters, InvestorMeeting.deleted_at.is_(None))
        )
    ).scalar_one()
    result = await db.execute(
        select(InvestorMeeting)
        .where(*filters, InvestorMeeting.deleted_at.is_(None))
        .order_by(InvestorMeeting.scheduled_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = result.scalars().all()
    names = await _org_name_map(
        db, {m.startup_org_id for m in rows} | {m.investor_org_id for m in rows}
    )
    return [_as_meeting_read(m, names, viewer_side="investor") for m in rows], total


async def get_meeting(
    db: AsyncSession, user: User, meeting_id: uuid.UUID
) -> MeetingRead:
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=False)
    meeting = await _meeting_or_404(db, org.id, meeting_id)
    names = await _org_name_map(
        db, {meeting.startup_org_id, meeting.investor_org_id}
    )
    return _as_meeting_read(meeting, names, viewer_side="investor")


async def _notify_meeting_event(
    db: AsyncSession,
    *,
    event_key: str,
    meeting: InvestorMeeting,
    names: dict[uuid.UUID, tuple[str, str]],
    actor: User,
    actor_side: str,
    dedupe_key: str,
) -> bool:
    """Queue in-app + email notifications for the opposite side of an investor meeting."""
    target_org_id = (
        meeting.startup_org_id if actor_side == "investor" else meeting.investor_org_id
    )
    target_role = UserRole.startup if actor_side == "investor" else UserRole.investor
    actor_org_id = (
        meeting.investor_org_id if actor_side == "investor" else meeting.startup_org_id
    )
    actor_org_name = names.get(actor_org_id, ("", ""))[0] or actor_side.title()
    scheduled_label = _aware(meeting.scheduled_at).astimezone(UTC).strftime(
        "%d %b %Y, %H:%M UTC"
    )
    action_url = "/startup/meetings" if actor_side == "investor" else "/investor/meetings"
    return await _notify_engagement_event(
        db,
        event_key=event_key,
        request_id=meeting.id,
        org_id=target_org_id,
        exclude_user_ids=[actor.id],
        role=target_role,
        context={
            "actor_org_name": actor_org_name,
            "meeting_type": meeting.meeting_type.value.replace("_", " "),
            "scheduled_label": scheduled_label,
        },
        action_url=action_url,
        entity_type="meeting",
        dedupe_key=dedupe_key,
    )


async def create_meeting(
    db: AsyncSession,
    user: User,
    payload: MeetingCreate,
    *,
    background_tasks: BackgroundTasks | None = None,
) -> MeetingRead:
    await _enforce_engagement_write_limit(user)
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=True)
    await _validate_deal_ref(db, org.id, payload.deal_id)
    await _validate_request_ref(db, org.id, payload.request_id)
    startup = await organization_service.startup_org_or_404(db, payload.startup_org_id)
    if startup.id == org.id:
        raise validation_error("An investor firm cannot meet itself.")
    _validate_meeting_future(payload.scheduled_at)
    await _check_meeting_overlap(
        db,
        investor_org_id=org.id,
        startup_org_id=startup.id,
        scheduled_at=payload.scheduled_at,
        duration_minutes=payload.duration_minutes,
    )

    meeting = InvestorMeeting(
        investor_org_id=org.id,
        startup_org_id=startup.id,
        request_id=payload.request_id,
        deal_id=payload.deal_id,
        meeting_type=MeetingType(payload.meeting_type),
        scheduled_at=payload.scheduled_at,
        duration_minutes=payload.duration_minutes,
        agenda=payload.agenda,
        status=MeetingStatus.proposed,
        proposed_by_side="investor",
        location=payload.location,
        room_name=f"meeting-{uuid.uuid4().hex[:12]}",
        organizer_org_id=org.id,
        created_by=user.id,
    )
    db.add(meeting)
    await db.flush()
    activity_service.record(
        db,
        event_type=ActivityEventType.meeting_created,
        summary=f"Meeting proposed: {meeting.meeting_type.value}",
        org_id=org.id,
        actor_id=user.id,
        entity_type="meeting",
        entity_id=meeting.id,
        data={"scheduled_at": meeting.scheduled_at.isoformat(), "startup_org_id": str(startup.id)},
    )
    names = {
        startup.id: (startup.name, startup.slug),
        org.id: (org.name, org.slug),
    }
    should_flush_email = await _notify_meeting_event(
        db,
        event_key="investor_meeting_proposed",
        meeting=meeting,
        names=names,
        actor=user,
        actor_side="investor",
        dedupe_key=f"investor_meeting_proposed:{meeting.id}",
    )
    await db.commit()
    if background_tasks is not None and should_flush_email:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(meeting)
    return _as_meeting_read(meeting, names, viewer_side="investor")


async def update_meeting(
    db: AsyncSession,
    user: User,
    meeting_id: uuid.UUID,
    payload: MeetingUpdate,
    *,
    background_tasks: BackgroundTasks | None = None,
) -> MeetingRead:
    await _enforce_engagement_write_limit(user)
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=True)
    meeting = await _meeting_or_404(db, org.id, meeting_id)
    if meeting.status in (MeetingStatus.cancelled, MeetingStatus.completed):
        raise conflict("A cancelled or completed meeting cannot be edited.")

    changed = False
    if payload.meeting_type is not None:
        meeting.meeting_type = MeetingType(payload.meeting_type)
        changed = True
    if payload.scheduled_at is not None:
        _validate_meeting_future(payload.scheduled_at)
        meeting.scheduled_at = payload.scheduled_at
        changed = True
    if payload.duration_minutes is not None:
        meeting.duration_minutes = payload.duration_minutes
        changed = True
    if payload.scheduled_at is not None or payload.duration_minutes is not None:
        await _check_meeting_overlap(
            db,
            investor_org_id=meeting.investor_org_id,
            startup_org_id=meeting.startup_org_id,
            scheduled_at=meeting.scheduled_at,
            duration_minutes=meeting.duration_minutes,
            exclude_meeting_id=meeting.id,
        )
    if payload.agenda is not None:
        meeting.agenda = payload.agenda
        changed = True
    if payload.location is not None:
        meeting.location = payload.location
        changed = True
    if changed and meeting.status == MeetingStatus.confirmed:
        # D5: a confirmed meeting whose schedule changes is re-proposed.
        meeting.status = MeetingStatus.proposed
    if changed and (payload.scheduled_at is not None or payload.duration_minutes is not None):
        meeting.proposed_by_side = "investor"
    names = await _org_name_map(
        db, {meeting.startup_org_id, meeting.investor_org_id}
    )
    should_flush_email = False
    if changed:
        activity_service.record(
            db,
            event_type=ActivityEventType.meeting_updated,
            summary=f"Meeting updated: {meeting.meeting_type.value}",
            org_id=org.id,
            actor_id=user.id,
            entity_type="meeting",
            entity_id=meeting.id,
        )
        should_flush_email = await _notify_meeting_event(
            db,
            event_key="investor_meeting_rescheduled",
            meeting=meeting,
            names=names,
            actor=user,
            actor_side="investor",
            dedupe_key=(
                f"investor_meeting_rescheduled:{meeting.id}:investor:"
                f"{_aware(meeting.scheduled_at).isoformat()}"
            ),
        )
        await db.commit()
        if background_tasks is not None and should_flush_email:
            background_tasks.add_task(flush_email_outbox)
        await db.refresh(meeting)
    return _as_meeting_read(meeting, names, viewer_side="investor")


async def transition_meeting(
    db: AsyncSession,
    user: User,
    meeting_id: uuid.UUID,
    target: MeetingStatus,
    *,
    background_tasks: BackgroundTasks | None = None,
) -> MeetingRead:
    await _enforce_engagement_write_limit(user)
    org = await _investor_org_or_404(db, user)
    await _require_member(db, org, user, write=True)
    meeting = await _meeting_or_404(db, org.id, meeting_id)
    _check_meeting_transition(meeting.status, target)
    if (
        target == MeetingStatus.confirmed
        and meeting.proposed_by_side is not None
        and meeting.proposed_by_side == "investor"
    ):
        raise forbidden("Only the other party can confirm this meeting.")
    meeting.status = target
    activity_service.record(
        db,
        event_type=ActivityEventType.meeting_status_changed,
        summary=f"Meeting status changed to {target.value}",
        org_id=org.id,
        actor_id=user.id,
        entity_type="meeting",
        entity_id=meeting.id,
    )
    names = await _org_name_map(
        db, {meeting.startup_org_id, meeting.investor_org_id}
    )
    should_flush_email = await _notify_meeting_event(
        db,
        event_key=f"investor_meeting_{target.value}",
        meeting=meeting,
        names=names,
        actor=user,
        actor_side="investor",
        dedupe_key=f"investor_meeting_{target.value}:{meeting.id}:investor",
    )
    await db.commit()
    if background_tasks is not None and should_flush_email:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(meeting)
    return _as_meeting_read(meeting, names, viewer_side="investor")


async def list_startup_meetings(
    db: AsyncSession,
    org: Organization,
    user: User,
    *,
    status: MeetingStatus | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[MeetingRead], int]:
    await organization_service.require_membership(db, org.id, user)
    filters = [InvestorMeeting.startup_org_id == org.id]
    if status is not None:
        filters.append(InvestorMeeting.status == status)
    total = (
        await db.execute(
            select(func.count())
            .select_from(InvestorMeeting)
            .where(*filters, InvestorMeeting.deleted_at.is_(None))
        )
    ).scalar_one()
    result = await db.execute(
        select(InvestorMeeting)
        .where(*filters, InvestorMeeting.deleted_at.is_(None))
        .order_by(InvestorMeeting.scheduled_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = result.scalars().all()
    names = await _org_name_map(
        db, {m.startup_org_id for m in rows} | {m.investor_org_id for m in rows}
    )
    return [_as_meeting_read(m, names, viewer_side="startup") for m in rows], total


async def get_startup_meeting(
    db: AsyncSession, org: Organization, user: User, meeting_id: uuid.UUID
) -> MeetingRead:
    await organization_service.require_membership(db, org.id, user)
    meeting = await _startup_meeting_or_404(db, org.id, meeting_id)
    names = await _org_name_map(
        db, {meeting.startup_org_id, meeting.investor_org_id}
    )
    return _as_meeting_read(meeting, names, viewer_side="startup")


async def update_startup_meeting(
    db: AsyncSession,
    org: Organization,
    user: User,
    meeting_id: uuid.UUID,
    payload: MeetingUpdate,
    *,
    background_tasks: BackgroundTasks | None = None,
) -> MeetingRead:
    await _enforce_engagement_write_limit(user)
    await organization_service.require_membership(
        db, org.id, user, roles=WRITE_ROLES
    )
    meeting = await _startup_meeting_or_404(db, org.id, meeting_id)
    if meeting.status in (MeetingStatus.cancelled, MeetingStatus.completed):
        raise conflict("A cancelled or completed meeting cannot be edited.")

    changed = False
    if payload.meeting_type is not None:
        meeting.meeting_type = MeetingType(payload.meeting_type)
        changed = True
    if payload.scheduled_at is not None:
        _validate_meeting_future(payload.scheduled_at)
        meeting.scheduled_at = payload.scheduled_at
        changed = True
    if payload.duration_minutes is not None:
        meeting.duration_minutes = payload.duration_minutes
        changed = True
    if payload.scheduled_at is not None or payload.duration_minutes is not None:
        await _check_meeting_overlap(
            db,
            investor_org_id=meeting.investor_org_id,
            startup_org_id=meeting.startup_org_id,
            scheduled_at=meeting.scheduled_at,
            duration_minutes=meeting.duration_minutes,
            exclude_meeting_id=meeting.id,
        )
    if payload.agenda is not None:
        meeting.agenda = payload.agenda
        changed = True
    if payload.location is not None:
        meeting.location = payload.location
        changed = True
    if changed and meeting.status == MeetingStatus.confirmed:
        # D5: a startup re-proposal returns the meeting to proposed.
        meeting.status = MeetingStatus.proposed
    if changed and (payload.scheduled_at is not None or payload.duration_minutes is not None):
        meeting.proposed_by_side = "startup"
    names = await _org_name_map(
        db, {meeting.startup_org_id, meeting.investor_org_id}
    )
    if changed:
        activity_service.record(
            db,
            event_type=ActivityEventType.meeting_updated,
            summary=f"Meeting updated by startup: {meeting.meeting_type.value}",
            org_id=org.id,
            actor_id=user.id,
            entity_type="meeting",
            entity_id=meeting.id,
        )
        should_flush_email = await _notify_meeting_event(
            db,
            event_key="investor_meeting_rescheduled",
            meeting=meeting,
            names=names,
            actor=user,
            actor_side="startup",
            dedupe_key=(
                f"investor_meeting_rescheduled:{meeting.id}:startup:"
                f"{_aware(meeting.scheduled_at).isoformat()}"
            ),
        )
        await db.commit()
        if background_tasks is not None and should_flush_email:
            background_tasks.add_task(flush_email_outbox)
        await db.refresh(meeting)
    return _as_meeting_read(meeting, names, viewer_side="startup")


async def transition_startup_meeting(
    db: AsyncSession,
    org: Organization,
    user: User,
    meeting_id: uuid.UUID,
    target: MeetingStatus,
    *,
    background_tasks: BackgroundTasks | None = None,
) -> MeetingRead:
    await _enforce_engagement_write_limit(user)
    await organization_service.require_membership(
        db, org.id, user, roles=WRITE_ROLES
    )
    meeting = await _startup_meeting_or_404(db, org.id, meeting_id)
    _check_meeting_transition(meeting.status, target)
    if (
        target == MeetingStatus.confirmed
        and meeting.proposed_by_side is not None
        and meeting.proposed_by_side == "startup"
    ):
        raise forbidden("Only the other party can confirm this meeting.")
    meeting.status = target
    activity_service.record(
        db,
        event_type=ActivityEventType.meeting_status_changed,
        summary=f"Meeting status changed to {target.value} (startup)",
        org_id=org.id,
        actor_id=user.id,
        entity_type="meeting",
        entity_id=meeting.id,
    )
    names = await _org_name_map(
        db, {meeting.startup_org_id, meeting.investor_org_id}
    )
    should_flush_email = await _notify_meeting_event(
        db,
        event_key=f"investor_meeting_{target.value}",
        meeting=meeting,
        names=names,
        actor=user,
        actor_side="startup",
        dedupe_key=f"investor_meeting_{target.value}:{meeting.id}:startup",
    )
    await db.commit()
    if background_tasks is not None and should_flush_email:
        background_tasks.add_task(flush_email_outbox)
    await db.refresh(meeting)
    return _as_meeting_read(meeting, names, viewer_side="startup")


__all__ = [
    "create_meeting",
    "create_request",
    "get_meeting",
    "get_request",
    "get_startup_meeting",
    "get_startup_request",
    "list_meetings",
    "list_requests",
    "list_startup_meetings",
    "list_startup_requests",
    "respond_to_request",
    "transition_meeting",
    "transition_startup_meeting",
    "update_meeting",
    "update_request",
    "update_startup_meeting",
    "withdraw_request",
]
