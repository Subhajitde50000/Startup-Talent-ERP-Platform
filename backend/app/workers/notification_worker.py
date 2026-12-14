"""Background email outbox worker (Step 12b)."""

from __future__ import annotations

import asyncio
import logging
import os
import socket
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import async_session_factory
from app.models.notification import BackgroundJob, NotificationDelivery
from app.models.user import AccountStatus, User
from app.services import email_service, email_template_service
from app.services.rate_limiter import rate_limiter

logger = logging.getLogger("forma.worker.notifications")

BACKOFF_SECONDS: tuple[int, ...] = (30, 120, 600, 3600, 21600)


def _now() -> datetime:
    return datetime.now(UTC)


def _mask_email(email: str | None) -> str:
    if not email or "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    prefix = local[0] if local else "*"
    return f"{prefix}***@{domain}"


def _worker_id() -> str:
    return f"{socket.gethostname()}:{os.getpid()}"


async def _fetch_ready_jobs(db: AsyncSession, limit: int) -> list[BackgroundJob]:
    now = _now()
    stmt = (
        select(BackgroundJob)
        .where(
            BackgroundJob.job_type == "send_notification_email",
            BackgroundJob.status.in_(["queued", "failed"]),
            BackgroundJob.run_after <= now,
            BackgroundJob.attempts < BackgroundJob.max_attempts,
        )
        .order_by(BackgroundJob.run_after.asc(), BackgroundJob.id.asc())
        .limit(limit)
    )
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update(skip_locked=True)

    jobs = list((await db.execute(stmt)).scalars().all())
    worker = _worker_id()
    for job in jobs:
        job.status = "running"
        job.locked_at = now
        job.locked_by = worker
    if jobs:
        await db.flush()
    return jobs


async def _process_one_job(db: AsyncSession, job: BackgroundJob) -> None:
    settings = get_settings()
    payload = job.payload or {}
    now = _now()

    delivery_id = payload.get("delivery_id")
    delivery: NotificationDelivery | None = None
    if delivery_id is not None:
        delivery = (
            await db.execute(
                select(NotificationDelivery).where(NotificationDelivery.id == int(delivery_id))
            )
        ).scalar_one_or_none()

    try:
        user_id = uuid.UUID(str(payload["user_id"]))
        event_key = str(payload["event_key"])
    except (KeyError, ValueError) as exc:
        err = f"Invalid job payload: {exc}"
        if delivery is not None:
            delivery.status = "failed"
            delivery.error = err
        job.status = "dead"
        job.last_error = err
        job.locked_at = None
        job.locked_by = None
        return

    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if (
        user is None
        or user.deleted_at is not None
        or user.status != AccountStatus.active
        or user.email_verified_at is None
        or not user.primary_email
    ):
        reason = "Recipient inactive or email not verified"
        if delivery is not None:
            delivery.status = "failed"
            delivery.error = reason
        job.status = "dead"
        job.last_error = reason
        job.locked_at = None
        job.locked_by = None
        logger.info("notification_worker: skipped job=%s reason=%s", job.id, reason)
        return

    global_allowed = await rate_limiter.check(
        "email:global:hour", settings.EMAIL_RATE_LIMIT_GLOBAL_HOUR, 3600
    )
    user_allowed = await rate_limiter.check(
        f"email:user:{user.id}:hour", settings.EMAIL_RATE_LIMIT_PER_USER_HOUR, 3600
    )
    if not global_allowed or not user_allowed:
        job.status = "queued"
        job.run_after = now + timedelta(seconds=60)
        job.last_error = "Email rate limit exceeded; deferred"
        job.locked_at = None
        job.locked_by = None
        logger.warning(
            "notification_worker: rate limited job=%s user=%s to=%s",
            job.id,
            user.id,
            _mask_email(user.primary_email),
        )
        return

    job.attempts += 1
    if delivery is not None:
        delivery.attempts += 1

    try:
        rendered = await email_template_service.render_notification_email(
            db,
            to_email=user.primary_email,
            event_key=event_key,
            context=payload.get("context") or {},
            action_url=payload.get("action_url"),
            role=payload.get("role"),
            user_id=user.id,
        )
        await email_service.send_email(
            rendered.to,
            rendered.subject,
            rendered.text_body,
            html_body=rendered.html_body,
            headers=rendered.headers or None,
        )
    except Exception as exc:
        err_msg = f"{type(exc).__name__}: {exc}"[:1000]
        if delivery is not None:
            delivery.status = "failed"
            delivery.provider = settings.EMAIL_PROVIDER
            delivery.error = err_msg
        job.last_error = err_msg
        job.locked_at = None
        job.locked_by = None
        if job.attempts >= job.max_attempts:
            job.status = "dead"
        else:
            backoff_idx = min(max(job.attempts - 1, 0), len(BACKOFF_SECONDS) - 1)
            job.status = "failed"
            job.run_after = now + timedelta(seconds=BACKOFF_SECONDS[backoff_idx])
        logger.error(
            "notification_worker: failed job=%s attempt=%s/%s to=%s err=%s",
            job.id,
            job.attempts,
            job.max_attempts,
            _mask_email(user.primary_email),
            err_msg,
        )
        return

    if delivery is not None:
        delivery.status = "sent"
        delivery.provider = settings.EMAIL_PROVIDER
        delivery.sent_at = now
        delivery.error = None
    job.status = "succeeded"
    job.locked_at = None
    job.locked_by = None
    job.last_error = None
    logger.info(
        "notification_worker: sent job=%s event=%s to=%s",
        job.id,
        event_key,
        _mask_email(user.primary_email),
    )


async def process_pending_jobs(db: AsyncSession, limit: int = 20) -> int:
    """Claim and process up to `limit` due email notification jobs."""
    jobs = await _fetch_ready_jobs(db, limit)
    if not jobs:
        return 0
    for job in jobs:
        await _process_one_job(db, job)
    await db.commit()
    return len(jobs)


async def flush_email_outbox(limit: int = 50) -> None:
    """Process queued email outbox jobs in a short-lived FastAPI BackgroundTask."""
    try:
        async with async_session_factory() as db:
            await process_pending_jobs(db, limit=limit)
    except Exception:
        logger.exception("notification_worker: background outbox flush failed")


async def main(poll_interval_seconds: float = 2.0, batch_size: int = 20) -> None:
    """Continuously poll and process background email jobs."""
    logger.info("notification_worker: starting loop (worker=%s)", _worker_id())
    try:
        while True:
            processed = 0
            try:
                async with async_session_factory() as db:
                    processed = await process_pending_jobs(db, limit=batch_size)
            except Exception as exc:
                logger.exception("notification_worker: batch error: %s", exc)
            if processed < batch_size:
                await asyncio.sleep(poll_interval_seconds)
    except asyncio.CancelledError:
        logger.info("notification_worker: shutting down")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
