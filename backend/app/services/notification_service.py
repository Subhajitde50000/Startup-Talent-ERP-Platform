"""Central notification service: outbox dispatch, in-app inbox, preferences, and admin ops."""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import time
import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import conflict, invalid_token, not_found, validation_error
from app.models.notification import BackgroundJob, Notification, NotificationDelivery
from app.models.organization import MemberStatus, OrganizationMember, OrgRole
from app.models.profile import NotificationChannel, NotificationPreference
from app.models.user import AccountStatus, User, UserRole
from app.schemas.notification import (
    BackgroundJobPage,
    BackgroundJobRead,
    EffectivePreferencesRead,
    NotificationCategoryInfo,
    NotificationDeliveryPage,
    NotificationDeliveryRead,
    NotificationPage,
    NotificationRead,
    PreferenceUpdateItem,
    UnreadCountRead,
    UnsubscribeResponse,
)
from app.services.notification_catalog import (
    CATEGORIES,
    EVENT_CATALOG,
    MANDATORY_CATEGORIES,
    render_event_template,
    resolve_category,
)


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def _validate_action_url(action_url: str | None) -> str | None:
    if action_url is None:
        return None
    cleaned = action_url.strip()
    if not cleaned:
        return None
    if not cleaned.startswith("/") or cleaned.startswith("//"):
        raise validation_error("action_url must be an internal relative path starting with '/'.")
    if any(ch in cleaned for ch in ("\r", "\n", "\x00")):
        raise validation_error("action_url contains invalid control characters.")
    parsed = urlsplit(cleaned)
    if parsed.scheme or parsed.netloc:
        raise validation_error("action_url must not contain a scheme or host.")
    return cleaned


def _to_notification_read(row: Notification) -> NotificationRead:
    return NotificationRead(
        id=row.id,
        user_id=row.user_id,
        role=row.role,
        event_key=row.event_key,
        category=row.category,
        title=row.title,
        detail=row.detail,
        icon=row.icon,
        action_url=row.action_url,
        action_label=row.action_label,
        is_urgent=row.is_urgent,
        is_read=row.is_read,
        read_at=row.read_at,
        expires_at=row.expires_at,
        org_id=row.org_id,
        entity_type=row.entity_type,
        entity_id=row.entity_id,
        metadata=row.metadata_json or {},
        archived_at=row.archived_at,
        created_at=row.created_at,
    )


async def _resolve_recipients(
    db: AsyncSession,
    *,
    user_ids: list[uuid.UUID] | tuple[uuid.UUID, ...] | set[uuid.UUID] | None,
    org_id: uuid.UUID | None,
    org_roles: list[OrgRole | str] | tuple[OrgRole | str, ...] | set[OrgRole | str] | None,
    exclude_user_ids: list[uuid.UUID] | tuple[uuid.UUID, ...] | set[uuid.UUID] | None = None,
) -> list[User]:
    if not user_ids and org_id is None:
        return []

    stmt = select(User).where(
        User.status == AccountStatus.active,
        User.deleted_at.is_(None),
    )
    if user_ids:
        stmt = stmt.where(User.id.in_(list(user_ids)))
    if exclude_user_ids:
        stmt = stmt.where(User.id.notin_(list(exclude_user_ids)))
    if org_id is not None:
        stmt = stmt.join(OrganizationMember, OrganizationMember.user_id == User.id).where(
            OrganizationMember.org_id == org_id,
            OrganizationMember.status == MemberStatus.active,
            OrganizationMember.deleted_at.is_(None),
        )
        if org_roles:
            normalized_roles = [
                r if isinstance(r, OrgRole) else OrgRole(str(r)) for r in org_roles
            ]
            stmt = stmt.where(OrganizationMember.role.in_(normalized_roles))

    rows = list((await db.execute(stmt)).scalars().all())
    seen: set[uuid.UUID] = set()
    unique: list[User] = []
    for u in rows:
        if u.id not in seen:
            seen.add(u.id)
            unique.append(u)
    return unique


async def _load_user_channel_preferences(
    db: AsyncSession,
    user_ids: list[uuid.UUID],
    category: str,
) -> dict[tuple[uuid.UUID, NotificationChannel], bool]:
    if not user_ids:
        return {}
    rows = (
        await db.execute(
            select(NotificationPreference).where(
                NotificationPreference.user_id.in_(user_ids),
                NotificationPreference.channel.in_(
                    [NotificationChannel.in_app, NotificationChannel.email]
                ),
            )
        )
    ).scalars().all()

    # Prefer unified category rows; fall back to legacy mapped rows if unified is absent.
    prefs: dict[tuple[uuid.UUID, NotificationChannel], bool] = {}
    legacy_prefs: dict[tuple[uuid.UUID, NotificationChannel], bool] = {}
    for row in rows:
        if row.category == category:
            prefs[(row.user_id, row.channel)] = row.is_enabled
        elif resolve_category(row.category) == category:
            legacy_prefs[(row.user_id, row.channel)] = row.is_enabled

    for key, val in legacy_prefs.items():
        prefs.setdefault(key, val)
    return prefs


async def notify(
    db: AsyncSession,
    event_key: str,
    *,
    user_ids: list[uuid.UUID] | tuple[uuid.UUID, ...] | set[uuid.UUID] | None = None,
    org_id: uuid.UUID | None = None,
    org_roles: list[OrgRole | str] | tuple[OrgRole | str, ...] | set[OrgRole | str] | None = None,
    exclude_user_ids: list[uuid.UUID] | tuple[uuid.UUID, ...] | set[uuid.UUID] | None = None,
    role: UserRole | str | None = None,
    context: dict[str, Any] | None = None,
    action_url: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    dedupe_key: str | None = None,
    metadata: dict[str, Any] | None = None,
    expires_at: datetime | None = None,
) -> list[Notification]:
    """Create in-app notifications and queue email outbox jobs in the caller's transaction."""
    if event_key not in EVENT_CATALOG:
        raise validation_error(f"Unknown notification event: {event_key}")

    event = EVENT_CATALOG[event_key]
    safe_action_url = _validate_action_url(action_url)
    resolved_role: UserRole | None = None
    if role is not None:
        resolved_role = role if isinstance(role, UserRole) else UserRole(str(role))
    else:
        resolved_role = event.default_role

    recipients = await _resolve_recipients(
        db,
        user_ids=user_ids,
        org_id=org_id,
        org_roles=org_roles,
        exclude_user_ids=exclude_user_ids,
    )
    if not recipients:
        return []

    cat_meta = CATEGORIES[event.category]
    prefs = (
        {}
        if event.is_mandatory
        else await _load_user_channel_preferences(db, [u.id for u in recipients], event.category)
    )

    title = render_event_template(event.title_template, context)[:255]
    detail = render_event_template(event.detail_template, context)
    created: list[Notification] = []
    multi_recipient = len(recipients) > 1

    for user in recipients:
        effective_dedupe = (
            f"{dedupe_key}:{user.id}" if (dedupe_key and multi_recipient) else dedupe_key
        )
        if effective_dedupe:
            existing = (
                await db.execute(
                    select(Notification.id)
                    .where(
                        Notification.dedupe_key == effective_dedupe,
                        Notification.deleted_at.is_(None),
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if existing is not None:
                continue

        if event.is_mandatory:
            in_app_enabled = True
            email_enabled = user.email_verified_at is not None and bool(user.primary_email)
        else:
            in_app_enabled = prefs.get(
                (user.id, NotificationChannel.in_app), cat_meta.default_in_app
            )
            email_pref = prefs.get(
                (user.id, NotificationChannel.email), cat_meta.default_email
            )
            email_enabled = (
                email_pref and user.email_verified_at is not None and bool(user.primary_email)
            )

        if not in_app_enabled and not email_enabled:
            continue

        notif: Notification | None = None
        if in_app_enabled:
            notif = Notification(
                user_id=user.id,
                role=resolved_role,
                event_key=event_key,
                category=event.category,
                title=title,
                detail=detail,
                icon=event.icon,
                action_url=safe_action_url,
                action_label=event.action_label,
                is_urgent=event.is_urgent,
                expires_at=expires_at,
                org_id=org_id,
                entity_type=entity_type,
                entity_id=entity_id,
                dedupe_key=effective_dedupe,
                metadata_json=dict(metadata) if metadata else {},
            )
            db.add(notif)
            await db.flush()
            created.append(notif)

        if email_enabled:
            delivery = NotificationDelivery(
                notification_id=notif.id if notif is not None else None,
                channel=NotificationChannel.email,
                recipient_email=user.primary_email,
                status="queued",
                attempts=0,
            )
            db.add(delivery)
            await db.flush()

            job = BackgroundJob(
                job_type="send_notification_email",
                payload={
                    "delivery_id": delivery.id,
                    "notification_id": str(notif.id) if notif is not None else None,
                    "user_id": str(user.id),
                    "event_key": event_key,
                    "role": resolved_role.value if resolved_role is not None else None,
                    "action_url": safe_action_url,
                    "context": dict(context) if context else {},
                },
                status="queued",
                attempts=0,
            )
            db.add(job)

    await db.flush()
    return created


# ---------------------------------------------------------------------------
# 12a: In-app inbox operations
# ---------------------------------------------------------------------------


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def list_notifications(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    role: UserRole | None = None,
    category: str | None = None,
    unread_only: bool = False,
    urgent_only: bool = False,
    q: str | None = None,
    limit: int = 20,
    cursor: str | None = None,
) -> NotificationPage:
    after: tuple[datetime, uuid.UUID] | None = None
    if cursor is not None:
        try:
            raw = base64.urlsafe_b64decode(cursor.encode()).decode()
            created_raw, id_raw = raw.split("|", 1)
            after = (datetime.fromisoformat(created_raw), uuid.UUID(id_raw))
        except (ValueError, binascii.Error):
            raise validation_error("Invalid cursor.") from None

    base_filters = [
        Notification.user_id == user_id,
        Notification.deleted_at.is_(None),
        Notification.archived_at.is_(None),
    ]
    if role is not None:
        base_filters.append(Notification.role == role)
    if category is not None:
        base_filters.append(Notification.category == resolve_category(category))

    query = select(Notification).where(*base_filters)
    if unread_only:
        query = query.where(Notification.is_read.is_(False))
    if urgent_only:
        query = query.where(Notification.is_urgent.is_(True))
    if q:
        pattern = f"%{_escape_like(q.strip())}%"
        query = query.where(
            Notification.title.ilike(pattern, escape="\\")
            | Notification.detail.ilike(pattern, escape="\\")
        )
    if after is not None:
        after_created, after_id = after
        query = query.where(
            (Notification.created_at < after_created)
            | ((Notification.created_at == after_created) & (Notification.id < after_id))
        )

    query = query.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit + 1)
    rows = list((await db.execute(query)).scalars().all())
    has_more = len(rows) > limit
    page = rows[:limit]

    unread_count = int(
        (
            await db.execute(
                select(func.count())
                .select_from(Notification)
                .where(
                    Notification.user_id == user_id,
                    Notification.deleted_at.is_(None),
                    Notification.archived_at.is_(None),
                    Notification.is_read.is_(False),
                )
            )
        ).scalar_one()
        or 0
    )

    next_cursor = None
    if has_more and page:
        raw = f"{_aware(page[-1].created_at).isoformat()}|{page[-1].id}"
        next_cursor = base64.urlsafe_b64encode(raw.encode()).decode()

    return NotificationPage(
        items=[_to_notification_read(r) for r in page],
        unread_count=unread_count,
        next_cursor=next_cursor,
        has_more=has_more,
    )


async def get_unread_counts(db: AsyncSession, user_id: uuid.UUID) -> UnreadCountRead:
    rows = (
        await db.execute(
            select(Notification.role, Notification.is_urgent)
            .where(
                Notification.user_id == user_id,
                Notification.deleted_at.is_(None),
                Notification.archived_at.is_(None),
                Notification.is_read.is_(False),
            )
        )
    ).all()

    total = len(rows)
    urgent = sum(1 for _, is_urgent in rows if is_urgent)
    by_role: dict[str, int] = {}
    for role_val, _ in rows:
        if role_val is not None:
            key = role_val.value if isinstance(role_val, UserRole) else str(role_val)
            by_role[key] = by_role.get(key, 0) + 1

    return UnreadCountRead(total=total, urgent=urgent, by_role=by_role)


async def mark_read(
    db: AsyncSession,
    user_id: uuid.UUID,
    notification_id: uuid.UUID,
) -> NotificationRead:
    row = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == user_id,
                Notification.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise not_found("Notification not found.")
    if not row.is_read:
        row.is_read = True
        row.read_at = _now()
        await db.commit()
        await db.refresh(row)
    return _to_notification_read(row)


async def mark_all_read(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    role: UserRole | None = None,
    category: str | None = None,
) -> int:
    filters = [
        Notification.user_id == user_id,
        Notification.deleted_at.is_(None),
        Notification.archived_at.is_(None),
        Notification.is_read.is_(False),
    ]
    if role is not None:
        filters.append(Notification.role == role)
    if category is not None:
        filters.append(Notification.category == resolve_category(category))

    res = await db.execute(
        update(Notification).where(*filters).values(is_read=True, read_at=_now())
    )
    await db.commit()
    return int(res.rowcount or 0)


async def delete_notification(
    db: AsyncSession,
    user_id: uuid.UUID,
    notification_id: uuid.UUID,
) -> None:
    row = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == user_id,
                Notification.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise not_found("Notification not found.")
    row.deleted_at = _now()
    await db.commit()


async def clear_notifications(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    role: UserRole | None = None,
) -> int:
    filters = [
        Notification.user_id == user_id,
        Notification.deleted_at.is_(None),
    ]
    if role is not None:
        filters.append(Notification.role == role)
    res = await db.execute(update(Notification).where(*filters).values(deleted_at=_now()))
    await db.commit()
    return int(res.rowcount or 0)


# ---------------------------------------------------------------------------
# 12c: Preferences & signed one-click unsubscribe
# ---------------------------------------------------------------------------


def _unsubscribe_secret() -> bytes:
    settings = get_settings()
    secret = getattr(settings, "SECRET_KEY", None) or settings.JWT_SECRET
    return str(secret).encode("utf-8")


async def _upsert_preference(
    db: AsyncSession,
    user_id: uuid.UUID,
    category: str,
    channel: NotificationChannel,
    is_enabled: bool,
) -> None:
    existing = (
        await db.execute(
            select(NotificationPreference).where(
                NotificationPreference.user_id == user_id,
                NotificationPreference.category == category,
                NotificationPreference.channel == channel,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(
            NotificationPreference(
                user_id=user_id,
                category=category,
                channel=channel,
                is_enabled=is_enabled,
            )
        )
    else:
        existing.is_enabled = is_enabled


async def get_effective_preferences(
    db: AsyncSession,
    user_id: uuid.UUID,
) -> EffectivePreferencesRead:
    rows = (
        await db.execute(
            select(NotificationPreference).where(NotificationPreference.user_id == user_id)
        )
    ).scalars().all()

    unified: dict[tuple[str, NotificationChannel], bool] = {}
    legacy: dict[tuple[str, NotificationChannel], bool] = {}
    for row in rows:
        if row.category in CATEGORIES:
            unified[(row.category, row.channel)] = row.is_enabled
        else:
            mapped = resolve_category(row.category)
            if mapped in CATEGORIES:
                legacy[(mapped, row.channel)] = row.is_enabled

    for key, val in legacy.items():
        unified.setdefault(key, val)

    categories: list[NotificationCategoryInfo] = []
    for cat_key, meta in CATEGORIES.items():
        if meta.is_mandatory:
            in_app = True
            email = True
            push = False
        else:
            in_app = unified.get((cat_key, NotificationChannel.in_app), meta.default_in_app)
            email = unified.get((cat_key, NotificationChannel.email), meta.default_email)
            push = False
        categories.append(
            NotificationCategoryInfo(
                category=cat_key,
                label=meta.label,
                description=meta.description,
                is_mandatory=meta.is_mandatory,
                in_app=in_app,
                email=email,
                push=push,
            )
        )

    return EffectivePreferencesRead(categories=categories)


async def update_preferences(
    db: AsyncSession,
    user_id: uuid.UUID,
    items: list[PreferenceUpdateItem],
) -> EffectivePreferencesRead:
    for item in items:
        resolved_cat = resolve_category(item.category)
        if resolved_cat not in CATEGORIES:
            raise validation_error(f"Unknown notification category: {item.category}")
        if resolved_cat in MANDATORY_CATEGORIES and not item.is_enabled:
            raise validation_error(
                f"Notification category '{resolved_cat}' is mandatory and cannot be disabled."
            )
        await _upsert_preference(db, user_id, resolved_cat, item.channel, item.is_enabled)

    await db.commit()
    return await get_effective_preferences(db, user_id)


def create_unsubscribe_token(
    user_id: uuid.UUID,
    category: str,
    channel: NotificationChannel | str = NotificationChannel.email,
) -> str:
    resolved_cat = resolve_category(category)
    if resolved_cat not in CATEGORIES or resolved_cat in MANDATORY_CATEGORIES:
        raise validation_error("Unsubscribe tokens are only valid for optional categories.")
    ch_val = channel.value if isinstance(channel, NotificationChannel) else str(channel)
    settings = get_settings()
    ttl = getattr(settings, "UNSUBSCRIBE_TOKEN_TTL_SECONDS", 2592000)
    exp = int(time.time()) + int(ttl)
    payload_raw = f"{user_id}|{resolved_cat}|{ch_val}|{exp}".encode()
    payload_b64 = base64.urlsafe_b64encode(payload_raw).decode("ascii").rstrip("=")
    sig = hmac.new(_unsubscribe_secret(), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{sig}"


def verify_unsubscribe_token(token: str) -> tuple[uuid.UUID, str, NotificationChannel]:
    try:
        payload_b64, sig = token.split(".", 1)
    except ValueError:
        raise invalid_token("Invalid unsubscribe token.") from None

    expected_sig = hmac.new(
        _unsubscribe_secret(), payload_b64.encode("ascii"), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise invalid_token("Invalid unsubscribe token signature.")

    try:
        padding = "=" * (-len(payload_b64) % 4)
        decoded = base64.urlsafe_b64decode((payload_b64 + padding).encode("ascii")).decode("utf-8")
        user_id_raw, category, channel_raw, exp_raw = decoded.split("|", 3)
        user_id = uuid.UUID(user_id_raw)
        exp = int(exp_raw)
        channel = NotificationChannel(channel_raw)
    except (ValueError, binascii.Error):
        raise invalid_token("Malformed unsubscribe token.") from None

    if exp < int(time.time()):
        raise invalid_token("Unsubscribe token has expired.")

    resolved_cat = resolve_category(category)
    if resolved_cat not in CATEGORIES or resolved_cat in MANDATORY_CATEGORIES:
        raise invalid_token("Invalid unsubscribe category.")

    return user_id, resolved_cat, channel


async def unsubscribe_by_token(db: AsyncSession, token: str) -> UnsubscribeResponse:
    user_id, category, channel = verify_unsubscribe_token(token)
    await _upsert_preference(db, user_id, category, channel, False)
    await db.commit()
    return UnsubscribeResponse(
        category=category,
        channel=channel,
        is_enabled=False,
        message=f"Unsubscribed from {CATEGORIES[category].label} ({channel.value}) notifications.",
    )


async def resubscribe(
    db: AsyncSession,
    user_id: uuid.UUID,
    category: str,
    channel: NotificationChannel = NotificationChannel.email,
) -> UnsubscribeResponse:
    resolved_cat = resolve_category(category)
    if resolved_cat not in CATEGORIES:
        raise validation_error(f"Unknown notification category: {category}")
    await _upsert_preference(db, user_id, resolved_cat, channel, True)
    await db.commit()
    return UnsubscribeResponse(
        category=resolved_cat,
        channel=channel,
        is_enabled=True,
        message=f"Resubscribed to {CATEGORIES[resolved_cat].label} ({channel.value}) notifications.",
    )


# ---------------------------------------------------------------------------
# 12b: Admin outbox & job inspection / retry
# ---------------------------------------------------------------------------


async def list_deliveries(
    db: AsyncSession,
    *,
    status: str | None = None,
    channel: NotificationChannel | None = None,
    limit: int = 50,
    offset: int = 0,
) -> NotificationDeliveryPage:
    filters = []
    if status is not None:
        filters.append(NotificationDelivery.status == status)
    if channel is not None:
        filters.append(NotificationDelivery.channel == channel)

    total = int(
        (
            await db.execute(
                select(func.count()).select_from(NotificationDelivery).where(*filters)
            )
        ).scalar_one()
        or 0
    )
    rows = (
        await db.execute(
            select(NotificationDelivery)
            .where(*filters)
            .order_by(NotificationDelivery.created_at.desc(), NotificationDelivery.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()

    return NotificationDeliveryPage(
        items=[NotificationDeliveryRead.model_validate(r) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


async def list_jobs(
    db: AsyncSession,
    *,
    status: str | None = None,
    job_type: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> BackgroundJobPage:
    filters = []
    if status is not None:
        filters.append(BackgroundJob.status == status)
    if job_type is not None:
        filters.append(BackgroundJob.job_type == job_type)

    total = int(
        (
            await db.execute(select(func.count()).select_from(BackgroundJob).where(*filters))
        ).scalar_one()
        or 0
    )
    rows = (
        await db.execute(
            select(BackgroundJob)
            .where(*filters)
            .order_by(BackgroundJob.created_at.desc(), BackgroundJob.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()

    return BackgroundJobPage(
        items=[BackgroundJobRead.model_validate(r) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


async def retry_job(db: AsyncSession, job_id: int) -> BackgroundJobRead:
    job = (
        await db.execute(select(BackgroundJob).where(BackgroundJob.id == job_id))
    ).scalar_one_or_none()
    if job is None:
        raise not_found("Background job not found.")
    if job.status in ("running", "succeeded"):
        raise conflict(f"Cannot retry job in '{job.status}' state.")

    job.status = "queued"
    job.run_after = _now()
    job.locked_at = None
    job.locked_by = None
    job.last_error = None
    if job.attempts >= job.max_attempts:
        job.attempts = 0
    await db.commit()
    await db.refresh(job)
    return BackgroundJobRead.model_validate(job)
