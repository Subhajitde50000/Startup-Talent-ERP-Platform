"""Tests for Step 9f: engagement requests and meetings.

Covers: happy paths (request lifecycle, decline hides reason from
startup view, withdraw, meeting lifecycle), validation errors, 401,
403 (viewer write), 404 for wrong organization (no existence oracle),
cross-organization reference attempts (deal/request refs),
mass-assignment attempts on server-controlled fields, lazy request
expiry, D5 re-proposal of confirmed meetings, and activity rows.
"""

import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activity import ActivityEvent, ActivityEventType
from app.models.investor_engagement import (
    InvestorEngagementRequest,
    RequestStatus,
)

PASSWORD = "Str0ng!Password99"


def _extract_code(email: str) -> str:
    from app.services import email_service

    for email_row in reversed(email_service.SENT_EMAILS):
        if email_row.get("to") != email:
            continue
        if "verification code" not in email_row.get("subject", ""):
            continue
        match = re.search(r"(\d{6})", email_row.get("body", ""))
        assert match, f"no 6-digit code in email body: {email_row.get('body')!r}"
        return match.group(1)
    raise AssertionError(f"expected a verification email for {email}")


async def _signup_verified(client: AsyncClient, email: str, role: str = "startup") -> dict:
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "display_name": email.split("@")[0].title(),
            "role": role,
        },
    )
    assert resp.status_code == 201, resp.text
    code = _extract_code(email)
    verify = await client.post(
        "/api/v1/auth/verify-email", json={"email": email, "code": code}
    )
    assert verify.status_code == 200, verify.text
    login = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert login.status_code == 200, login.text
    return {
        "email": email,
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


async def _create_org(client: AsyncClient, auth: dict, *, name: str, type_: str) -> dict:
    resp = await client.post(
        "/api/v1/organizations",
        json={"name": name, "type": type_},
        headers=auth["headers"],
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _invite_member(
    client: AsyncClient, owner: dict, invitee: dict, org: dict, role: str = "member"
) -> None:
    resp = await client.post(
        f"/api/v1/organizations/{org['id']}/invites",
        json={"email": invitee["email"], "role": role},
        headers=owner["headers"],
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["token"]
    accept = await client.post(
        f"/api/v1/invites/{token}/accept", headers=invitee["headers"]
    )
    assert accept.status_code == 200, accept.text


async def _make_investor_firm(client: AsyncClient, suffix: str = "") -> dict:
    owner = await _signup_verified(client, f"eg-invowner{suffix}@test.dev", role="investor")
    member = await _signup_verified(client, f"eg-invmember{suffix}@test.dev", role="investor")
    viewer = await _signup_verified(client, f"eg-invviewer{suffix}@test.dev", role="investor")
    org = await _create_org(client, owner, name=f"Zenith{suffix or ''}", type_="investor_firm")
    await _invite_member(client, owner, member, org, role="member")
    await _invite_member(client, owner, viewer, org, role="viewer")
    return {"owner": owner, "member": member, "viewer": viewer, "org": org}


async def _make_startup(client: AsyncClient, suffix: str = "") -> dict:
    founder = await _signup_verified(client, f"eg-founder{suffix}@test.dev", role="startup")
    org = await _create_org(client, founder, name=f"Acme{suffix or ''}", type_="startup")
    resp = await client.patch(
        f"/api/v1/organizations/{org['id']}/startup-profile",
        json={"profile_visibility": "public"},
        headers=founder["headers"],
    )
    assert resp.status_code == 200, resp.text
    return {"founder": founder, "org": org}


async def _user_id(client: AsyncClient, headers: dict) -> uuid.UUID:
    resp = await client.get("/api/v1/users/me", headers=headers)
    resp.raise_for_status()
    return uuid.UUID(resp.json()["id"])


async def _create_request(
    client: AsyncClient, headers: dict, startup_org_id: str, **overrides
):
    payload = {
        "startup_org_id": startup_org_id,
        "kind": "intro",
        "ask": "Would you be open to a conversation?",
        "message": "We invest in early-stage SaaS.",
    }
    payload.update(overrides)
    return await client.post("/api/v1/investors/requests", json=payload, headers=headers)


async def _create_meeting(
    client: AsyncClient, headers: dict, startup_org_id: str, **overrides
):
    payload = {
        "startup_org_id": startup_org_id,
        "meeting_type": "intro_call",
        "scheduled_at": (datetime.now(UTC) + timedelta(days=3)).isoformat(),
        "duration_minutes": 30,
    }
    payload.update(overrides)
    return await client.post("/api/v1/investors/meetings", json=payload, headers=headers)


# --- requests --------------------------------------------------------------


async def test_request_lifecycle(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="a")
    startup = await _make_startup(client, suffix="a")

    resp = await _create_request(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["status"] == "pending"
    assert body["investor_org_id"] == firm["org"]["id"]
    assert body["startup_org_id"] == startup["org"]["id"]
    assert body["expires_on"] is not None
    assert body["owner_id"] == str(await _user_id(client, firm["owner"]["headers"]))

    # startup sees it (no decline_reason on the startup view)
    resp = await client.get(
        f"/api/v1/organizations/{startup['org']['id']}/investor-requests",
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    items = resp.json()["items"]
    assert len(items) == 1
    assert items[0]["id"] == body["id"]
    assert "decline_reason" not in items[0]

    # startup accepts
    resp = await client.post(
        f"/api/v1/organizations/{startup['org']['id']}/investor-requests/{body['id']}/respond",
        json={"decision": "accept", "response_note": "Yes, let's talk."},
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "accepted"

    # investor sees the response
    resp = await client.get(
        f"/api/v1/investors/requests/{body['id']}",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["response_note"] == "Yes, let's talk."

    # terminal: cannot withdraw an accepted request
    resp = await client.post(
        f"/api/v1/investors/requests/{body['id']}/withdraw",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 409


async def test_request_decline_hides_reason_from_startup(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="b")
    startup = await _make_startup(client, suffix="b")

    resp = await _create_request(
        client, firm["owner"]["headers"], startup["org"]["id"], kind="information"
    )
    assert resp.status_code == 201, resp.text
    request_id = resp.json()["id"]

    resp = await client.post(
        f"/api/v1/organizations/{startup['org']['id']}/investor-requests/{request_id}/respond",
        json={"decision": "decline", "decline_reason": "Not a fit for this quarter."},
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "declined"
    assert "decline_reason" not in resp.json()

    # the investor's own view DOES include the private reason
    resp = await client.get(
        f"/api/v1/investors/requests/{request_id}",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["decline_reason"] == "Not a fit for this quarter."


async def test_request_withdraw_and_duplicate(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="c")
    startup = await _make_startup(client, suffix="c")

    resp = await _create_request(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    request_id = resp.json()["id"]

    # duplicate open request of same kind -> 409
    resp = await _create_request(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 409

    # withdraw
    resp = await client.post(
        f"/api/v1/investors/requests/{request_id}/withdraw",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "withdrawn"

    # now a new request is allowed
    resp = await _create_request(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text


async def test_request_lazy_expiry(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    firm = await _make_investor_firm(client, suffix="d")
    startup = await _make_startup(client, suffix="d")

    resp = await _create_request(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    request_id = uuid.UUID(resp.json()["id"])

    # force the expiry into the past
    result = await db_session.execute(
        select(InvestorEngagementRequest).where(
            InvestorEngagementRequest.id == request_id
        )
    )
    request = result.scalar_one()
    request.expires_on = datetime.now(UTC) - timedelta(days=1)
    await db_session.commit()
    # end this session's transaction: the shared in-memory connection
    # means an open transaction here would swallow the client's expiry commit
    await db_session.rollback()

    # next read expires it
    resp = await client.get("/api/v1/investors/requests", headers=firm["owner"]["headers"])
    assert resp.status_code == 200, resp.text
    assert resp.json()["items"][0]["status"] == "expired"

    # end the stale read snapshot held by this session and drop the
    # identity-mapped object so the next select re-reads from the DB
    await db_session.rollback()
    db_session.expire_all()
    result = await db_session.execute(
        select(InvestorEngagementRequest).where(
            InvestorEngagementRequest.id == request_id
        )
    )
    assert result.scalar_one().status == RequestStatus.expired


# --- meetings ---------------------------------------------------------------


async def test_meeting_lifecycle_and_reproposal(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="e")
    startup = await _make_startup(client, suffix="e")

    resp = await _create_meeting(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    meeting = resp.json()
    assert meeting["status"] == "proposed"
    assert meeting["organizer_org_id"] == firm["org"]["id"]

    # confirm
    # startup confirms investor's proposal (investor cannot self-confirm)
    resp = await client.post(
        f"/api/v1/organizations/{startup['org']['id']}/investor-meetings/{meeting['id']}/status",
        json={"status": "confirmed"},
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "confirmed"

    # startup re-schedules -> D5 re-proposal back to proposed
    new_time = (datetime.now(UTC) + timedelta(days=5)).isoformat()
    resp = await client.patch(
        f"/api/v1/organizations/{startup['org']['id']}/investor-meetings/{meeting['id']}",
        json={"scheduled_at": new_time},
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "proposed"

    # complete
    resp = await client.post(
        f"/api/v1/investors/meetings/{meeting['id']}/status",
        json={"status": "completed"},
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "completed"

    # terminal
    resp = await client.post(
        f"/api/v1/investors/meetings/{meeting['id']}/status",
        json={"status": "cancelled"},
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 409


# --- security --------------------------------------------------------------


async def test_engagement_401(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/investors/requests")
    assert resp.status_code == 401
    resp = await client.post("/api/v1/investors/meetings", json={})
    assert resp.status_code == 401


async def test_engagement_viewer_forbidden(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="f")
    startup = await _make_startup(client, suffix="f")

    # founder creates
    resp = await _create_request(client, firm["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    request_id = resp.json()["id"]

    # viewer cannot create or withdraw
    resp = await _create_request(client, firm["viewer"]["headers"], startup["org"]["id"])
    assert resp.status_code == 403
    resp = await client.post(
        f"/api/v1/investors/requests/{request_id}/withdraw",
        headers=firm["viewer"]["headers"],
    )
    assert resp.status_code == 403
    # viewer CAN read
    resp = await client.get("/api/v1/investors/requests", headers=firm["viewer"]["headers"])
    assert resp.status_code == 200


async def test_engagement_cross_org_404(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="g")
    other = await _make_investor_firm(client, suffix="g2")
    startup = await _make_startup(client, suffix="g")

    # other investor creates a request against the same startup
    resp = await _create_request(client, other["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    foreign_id = resp.json()["id"]

    # our investor gets 404 (no existence oracle)
    resp = await client.get(
        f"/api/v1/investors/requests/{foreign_id}",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 404
    resp = await client.post(
        f"/api/v1/investors/requests/{foreign_id}/withdraw",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 404

    # meetings too
    resp = await _create_meeting(client, other["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    foreign_meeting = resp.json()["id"]
    resp = await client.get(
        f"/api/v1/investors/meetings/{foreign_meeting}",
        headers=firm["owner"]["headers"],
    )
    assert resp.status_code == 404


async def test_engagement_startup_cross_org_404(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="h")
    startup = await _make_startup(client, suffix="h")
    other_startup = await _make_startup(client, suffix="h2")

    # a request sent to the OTHER startup cannot be responded to here
    resp = await _create_request(client, firm["owner"]["headers"], other_startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    foreign_id = resp.json()["id"]

    resp = await client.post(
        f"/api/v1/organizations/{startup['org']['id']}/investor-requests/{foreign_id}/respond",
        json={"decision": "accept"},
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 404
    resp = await client.get(
        f"/api/v1/organizations/{startup['org']['id']}/investor-requests/{foreign_id}",
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 404


async def test_engagement_validation_errors(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="i")
    startup = await _make_startup(client, suffix="i")
    headers = firm["owner"]["headers"]
    org_id = startup["org"]["id"]

    # bad kind
    resp = await _create_request(client, headers, org_id, kind="bogus")
    assert resp.status_code == 422
    # blank ask
    resp = await _create_request(client, headers, org_id, ask="   ")
    assert resp.status_code == 422
    # ask too long
    resp = await _create_request(client, headers, org_id, ask="x" * 201)
    assert resp.status_code == 422
    # expires_in_days bounds
    resp = await _create_request(client, headers, org_id, expires_in_days=0)
    assert resp.status_code == 422
    resp = await _create_request(client, headers, org_id, expires_in_days=31)
    assert resp.status_code == 422

    # meeting validation
    resp = await _create_meeting(
        client, headers, org_id, duration_minutes=10, meeting_type="bogus"
    )
    assert resp.status_code == 422
    resp = await _create_meeting(client, headers, org_id, duration_minutes=500)
    assert resp.status_code == 422
    resp = await _create_meeting(client, headers, org_id, scheduled_at="not-a-date")
    assert resp.status_code == 422

    # unknown startup org
    resp = await _create_request(client, headers, str(uuid.uuid4()))
    assert resp.status_code == 404

    # respond with bogus decision
    resp = await _create_request(client, headers, org_id)
    assert resp.status_code == 201, resp.text
    resp = await client.post(
        f"/api/v1/organizations/{org_id}/investor-requests/{resp.json()['id']}/respond",
        json={"decision": "maybe"},
        headers=startup["founder"]["headers"],
    )
    assert resp.status_code == 422


async def test_engagement_mass_assignment_attempts(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="j")
    startup = await _make_startup(client, suffix="j")
    headers = firm["owner"]["headers"]

    # server-controlled fields are forbidden in create bodies
    resp = await client.post(
        "/api/v1/investors/requests",
        json={
            "startup_org_id": startup["org"]["id"],
            "kind": "intro",
            "ask": "Hello?",
            "status": "accepted",
            "investor_org_id": str(uuid.uuid4()),
            "owner_id": str(uuid.uuid4()),
            "created_at": "2020-01-01T00:00:00Z",
        },
        headers=headers,
    )
    assert resp.status_code == 422

    resp = await _create_request(client, headers, startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    request_id = resp.json()["id"]

    # status is not writable via PATCH
    resp = await client.patch(
        f"/api/v1/investors/requests/{request_id}",
        json={"status": "accepted", "ask": "still here?"},
        headers=headers,
    )
    assert resp.status_code == 422

    resp = await _create_meeting(client, headers, startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    meeting_id = resp.json()["id"]
    resp = await client.post(
        f"/api/v1/investors/meetings/{meeting_id}/status",
        json={"status": "confirmed", "organizer_org_id": str(uuid.uuid4())},
        headers=headers,
    )
    assert resp.status_code == 422


async def test_engagement_reference_validation(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="k")
    other = await _make_investor_firm(client, suffix="k2")
    startup = await _make_startup(client, suffix="k")
    headers = firm["owner"]["headers"]

    # deal_id must be a live deal of this firm
    resp = await _create_request(
        client, headers, startup["org"]["id"], deal_id=str(uuid.uuid4())
    )
    assert resp.status_code == 422

    # meeting request_id must be a live request of this firm
    resp = await _create_request(client, other["owner"]["headers"], startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    foreign_request = resp.json()["id"]

    resp = await _create_meeting(
        client, headers, startup["org"]["id"], request_id=str(foreign_request)
    )
    assert resp.status_code == 422


async def test_engagement_investor_meets_itself_rejected(client: AsyncClient) -> None:
    firm = await _make_investor_firm(client, suffix="l")
    headers = firm["owner"]["headers"]

    # an investor firm cannot send itself a request or schedule a meeting
    resp = await _create_request(client, headers, firm["org"]["id"])
    assert resp.status_code in (400, 404, 422)
    resp = await _create_meeting(client, headers, firm["org"]["id"])
    assert resp.status_code in (400, 404, 422)


async def test_engagement_activity_rows(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    firm = await _make_investor_firm(client, suffix="m")
    startup = await _make_startup(client, suffix="m")
    headers = firm["owner"]["headers"]

    resp = await _create_request(client, headers, startup["org"]["id"])
    assert resp.status_code == 201, resp.text
    request_id = uuid.UUID(resp.json()["id"])
    resp = await _create_meeting(client, headers, startup["org"]["id"])
    meeting_id = uuid.UUID(resp.json()["id"])

    result = await db_session.execute(
        select(ActivityEvent).where(
            ActivityEvent.entity_type == "engagement_request",
            ActivityEvent.entity_id == request_id,
        )
    )
    events = result.scalars().all()
    assert any(
        e.event_type == ActivityEventType.engagement_request_created.value for e in events
    )

    result = await db_session.execute(
        select(ActivityEvent).where(
            ActivityEvent.entity_type == "meeting",
            ActivityEvent.entity_id == meeting_id,
        )
    )
    events = result.scalars().all()
    assert any(e.event_type == ActivityEventType.meeting_created.value for e in events)


async def test_engagement_no_investor_org_404(client: AsyncClient) -> None:
    user = await _signup_verified(client, "eg-noorg@test.dev", role="startup")
    resp = await client.get("/api/v1/investors/requests", headers=user["headers"])
    assert resp.status_code == 404


async def test_investor_intro_request_notifies_all_active_startup_team_members(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import BackgroundTasks

    from app.models.notification import Notification
    from app.services import email_service
    from app.tests.conftest import TestSessionFactory
    from app.workers.notification_worker import flush_email_outbox, process_pending_jobs

    scheduled_tasks: list[object] = []
    real_add_task = BackgroundTasks.add_task

    def _spy_add_task(self, func, *args, **kwargs):
        scheduled_tasks.append(func)
        return real_add_task(self, func, *args, **kwargs)

    monkeypatch.setattr(BackgroundTasks, "add_task", _spy_add_task)

    firm = await _make_investor_firm(client, suffix="intro1")
    startup = await _make_startup(client, suffix="intro1")
    org_id = startup["org"]["id"]

    async def _join_startup(email: str, role: str) -> dict:
        inv = await client.post(
            f"/api/v1/organizations/{org_id}/invites",
            json={"email": email, "role": role},
            headers=startup["founder"]["headers"],
        )
        assert inv.status_code == 201, inv.text
        u = await _signup_verified(client, email, role="startup")
        acc = await client.post(
            f"/api/v1/invites/{inv.json()['token']}/accept", headers=u["headers"]
        )
        assert acc.status_code == 200, acc.text
        u["id"] = (await client.get("/api/v1/users/me", headers=u["headers"])).json()["id"]
        return u

    startup_owner_id = (
        await client.get("/api/v1/users/me", headers=startup["founder"]["headers"])
    ).json()["id"]
    member = await _join_startup("eg-intro-m@test.dev", "member")
    viewer = await _join_startup("eg-intro-v@test.dev", "viewer")
    investor_owner_id = (
        await client.get("/api/v1/users/me", headers=firm["owner"]["headers"])
    ).json()["id"]

    async with TestSessionFactory() as session:
        await process_pending_jobs(session, limit=50)
    email_service.clear_sent_emails()
    scheduled_tasks.clear()

    resp = await _create_request(
        client, firm["owner"]["headers"], org_id, kind="intro"
    )
    assert resp.status_code == 201, resp.text
    req_id = resp.json()["id"]
    assert flush_email_outbox in scheduled_tasks

    async with TestSessionFactory() as session:
        notifs = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key == "investor_intro_requested",
                    Notification.entity_id == req_id,
                )
            )
        ).scalars().all()

        assert {str(n.user_id) for n in notifs} == {
            startup_owner_id,
            member["id"],
            viewer["id"],
        }
        assert all(str(n.user_id) != investor_owner_id for n in notifs)
        for n in notifs:
            assert n.action_url == "/startup/investors/pipeline"
            assert n.title == "New investor introduction request"
            assert firm["org"]["name"] in (n.detail or "")
            assert startup["org"]["name"] in (n.detail or "")
            assert n.dedupe_key == f"investor_intro_requested:{req_id}:{n.user_id}"

        processed = await process_pending_jobs(session, limit=20)
        assert processed == 3

    expected_subj = (
        f"[{startup['org']['name']}] New investor introduction request from {firm['org']['name']}"
    )
    intro_emails = [m for m in email_service.SENT_EMAILS if m["subject"] == expected_subj]
    assert {m["to"] for m in intro_emails} == {
        startup["founder"]["email"],
        member["email"],
        viewer["email"],
    }
    for mail in intro_emails:
        assert "/startup/investors/pipeline" in mail["body"]

    # Duplicate intro request (409) and non-intro kind ('meeting') do not send investor_intro_requested.
    dup = await _create_request(client, firm["owner"]["headers"], org_id, kind="intro")
    assert dup.status_code == 409
    meeting_req = await _create_request(
        client, firm["owner"]["headers"], org_id, kind="meeting"
    )
    assert meeting_req.status_code == 201, meeting_req.text

    async with TestSessionFactory() as session:
        all_intro = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key == "investor_intro_requested",
                )
            )
        ).scalars().all()
        assert len(all_intro) == 3


async def test_investor_intro_request_succeeds_even_if_notify_fails(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import engagement_service

    firm = await _make_investor_firm(client, suffix="introres")
    startup = await _make_startup(client, suffix="introres")

    async def _boom(*args, **kwargs):
        raise RuntimeError("simulated notification failure")

    monkeypatch.setattr(engagement_service, "notify", _boom)

    resp = await _create_request(
        client, firm["owner"]["headers"], startup["org"]["id"], kind="intro"
    )
    assert resp.status_code == 201, resp.text


async def test_startup_respond_to_intro_notifies_investor_accept_and_decline(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import BackgroundTasks

    from app.models.notification import Notification
    from app.services import email_service
    from app.tests.conftest import TestSessionFactory
    from app.workers.notification_worker import flush_email_outbox, process_pending_jobs

    scheduled_tasks: list[object] = []
    real_add_task = BackgroundTasks.add_task

    def _spy_add_task(self, func, *args, **kwargs):
        scheduled_tasks.append(func)
        return real_add_task(self, func, *args, **kwargs)

    monkeypatch.setattr(BackgroundTasks, "add_task", _spy_add_task)

    firm = await _make_investor_firm(client, suffix="resp1")
    s_acc = await _make_startup(client, suffix="respacc")
    s_dec = await _make_startup(client, suffix="respdec")

    inv_id = (await client.get("/api/v1/users/me", headers=firm["owner"]["headers"])).json()["id"]

    r1 = await _create_request(client, firm["owner"]["headers"], s_acc["org"]["id"], kind="intro")
    assert r1.status_code == 201, r1.text
    r1_id = r1.json()["id"]

    r2 = await _create_request(client, firm["owner"]["headers"], s_dec["org"]["id"], kind="intro")
    assert r2.status_code == 201, r2.text
    r2_id = r2.json()["id"]

    r_meet = await _create_request(
        client, firm["owner"]["headers"], s_acc["org"]["id"], kind="meeting"
    )
    assert r_meet.status_code == 201, r_meet.text
    r_meet_id = r_meet.json()["id"]

    async with TestSessionFactory() as session:
        await process_pending_jobs(session, limit=50)
    email_service.clear_sent_emails()
    scheduled_tasks.clear()

    # 1) Startup accepts intro request
    acc = await client.post(
        f"/api/v1/organizations/{s_acc['org']['id']}/investor-requests/{r1_id}/respond",
        json={"decision": "accept", "response_note": "Happy to chat next week."},
        headers=s_acc["founder"]["headers"],
    )
    assert acc.status_code == 200, acc.text
    assert flush_email_outbox in scheduled_tasks

    # Duplicate respond (409) sends nothing
    dup = await client.post(
        f"/api/v1/organizations/{s_acc['org']['id']}/investor-requests/{r1_id}/respond",
        json={"decision": "accept"},
        headers=s_acc["founder"]["headers"],
    )
    assert dup.status_code == 409

    # 2) Startup declines intro request
    scheduled_tasks.clear()
    dec = await client.post(
        f"/api/v1/organizations/{s_dec['org']['id']}/investor-requests/{r2_id}/respond",
        json={"decision": "decline", "decline_reason": "Raising later"},
        headers=s_dec["founder"]["headers"],
    )
    assert dec.status_code == 200, dec.text
    assert flush_email_outbox in scheduled_tasks

    # 3) Non-intro (meeting) accept must not send investor_intro_accepted
    meet_acc = await client.post(
        f"/api/v1/organizations/{s_acc['org']['id']}/investor-requests/{r_meet_id}/respond",
        json={"decision": "accept"},
        headers=s_acc["founder"]["headers"],
    )
    assert meet_acc.status_code == 200, meet_acc.text

    async with TestSessionFactory() as session:
        rows = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key.in_(
                        ["investor_intro_accepted", "investor_intro_declined"]
                    )
                )
            )
        ).scalars().all()

        assert len(rows) == 2
        by_event = {r.event_key: r for r in rows}

        acc_n = by_event["investor_intro_accepted"]
        assert str(acc_n.user_id) == inv_id
        assert acc_n.entity_id == r1_id
        assert acc_n.action_url == "/investor/requests"
        assert acc_n.title == "Introduction request accepted"
        assert s_acc["org"]["name"] in (acc_n.detail or "")
        assert acc_n.dedupe_key == f"investor_intro_accepted:{r1_id}"

        dec_n = by_event["investor_intro_declined"]
        assert str(dec_n.user_id) == inv_id
        assert dec_n.entity_id == r2_id
        assert dec_n.action_url == "/investor/requests"
        assert dec_n.title == "Introduction request declined"
        assert s_dec["org"]["name"] in (dec_n.detail or "")
        assert "Raising later" not in (dec_n.detail or "")
        assert dec_n.dedupe_key == f"investor_intro_declined:{r2_id}"

        processed = await process_pending_jobs(session, limit=20)
        assert processed == 2

    assert {m["to"] for m in email_service.SENT_EMAILS} == {firm["owner"]["email"]}
    subjects = {m["subject"] for m in email_service.SENT_EMAILS}
    assert subjects == {
        f"[{s_acc['org']['name']}] Your introduction request was accepted",
        f"[{s_dec['org']['name']}] Update on your introduction request",
    }
    for mail in email_service.SENT_EMAILS:
        assert "/investor/requests" in mail["body"]


async def test_startup_respond_to_intro_succeeds_even_if_notify_fails(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import engagement_service

    firm = await _make_investor_firm(client, suffix="respres")
    startup = await _make_startup(client, suffix="respres")

    r = await _create_request(
        client, firm["owner"]["headers"], startup["org"]["id"], kind="intro"
    )
    assert r.status_code == 201, r.text
    rid = r.json()["id"]

    real_notify = engagement_service.notify

    async def _flaky_notify(db, event_key, **kwargs):
        if event_key == "investor_intro_accepted":
            raise RuntimeError("simulated notification failure")
        return await real_notify(db, event_key, **kwargs)

    monkeypatch.setattr(engagement_service, "notify", _flaky_notify)

    acc = await client.post(
        f"/api/v1/organizations/{startup['org']['id']}/investor-requests/{rid}/respond",
        json={"decision": "accept"},
        headers=startup["founder"]["headers"],
    )
    assert acc.status_code == 200, acc.text
    assert acc.json()["status"] == "accepted"


async def test_meeting_self_confirm_overlap_past_time_and_can_join(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    from datetime import UTC, datetime, timedelta

    from app.models.investor_engagement import InvestorMeeting

    firm = await _make_investor_firm(client, suffix="p1guard")
    startup = await _make_startup(client, suffix="p1guard")
    org_id = startup["org"]["id"]
    inv_h = firm["owner"]["headers"]
    st_h = startup["founder"]["headers"]

    # Past time is rejected.
    past_iso = (datetime.now(UTC) - timedelta(hours=2)).isoformat()
    bad = await client.post(
        "/api/v1/investors/meetings",
        json={"startup_org_id": org_id, "meeting_type": "intro_call", "scheduled_at": past_iso},
        headers=inv_h,
    )
    assert bad.status_code == 422

    # Investor proposes a future meeting.
    slot1 = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    created = await client.post(
        "/api/v1/investors/meetings",
        json={
            "startup_org_id": org_id,
            "meeting_type": "pitch",
            "scheduled_at": slot1,
            "duration_minutes": 45,
        },
        headers=inv_h,
    )
    assert created.status_code == 201, created.text
    m = created.json()
    mid = m["id"]
    assert m["proposed_by_side"] == "investor"
    assert m["can_confirm"] is False
    assert m["can_join"] is False

    # Overlapping meeting is rejected with 409 SLOT_TAKEN.
    overlap_slot = (datetime.now(UTC) + timedelta(days=2, minutes=15)).isoformat()
    ov = await client.post(
        "/api/v1/investors/meetings",
        json={
            "startup_org_id": org_id,
            "meeting_type": "intro_call",
            "scheduled_at": overlap_slot,
            "duration_minutes": 30,
        },
        headers=inv_h,
    )
    assert ov.status_code == 409
    assert ov.json()["error"]["code"] == "SLOT_TAKEN"

    # Investor cannot self-confirm.
    self_conf = await client.post(
        f"/api/v1/investors/meetings/{mid}/status",
        json={"status": "confirmed"},
        headers=inv_h,
    )
    assert self_conf.status_code == 403

    # Startup confirms.
    st_conf = await client.post(
        f"/api/v1/organizations/{org_id}/investor-meetings/{mid}/status",
        json={"status": "confirmed"},
        headers=st_h,
    )
    assert st_conf.status_code == 200, st_conf.text
    assert st_conf.json()["status"] == "confirmed"

    # Startup reschedules -> proposed, startup cannot self-confirm, investor can.
    slot2 = (datetime.now(UTC) + timedelta(days=3)).isoformat()
    moved = await client.patch(
        f"/api/v1/organizations/{org_id}/investor-meetings/{mid}",
        json={"scheduled_at": slot2},
        headers=st_h,
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["status"] == "proposed"
    assert moved.json()["proposed_by_side"] == "startup"
    assert moved.json()["can_confirm"] is False
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/investor-meetings/{mid}/status",
            json={"status": "confirmed"},
            headers=st_h,
        )
    ).status_code == 403
    inv_conf = await client.post(
        f"/api/v1/investors/meetings/{mid}/status",
        json={"status": "confirmed"},
        headers=inv_h,
    )
    assert inv_conf.status_code == 200, inv_conf.text

    # Confirmed meeting stays joinable past scheduled duration until completed.
    row = await db_session.get(InvestorMeeting, uuid.UUID(mid))
    assert row is not None
    row.scheduled_at = datetime.now(UTC) - timedelta(hours=2)
    await db_session.commit()
    still_open = (
        await client.get(f"/api/v1/investors/meetings/{mid}", headers=inv_h)
    ).json()
    assert still_open["can_join"] is True
    done = await client.post(
        f"/api/v1/investors/meetings/{mid}/status",
        json={"status": "completed"},
        headers=inv_h,
    )
    assert done.status_code == 200, done.text
    assert done.json()["can_join"] is False


async def test_meeting_notifications_all_events(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    from datetime import UTC, datetime, timedelta

    from app.models.notification import Notification, NotificationDelivery

    firm = await _make_investor_firm(client, suffix="p2notif")
    startup = await _make_startup(client, suffix="p2notif")
    org_id = startup["org"]["id"]
    inv_h = firm["owner"]["headers"]
    st_h = startup["founder"]["headers"]
    inv_id = (await client.get("/api/v1/users/me", headers=inv_h)).json()["id"]
    st_id = (await client.get("/api/v1/users/me", headers=st_h)).json()["id"]

    # 1. Investor proposes -> startup notified (in-app + email), not investor.
    slot1 = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    created = await client.post(
        "/api/v1/investors/meetings",
        json={"startup_org_id": org_id, "meeting_type": "intro_call", "scheduled_at": slot1},
        headers=inv_h,
    )
    assert created.status_code == 201, created.text
    mid = created.json()["id"]

    proposed = (
        await db_session.execute(
            select(Notification).where(
                Notification.entity_id == mid,
                Notification.event_key == "investor_meeting_proposed",
            )
        )
    ).scalars().all()
    assert [str(n.user_id) for n in proposed] == [st_id]
    assert inv_id not in {str(n.user_id) for n in proposed}
    assert proposed[0].action_url == "/startup/meetings"

    # 2. Startup confirms -> investor notified.
    conf = await client.post(
        f"/api/v1/organizations/{org_id}/investor-meetings/{mid}/status",
        json={"status": "confirmed"},
        headers=st_h,
    )
    assert conf.status_code == 200, conf.text
    confirmed = (
        await db_session.execute(
            select(Notification).where(
                Notification.entity_id == mid,
                Notification.event_key == "investor_meeting_confirmed",
            )
        )
    ).scalars().all()
    assert inv_id in {str(n.user_id) for n in confirmed}
    assert st_id not in {str(n.user_id) for n in confirmed}
    assert all(n.action_url == "/investor/meetings" for n in confirmed)

    # 3. Startup reschedules -> investor notified.
    slot2 = (datetime.now(UTC) + timedelta(days=4)).isoformat()
    moved = await client.patch(
        f"/api/v1/organizations/{org_id}/investor-meetings/{mid}",
        json={"scheduled_at": slot2},
        headers=st_h,
    )
    assert moved.status_code == 200, moved.text
    resched = (
        await db_session.execute(
            select(Notification).where(
                Notification.entity_id == mid,
                Notification.event_key == "investor_meeting_rescheduled",
            )
        )
    ).scalars().all()
    assert inv_id in {str(n.user_id) for n in resched}
    assert st_id not in {str(n.user_id) for n in resched}

    # 4. Investor marks completed -> startup notified with email delivery queued.
    done = await client.post(
        f"/api/v1/investors/meetings/{mid}/status",
        json={"status": "completed"},
        headers=inv_h,
    )
    assert done.status_code == 200, done.text
    completed = (
        await db_session.execute(
            select(Notification).where(
                Notification.entity_id == mid,
                Notification.event_key == "investor_meeting_completed",
            )
        )
    ).scalars().all()
    assert [str(n.user_id) for n in completed] == [st_id]
    all_notifs = [*proposed, *confirmed, *resched, *completed]
    deliveries = (
        await db_session.execute(
            select(NotificationDelivery).where(
                NotificationDelivery.notification_id.in_([n.id for n in all_notifs])
            )
        )
    ).scalars().all()
    assert len(deliveries) == len(all_notifs)
