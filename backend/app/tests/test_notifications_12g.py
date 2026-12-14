"""Step 12g tests: domain notification wiring for org, tasks, milestones, readiness, and auth."""

from __future__ import annotations

import re
import uuid
from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import BackgroundJob, Notification, NotificationDelivery
from app.models.readiness import ReadinessCriterion
from app.models.user import User
from app.services import email_service, readiness_service
from app.tests.admin_helpers import create_admin, sign_in
from app.workers import notification_worker

PASSWORD = "Test!Password123"
NEW_PASSWORD = "New!Password456"


def _extract_code() -> str:
    assert email_service.SENT_EMAILS, "expected a verification email"
    body = email_service.SENT_EMAILS[-1]["body"]
    match = re.search(r"(\d{6})", body)
    assert match, f"no 6-digit code in email body: {body!r}"
    return match.group(1)


def _extract_reset_token() -> str:
    assert email_service.SENT_EMAILS, "expected a reset email"
    body = email_service.SENT_EMAILS[-1]["body"]
    match = re.search(r"token=([^\s&\"']+)", body)
    assert match, f"no reset token in email body: {body!r}"
    return match.group(1)


async def _signup_verified(
    client: AsyncClient,
    db_session: AsyncSession,
    email: str,
    *,
    role: str = "startup",
    display_name: str | None = None,
) -> dict:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "display_name": display_name or email.split("@")[0].title(),
            "role": role,
        },
    )
    assert resp.status_code == 201, resp.text
    code = _extract_code()
    verify = await client.post(
        "/api/v1/auth/verify-email", json={"email": email, "code": code}
    )
    assert verify.status_code == 200, verify.text
    login = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert login.status_code == 200, login.text
    user = (
        await db_session.execute(select(User).where(User.primary_email == email))
    ).scalar_one()
    return {
        "id": user.id,
        "email": email,
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


async def _create_org(
    client: AsyncClient,
    owner: dict,
    *,
    name: str = "Acme Startup",
    org_type: str = "startup",
) -> dict:
    resp = await client.post(
        "/api/v1/organizations",
        json={"name": name, "type": org_type},
        headers=owner["headers"],
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _invite_and_accept(
    client: AsyncClient,
    inviter: dict,
    invitee: dict,
    org_id: str,
    *,
    role: str = "member",
) -> str:
    inv = await client.post(
        f"/api/v1/organizations/{org_id}/invites",
        json={"email": invitee["email"], "role": role},
        headers=inviter["headers"],
    )
    assert inv.status_code == 201, inv.text
    token = inv.json()["token"]
    acc = await client.post(
        f"/api/v1/invites/{token}/accept", headers=invitee["headers"]
    )
    assert acc.status_code == 200, acc.text
    return token


async def _notifs_for(
    db_session: AsyncSession,
    user_id: uuid.UUID,
    *,
    event_key: str | None = None,
) -> list[Notification]:
    stmt = select(Notification).where(
        Notification.user_id == user_id,
        Notification.deleted_at.is_(None),
    )
    if event_key is not None:
        stmt = stmt.where(Notification.event_key == event_key)
    stmt = stmt.order_by(Notification.created_at.asc())
    return list((await db_session.execute(stmt)).scalars().all())


async def _all_notifs(
    db_session: AsyncSession,
    *,
    event_key: str | None = None,
) -> list[Notification]:
    stmt = select(Notification).where(Notification.deleted_at.is_(None))
    if event_key is not None:
        stmt = stmt.where(Notification.event_key == event_key)
    return list((await db_session.execute(stmt)).scalars().all())


def _assert_no_secrets_in_notif(notif: Notification, secrets: list[str]) -> None:
    haystack = " ".join(
        [
            notif.title or "",
            notif.detail or "",
            notif.action_url or "",
            str(notif.metadata_json or {}),
        ]
    )
    for secret in secrets:
        assert secret not in haystack, f"Secret {secret!r} leaked in notification {notif.id}"


# ---------------------------------------------------------------------------
# 1. Organization events
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_org_invite_sent_for_existing_and_nonexistent_users_no_raw_token(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner = await _signup_verified(client, db_session, "org-owner1@example.com")
    existing = await _signup_verified(client, db_session, "org-invitee1@example.com")
    org = await _create_org(client, owner, name="InviteCo")

    # Invite an existing active user -> sends direct email AND creates org_invite_sent notification.
    emails_before = len(email_service.SENT_EMAILS)
    inv_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/invites",
        json={"email": existing["email"], "role": "member"},
        headers=owner["headers"],
    )
    assert inv_resp.status_code == 201, inv_resp.text
    raw_token = inv_resp.json()["token"]
    invite_id = inv_resp.json()["id"]
    assert len(email_service.SENT_EMAILS) == emails_before + 1

    notifs = await _notifs_for(db_session, existing["id"], event_key="org_invite_sent")
    assert len(notifs) == 1
    assert notifs[0].category == "tasks_workspace"
    assert notifs[0].action_url is None
    _assert_no_secrets_in_notif(notifs[0], [raw_token])

    # Resend invite -> still no raw token leaked, and dedupe_key updated cleanly.
    resend_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/invites/{invite_id}/resend",
        headers=owner["headers"],
    )
    assert resend_resp.status_code == 200, resend_resp.text
    resent_token = resend_resp.json()["token"]
    notifs_after_resend = await _notifs_for(
        db_session, existing["id"], event_key="org_invite_sent"
    )
    assert len(notifs_after_resend) == 2
    for n in notifs_after_resend:
        _assert_no_secrets_in_notif(n, [raw_token, resent_token])

    # Invite a non-existent user -> direct email sent, no in-app notification created.
    before_count = len(await _all_notifs(db_session, event_key="org_invite_sent"))
    ghost_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/invites",
        json={"email": "nobody-yet@example.com", "role": "member"},
        headers=owner["headers"],
    )
    assert ghost_resp.status_code == 201, ghost_resp.text
    assert len(await _all_notifs(db_session, event_key="org_invite_sent")) == before_count


@pytest.mark.asyncio
async def test_org_invite_accepted_notifies_owners_and_admins_excludes_acceptor(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner = await _signup_verified(client, db_session, "accept-owner@example.com")
    admin_member = await _signup_verified(client, db_session, "accept-admin@example.com")
    plain_member = await _signup_verified(client, db_session, "accept-member@example.com")
    new_joiner = await _signup_verified(client, db_session, "accept-joiner@example.com")
    org = await _create_org(client, owner, name="AcceptCo")

    await _invite_and_accept(client, owner, admin_member, org["id"], role="admin")
    await _invite_and_accept(client, owner, plain_member, org["id"], role="member")

    # Clear count baseline by tracking before new_joiner accepts
    owner_before = len(
        await _notifs_for(db_session, owner["id"], event_key="org_invite_accepted")
    )
    admin_before = len(
        await _notifs_for(db_session, admin_member["id"], event_key="org_invite_accepted")
    )

    await _invite_and_accept(client, owner, new_joiner, org["id"], role="member")

    owner_after = await _notifs_for(
        db_session, owner["id"], event_key="org_invite_accepted"
    )
    admin_after = await _notifs_for(
        db_session, admin_member["id"], event_key="org_invite_accepted"
    )
    member_after = await _notifs_for(
        db_session, plain_member["id"], event_key="org_invite_accepted"
    )
    joiner_after = await _notifs_for(
        db_session, new_joiner["id"], event_key="org_invite_accepted"
    )

    assert len(owner_after) == owner_before + 1
    assert len(admin_after) == admin_before + 1
    assert member_after == []
    assert joiner_after == []
    assert owner_after[-1].org_id == uuid.UUID(org["id"])
    assert owner_after[-1].action_url == "/startup/team"


@pytest.mark.asyncio
async def test_org_member_left_deactivate_and_remove_notify_target_and_remaining_owners(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner_actor = await _signup_verified(client, db_session, "left-owner1@example.com")
    owner_other = await _signup_verified(client, db_session, "left-owner2@example.com")
    member_deact = await _signup_verified(client, db_session, "left-deact@example.com")
    member_rem = await _signup_verified(client, db_session, "left-rem@example.com")
    org = await _create_org(client, owner_actor, name="LeaveCo")

    await _invite_and_accept(client, owner_actor, owner_other, org["id"], role="admin")
    await _invite_and_accept(client, owner_actor, member_deact, org["id"], role="member")
    await _invite_and_accept(client, owner_actor, member_rem, org["id"], role="member")

    # Admin actor deactivates member_deact -> notifies member_deact + owner_actor, excludes admin actor.
    deact_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/members/{member_deact['id']}/deactivate",
        headers=owner_other["headers"],
    )
    assert deact_resp.status_code == 200, deact_resp.text

    assert len(await _notifs_for(db_session, member_deact["id"], event_key="org_member_left")) == 1
    assert len(await _notifs_for(db_session, owner_actor["id"], event_key="org_member_left")) == 1
    assert await _notifs_for(db_session, owner_other["id"], event_key="org_member_left") == []

    # Admin actor removes member_rem -> notifies member_rem + owner_actor, excludes admin actor.
    rem_resp = await client.delete(
        f"/api/v1/organizations/{org['id']}/members/{member_rem['id']}",
        headers=owner_other["headers"],
    )
    assert rem_resp.status_code == 204, rem_resp.text

    assert len(await _notifs_for(db_session, member_rem["id"], event_key="org_member_left")) == 1
    assert len(await _notifs_for(db_session, owner_actor["id"], event_key="org_member_left")) == 2
    assert await _notifs_for(db_session, owner_other["id"], event_key="org_member_left") == []


# ---------------------------------------------------------------------------
# 2. Task & milestone events
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_task_assigned_create_reassign_no_self_notify_and_move_delete_silent(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner = await _signup_verified(client, db_session, "task-owner@example.com")
    assignee1 = await _signup_verified(client, db_session, "task-a1@example.com")
    assignee2 = await _signup_verified(client, db_session, "task-a2@example.com")
    org = await _create_org(client, owner, name="TaskCo")

    await _invite_and_accept(client, owner, assignee1, org["id"], role="member")
    await _invite_and_accept(client, owner, assignee2, org["id"], role="member")

    # 1. Create assigned to assignee1 -> notifies assignee1
    create_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks",
        json={"title": "Ship API", "assignee_id": str(assignee1["id"])},
        headers=owner["headers"],
    )
    assert create_resp.status_code == 201, create_resp.text
    task_id = create_resp.json()["id"]

    a1_notifs = await _notifs_for(db_session, assignee1["id"], event_key="task_assigned")
    assert len(a1_notifs) == 1
    assert a1_notifs[0].action_url == "/startup/tasks"
    assert a1_notifs[0].category == "tasks_workspace"

    # 2. Create self-assigned -> no notification
    self_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks",
        json={"title": "Self task", "assignee_id": str(owner["id"])},
        headers=owner["headers"],
    )
    assert self_resp.status_code == 201, self_resp.text
    assert await _notifs_for(db_session, owner["id"], event_key="task_assigned") == []

    # 3. Reassign task to assignee2 -> notifies assignee2
    reassign_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}",
        json={"assignee_id": str(assignee2["id"])},
        headers=owner["headers"],
    )
    assert reassign_resp.status_code == 200, reassign_resp.text
    assert len(await _notifs_for(db_session, assignee2["id"], event_key="task_assigned")) == 1

    # 4. Move and delete do NOT create task_assigned, but notify team via task_updated
    a1_assigned_before = len(await _notifs_for(db_session, assignee1["id"], event_key="task_assigned"))
    a2_assigned_before = len(await _notifs_for(db_session, assignee2["id"], event_key="task_assigned"))
    move_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}/move",
        json={"status": "in_progress"},
        headers=owner["headers"],
    )
    assert move_resp.status_code == 200, move_resp.text

    del_resp = await client.delete(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}",
        headers=owner["headers"],
    )
    assert del_resp.status_code == 204, del_resp.text
    assert len(await _notifs_for(db_session, assignee1["id"], event_key="task_assigned")) == a1_assigned_before
    assert len(await _notifs_for(db_session, assignee2["id"], event_key="task_assigned")) == a2_assigned_before
    assert await _notifs_for(db_session, owner["id"], event_key="task_updated") == []
    assert len(await _notifs_for(db_session, assignee1["id"], event_key="task_updated")) >= 2
    assert len(await _notifs_for(db_session, assignee2["id"], event_key="task_updated")) >= 2


@pytest.mark.asyncio
async def test_task_commented_notifies_assignee_and_creator_excludes_commenter(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    creator = await _signup_verified(client, db_session, "comment-creator@example.com")
    assignee = await _signup_verified(client, db_session, "comment-assignee@example.com")
    commenter = await _signup_verified(client, db_session, "comment-actor@example.com")
    bystander = await _signup_verified(client, db_session, "comment-bystander@example.com")
    org = await _create_org(client, creator, name="CommentCo")

    await _invite_and_accept(client, creator, assignee, org["id"], role="member")
    await _invite_and_accept(client, creator, commenter, org["id"], role="member")
    await _invite_and_accept(client, creator, bystander, org["id"], role="member")

    task_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks",
        json={"title": "Review pitch deck", "assignee_id": str(assignee["id"])},
        headers=creator["headers"],
    )
    assert task_resp.status_code == 201, task_resp.text
    task_id = task_resp.json()["id"]

    # Third-party commenter comments -> notifies creator + assignee, excludes commenter & bystander
    comment_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}/comments",
        json={"body": "Looks great!"},
        headers=commenter["headers"],
    )
    assert comment_resp.status_code == 201, comment_resp.text

    assert len(await _notifs_for(db_session, creator["id"], event_key="task_commented")) == 1
    assert len(await _notifs_for(db_session, assignee["id"], event_key="task_commented")) == 1
    assert await _notifs_for(db_session, commenter["id"], event_key="task_commented") == []
    assert await _notifs_for(db_session, bystander["id"], event_key="task_commented") == []

    # Creator comments -> only assignee notified, creator excluded
    creator_comment = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}/comments",
        json={"body": "Thanks!"},
        headers=creator["headers"],
    )
    assert creator_comment.status_code == 201, creator_comment.text
    assert len(await _notifs_for(db_session, creator["id"], event_key="task_commented")) == 1
    assert len(await _notifs_for(db_session, assignee["id"], event_key="task_commented")) == 2


@pytest.mark.asyncio
async def test_milestone_updated_create_and_update_excludes_actor(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner = await _signup_verified(client, db_session, "ms-owner@example.com")
    admin_member = await _signup_verified(client, db_session, "ms-admin@example.com")
    ms_assignee = await _signup_verified(client, db_session, "ms-assignee@example.com")
    org = await _create_org(client, owner, name="MilestoneCo")

    await _invite_and_accept(client, owner, admin_member, org["id"], role="admin")
    await _invite_and_accept(client, owner, ms_assignee, org["id"], role="member")

    # Admin creates milestone owned by ms_assignee -> notifies owner + ms_assignee, excludes admin_member
    create_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/milestones",
        json={
            "name": "Seed Close",
            "owner_id": str(ms_assignee["id"]),
            "target_date": (date.today() + timedelta(days=30)).isoformat(),
        },
        headers=admin_member["headers"],
    )
    assert create_resp.status_code == 201, create_resp.text
    milestone_id = create_resp.json()["id"]

    assert len(await _notifs_for(db_session, owner["id"], event_key="milestone_updated")) == 1
    assert len(await _notifs_for(db_session, ms_assignee["id"], event_key="milestone_updated")) == 1
    assert await _notifs_for(db_session, admin_member["id"], event_key="milestone_updated") == []

    # Owner updates status -> notifies admin_member + ms_assignee, excludes owner
    upd_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/milestones/{milestone_id}",
        json={"status": "at_risk"},
        headers=owner["headers"],
    )
    assert upd_resp.status_code == 200, upd_resp.text

    assert len(await _notifs_for(db_session, owner["id"], event_key="milestone_updated")) == 1
    assert len(await _notifs_for(db_session, admin_member["id"], event_key="milestone_updated")) == 1
    assert len(await _notifs_for(db_session, ms_assignee["id"], event_key="milestone_updated")) == 2


@pytest.mark.asyncio
async def test_task_and_milestone_team_notifications_exclude_actor_and_viewer_and_queue_email(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.tests.conftest import TestSessionFactory

    monkeypatch.setattr(notification_worker, "async_session_factory", TestSessionFactory)

    owner = await _signup_verified(client, db_session, "team-owner@example.com")
    admin_member = await _signup_verified(client, db_session, "team-admin@example.com")
    member = await _signup_verified(client, db_session, "team-member@example.com")
    viewer = await _signup_verified(client, db_session, "team-viewer@example.com")
    org = await _create_org(client, owner, name="TeamNotifyCo")

    await _invite_and_accept(client, owner, admin_member, org["id"], role="admin")
    await _invite_and_accept(client, owner, member, org["id"], role="member")
    await _invite_and_accept(client, owner, viewer, org["id"], role="viewer")

    email_service.clear_sent_emails()

    # 1. Create task (unassigned) -> notifies admin + member, excludes owner (actor) and viewer
    create_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks",
        json={"title": "Build onboarding"},
        headers=owner["headers"],
    )
    assert create_resp.status_code == 201, create_resp.text
    task_id = create_resp.json()["id"]

    assert await _notifs_for(db_session, owner["id"], event_key="task_updated") == []
    assert await _notifs_for(db_session, viewer["id"], event_key="task_updated") == []
    assert len(await _notifs_for(db_session, admin_member["id"], event_key="task_updated")) == 1
    assert len(await _notifs_for(db_session, member["id"], event_key="task_updated")) == 1

    # Verify email outbox was flushed by BackgroundTasks and actually delivered emails
    sent_recipients = {m["to"] for m in email_service.SENT_EMAILS}
    assert sent_recipients == {"team-admin@example.com", "team-member@example.com"}
    assert all(
        m["subject"] == "[TeamNotifyCo] Task updated: Build onboarding"
        for m in email_service.SENT_EMAILS
    )
    assert all("/startup/tasks" in m["body"] for m in email_service.SENT_EMAILS)

    # 2. No-op update does NOT send duplicate notification
    noop_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}",
        json={"title": "Build onboarding"},
        headers=owner["headers"],
    )
    assert noop_resp.status_code == 200, noop_resp.text
    assert len(await _notifs_for(db_session, member["id"], event_key="task_updated")) == 1

    # 3. Real update, move, and delete by admin_member -> notifies owner + member, excludes admin_member + viewer
    upd_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}",
        json={"priority": "high"},
        headers=admin_member["headers"],
    )
    assert upd_resp.status_code == 200, upd_resp.text
    move_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}/move",
        json={"status": "done"},
        headers=admin_member["headers"],
    )
    assert move_resp.status_code == 200, move_resp.text
    del_resp = await client.delete(
        f"/api/v1/organizations/{org['id']}/tasks/{task_id}",
        headers=admin_member["headers"],
    )
    assert del_resp.status_code == 204, del_resp.text

    assert len(await _notifs_for(db_session, owner["id"], event_key="task_updated")) == 3
    assert len(await _notifs_for(db_session, member["id"], event_key="task_updated")) == 4
    assert len(await _notifs_for(db_session, admin_member["id"], event_key="task_updated")) == 1
    assert await _notifs_for(db_session, viewer["id"], event_key="task_updated") == []

    # 4. Milestone create, name-only update, and delete -> notifies non-viewer team, excludes actor & viewer
    ms_create = await client.post(
        f"/api/v1/organizations/{org['id']}/milestones",
        json={
            "name": "Beta Launch",
            "target_date": (date.today() + timedelta(days=14)).isoformat(),
        },
        headers=owner["headers"],
    )
    assert ms_create.status_code == 201, ms_create.text
    ms_id = ms_create.json()["id"]

    ms_upd = await client.patch(
        f"/api/v1/organizations/{org['id']}/milestones/{ms_id}",
        json={"name": "Public Beta Launch"},
        headers=owner["headers"],
    )
    assert ms_upd.status_code == 200, ms_upd.text

    ms_del = await client.delete(
        f"/api/v1/organizations/{org['id']}/milestones/{ms_id}",
        headers=owner["headers"],
    )
    assert ms_del.status_code == 204, ms_del.text

    assert await _notifs_for(db_session, owner["id"], event_key="milestone_updated") == []
    assert await _notifs_for(db_session, viewer["id"], event_key="milestone_updated") == []
    assert len(await _notifs_for(db_session, admin_member["id"], event_key="milestone_updated")) == 3
    assert len(await _notifs_for(db_session, member["id"], event_key="milestone_updated")) == 3


@pytest.mark.asyncio
async def test_task_and_milestone_actions_succeed_when_notify_fails(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import milestone_service, task_service

    owner = await _signup_verified(client, db_session, "resilient-owner@example.com")
    member = await _signup_verified(client, db_session, "resilient-member@example.com")
    org = await _create_org(client, owner, name="ResilientCo")
    await _invite_and_accept(client, owner, member, org["id"], role="member")

    async def _boom(*args, **kwargs):  # noqa: ANN002, ANN003
        raise RuntimeError("Notification subsystem unavailable")

    monkeypatch.setattr(task_service, "notify", _boom)
    monkeypatch.setattr(milestone_service, "notify", _boom)

    t_create = await client.post(
        f"/api/v1/organizations/{org['id']}/tasks",
        json={"title": "Resilient task"},
        headers=owner["headers"],
    )
    assert t_create.status_code == 201, t_create.text
    tid = t_create.json()["id"]

    t_upd = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{tid}",
        json={"priority": "urgent"},
        headers=owner["headers"],
    )
    assert t_upd.status_code == 200, t_upd.text

    t_move = await client.patch(
        f"/api/v1/organizations/{org['id']}/tasks/{tid}/move",
        json={"status": "in_progress"},
        headers=owner["headers"],
    )
    assert t_move.status_code == 200, t_move.text

    t_del = await client.delete(
        f"/api/v1/organizations/{org['id']}/tasks/{tid}",
        headers=owner["headers"],
    )
    assert t_del.status_code == 204, t_del.text

    m_create = await client.post(
        f"/api/v1/organizations/{org['id']}/milestones",
        json={
            "name": "Resilient milestone",
            "target_date": (date.today() + timedelta(days=10)).isoformat(),
        },
        headers=owner["headers"],
    )
    assert m_create.status_code == 201, m_create.text
    mid = m_create.json()["id"]

    m_upd = await client.patch(
        f"/api/v1/organizations/{org['id']}/milestones/{mid}",
        json={"name": "Resilient milestone v2"},
        headers=owner["headers"],
    )
    assert m_upd.status_code == 200, m_upd.text

    m_del = await client.delete(
        f"/api/v1/organizations/{org['id']}/milestones/{mid}",
        headers=owner["headers"],
    )
    assert m_del.status_code == 204, m_del.text


# ---------------------------------------------------------------------------
# 3. Readiness events
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_readiness_submitted_signed_off_and_rejected_notifications(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    await readiness_service.bootstrap_criteria(db_session)
    criterion = (
        await db_session.execute(
            select(ReadinessCriterion).order_by(ReadinessCriterion.display_order)
        )
    ).scalars().first()
    assert criterion is not None

    owner = await _signup_verified(client, db_session, "ready-owner@example.com")
    org_admin = await _signup_verified(client, db_session, "ready-orgadmin@example.com")
    org_member = await _signup_verified(client, db_session, "ready-member@example.com")
    org = await _create_org(client, owner, name="ReadyCo")
    await _invite_and_accept(client, owner, org_admin, org["id"], role="admin")
    await _invite_and_accept(client, owner, org_member, org["id"], role="member")

    platform_admin = await create_admin(db_session, "platform-admin@example.com", "manager")
    admin_session = await sign_in(client, "platform-admin@example.com")

    # Add evidence & submit -> notifies platform_admin
    patch_resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/readiness/{criterion.id}",
        json={"evidence": "Incorporation certificate uploaded."},
        headers=owner["headers"],
    )
    assert patch_resp.status_code == 200, patch_resp.text

    submit_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/readiness/{criterion.id}/submit",
        headers=owner["headers"],
    )
    assert submit_resp.status_code == 200, submit_resp.text

    sub_notifs = await _notifs_for(
        db_session, platform_admin.id, event_key="readiness_submitted"
    )
    assert len(sub_notifs) == 1
    assert sub_notifs[0].action_url == "/admin/dashboard"

    # Reject -> notifies org owner & org_admin, NOT org_member
    rej_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/readiness/{criterion.id}/reject",
        json={"reason": "Missing signature page"},
        headers=admin_session.headers,
    )
    assert rej_resp.status_code == 200, rej_resp.text

    assert len(await _notifs_for(db_session, owner["id"], event_key="readiness_rejected")) == 1
    assert len(await _notifs_for(db_session, org_admin["id"], event_key="readiness_rejected")) == 1
    assert await _notifs_for(db_session, org_member["id"], event_key="readiness_rejected") == []

    # Re-submit & sign-off -> notifies org owner & org_admin, NOT org_member
    resubmit = await client.post(
        f"/api/v1/organizations/{org['id']}/readiness/{criterion.id}/submit",
        headers=owner["headers"],
    )
    assert resubmit.status_code == 200, resubmit.text

    sign_resp = await client.post(
        f"/api/v1/organizations/{org['id']}/readiness/{criterion.id}/sign-off",
        headers=admin_session.headers,
    )
    assert sign_resp.status_code == 200, sign_resp.text

    owner_signed = await _notifs_for(
        db_session, owner["id"], event_key="readiness_signed_off"
    )
    admin_signed = await _notifs_for(
        db_session, org_admin["id"], event_key="readiness_signed_off"
    )
    assert len(owner_signed) == 1
    assert len(admin_signed) == 1
    assert owner_signed[0].action_url == "/startup/readiness"
    assert await _notifs_for(db_session, org_member["id"], event_key="readiness_signed_off") == []


# ---------------------------------------------------------------------------
# 4. Auth security events (mandatory + no secrets)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_auth_security_events_mandatory_and_no_secrets(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    user = await _signup_verified(client, db_session, "sec-user@example.com")

    # 1. Login emits account_new_signin
    signin_notifs = await _notifs_for(
        db_session, user["id"], event_key="account_new_signin"
    )
    assert len(signin_notifs) == 1
    assert signin_notifs[0].category == "account_security"
    assert signin_notifs[0].is_urgent is True
    _assert_no_secrets_in_notif(signin_notifs[0], [PASSWORD])

    # 2. Change password emits password_changed
    chg_pw = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=user["headers"],
    )
    assert chg_pw.status_code == 200, chg_pw.text
    pw_notifs = await _notifs_for(db_session, user["id"], event_key="password_changed")
    assert len(pw_notifs) == 1
    _assert_no_secrets_in_notif(pw_notifs[0], [PASSWORD, NEW_PASSWORD])

    # 3. Reset password emits password_changed (and no reset token in notification)
    forgot = await client.post(
        "/api/v1/auth/forgot-password", json={"email": user["email"]}
    )
    assert forgot.status_code == 200, forgot.text
    reset_token = _extract_reset_token()
    reset_pw = await client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": PASSWORD},
    )
    assert reset_pw.status_code == 200, reset_pw.text
    pw_notifs_after = await _notifs_for(
        db_session, user["id"], event_key="password_changed"
    )
    assert len(pw_notifs_after) == 2
    for n in pw_notifs_after:
        _assert_no_secrets_in_notif(n, [PASSWORD, NEW_PASSWORD, reset_token])

    # Re-login after reset (reset revokes sessions)
    relogin = await client.post(
        "/api/v1/auth/login", json={"email": user["email"], "password": PASSWORD}
    )
    assert relogin.status_code == 200, relogin.text
    auth_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}

    # 4. Verify account_security is mandatory (cannot opt out via preferences)
    opt_out = await client.patch(
        "/api/v1/users/me/notification-preferences",
        json={
            "items": [
                {"category": "account_security", "channel": "email", "is_enabled": False}
            ]
        },
        headers=auth_headers,
    )
    assert opt_out.status_code == 422

    # 5. Change email emits email_changed and queues email delivery + background job
    deliveries_before = len(
        (await db_session.execute(select(NotificationDelivery))).scalars().all()
    )
    chg_email = await client.post(
        "/api/v1/auth/change-email",
        json={"new_email": "sec-user-new@example.com", "current_password": PASSWORD},
        headers=auth_headers,
    )
    assert chg_email.status_code == 200, chg_email.text
    otp_code = _extract_code()

    email_notifs = await _notifs_for(db_session, user["id"], event_key="email_changed")
    assert len(email_notifs) == 1
    assert email_notifs[0].category == "account_security"
    _assert_no_secrets_in_notif(email_notifs[0], [PASSWORD, otp_code])

    deliveries_after = (
        await db_session.execute(
            select(NotificationDelivery).where(
                NotificationDelivery.notification_id == email_notifs[0].id
            )
        )
    ).scalars().all()
    assert len(deliveries_after) == 1
    assert deliveries_after[0].status == "queued"
    assert len(
        (await db_session.execute(select(NotificationDelivery))).scalars().all()
    ) > deliveries_before


# ---------------------------------------------------------------------------
# 5. Cross-org isolation & optional opt-out
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cross_org_isolation_and_tasks_workspace_email_opt_out(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner_a = await _signup_verified(client, db_session, "iso-ownera@example.com")
    member_a = await _signup_verified(client, db_session, "iso-membera@example.com")
    owner_b = await _signup_verified(client, db_session, "iso-ownerb@example.com")
    org_a = await _create_org(client, owner_a, name="OrgAlpha")
    await _create_org(client, owner_b, name="OrgBeta")

    await _invite_and_accept(client, owner_a, member_a, org_a["id"], role="member")

    # member_a opts out of tasks_workspace email notifications
    pref_resp = await client.patch(
        "/api/v1/users/me/notification-preferences",
        json={
            "items": [
                {"category": "tasks_workspace", "channel": "email", "is_enabled": False}
            ]
        },
        headers=member_a["headers"],
    )
    assert pref_resp.status_code == 200, pref_resp.text

    jobs_before = len((await db_session.execute(select(BackgroundJob))).scalars().all())
    deliveries_before = len(
        (await db_session.execute(select(NotificationDelivery))).scalars().all()
    )

    # Create task in OrgAlpha assigned to member_a
    task_resp = await client.post(
        f"/api/v1/organizations/{org_a['id']}/tasks",
        json={"title": "Isolated task", "assignee_id": str(member_a["id"])},
        headers=owner_a["headers"],
    )
    assert task_resp.status_code == 201, task_resp.text

    # member_a gets in-app notification, but NO email delivery or job is queued
    member_notifs = await _notifs_for(
        db_session, member_a["id"], event_key="task_assigned"
    )
    assert len(member_notifs) == 1
    assert (
        len((await db_session.execute(select(NotificationDelivery))).scalars().all())
        == deliveries_before
    )
    assert (
        len((await db_session.execute(select(BackgroundJob))).scalars().all())
        == jobs_before
    )

    # owner_b (different org) receives ZERO notifications from OrgAlpha activity
    owner_b_notifs = [
        n
        for n in await _notifs_for(db_session, owner_b["id"])
        if n.event_key != "account_new_signin"
    ]
    assert owner_b_notifs == []
