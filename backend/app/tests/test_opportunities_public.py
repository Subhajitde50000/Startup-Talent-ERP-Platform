"""Tests for member/startup read-only /api/v1/opportunities endpoints."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.opportunities import Opportunity
from app.tests.admin_helpers import (  # noqa: F401
    ADMIN,
    admin_with_session,
    clock,
    normal_user_headers,
)

BASE = "/api/v1/opportunities"
ADMIN_OP = f"{ADMIN}/opportunities"


def _today():
    return datetime.now(UTC).date()


def _opp(**extra) -> dict:
    return {
        "reason": "Publish test opportunity",
        "name": "DPIIT Seed Fund Scheme",
        "category": "government_grant",
        "provider": "Startup India",
        "support_summary": "Up to INR 50 lakh for proof of concept",
        "grant_amount": "5000000",
        "stages": ["prototype", "idea"],
        "deadline": str(_today() + timedelta(days=30)),
        "verification_source": "dpiit",
        "url": "https://seedfund.startupindia.gov.in",
        "description": "Financial assistance for proof of concept and prototypes.",
        **extra,
    }


async def _create_and_publish(
    client: AsyncClient, manager_headers: dict[str, str], **extra
) -> dict:
    created = await client.post(ADMIN_OP, json=_opp(**extra), headers=manager_headers)
    assert created.status_code == 201, created.text
    oid = created.json()["id"]
    published = await client.patch(
        f"{ADMIN_OP}/{oid}",
        json={"reason": "Go live", "status": "active"},
        headers=manager_headers,
    )
    assert published.status_code == 200, published.text
    return published.json()


@pytest.mark.asyncio
async def test_opportunities_require_auth(client: AsyncClient) -> None:
    r1 = await client.get(BASE)
    assert r1.status_code == 401
    r2 = await client.get(f"{BASE}/{uuid.uuid4()}")
    assert r2.status_code == 401


@pytest.mark.asyncio
async def test_only_active_unexpired_opportunities_visible(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    manager = await admin_with_session(client, db_session, "mgr_opp@example.com", "manager")
    user_headers = await normal_user_headers(client, db_session, "founder_opp@example.com")

    # Draft stays hidden
    draft_resp = await client.post(
        ADMIN_OP, json=_opp(name="Hidden Draft Grant"), headers=manager.headers
    )
    assert draft_resp.status_code == 201
    draft_id = draft_resp.json()["id"]

    # Active listing is visible without admin creator PII
    active = await _create_and_publish(client, manager.headers, name="Live Biotech Grant", category="biotech_healthtech_grant", stages=["idea"])

    # Paused listing stays hidden
    paused = await _create_and_publish(client, manager.headers, name="Paused Accelerator")
    await client.patch(
        f"{ADMIN_OP}/{paused['id']}",
        json={"reason": "Pause temporarily", "status": "paused"},
        headers=manager.headers,
    )

    # Expired active listing is hidden by default, shown with include_expired=true
    expired = await _create_and_publish(client, manager.headers, name="Expired Seed Fund")
    await db_session.execute(
        update(Opportunity)
        .where(Opportunity.id == uuid.UUID(expired["id"]))
        .values(deadline=_today() - timedelta(days=1))
    )
    await db_session.commit()

    list_resp = await client.get(BASE, headers=user_headers)
    assert list_resp.status_code == 200
    body = list_resp.json()
    assert body["total"] == 1
    assert [i["id"] for i in body["items"]] == [active["id"]]
    assert "created_by" not in body["items"][0]
    assert body["items"][0]["is_expired"] is False

    with_exp = await client.get(BASE, params={"include_expired": "true"}, headers=user_headers)
    assert with_exp.status_code == 200
    assert {i["id"] for i in with_exp.json()["items"]} == {active["id"], expired["id"]}

    # Detail: active -> 200, draft/paused/missing -> 404
    ok_detail = await client.get(f"{BASE}/{active['id']}", headers=user_headers)
    assert ok_detail.status_code == 200
    assert ok_detail.json()["name"] == "Live Biotech Grant"
    assert "created_by" not in ok_detail.json()

    assert (await client.get(f"{BASE}/{draft_id}", headers=user_headers)).status_code == 404
    assert (await client.get(f"{BASE}/{paused['id']}", headers=user_headers)).status_code == 404
    assert (await client.get(f"{BASE}/{uuid.uuid4()}", headers=user_headers)).status_code == 404


@pytest.mark.asyncio
async def test_opportunities_filters_and_validation(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    manager = await admin_with_session(client, db_session, "mgr_opp2@example.com", "manager")
    user_headers = await normal_user_headers(client, db_session, "founder_opp2@example.com")

    a = await _create_and_publish(
        client,
        manager.headers,
        name="Alpha Growth Fund",
        category="state_seed_fund",
        verification_source="state_government",
        stages=["growth"],
        provider="Karnataka Startup Cell",
    )
    await _create_and_publish(
        client,
        manager.headers,
        name="Beta Idea Grant",
        category="government_grant",
        verification_source="dpiit",
        stages=["idea"],
        provider="Startup India",
    )

    by_stage = await client.get(BASE, params={"stage": "growth"}, headers=user_headers)
    assert by_stage.status_code == 200
    assert [i["id"] for i in by_stage.json()["items"]] == [a["id"]]

    by_cat = await client.get(BASE, params={"category": "state_seed_fund"}, headers=user_headers)
    assert by_cat.status_code == 200
    assert [i["id"] for i in by_cat.json()["items"]] == [a["id"]]

    by_q = await client.get(BASE, params={"q": "Karnataka"}, headers=user_headers)
    assert by_q.status_code == 200
    assert [i["id"] for i in by_q.json()["items"]] == [a["id"]]

    bad_stage = await client.get(BASE, params={"stage": "invalid"}, headers=user_headers)
    assert bad_stage.status_code == 422
    bad_id = await client.get(f"{BASE}/not-a-uuid", headers=user_headers)
    assert bad_id.status_code == 422
