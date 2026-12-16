"""9h: grants do not leak files, colleague access, NDA evidence or audit data."""

import uuid
from datetime import timedelta

import pytest
import pytest_asyncio
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.data_room import DataRoomDocument
from app.models.data_room_access import DataRoomAccessRequest, DocumentView
from app.models.file import File
from app.models.organization import Organization, OrganizationMember
from app.models.user import UserRoleRow
from app.services.data_room_service import now
from app.tests.conftest import TestSessionFactory
from app.tests.test_files import PDF, uploaded
from app.tests.test_task_labels import _create_org, _invite_member, _signup_verified

pytest_plugins = ["app.tests.test_data_rooms"]
INVESTOR_REQUESTS = "/api/v1/investors/data-room-access-requests"


@pytest_asyncio.fixture
async def applicant(client, workspace):
    actor = await _signup_verified(client, "investor@test.dev", role="investor")
    org = await _create_org(client, actor, name="Investor firm", type_="investor_firm")
    result = await client.post(
        INVESTOR_REQUESTS,
        headers=actor["headers"],
        json={"startup_org_id": workspace["org"]["id"], "message": "Please review my request."},
    )
    assert result.status_code == 201, result.text
    return dict(actor=actor, org=org, request=result.json())


async def approve(client, w, a, **extra):
    response = await client.post(
        w["base"] + f"/access-requests/{a['request']['id']}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "approve", "scope": [w["folder"]["id"]], **extra},
    )
    assert response.status_code == 200, response.text
    return response.json()


def content(w):
    return f"/api/v1/data-room-documents/{w['doc']['id']}/content"


async def test_personal_grant_happy_path_audit_and_generic_file_no_bypass(
    client, workspace, applicant
):
    w, a = workspace, applicant
    h = a["actor"]["headers"]
    assert (await client.get(content(w), headers=h)).status_code == 404
    grant = await approve(client, w, a)
    assert grant["status"] == "approved" and grant["decided_by"] and grant["expires_at"]
    summary = await client.get(f"/api/v1/investors/data-rooms/{w['org']['id']}", headers=h)
    assert summary.status_code == 200, summary.text
    folders = (
        await client.get(f"/api/v1/investors/data-rooms/{w['org']['id']}/folders", headers=h)
    ).json()
    assert folders["total"] == 1 and "parent_id" not in folders["items"][0]
    docs = (
        await client.get(f"/api/v1/investors/data-rooms/{w['org']['id']}/documents", headers=h)
    ).json()
    assert docs["total"] == 1
    for field in ["file_id", "view_count", "updated_by"]:
        assert field not in docs["items"][0]
    retrieved = await client.get(
        content(w), headers={**h, "x-forwarded-for": "1.2.3.4", "user-agent": "a" * 1000}
    )
    assert retrieved.status_code == 200 and retrieved.content == PDF
    assert "no-store" in retrieved.headers["cache-control"]
    assert retrieved.headers["x-content-type-options"] == "nosniff"
    for suffix, method in [("", "get"), ("/download-url", "post"), ("/confirm", "post")]:
        assert (
            await client.request(
                method,
                f"/api/v1/files/{w['file_id']}" + suffix,
                headers=h,
                json={} if method == "post" else None,
            )
        ).status_code == 404
    assert (await client.get(w["base"] + "/document-views", headers=h)).status_code == 404
    audit = (await client.get(w["base"] + "/document-views", headers=w["owner"]["headers"])).json()
    assert audit["total"] == 1 and audit["items"][0]["ip"] != "1.2.3.4"
    assert len(audit["items"][0]["user_agent"]) == 512
    assert (await client.get(w["base"] + "/documents", headers=w["owner"]["headers"])).json()[
        "items"
    ][0]["view_count"] == 1
    again = await client.post(INVESTOR_REQUESTS, headers=h, json={"startup_org_id": w["org"]["id"]})
    assert again.json()["id"] == a["request"]["id"]
    assert (await client.get(INVESTOR_REQUESTS + "?status=approved&limit=1", headers=h)).json()[
        "total"
    ] == 1


async def test_nda_pin_acceptance_and_policy_change(client, workspace, applicant):
    w, a = workspace, applicant
    nda = await uploaded(
        client, w["owner"], w["storage"], org=w["org"], kind="legal", name="agreement.pdf"
    )
    assert (
        await client.put(
            w["base"],
            headers=w["owner"]["headers"],
            json={"nda_required": True, "nda_file_id": nda},
        )
    ).status_code == 200
    grant = await approve(client, w, a)
    h = a["actor"]["headers"]
    rid = a["request"]["id"]
    assert grant["nda_file_id"] == nda and grant["nda_checksum"]
    assert (await client.get(content(w), headers=h)).status_code == 404
    terms = await client.get(INVESTOR_REQUESTS + f"/{rid}/nda-content", headers=h)
    assert terms.status_code == 200 and terms.content == PDF
    # Changing the room policy does not silently mutate a grant's agreement.
    other = await uploaded(
        client, w["owner"], w["storage"], org=w["org"], kind="legal", name="new-agreement.pdf"
    )
    await client.put(w["base"], headers=w["owner"]["headers"], json={"nda_file_id": other})
    body = {
        "nda_file_id": nda,
        "nda_checksum": grant["nda_checksum"],
        "legal_name": "Investor Name",
        "agreed": True,
        "purpose_agreed": True,
    }
    assert (
        await client.post(
            INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
            headers=h,
            json={**body, "nda_file_id": other},
        )
    ).status_code == 409
    for field, value in [
        ("agreed", False),
        ("purpose_agreed", False),
        ("legal_name", " "),
        ("agreed", "true"),
    ]:
        assert (
            await client.post(
                INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
                headers=h,
                json={**body, field: value},
            )
        ).status_code == 422
    signed = await client.post(INVESTOR_REQUESTS + f"/{rid}/nda-acceptances", headers=h, json=body)
    assert signed.status_code == 200 and signed.json()["nda_signed_at"], signed.text
    assert (
        await client.post(INVESTOR_REQUESTS + f"/{rid}/nda-acceptances", headers=h, json=body)
    ).json()["nda_signed_at"].removesuffix("Z") == signed.json()["nda_signed_at"].removesuffix("Z")
    assert (
        await client.post(
            INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
            headers=h,
            json={**body, "legal_name": "Changed"},
        )
    ).status_code == 409
    assert (await client.get(content(w), headers=h)).status_code == 200
    assert (
        await client.delete("/api/v1/files/" + nda, headers=w["owner"]["headers"])
    ).status_code == 409


async def test_scope_private_documents_and_history_not_exposed(client, workspace, applicant):
    w, a = workspace, applicant
    h = a["actor"]["headers"]
    owner = w["owner"]["headers"]
    await approve(client, w, a)
    child = await client.post(
        w["base"] + "/folders",
        headers=owner,
        json={"name": "Child", "parent_id": w["folder"]["id"]},
    )
    childdoc = await client.post(
        w["base"] + "/documents",
        headers=owner,
        json={
            "name": "Nested",
            "folder_id": child.json()["id"],
            "file_id": w["file_id"],
            "visibility": "approved_investors",
        },
    )
    assert (
        await client.get(f"/api/v1/data-room-documents/{childdoc.json()['id']}/content", headers=h)
    ).status_code == 404
    assert (
        await client.get(
            f"/api/v1/investors/data-rooms/{w['org']['id']}/documents?folder_id={child.json()['id']}",
            headers=h,
        )
    ).status_code == 404
    versions = (
        await client.get(w["base"] + f"/documents/{w['doc']['id']}/versions", headers=owner)
    ).json()["items"]
    nextfile = await uploaded(
        client, w["owner"], w["storage"], org=w["org"], kind="pitch_deck", name="v2.pdf"
    )
    await client.post(
        w["base"] + f"/documents/{w['doc']['id']}/versions",
        headers=owner,
        json={"file_id": nextfile},
    )
    assert (
        await client.get(content(w) + "?version_id=" + versions[0]["id"], headers=h)
    ).status_code == 404
    assert (
        await client.get(content(w) + "?version_id=" + versions[0]["id"], headers=owner)
    ).status_code == 200
    await client.patch(
        w["base"] + f"/documents/{w['doc']['id']}", headers=owner, json={"visibility": "private"}
    )
    assert (await client.get(content(w), headers=h)).status_code == 404
    assert (
        await client.get(f"/api/v1/investors/data-rooms/{w['org']['id']}/documents", headers=h)
    ).json()["total"] == 0


@pytest.mark.parametrize("action", ["deny", "revoke", "expire"])
async def test_lifecycle_terminal_transitions_and_reapplication(
    client, workspace, applicant, action
):
    w, a = workspace, applicant
    h = a["actor"]["headers"]
    rid = a["request"]["id"]
    url = w["base"] + f"/access-requests/{rid}/decisions"
    if action != "deny":
        await approve(client, w, a)
    if action == "expire":
        async with TestSessionFactory() as db:
            row = await db.get(DataRoomAccessRequest, uuid.UUID(rid))
            row.expires_at = now() - timedelta(seconds=1)
            await db.commit()
        assert (await client.get(content(w), headers=h)).status_code == 404
        assert (await client.get(INVESTOR_REQUESTS + "/" + rid, headers=h)).json()[
            "status"
        ] == "expired"
    else:
        assert (
            await client.post(url, headers=w["owner"]["headers"], json={"action": action})
        ).status_code == 200
    assert (await client.get(content(w), headers=h)).status_code == 404
    assert (
        await client.post(
            url,
            headers=w["owner"]["headers"],
            json={"action": "approve", "scope": [w["folder"]["id"]]},
        )
    ).status_code == 409
    new = await client.post(INVESTOR_REQUESTS, headers=h, json={"startup_org_id": w["org"]["id"]})
    assert new.status_code == 201 and new.json()["id"] != rid
    assert new.json()["nda_signed_at"] is None


async def test_other_person_same_firm_and_cross_org_requests(client, workspace, applicant):
    w, a = workspace, applicant
    await approve(client, w, a)
    colleague = await _signup_verified(client, "colleague@test.dev", role="investor")
    await _invite_member(client, a["actor"], colleague, a["org"], "member")
    assert (await client.get(content(w), headers=colleague["headers"])).status_code == 404
    assert (
        await client.get(INVESTOR_REQUESTS + "/" + a["request"]["id"], headers=colleague["headers"])
    ).status_code == 404
    assert (await client.get(INVESTOR_REQUESTS, headers=colleague["headers"])).json()["total"] == 0
    outsider = await _signup_verified(client, "outside@test.dev")
    assert (
        await client.post(
            w["base"] + f"/access-requests/{a['request']['id']}/decisions",
            headers=outsider["headers"],
            json={"action": "revoke"},
        )
    ).status_code == 404
    assert (
        await client.post(
            INVESTOR_REQUESTS, headers=outsider["headers"], json={"startup_org_id": w["org"]["id"]}
        )
    ).status_code == 403


@pytest.mark.parametrize("role", ["member", "viewer"])
async def test_no_access_management_by_startup_member_or_viewer(client, workspace, applicant, role):
    w, a = workspace, applicant
    actor = await _signup_verified(client, "teammate@test.dev")
    await _invite_member(client, w["owner"], actor, w["org"], role)
    for suffix in ["/access-requests", "/document-views"]:
        assert (await client.get(w["base"] + suffix, headers=actor["headers"])).status_code == 403
    assert (
        await client.post(
            w["base"] + f"/access-requests/{a['request']['id']}/decisions",
            headers=actor["headers"],
            json={"action": "deny"},
        )
    ).status_code == 403


@pytest.mark.parametrize(
    "mutation",
    [
        "room_inactive",
        "startup_suspended",
        "firm_suspended",
        "membership_removed",
        "role_revoked",
        "file_infected",
        "document_deleted",
    ],
)
async def test_effective_access_rechecked_on_each_read(client, workspace, applicant, mutation):
    w, a = workspace, applicant
    await approve(client, w, a)
    async with TestSessionFactory() as db:
        if mutation == "room_inactive":
            from app.models.data_room import DataRoom

            row = await db.get(DataRoom, uuid.UUID(w["room"]["id"]))
            row.is_active = False
        elif mutation in ["startup_suspended", "firm_suspended"]:
            row = await db.get(
                Organization,
                uuid.UUID(w["org"]["id"] if mutation == "startup_suspended" else a["org"]["id"]),
            )
            row.status = "suspended"
        elif mutation == "membership_removed":
            row = (
                await db.execute(
                    select(OrganizationMember).where(
                        OrganizationMember.org_id == uuid.UUID(a["org"]["id"])
                    )
                )
            ).scalar_one()
            row.deleted_at = now()
        elif mutation == "role_revoked":
            row = (
                await db.execute(
                    select(UserRoleRow).where(
                        UserRoleRow.user_id == uuid.UUID(a["request"]["requester_id"])
                    )
                )
            ).scalar_one()
            row.revoked_at = now()
        elif mutation == "file_infected":
            row = await db.get(File, uuid.UUID(w["file_id"]))
            row.scan_status = "infected"
            row.upload_status = "rejected"
        else:
            row = await db.get(DataRoomDocument, uuid.UUID(w["doc"]["id"]))
            row.deleted_at = now()
        await db.commit()
    assert (await client.get(content(w), headers=a["actor"]["headers"])).status_code in [403, 404]


async def test_storage_and_audit_failures_never_count_or_serve(
    client, workspace, applicant, monkeypatch
):
    w, a = workspace, applicant
    h = a["actor"]["headers"]
    await approve(client, w, a)
    w["storage"].fail = True
    assert (await client.get(content(w), headers=h)).status_code == 503
    w["storage"].fail = False
    original = AsyncSession.commit

    async def fail_audit(self):
        if any(isinstance(row, DocumentView) for row in self.new):
            raise RuntimeError("injected audit failure")
        await original(self)

    monkeypatch.setattr(AsyncSession, "commit", fail_audit)
    with pytest.raises(RuntimeError, match="injected audit failure"):
        await client.get(content(w), headers=h)
    async with TestSessionFactory() as db:
        assert (await db.execute(select(func.count(DocumentView.id)))).scalar_one() == 0
        row = await db.get(DataRoomDocument, uuid.UUID(w["doc"]["id"]))
        assert row.view_count == 0


@pytest.mark.parametrize(
    "field,value",
    [
        ("requester_id", str(uuid.uuid4())),
        ("requester_org", str(uuid.uuid4())),
        ("status", "approved"),
        ("nda_signed_at", "2026-11-23T00:00:00Z"),
        ("scope", []),
        ("decided_by", str(uuid.uuid4())),
        ("expires_at", "2026-11-23T00:00:00Z"),
    ],
)
async def test_request_mass_assignment(client, workspace, applicant, field, value):
    assert (
        await client.post(
            INVESTOR_REQUESTS,
            headers=applicant["actor"]["headers"],
            json={"startup_org_id": workspace["org"]["id"], field: value},
        )
    ).status_code == 422


@pytest.mark.parametrize(
    "body",
    [
        {"action": "approve", "scope": []},
        {"action": "approve", "scope": [str(uuid.uuid4())]},
        {"action": "approve", "scope": [str(uuid.uuid4())], "expires_at": "2020-01-01"},
        {"action": "approved"},
        {"action": "deny", "scope": []},
        {"action": "deny", "decided_by": str(uuid.uuid4())},
    ],
)
async def test_decision_validation(client, workspace, applicant, body):
    r = await client.post(
        workspace["base"] + f"/access-requests/{applicant['request']['id']}/decisions",
        headers=workspace["owner"]["headers"],
        json=body,
    )
    assert r.status_code == 422, r.text


# Exercise every new endpoint's authentication boundary without creating fixtures.
R = str(uuid.uuid4())
S = f"/api/v1/organizations/{R}/data-room"
AUTH_ROUTES = [
    ("GET", S),
    ("PUT", S),
    ("GET", S + "/folders"),
    ("POST", S + "/folders"),
    ("PATCH", S + "/folders/" + R),
    ("DELETE", S + "/folders/" + R),
    ("GET", S + "/documents"),
    ("POST", S + "/documents"),
    ("PATCH", S + "/documents/" + R),
    ("DELETE", S + "/documents/" + R),
    ("GET", S + "/documents/" + R + "/versions"),
    ("POST", S + "/documents/" + R + "/versions"),
    ("POST", INVESTOR_REQUESTS),
    ("GET", INVESTOR_REQUESTS),
    ("GET", INVESTOR_REQUESTS + "/" + R),
    ("GET", S + "/access-requests"),
    ("POST", S + "/access-requests/" + R + "/decisions"),
    ("GET", INVESTOR_REQUESTS + "/" + R + "/nda-content"),
    ("POST", INVESTOR_REQUESTS + "/" + R + "/nda-acceptances"),
    ("GET", "/api/v1/investors/data-rooms/" + R),
    ("GET", "/api/v1/investors/data-rooms/" + R + "/folders"),
    ("GET", "/api/v1/investors/data-rooms/" + R + "/documents"),
    ("GET", "/api/v1/data-room-documents/" + R + "/content"),
    ("GET", S + "/document-views"),
]


@pytest.mark.parametrize("method,path", AUTH_ROUTES)
async def test_all_routes_require_auth(client, method, path):
    assert (
        await client.request(method, path, json={} if method in ["POST", "PATCH", "PUT"] else None)
    ).status_code == 401


@pytest.mark.parametrize("kind", ["scope", "nda", "request"])
async def test_cross_room_references(client, workspace, applicant, kind):
    w, a = workspace, applicant
    owner = await _signup_verified(client, "second-startup@test.dev")
    org = await _create_org(client, owner, name="Other startup")
    base = f"/api/v1/organizations/{org['id']}/data-room"
    await client.put(base, headers=owner["headers"], json={})
    folder = (
        await client.post(
            base + "/folders", headers=owner["headers"], json={"name": "Other folder"}
        )
    ).json()
    if kind == "scope":
        result = await client.post(
            w["base"] + f"/access-requests/{a['request']['id']}/decisions",
            headers=w["owner"]["headers"],
            json={"action": "approve", "scope": [folder["id"]]},
        )
        assert result.status_code == 422
    elif kind == "nda":
        nda = await uploaded(client, owner, w["storage"], org=org, kind="legal")
        assert (
            await client.put(w["base"], headers=w["owner"]["headers"], json={"nda_file_id": nda})
        ).status_code == 422
    else:
        assert (
            await client.post(
                base + f"/access-requests/{a['request']['id']}/decisions",
                headers=owner["headers"],
                json={"action": "deny"},
            )
        ).status_code == 404
    assert (
        await client.get(
            INVESTOR_REQUESTS + "/" + a["request"]["id"], headers=a["actor"]["headers"]
        )
    ).json()["status"] == "pending"


@pytest.mark.parametrize("failure", ["missing", "checksum", "mime", "size"])
async def test_storage_integrity_failures(client, workspace, applicant, failure):
    w, a = workspace, applicant
    await approve(client, w, a)
    async with TestSessionFactory() as db:
        file = await db.get(File, uuid.UUID(w["file_id"]))
        key = file.storage_key
    if failure == "missing":
        w["storage"].objects.pop(key)
    else:
        w["storage"].objects[key] = (
            b"x" * len(PDF) if failure == "checksum" else PDF + b"x" if failure == "size" else PDF,
            "text/html" if failure == "mime" else "application/pdf",
        )
    result = await client.get(content(w), headers=a["actor"]["headers"])
    assert result.status_code == 503 and "provider" not in result.text
    async with TestSessionFactory() as db:
        assert (await db.execute(select(func.count(DocumentView.id)))).scalar_one() == 0


async def test_action_and_content_limits(client, workspace, applicant, monkeypatch):
    from app.core.config import get_settings
    from app.services.rate_limiter import rate_limiter

    w, a = workspace, applicant
    await approve(client, w, a)
    monkeypatch.setattr(get_settings(), "DATA_ROOM_REQUEST_LIMIT", 1)
    monkeypatch.setattr(get_settings(), "DATA_ROOM_CONTENT_LIMIT", 1)
    rate_limiter.reset()
    assert (
        await client.post(
            INVESTOR_REQUESTS,
            headers=a["actor"]["headers"],
            json={"startup_org_id": w["org"]["id"]},
        )
    ).status_code == 201
    limited = await client.post(
        INVESTOR_REQUESTS, headers=a["actor"]["headers"], json={"startup_org_id": w["org"]["id"]}
    )
    assert limited.status_code == 429 and limited.json()["error"]["code"] == "RATE_LIMITED"
    assert (await client.get(content(w), headers=a["actor"]["headers"])).status_code == 200
    assert (await client.get(content(w), headers=a["actor"]["headers"])).status_code == 429


@pytest.mark.parametrize(
    "field,value",
    [
        ("nda_signed_at", "2026-11-23T00:00:00Z"),
        ("requester_id", str(uuid.uuid4())),
        ("ip", "1.2.3.4"),
        ("decided_at", "2026-11-23T00:00:00Z"),
    ],
)
async def test_nda_mass_assignment(client, workspace, applicant, field, value):
    result = await client.post(
        INVESTOR_REQUESTS + f"/{applicant['request']['id']}/nda-acceptances",
        headers=applicant["actor"]["headers"],
        json={
            "nda_file_id": str(uuid.uuid4()),
            "nda_checksum": "a" * 64,
            "legal_name": "Test Person",
            "agreed": True,
            "purpose_agreed": True,
            field: value,
        },
    )
    assert result.status_code == 422


async def test_access_decisions_are_audited_without_message_or_nda_name(
    client, workspace, applicant
):
    from app.models.activity import ActivityEvent

    await approve(client, workspace, applicant)
    await client.post(
        workspace["base"] + f"/access-requests/{applicant['request']['id']}/decisions",
        headers=workspace["owner"]["headers"],
        json={"action": "revoke"},
    )
    async with TestSessionFactory() as db:
        events = (
            (
                await db.execute(
                    select(ActivityEvent).where(
                        ActivityEvent.entity_id == uuid.UUID(applicant["request"]["id"])
                    )
                )
            )
            .scalars()
            .all()
        )
        assert [e.data["action"] for e in events] == ["requested", "approved", "revoked"]
        assert all(set(e.data) == {"action"} for e in events)


async def test_new_grant_never_reactivates_old_nda_endpoints(client, workspace, applicant):
    w, a = workspace, applicant
    nda = await uploaded(client, w["owner"], w["storage"], org=w["org"], kind="legal")
    await client.put(
        w["base"], headers=w["owner"]["headers"], json={"nda_required": True, "nda_file_id": nda}
    )
    old = await approve(client, w, a)
    await client.post(
        w["base"] + f"/access-requests/{old['id']}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "revoke"},
    )
    new = (
        await client.post(
            INVESTOR_REQUESTS,
            headers=a["actor"]["headers"],
            json={"startup_org_id": w["org"]["id"]},
        )
    ).json()
    await approve(client, w, {**a, "request": new})
    h = a["actor"]["headers"]
    assert (
        await client.get(INVESTOR_REQUESTS + f"/{old['id']}/nda-content", headers=h)
    ).status_code == 404
    body = {
        "nda_file_id": nda,
        "nda_checksum": old["nda_checksum"],
        "legal_name": "Test Person",
        "agreed": True,
        "purpose_agreed": True,
    }
    assert (
        await client.post(INVESTOR_REQUESTS + f"/{old['id']}/nda-acceptances", headers=h, json=body)
    ).status_code == 404
    assert (
        await client.get(INVESTOR_REQUESTS + f"/{new['id']}/nda-content", headers=h)
    ).status_code == 200
    assert (
        await client.post(INVESTOR_REQUESTS + f"/{new['id']}/nda-acceptances", headers=h, json=body)
    ).status_code == 200


async def test_nda_rate_budget_is_enforced(client, workspace, applicant, monkeypatch):
    from app.core.config import get_settings
    from app.services.rate_limiter import rate_limiter

    w, a = workspace, applicant
    await approve(client, w, a)
    monkeypatch.setattr(get_settings(), "DATA_ROOM_NDA_LIMIT", 1)
    rate_limiter.reset()
    body = {
        "nda_file_id": str(uuid.uuid4()),
        "nda_checksum": "a" * 64,
        "legal_name": "Test Person",
        "agreed": True,
        "purpose_agreed": True,
    }
    url = INVESTOR_REQUESTS + f"/{a['request']['id']}/nda-acceptances"
    assert (await client.post(url, headers=a["actor"]["headers"], json=body)).status_code == 409
    assert (await client.post(url, headers=a["actor"]["headers"], json=body)).status_code == 429


async def test_authorized_frontend_projections_and_startup_filter(client, workspace, applicant):
    w, a = workspace, applicant
    headers = a["actor"]["headers"]
    response = (
        await client.get(INVESTOR_REQUESTS + "/" + a["request"]["id"], headers=headers)
    ).json()
    assert response["startup_org_id"] == w["org"]["id"]
    assert response["startup_name"] == w["org"]["name"]
    assert response["requester_name"] and response["requester_org_name"] == a["org"]["name"]
    result = await client.get(
        INVESTOR_REQUESTS + f"?startup_org_id={w['org']['id']}", headers=headers
    )
    assert (
        result.json()["total"] == 1
        and result.json()["items"][0]["startup_name"] == w["org"]["name"]
    )
    result = await client.get(
        INVESTOR_REQUESTS + f"?startup_org_id={uuid.uuid4()}", headers=headers
    )
    assert result.json()["total"] == 0
    result = await client.get(w["base"] + "/access-requests", headers=w["owner"]["headers"])
    assert result.json()["items"][0]["requester_org_name"] == a["org"]["name"]
    await approve(client, w, a)
    await client.get(content(w), headers=headers)
    view = (await client.get(w["base"] + "/document-views", headers=w["owner"]["headers"])).json()[
        "items"
    ][0]
    assert (
        view["document_name"] == w["doc"]["name"]
        and view["viewer_name"] == response["requester_name"]
    )
    assert (await client.get(w["base"] + "/document-views", headers=headers)).status_code == 404
    for field in ["startup_name", "startup_org_id", "requester_name", "requester_org_name"]:
        assert (
            await client.post(
                INVESTOR_REQUESTS,
                headers=headers,
                json={"startup_org_id": w["org"]["id"], field: "forged"},
            )
        ).status_code == 422


async def test_investor_withdraw_pending_request_and_reapply(client, workspace, applicant):
    w, a = workspace, applicant
    h = a["actor"]["headers"]
    rid = a["request"]["id"]

    res = await client.post(f"{INVESTOR_REQUESTS}/{rid}/withdraw", headers=h)
    assert res.status_code == 200
    assert res.json()["status"] == "revoked"

    again = await client.post(f"{INVESTOR_REQUESTS}/{rid}/withdraw", headers=h)
    assert again.status_code == 409

    reapply = await client.post(
        INVESTOR_REQUESTS, headers=h, json={"startup_org_id": w["org"]["id"]}
    )
    assert reapply.status_code == 201
    assert reapply.json()["id"] != rid
    assert reapply.json()["status"] == "pending"


async def test_investor_withdraw_auth_and_non_pending_guards(client, workspace, applicant):
    w, a = workspace, applicant
    rid = a["request"]["id"]
    colleague = await _signup_verified(client, "colleague-wd@test.dev", role="investor")
    await _invite_member(client, a["actor"], colleague, a["org"], "member")

    assert (
        await client.post(f"{INVESTOR_REQUESTS}/{rid}/withdraw", headers=colleague["headers"])
    ).status_code == 404

    await approve(client, w, a)
    assert (
        await client.post(f"{INVESTOR_REQUESTS}/{rid}/withdraw", headers=a["actor"]["headers"])
    ).status_code == 409


async def test_public_folder_and_public_documents_visibility_and_hide(client, workspace):
    w = workspace
    # Default "Public" folder was auto-created when the room was created.
    folders = (
        await client.get(w["base"] + "/folders", headers=w["owner"]["headers"])
    ).json()["items"]
    public_folder = next((f for f in folders if f["name"] == "Public"), None)
    assert public_folder is not None

    # Create a public document in the Public folder.
    f_res = await uploaded(client, w["owner"], w["storage"], org=w["org"])
    created = await client.post(
        w["base"] + "/documents",
        headers=w["owner"]["headers"],
        json={
            "folder_id": public_folder["id"],
            "file_id": f_res["id"],
            "name": "Public Pitch Deck",
            "visibility": "public",
        },
    )
    assert created.status_code == 201
    doc_id = created.json()["id"]

    # Member preview endpoint returns the public document even before profile_visibility='public'.
    preview_list = await client.get(
        w["base"] + "/public-documents", headers=w["owner"]["headers"]
    )
    assert preview_list.status_code == 200
    assert [d["id"] for d in preview_list.json()["items"]] == [doc_id]

    # Anonymous public endpoint is 404 while startup profile is not public.
    slug = w["org"]["slug"]
    assert (await client.get(f"/api/v1/public/startups/{slug}/documents")).status_code == 404
    assert (
        await client.get(f"/api/v1/public/data-room-documents/{doc_id}/content")
    ).status_code == 404

    # Make startup profile public -> anonymous endpoint lists & streams ONLY public docs.
    from app.models.startup import ProfileVisibility, StartupProfile

    async with TestSessionFactory() as db:
        prof = (
            await db.execute(
                select(StartupProfile).where(StartupProfile.org_id == uuid.UUID(w["org"]["id"]))
            )
        ).scalar_one_or_none()
        if prof is None:
            prof = StartupProfile(
                org_id=uuid.UUID(w["org"]["id"]),
                profile_visibility=ProfileVisibility.public,
            )
            db.add(prof)
        else:
            prof.profile_visibility = ProfileVisibility.public
        await db.commit()

    pub_list = await client.get(f"/api/v1/public/startups/{slug}/documents")
    assert pub_list.status_code == 200
    assert [d["id"] for d in pub_list.json()["items"]] == [doc_id]

    pub_bytes = await client.get(f"/api/v1/public/data-room-documents/{doc_id}/content")
    assert pub_bytes.status_code == 200
    assert pub_bytes.content == PDF

    # Signed-in investor can also list and read the public document via /startups/{id}/public-documents.
    inv = await _signup_verified(client, "inv-pub@test.dev", role="investor")
    inv_list = await client.get(
        f"/api/v1/startups/{w['org']['id']}/public-documents", headers=inv["headers"]
    )
    assert inv_list.status_code == 200
    assert [d["id"] for d in inv_list.json()["items"]] == [doc_id]
    inv_bytes = await client.get(
        f"/api/v1/startups/{w['org']['id']}/public-documents/{doc_id}/content",
        headers=inv["headers"],
    )
    assert inv_bytes.status_code == 200 and inv_bytes.content == PDF

    # Hide the document (visibility='private') -> immediately hidden from both endpoints.
    hide = await client.patch(
        w["base"] + f"/documents/{doc_id}",
        headers=w["owner"]["headers"],
        json={"name": "Public Pitch Deck", "visibility": "private"},
    )
    assert hide.status_code == 200
    assert (await client.get(f"/api/v1/public/startups/{slug}/documents")).json()["total"] == 0
    assert (
        await client.get(f"/api/v1/public/data-room-documents/{doc_id}/content")
    ).status_code == 404


async def test_data_room_access_request_notifies_all_active_startup_team_members(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import BackgroundTasks

    from app.models.notification import Notification
    from app.services import email_service
    from app.workers.notification_worker import flush_email_outbox, process_pending_jobs

    scheduled_tasks: list[object] = []
    real_add_task = BackgroundTasks.add_task

    def _spy_add_task(self, func, *args, **kwargs):
        scheduled_tasks.append(func)
        return real_add_task(self, func, *args, **kwargs)

    monkeypatch.setattr(BackgroundTasks, "add_task", _spy_add_task)

    w = workspace
    member = await _signup_verified(client, "dr-m@test.dev", role="startup")
    await _invite_member(client, w["owner"], member, w["org"], "member")
    viewer = await _signup_verified(client, "dr-v@test.dev", role="startup")
    await _invite_member(client, w["owner"], viewer, w["org"], "viewer")

    owner_id = (await client.get("/api/v1/users/me", headers=w["owner"]["headers"])).json()["id"]
    member_id = (await client.get("/api/v1/users/me", headers=member["headers"])).json()["id"]
    viewer_id = (await client.get("/api/v1/users/me", headers=viewer["headers"])).json()["id"]

    inv = await _signup_verified(client, "dr-inv@test.dev", role="investor")
    await _create_org(client, inv, name="DR Investor Firm", type_="investor_firm")
    inv_id = (await client.get("/api/v1/users/me", headers=inv["headers"])).json()["id"]

    async with TestSessionFactory() as session:
        await process_pending_jobs(session, limit=50)
    email_service.clear_sent_emails()
    scheduled_tasks.clear()

    res = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access to your room."},
    )
    assert res.status_code == 201, res.text
    req_id = res.json()["id"]
    assert flush_email_outbox in scheduled_tasks

    # Idempotent repeat call while pending must not send duplicate notifications.
    res2 = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access again."},
    )
    assert res2.status_code == 201
    assert res2.json()["id"] == req_id

    async with TestSessionFactory() as session:
        notifs = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key == "data_room_access_requested",
                    Notification.entity_id == req_id,
                )
            )
        ).scalars().all()

        assert {str(n.user_id) for n in notifs} == {owner_id, member_id, viewer_id}
        assert all(str(n.user_id) != inv_id for n in notifs)
        for n in notifs:
            assert n.action_url == "/startup/data-room/requests"
            assert n.title == "Data room access requested"
            assert w["org"]["name"] in (n.detail or "")
            assert n.dedupe_key == f"data_room_access_requested:{req_id}:{n.user_id}"

        processed = await process_pending_jobs(session, limit=20)
        assert processed == 3

    expected_subj = f"[{w['org']['name']}] Data room access request"
    dr_emails = [m for m in email_service.SENT_EMAILS if m["subject"] == expected_subj]
    assert {m["to"] for m in dr_emails} == {
        w["owner"]["email"],
        "dr-m@test.dev",
        "dr-v@test.dev",
    }
    for mail in dr_emails:
        assert "/startup/data-room/requests" in mail["body"]


async def test_data_room_access_request_succeeds_even_if_notify_fails(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import data_room_access_service

    inv = await _signup_verified(client, "dr-inv-res@test.dev", role="investor")
    await _create_org(client, inv, name="DR Resilient Firm", type_="investor_firm")

    async def _boom(*args, **kwargs):
        raise RuntimeError("simulated notification failure")

    monkeypatch.setattr(data_room_access_service, "notify", _boom)

    res = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": workspace["org"]["id"], "message": "Please review."},
    )
    assert res.status_code == 201, res.text


async def test_data_room_access_decision_notifies_investor_approve_and_deny(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import BackgroundTasks

    from app.models.notification import Notification
    from app.services import email_service
    from app.workers.notification_worker import flush_email_outbox, process_pending_jobs

    scheduled_tasks: list[object] = []
    real_add_task = BackgroundTasks.add_task

    def _spy_add_task(self, func, *args, **kwargs):
        scheduled_tasks.append(func)
        return real_add_task(self, func, *args, **kwargs)

    monkeypatch.setattr(BackgroundTasks, "add_task", _spy_add_task)

    w = workspace
    inv1 = await _signup_verified(client, "dr-dec-inv1@test.dev", role="investor")
    await _create_org(client, inv1, name="DR Firm 1", type_="investor_firm")
    inv1_id = (await client.get("/api/v1/users/me", headers=inv1["headers"])).json()["id"]

    inv2 = await _signup_verified(client, "dr-dec-inv2@test.dev", role="investor")
    await _create_org(client, inv2, name="DR Firm 2", type_="investor_firm")
    inv2_id = (await client.get("/api/v1/users/me", headers=inv2["headers"])).json()["id"]

    r1 = await client.post(
        INVESTOR_REQUESTS,
        headers=inv1["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Request 1"},
    )
    assert r1.status_code == 201, r1.text
    r1_id = r1.json()["id"]

    r2 = await client.post(
        INVESTOR_REQUESTS,
        headers=inv2["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Request 2"},
    )
    assert r2.status_code == 201, r2.text
    r2_id = r2.json()["id"]

    async with TestSessionFactory() as session:
        await process_pending_jobs(session, limit=50)
    email_service.clear_sent_emails()
    scheduled_tasks.clear()

    # 1) Approve with scope
    app_res = await client.post(
        w["base"] + f"/access-requests/{r1_id}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "approve", "scope": [w["folder"]["id"]]},
    )
    assert app_res.status_code == 200, app_res.text
    assert app_res.json()["status"] == "approved"
    assert flush_email_outbox in scheduled_tasks

    # Duplicate approve (409) sends nothing
    dup = await client.post(
        w["base"] + f"/access-requests/{r1_id}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "approve", "scope": [w["folder"]["id"]]},
    )
    assert dup.status_code == 409

    # 2) Deny
    scheduled_tasks.clear()
    den_res = await client.post(
        w["base"] + f"/access-requests/{r2_id}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "deny"},
    )
    assert den_res.status_code == 200, den_res.text
    assert den_res.json()["status"] == "denied"
    assert flush_email_outbox in scheduled_tasks

    async with TestSessionFactory() as session:
        rows = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key.in_(
                        ["data_room_access_approved", "data_room_access_declined"]
                    )
                )
            )
        ).scalars().all()

        assert len(rows) == 2
        by_event = {r.event_key: r for r in rows}

        n_app = by_event["data_room_access_approved"]
        assert str(n_app.user_id) == inv1_id
        assert n_app.entity_id == r1_id
        assert n_app.action_url == "/investor/data-rooms"
        assert n_app.title == "Data room access approved"
        assert w["org"]["name"] in (n_app.detail or "")
        assert n_app.dedupe_key == f"data_room_access_approved:{r1_id}"

        n_den = by_event["data_room_access_declined"]
        assert str(n_den.user_id) == inv2_id
        assert n_den.entity_id == r2_id
        assert n_den.action_url == "/investor/data-rooms"
        assert n_den.title == "Data room access declined"
        assert w["org"]["name"] in (n_den.detail or "")
        assert n_den.dedupe_key == f"data_room_access_declined:{r2_id}"

        processed = await process_pending_jobs(session, limit=20)
        assert processed == 2

    assert {m["to"] for m in email_service.SENT_EMAILS} == {
        "dr-dec-inv1@test.dev",
        "dr-dec-inv2@test.dev",
    }
    for mail in email_service.SENT_EMAILS:
        assert "/investor/data-rooms" in mail["body"]


async def test_data_room_access_decision_succeeds_even_if_notify_fails(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import data_room_access_service

    w = workspace
    inv = await _signup_verified(client, "dr-dec-res@test.dev", role="investor")
    await _create_org(client, inv, name="DR Dec Resilient", type_="investor_firm")

    req = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access."},
    )
    assert req.status_code == 201, req.text
    rid = req.json()["id"]

    real_notify = data_room_access_service.notify

    async def _flaky_notify(db, event_key, **kwargs):
        if event_key == "data_room_access_approved":
            raise RuntimeError("simulated notification failure")
        return await real_notify(db, event_key, **kwargs)

    monkeypatch.setattr(data_room_access_service, "notify", _flaky_notify)

    decided = await client.post(
        w["base"] + f"/access-requests/{rid}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "approve", "scope": [w["folder"]["id"]]},
    )
    assert decided.status_code == 200, decided.text
    assert decided.json()["status"] == "approved"


async def test_data_room_nda_accepted_notifies_all_active_startup_team_members(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import BackgroundTasks

    from app.models.notification import Notification
    from app.services import email_service
    from app.workers.notification_worker import flush_email_outbox, process_pending_jobs

    scheduled_tasks: list[object] = []
    real_add_task = BackgroundTasks.add_task

    def _spy_add_task(self, func, *args, **kwargs):
        scheduled_tasks.append(func)
        return real_add_task(self, func, *args, **kwargs)

    monkeypatch.setattr(BackgroundTasks, "add_task", _spy_add_task)

    w = workspace
    nda_file = await uploaded(
        client, w["owner"], w["storage"], org=w["org"], kind="legal", name="nda.pdf"
    )
    assert (
        await client.put(
            w["base"],
            headers=w["owner"]["headers"],
            json={"nda_required": True, "nda_file_id": nda_file},
        )
    ).status_code == 200

    member = await _signup_verified(client, "nda-m@test.dev", role="startup")
    await _invite_member(client, w["owner"], member, w["org"], "member")
    viewer = await _signup_verified(client, "nda-v@test.dev", role="startup")
    await _invite_member(client, w["owner"], viewer, w["org"], "viewer")

    owner_id = (await client.get("/api/v1/users/me", headers=w["owner"]["headers"])).json()["id"]
    member_id = (await client.get("/api/v1/users/me", headers=member["headers"])).json()["id"]
    viewer_id = (await client.get("/api/v1/users/me", headers=viewer["headers"])).json()["id"]

    inv = await _signup_verified(client, "nda-inv@test.dev", role="investor")
    await _create_org(client, inv, name="NDA Investor Firm", type_="investor_firm")
    inv_id = (await client.get("/api/v1/users/me", headers=inv["headers"])).json()["id"]

    req = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access."},
    )
    assert req.status_code == 201, req.text
    rid = req.json()["id"]

    grant = await approve(client, w, {"request": {"id": rid}})
    async with TestSessionFactory() as session:
        await process_pending_jobs(session, limit=50)
    email_service.clear_sent_emails()
    scheduled_tasks.clear()

    nda_body = {
        "nda_file_id": nda_file,
        "nda_checksum": grant["nda_checksum"],
        "legal_name": "Nda Investor",
        "agreed": True,
        "purpose_agreed": True,
    }
    ack = await client.post(
        INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
        headers=inv["headers"],
        json=nda_body,
    )
    assert ack.status_code == 200, ack.text
    assert ack.json()["nda_signed_at"] is not None
    assert flush_email_outbox in scheduled_tasks

    # Idempotent repeat call & mismatched legal_name (409) must not duplicate.
    assert (
        await client.post(
            INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
            headers=inv["headers"],
            json=nda_body,
        )
    ).status_code == 200
    assert (
        await client.post(
            INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
            headers=inv["headers"],
            json={**nda_body, "legal_name": "Different Name"},
        )
    ).status_code == 409

    async with TestSessionFactory() as session:
        notifs = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key == "data_room_nda_accepted",
                    Notification.entity_id == rid,
                )
            )
        ).scalars().all()

        assert {str(n.user_id) for n in notifs} == {owner_id, member_id, viewer_id}
        assert all(str(n.user_id) != inv_id for n in notifs)
        for n in notifs:
            assert n.action_url == "/startup/data-room/requests"
            assert n.title == "Data room NDA acknowledged"
            assert w["org"]["name"] in (n.detail or "")
            assert n.dedupe_key == f"data_room_nda_accepted:{rid}:{n.user_id}"

        processed = await process_pending_jobs(session, limit=20)
        assert processed == 3

    expected_subj = f"[{w['org']['name']}] Data room NDA acknowledged"
    nda_emails = [m for m in email_service.SENT_EMAILS if m["subject"] == expected_subj]
    assert {m["to"] for m in nda_emails} == {
        w["owner"]["email"],
        "nda-m@test.dev",
        "nda-v@test.dev",
    }
    for mail in nda_emails:
        assert "/startup/data-room/requests" in mail["body"]


async def test_data_room_nda_accepted_succeeds_even_if_notify_fails(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import data_room_access_service

    w = workspace
    nda_file = await uploaded(
        client, w["owner"], w["storage"], org=w["org"], kind="legal", name="nda-res.pdf"
    )
    assert (
        await client.put(
            w["base"],
            headers=w["owner"]["headers"],
            json={"nda_required": True, "nda_file_id": nda_file},
        )
    ).status_code == 200

    inv = await _signup_verified(client, "nda-inv-res@test.dev", role="investor")
    await _create_org(client, inv, name="NDA Resilient", type_="investor_firm")
    req = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access."},
    )
    assert req.status_code == 201, req.text
    rid = req.json()["id"]
    grant = await approve(client, w, {"request": {"id": rid}})

    real_notify = data_room_access_service.notify

    async def _flaky_notify(db, event_key, **kwargs):
        if event_key == "data_room_nda_accepted":
            raise RuntimeError("simulated notification failure")
        return await real_notify(db, event_key, **kwargs)

    monkeypatch.setattr(data_room_access_service, "notify", _flaky_notify)

    ack = await client.post(
        INVESTOR_REQUESTS + f"/{rid}/nda-acceptances",
        headers=inv["headers"],
        json={
            "nda_file_id": nda_file,
            "nda_checksum": grant["nda_checksum"],
            "legal_name": "Nda Resilient",
            "agreed": True,
            "purpose_agreed": True,
        },
    )
    assert ack.status_code == 200, ack.text
    assert ack.json()["nda_signed_at"] is not None


async def test_data_room_access_revoke_notifies_investor(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fastapi import BackgroundTasks

    from app.models.notification import Notification
    from app.services import email_service
    from app.workers.notification_worker import flush_email_outbox, process_pending_jobs

    scheduled_tasks: list[object] = []
    real_add_task = BackgroundTasks.add_task

    def _spy_add_task(self, func, *args, **kwargs):
        scheduled_tasks.append(func)
        return real_add_task(self, func, *args, **kwargs)

    monkeypatch.setattr(BackgroundTasks, "add_task", _spy_add_task)

    w = workspace
    inv = await _signup_verified(client, "dr-rev-inv@test.dev", role="investor")
    await _create_org(client, inv, name="DR Revoke Firm", type_="investor_firm")
    inv_id = (await client.get("/api/v1/users/me", headers=inv["headers"])).json()["id"]

    req = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access."},
    )
    assert req.status_code == 201, req.text
    rid = req.json()["id"]
    await approve(client, w, {"request": {"id": rid}})

    async with TestSessionFactory() as session:
        await process_pending_jobs(session, limit=50)
    email_service.clear_sent_emails()
    scheduled_tasks.clear()

    rev = await client.post(
        w["base"] + f"/access-requests/{rid}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "revoke"},
    )
    assert rev.status_code == 200, rev.text
    assert rev.json()["status"] == "revoked"
    assert flush_email_outbox in scheduled_tasks

    # Duplicate revoke (409) sends nothing
    dup = await client.post(
        w["base"] + f"/access-requests/{rid}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "revoke"},
    )
    assert dup.status_code == 409

    async with TestSessionFactory() as session:
        rows = (
            await session.execute(
                select(Notification).where(
                    Notification.event_key == "data_room_access_revoked",
                    Notification.entity_id == rid,
                )
            )
        ).scalars().all()

        assert len(rows) == 1
        n = rows[0]
        assert str(n.user_id) == inv_id
        assert n.action_url == "/investor/data-rooms"
        assert n.title == "Data room access revoked"
        assert w["org"]["name"] in (n.detail or "")
        assert n.dedupe_key == f"data_room_access_revoked:{rid}"

        processed = await process_pending_jobs(session, limit=20)
        assert processed == 1

    assert len(email_service.SENT_EMAILS) == 1
    mail = email_service.SENT_EMAILS[0]
    assert mail["to"] == "dr-rev-inv@test.dev"
    assert mail["subject"] == f"[{w['org']['name']}] Data room access revoked"
    assert "/investor/data-rooms" in mail["body"]


async def test_data_room_access_revoke_succeeds_even_if_notify_fails(
    client, workspace, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import data_room_access_service

    w = workspace
    inv = await _signup_verified(client, "dr-rev-res@test.dev", role="investor")
    await _create_org(client, inv, name="DR Rev Resilient", type_="investor_firm")
    req = await client.post(
        INVESTOR_REQUESTS,
        headers=inv["headers"],
        json={"startup_org_id": w["org"]["id"], "message": "Requesting access."},
    )
    assert req.status_code == 201, req.text
    rid = req.json()["id"]
    await approve(client, w, {"request": {"id": rid}})

    real_notify = data_room_access_service.notify

    async def _flaky_notify(db, event_key, **kwargs):
        if event_key == "data_room_access_revoked":
            raise RuntimeError("simulated notification failure")
        return await real_notify(db, event_key, **kwargs)

    monkeypatch.setattr(data_room_access_service, "notify", _flaky_notify)

    rev = await client.post(
        w["base"] + f"/access-requests/{rid}/decisions",
        headers=w["owner"]["headers"],
        json={"action": "revoke"},
    )
    assert rev.status_code == 200, rev.text
    assert rev.json()["status"] == "revoked"
