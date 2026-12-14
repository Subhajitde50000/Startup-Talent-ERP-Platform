"""Step 12a-12c tests: notifications, outbox/worker, templates, preferences, unsubscribe."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppException
from app.core.security import create_access_token
from app.models.notification import BackgroundJob, Notification, NotificationDelivery
from app.models.organization import MemberStatus, Organization, OrganizationMember, OrgRole, OrgType
from app.models.profile import NotificationChannel
from app.models.user import AccountStatus, User, UserRole, UserRoleRow
from app.services import email_service, notification_service
from app.workers.notification_worker import BACKOFF_SECONDS, process_pending_jobs


async def _make_user(
    db: AsyncSession,
    email: str,
    *,
    role: UserRole = UserRole.startup,
    status: AccountStatus = AccountStatus.active,
    verified: bool = True,
    deleted: bool = False,
) -> tuple[User, dict[str, str]]:
    user = User(
        primary_email=email,
        display_name=email.split("@")[0].title(),
        status=status,
        email_verified_at=datetime.now(UTC) if verified else None,
        deleted_at=datetime.now(UTC) if deleted else None,
    )
    db.add(user)
    await db.flush()
    db.add(UserRoleRow(user_id=user.id, role=role, is_primary=True))
    await db.commit()
    token = create_access_token(user.id)
    return user, {"Authorization": f"Bearer {token}"}


# ---------------------------------------------------------------------------
# 1. Happy path (12a): notify() outbox + in-app inbox endpoints
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_notify_creates_in_app_delivery_and_job_same_tx(
    db_session: AsyncSession,
) -> None:
    user, _ = await _make_user(db_session, "alice@example.com")

    notifs = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[user.id],
        role=UserRole.startup,
        context={"sender_name": "Bob"},
        action_url="/messages/thread-1",
        entity_type="message",
        entity_id="thread-1",
        metadata={"thread_id": "thread-1"},
    )
    await db_session.commit()

    assert len(notifs) == 1
    notif = notifs[0]
    assert notif.user_id == user.id
    assert notif.category == "messaging"
    assert notif.title == "New message from Bob"
    assert notif.action_url == "/messages/thread-1"
    assert notif.is_read is False

    delivery = (
        await db_session.execute(
            select(NotificationDelivery).where(
                NotificationDelivery.notification_id == notif.id
            )
        )
    ).scalar_one()
    assert delivery.channel == NotificationChannel.email
    assert delivery.recipient_email == "alice@example.com"
    assert delivery.status == "queued"

    job = (
        await db_session.execute(select(BackgroundJob))
    ).scalar_one()
    assert job.job_type == "send_notification_email"
    assert job.status == "queued"
    assert job.payload["delivery_id"] == delivery.id
    assert job.payload["notification_id"] == str(notif.id)
    assert job.payload["user_id"] == str(user.id)


@pytest.mark.asyncio
async def test_inbox_pagination_filters_unread_read_delete_clear(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    user, headers = await _make_user(db_session, "inbox@example.com", role=UserRole.startup)
    now = datetime.now(UTC)

    n1 = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[user.id],
        role=UserRole.startup,
        context={"sender_name": "Alpha"},
        action_url="/messages/1",
    )
    n2 = await notification_service.notify(
        db_session,
        "org_invite_sent",
        user_ids=[user.id],
        role=UserRole.mentor,
        context={"org_name": "BetaLabs"},
        action_url="/invites/2",
    )
    n3 = await notification_service.notify(
        db_session,
        "account_new_signin",
        user_ids=[user.id],
        role=UserRole.startup,
        action_url="/settings/security",
    )
    # Set distinct timestamps for deterministic ordering across pages
    n1[0].created_at = now - timedelta(seconds=30)
    n2[0].created_at = now - timedelta(seconds=20)
    n3[0].created_at = now - timedelta(seconds=10)
    await db_session.commit()

    # Cursor pagination (limit=2 -> 2 items, then 1 item)
    p1 = await client.get("/api/v1/notifications?limit=2", headers=headers)
    assert p1.status_code == 200
    body1 = p1.json()
    assert len(body1["items"]) == 2
    assert body1["has_more"] is True
    assert body1["next_cursor"] is not None
    assert body1["unread_count"] == 3
    assert [i["id"] for i in body1["items"]] == [str(n3[0].id), str(n2[0].id)]

    p2 = await client.get(
        f"/api/v1/notifications?limit=2&cursor={body1['next_cursor']}",
        headers=headers,
    )
    assert p2.status_code == 200
    body2 = p2.json()
    assert len(body2["items"]) == 1
    assert body2["has_more"] is False
    assert body2["items"][0]["id"] == str(n1[0].id)

    # Filter by role
    by_role = await client.get("/api/v1/notifications?role=mentor", headers=headers)
    assert by_role.status_code == 200
    assert [i["id"] for i in by_role.json()["items"]] == [str(n2[0].id)]

    # Filter by category
    by_cat = await client.get("/api/v1/notifications?category=messaging", headers=headers)
    assert by_cat.status_code == 200
    assert [i["id"] for i in by_cat.json()["items"]] == [str(n1[0].id)]

    # Filter by search query q
    by_q = await client.get("/api/v1/notifications?q=BetaLabs", headers=headers)
    assert by_q.status_code == 200
    assert [i["id"] for i in by_q.json()["items"]] == [str(n2[0].id)]

    # Unread count breakdown
    uc = await client.get("/api/v1/notifications/unread-count", headers=headers)
    assert uc.status_code == 200
    assert uc.json()["total"] == 3
    assert uc.json()["urgent"] == 2  # org_invite_sent + account_new_signin
    assert uc.json()["by_role"] == {"startup": 2, "mentor": 1}

    # Mark single notification as read
    r_one = await client.post(f"/api/v1/notifications/{n1[0].id}/read", headers=headers)
    assert r_one.status_code == 200
    assert r_one.json()["is_read"] is True
    assert r_one.json()["read_at"] is not None

    # unread_only=true excludes n1
    unread = await client.get("/api/v1/notifications?unread_only=true", headers=headers)
    assert unread.status_code == 200
    assert {i["id"] for i in unread.json()["items"]} == {str(n2[0].id), str(n3[0].id)}

    # urgent_only=true returns only urgent notifications (n2, n3)
    urgent = await client.get("/api/v1/notifications?urgent_only=true", headers=headers)
    assert urgent.status_code == 200
    assert {i["id"] for i in urgent.json()["items"]} == {str(n2[0].id), str(n3[0].id)}

    # Soft delete n2
    n2_id = n2[0].id
    d_one = await client.delete(f"/api/v1/notifications/{n2_id}", headers=headers)
    assert d_one.status_code == 204

    db_session.expire_all()
    deleted_row = (
        await db_session.execute(select(Notification).where(Notification.id == n2_id))
    ).scalar_one()
    assert deleted_row.deleted_at is not None

    # Mark all read for remaining unread (n3)
    r_all = await client.post(
        "/api/v1/notifications/read-all",
        json={"role": "startup"},
        headers=headers,
    )
    assert r_all.status_code == 200
    assert r_all.json()["updated"] == 1

    uc_after = await client.get("/api/v1/notifications/unread-count", headers=headers)
    assert uc_after.status_code == 200
    assert uc_after.json()["total"] == 0

    # Clear all remaining notifications
    cleared = await client.post("/api/v1/notifications/clear", headers=headers)
    assert cleared.status_code == 200
    assert cleared.json()["deleted"] == 2  # n1 + n3

    empty = await client.get("/api/v1/notifications", headers=headers)
    assert empty.status_code == 200
    assert empty.json()["items"] == []


# ---------------------------------------------------------------------------
# 2. Idempotency & Recipient filtering
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_dedupe_key_prevents_duplicates(db_session: AsyncSession) -> None:
    u1, _ = await _make_user(db_session, "u1@example.com")
    u2, _ = await _make_user(db_session, "u2@example.com")

    first = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[u1.id],
        context={"sender_name": "Sam"},
        dedupe_key="msg:123",
    )
    second = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[u1.id],
        context={"sender_name": "Sam"},
        dedupe_key="msg:123",
    )
    assert len(first) == 1
    assert len(second) == 0

    # Multi-recipient dedupe keys are scoped per user
    multi_1 = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[u1.id, u2.id],
        context={"sender_name": "Sam"},
        dedupe_key="broadcast:1",
    )
    multi_2 = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[u1.id, u2.id],
        context={"sender_name": "Sam"},
        dedupe_key="broadcast:1",
    )
    assert len(multi_1) == 2
    assert len(multi_2) == 0


@pytest.mark.asyncio
async def test_recipient_filtering_suspended_deleted_unverified(
    db_session: AsyncSession,
) -> None:
    active, _ = await _make_user(db_session, "active@example.com", verified=True)
    unverified, _ = await _make_user(db_session, "unverified@example.com", verified=False)
    suspended, _ = await _make_user(
        db_session, "suspended@example.com", status=AccountStatus.suspended
    )
    deleted, _ = await _make_user(db_session, "deleted@example.com", deleted=True)

    created = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[active.id, unverified.id, suspended.id, deleted.id],
        context={"sender_name": "Tester"},
    )
    await db_session.commit()

    assert {n.user_id for n in created} == {active.id, unverified.id}

    deliveries = (await db_session.execute(select(NotificationDelivery))).scalars().all()
    jobs = (await db_session.execute(select(BackgroundJob))).scalars().all()
    assert len(deliveries) == 1
    assert deliveries[0].recipient_email == "active@example.com"
    assert len(jobs) == 1
    assert jobs[0].payload["user_id"] == str(active.id)


@pytest.mark.asyncio
async def test_org_scoped_notify_filters_active_members_and_roles(
    db_session: AsyncSession,
) -> None:
    owner, _ = await _make_user(db_session, "owner@org.com")
    admin, _ = await _make_user(db_session, "admin@org.com")
    member, _ = await _make_user(db_session, "member@org.com")
    deactivated, _ = await _make_user(db_session, "deactivated@org.com")
    removed, _ = await _make_user(db_session, "removed@org.com")

    org = Organization(name="RocketOrg", slug="rocket-org", type=OrgType.startup)
    db_session.add(org)
    await db_session.flush()

    joined = datetime.now(UTC)
    db_session.add_all(
        [
            OrganizationMember(
                org_id=org.id,
                user_id=owner.id,
                role=OrgRole.owner,
                status=MemberStatus.active,
                joined_at=joined,
            ),
            OrganizationMember(
                org_id=org.id,
                user_id=admin.id,
                role=OrgRole.admin,
                status=MemberStatus.active,
                joined_at=joined,
            ),
            OrganizationMember(
                org_id=org.id,
                user_id=member.id,
                role=OrgRole.member,
                status=MemberStatus.active,
                joined_at=joined,
            ),
            OrganizationMember(
                org_id=org.id,
                user_id=deactivated.id,
                role=OrgRole.admin,
                status=MemberStatus.deactivated,
            ),
            OrganizationMember(
                org_id=org.id,
                user_id=removed.id,
                role=OrgRole.owner,
                status=MemberStatus.active,
                joined_at=joined,
                deleted_at=joined,
            ),
        ]
    )
    await db_session.commit()

    created = await notification_service.notify(
        db_session,
        "org_member_joined",
        org_id=org.id,
        org_roles=[OrgRole.owner, OrgRole.admin],
        context={"member_name": "Newbie", "org_name": "RocketOrg"},
    )
    await db_session.commit()

    assert {n.user_id for n in created} == {owner.id, admin.id}


# ---------------------------------------------------------------------------
# 3. Worker & Templates (12b)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_worker_renders_escapes_xss_strips_crlf_and_sets_unsubscribe(
    db_session: AsyncSession,
) -> None:
    user, _ = await _make_user(db_session, "worker@example.com")

    # Optional event with XSS payload and CRLF header injection attempt in context
    await notification_service.notify(
        db_session,
        "org_member_joined",
        user_ids=[user.id],
        context={
            "member_name": "<script>alert(1)</script>",
            "org_name": "Acme\r\nBcc: attacker@evil.com",
        },
        action_url="/organizations/1",
    )
    # Mandatory event should NOT include List-Unsubscribe
    await notification_service.notify(
        db_session,
        "account_new_signin",
        user_ids=[user.id],
        action_url="/settings/security",
    )
    await db_session.commit()

    processed = await process_pending_jobs(db_session, limit=10)
    assert processed == 2
    assert len(email_service.SENT_EMAILS) == 2

    opt_mail = email_service.SENT_EMAILS[0]
    assert "\r" not in opt_mail["subject"]
    assert "\n" not in opt_mail["subject"]
    assert "<script>" not in opt_mail["html_body"]
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in opt_mail["html_body"]
    assert "List-Unsubscribe" in opt_mail["headers"]
    assert opt_mail["headers"].get("List-Unsubscribe-Post") == "List-Unsubscribe=One-Click"

    mand_mail = email_service.SENT_EMAILS[1]
    assert "headers" not in mand_mail or "List-Unsubscribe" not in mand_mail.get("headers", {})

    deliveries = (await db_session.execute(select(NotificationDelivery))).scalars().all()
    jobs = (await db_session.execute(select(BackgroundJob))).scalars().all()
    assert all(d.status == "sent" and d.sent_at is not None for d in deliveries)
    assert all(j.status == "succeeded" and j.attempts == 1 for j in jobs)


@pytest.mark.asyncio
async def test_worker_retry_backoff_dead_and_admin_retry(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user, _ = await _make_user(db_session, "fail@example.com")
    _, admin_headers = await _make_user(db_session, "admin@example.com", role=UserRole.admin)

    await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[user.id],
        context={"sender_name": "FailBot"},
    )
    await db_session.commit()

    job = (await db_session.execute(select(BackgroundJob))).scalar_one()
    job.max_attempts = 2
    await db_session.commit()

    async def _boom(*args, **kwargs):
        raise RuntimeError("SMTP down")

    monkeypatch.setattr(email_service, "send_email", _boom)

    # Attempt 1 -> status = failed, run_after shifted by BACKOFF_SECONDS[0]
    before = datetime.now(UTC)
    assert await process_pending_jobs(db_session, limit=10) == 1
    await db_session.refresh(job)
    assert job.status == "failed"
    assert job.attempts == 1
    assert "RuntimeError: SMTP down" in (job.last_error or "")
    run_after = job.run_after if job.run_after.tzinfo else job.run_after.replace(tzinfo=UTC)
    assert run_after >= before + timedelta(seconds=BACKOFF_SECONDS[0] - 2)

    # Force due again for attempt 2 -> status = dead
    job.run_after = datetime.now(UTC) - timedelta(seconds=1)
    await db_session.commit()
    assert await process_pending_jobs(db_session, limit=10) == 1
    await db_session.refresh(job)
    assert job.status == "dead"
    assert job.attempts == 2

    delivery = (await db_session.execute(select(NotificationDelivery))).scalar_one()
    assert delivery.status == "failed"
    assert delivery.attempts == 2

    # Admin inspects & retries dead job
    jobs_resp = await client.get(
        "/api/v1/admin/notifications/jobs?status=dead",
        headers=admin_headers,
    )
    assert jobs_resp.status_code == 200
    assert jobs_resp.json()["total"] == 1

    retry_resp = await client.post(
        f"/api/v1/admin/notifications/jobs/{job.id}/retry",
        headers=admin_headers,
    )
    assert retry_resp.status_code == 200
    assert retry_resp.json()["status"] == "queued"
    assert retry_resp.json()["attempts"] == 0

    # Restore send_email and process retried job -> succeeded
    monkeypatch.undo()
    assert await process_pending_jobs(db_session, limit=10) == 1
    await db_session.refresh(job)
    assert job.status == "succeeded"

    # Retrying a succeeded job returns 409 Conflict
    conflict_resp = await client.post(
        f"/api/v1/admin/notifications/jobs/{job.id}/retry",
        headers=admin_headers,
    )
    assert conflict_resp.status_code == 409


# ---------------------------------------------------------------------------
# 4. Preferences & Unsubscribe (12c)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_preferences_catalog_mandatory_enforcement_and_suppression(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    user, headers = await _make_user(db_session, "prefs@example.com")

    get_resp = await client.get("/api/v1/users/me/notification-preferences", headers=headers)
    assert get_resp.status_code == 200
    cats = {c["category"]: c for c in get_resp.json()["categories"]}
    assert cats["account_security"]["is_mandatory"] is True
    assert cats["messaging"]["is_mandatory"] is False

    # Cannot disable mandatory category
    mand_resp = await client.patch(
        "/api/v1/users/me/notification-preferences",
        json={"items": [{"category": "account_security", "channel": "email", "is_enabled": False}]},
        headers=headers,
    )
    assert mand_resp.status_code == 422

    # Disable optional email category
    opt_resp = await client.patch(
        "/api/v1/users/me/notification-preferences",
        json={"items": [{"category": "messaging", "channel": "email", "is_enabled": False}]},
        headers=headers,
    )
    assert opt_resp.status_code == 200
    updated_cats = {c["category"]: c for c in opt_resp.json()["categories"]}
    assert updated_cats["messaging"]["email"] is False
    assert updated_cats["messaging"]["in_app"] is True

    # Subsequent notify() creates in-app notification but NO email delivery/job
    created = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[user.id],
        context={"sender_name": "Quiet"},
    )
    await db_session.commit()
    assert len(created) == 1
    assert (await db_session.execute(select(NotificationDelivery))).scalars().all() == []
    assert (await db_session.execute(select(BackgroundJob))).scalars().all() == []


@pytest.mark.asyncio
async def test_signed_unsubscribe_and_resubscribe_flows(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user, headers = await _make_user(db_session, "unsub@example.com")

    token = notification_service.create_unsubscribe_token(
        user.id, "messaging", NotificationChannel.email
    )

    # Signed GET unsubscribe disables email
    unsub_get = await client.get(f"/api/v1/notifications/unsubscribe?token={token}")
    assert unsub_get.status_code == 200
    assert unsub_get.json()["is_enabled"] is False
    assert unsub_get.json()["category"] == "messaging"

    # Signed POST unsubscribe works too (RFC 8058 / JSON body)
    unsub_post = await client.post("/api/v1/notifications/unsubscribe", json={"token": token})
    assert unsub_post.status_code == 200
    assert unsub_post.json()["is_enabled"] is False

    # Tampered token rejected
    tampered = token[:-4] + ("AAAA" if token[-4:] != "AAAA" else "BBBB")
    bad_sig = await client.get(f"/api/v1/notifications/unsubscribe?token={tampered}")
    assert bad_sig.status_code == 401

    # Expired token rejected
    monkeypatch.setattr("app.services.notification_service.time.time", lambda: 1_000_000)
    expired_tok = notification_service.create_unsubscribe_token(
        user.id, "messaging", NotificationChannel.email
    )
    monkeypatch.undo()
    exp_resp = await client.get(f"/api/v1/notifications/unsubscribe?token={expired_tok}")
    assert exp_resp.status_code == 401

    # Mandatory category cannot have unsubscribe token created
    with pytest.raises(AppException):
        notification_service.create_unsubscribe_token(
            user.id, "account_security", NotificationChannel.email
        )

    # Resubscribe via authenticated POST
    resub = await client.post(
        "/api/v1/notifications/resubscribe",
        json={"category": "messaging", "channel": "email"},
        headers=headers,
    )
    assert resub.status_code == 200
    assert resub.json()["is_enabled"] is True

    prefs = await client.get("/api/v1/users/me/notification-preferences", headers=headers)
    cats = {c["category"]: c for c in prefs.json()["categories"]}
    assert cats["messaging"]["email"] is True


# ---------------------------------------------------------------------------
# 5. Security & Validation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_auth_401_admin_403_and_idor_404(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    user_a, headers_a = await _make_user(db_session, "a@example.com")
    _, headers_b = await _make_user(db_session, "b@example.com")
    notif_id = uuid.uuid4()

    # 401 without auth
    protected = [
        ("GET", "/api/v1/notifications"),
        ("GET", "/api/v1/notifications/unread-count"),
        ("POST", "/api/v1/notifications/read-all"),
        ("POST", "/api/v1/notifications/clear"),
        ("POST", f"/api/v1/notifications/{notif_id}/read"),
        ("DELETE", f"/api/v1/notifications/{notif_id}"),
        ("GET", "/api/v1/users/me/notification-preferences"),
        ("PATCH", "/api/v1/users/me/notification-preferences"),
        ("GET", "/api/v1/admin/notifications/deliveries"),
        ("GET", "/api/v1/admin/notifications/jobs"),
        ("POST", "/api/v1/admin/notifications/jobs/1/retry"),
    ]
    for method, url in protected:
        resp = await client.request(method, url)
        assert resp.status_code == 401, f"{method} {url} -> {resp.status_code}"

    # 403 for non-admin on admin endpoints
    for method, url in [
        ("GET", "/api/v1/admin/notifications/deliveries"),
        ("GET", "/api/v1/admin/notifications/jobs"),
        ("POST", "/api/v1/admin/notifications/jobs/1/retry"),
    ]:
        resp = await client.request(method, url, headers=headers_a)
        assert resp.status_code == 403, f"{method} {url} -> {resp.status_code}"

    # 404 IDOR: User B cannot read/mark-read/delete User A's notification
    created = await notification_service.notify(
        db_session,
        "new_message",
        user_ids=[user_a.id],
        context={"sender_name": "Secret"},
    )
    await db_session.commit()
    a_notif_id = created[0].id

    assert (await client.post(f"/api/v1/notifications/{a_notif_id}/read", headers=headers_b)).status_code == 404
    assert (await client.delete(f"/api/v1/notifications/{a_notif_id}", headers=headers_b)).status_code == 404
    b_list = await client.get("/api/v1/notifications", headers=headers_b)
    assert b_list.status_code == 200
    assert b_list.json()["items"] == []


@pytest.mark.asyncio
async def test_validation_and_mass_assignment_rejected(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    user, headers = await _make_user(db_session, "val@example.com")

    # Invalid action_url rejected by notify()
    for bad_url in [
        "https://evil.com/phish",
        "//evil.com/phish",
        "javascript:alert(1)",
        "relative/without-slash",
        "/ok\r\nInjected: bad",
    ]:
        with pytest.raises(AppException) as exc_info:
            await notification_service.notify(
                db_session,
                "new_message",
                user_ids=[user.id],
                context={"sender_name": "X"},
                action_url=bad_url,
            )
        assert exc_info.value.status_code == 422

    # Unknown category -> 422
    bad_cat = await client.patch(
        "/api/v1/users/me/notification-preferences",
        json={"items": [{"category": "nonexistent_cat", "channel": "email", "is_enabled": False}]},
        headers=headers,
    )
    assert bad_cat.status_code == 422

    # Mass-assignment / extra="forbid" -> 422
    assert (
        await client.patch(
            "/api/v1/users/me/notification-preferences",
            json={
                "items": [{"category": "messaging", "channel": "email", "is_enabled": False}],
                "user_id": str(uuid.uuid4()),
            },
            headers=headers,
        )
    ).status_code == 422

    assert (
        await client.patch(
            "/api/v1/users/me/notification-preferences",
            json={
                "items": [
                    {
                        "category": "messaging",
                        "channel": "email",
                        "is_enabled": False,
                        "is_mandatory": False,
                    }
                ]
            },
            headers=headers,
        )
    ).status_code == 422

    assert (
        await client.post(
            "/api/v1/notifications/read-all",
            json={"user_id": str(uuid.uuid4())},
            headers=headers,
        )
    ).status_code == 422

    assert (
        await client.post(
            "/api/v1/notifications/clear",
            json={"deleted_at": "2020-01-01T00:00:00Z"},
            headers=headers,
        )
    ).status_code == 422

    assert (
        await client.post(
            "/api/v1/notifications/unsubscribe",
            json={"token": "x" * 20, "user_id": str(uuid.uuid4())},
        )
    ).status_code == 422

    assert (
        await client.post(
            "/api/v1/notifications/resubscribe",
            json={"category": "messaging", "channel": "email", "is_enabled": True},
            headers=headers,
        )
    ).status_code == 422
