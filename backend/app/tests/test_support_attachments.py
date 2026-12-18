"""Tests for support ticket attachments, admin role filter, polling, and notifications."""

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.main import app
from app.models.audit import AuditAction, AuditEvent
from app.models.file import File, FileKind, ScanStatus, UploadStatus
from app.models.notification import Notification
from app.models.organization import OrgRole
from app.models.user import UserRole
from app.services.storage_service import get_storage
from app.tests.admin_helpers import (  # noqa: F401
    admin_with_session,
    clock,
    normal_user_headers,
)
from app.tests.support_helpers import A_TICKETS, TICKETS, raise_ticket
from app.tests.test_files import MemoryStorage
from app.tests.verification_helpers import make_org, make_user, user_headers


@pytest.fixture
def fake_storage():
    store = MemoryStorage()
    app.dependency_overrides[get_storage] = lambda: store
    yield store
    app.dependency_overrides.pop(get_storage, None)


async def _make_support_file(
    db: AsyncSession,
    uploader_id: uuid.UUID,
    *,
    kind: str = FileKind.support_attachment,
    file_name: str = "screenshot.png",
    mime_type: str = "image/png",
    byte_size: int = 1024,
    upload_status: str = UploadStatus.ready,
    scan_status: str = ScanStatus.clean,
    deleted: bool = False,
) -> File:
    now = datetime.now(UTC)
    f = File(
        id=uuid.uuid4(),
        owner_org_id=None,
        uploaded_by=uploader_id,
        kind=kind,
        file_name=file_name,
        storage_key=f"personal/{uploader_id}/{uuid.uuid4()}/{file_name}",
        mime_type=mime_type,
        byte_size=byte_size,
        checksum_sha256=hashlib.sha256(b"test-bytes").hexdigest()
        if upload_status == UploadStatus.ready
        else None,
        scan_status=scan_status,
        upload_status=upload_status,
        scanned_at=now if scan_status == ScanStatus.clean else None,
        upload_expires_at=now + timedelta(minutes=15),
        confirmed_at=now if upload_status == UploadStatus.ready else None,
        deleted_at=now if deleted else None,
    )
    db.add(f)
    await db.commit()
    return f


async def test_support_attachment_upload_validation_and_mime_rejections(
    client: AsyncClient, db_session: AsyncSession, fake_storage: MemoryStorage
) -> None:
    await make_user(db_session, "u1@example.com", roles=(UserRole.startup,))
    headers = await user_headers(client, "u1@example.com")

    # Allowed PNG <= 10MB
    ok_resp = await client.post(
        "/api/v1/files/upload-url",
        json={
            "kind": "support_attachment",
            "file_name": "bug.png",
            "mime_type": "image/png",
            "byte_size": 1024,
        },
        headers=headers,
    )
    assert ok_resp.status_code == 201, ok_resp.text

    # Allowed CSV <= 10MB
    csv_resp = await client.post(
        "/api/v1/files/upload-url",
        json={
            "kind": "support_attachment",
            "file_name": "logs.csv",
            "mime_type": "text/csv",
            "byte_size": 512,
        },
        headers=headers,
    )
    assert csv_resp.status_code == 201, csv_resp.text

    # Rejected SVG
    svg_resp = await client.post(
        "/api/v1/files/upload-url",
        json={
            "kind": "support_attachment",
            "file_name": "xss.svg",
            "mime_type": "image/svg+xml",
            "byte_size": 256,
        },
        headers=headers,
    )
    assert svg_resp.status_code == 422

    # Rejected HTML
    html_resp = await client.post(
        "/api/v1/files/upload-url",
        json={
            "kind": "support_attachment",
            "file_name": "page.html",
            "mime_type": "text/html",
            "byte_size": 256,
        },
        headers=headers,
    )
    assert html_resp.status_code == 422

    # Rejected > 10MB
    big_resp = await client.post(
        "/api/v1/files/upload-url",
        json={
            "kind": "support_attachment",
            "file_name": "huge.pdf",
            "mime_type": "application/pdf",
            "byte_size": 10 * 1024 * 1024 + 1,
        },
        headers=headers,
    )
    assert big_resp.status_code == 422


async def test_ticket_attachments_happy_path_downloads_and_internal_notes(
    client: AsyncClient, db_session: AsyncSession, fake_storage: MemoryStorage
) -> None:
    user = await make_user(db_session, "founder@example.com", roles=(UserRole.startup,))
    u_headers = await user_headers(client, "founder@example.com")
    admin = await admin_with_session(client, db_session, "staff@example.com", "support")

    f1 = await _make_support_file(db_session, user.id, file_name="issue.png")
    f2 = await _make_support_file(
        db_session, user.id, file_name="trace.txt", mime_type="text/plain"
    )
    f_staff_pub = await _make_support_file(
        db_session, admin.user.id, file_name="guide.pdf", mime_type="application/pdf"
    )
    f_staff_int = await _make_support_file(
        db_session, admin.user.id, file_name="internal_audit.csv", mime_type="text/csv"
    )

    # Create ticket with attachment f1
    ticket = await raise_ticket(
        client, u_headers, attachment_file_ids=[str(f1.id)]
    )
    tid = ticket["id"]
    assert len(ticket["messages"]) == 1
    assert len(ticket["messages"][0]["attachments"]) == 1
    assert ticket["messages"][0]["attachments"][0]["file_id"] == str(f1.id)

    # Requester replies with f2
    rep = await client.post(
        f"{TICKETS}/{tid}/messages",
        json={"body": "Adding trace log", "attachment_file_ids": [str(f2.id)]},
        headers=u_headers,
    )
    assert rep.status_code == 201
    assert len(rep.json()["messages"][1]["attachments"]) == 1

    # Staff public reply with f_staff_pub
    s_pub = await client.post(
        f"{A_TICKETS}/{tid}/messages",
        json={"body": "Here is the guide", "internal": False, "attachment_file_ids": [str(f_staff_pub.id)]},
        headers=admin.headers,
    )
    assert s_pub.status_code == 201

    # Staff internal note with f_staff_int
    s_int = await client.post(
        f"{A_TICKETS}/{tid}/messages",
        json={"body": "Internal trace", "internal": True, "attachment_file_ids": [str(f_staff_int.id)]},
        headers=admin.headers,
    )
    assert s_int.status_code == 201
    assert len(s_int.json()["messages"]) == 4

    # Requester thread NEVER contains internal message or internal attachment
    my_thread = (await client.get(f"{TICKETS}/{tid}", headers=u_headers)).json()
    assert len(my_thread["messages"]) == 3
    all_att_ids = {a["file_id"] for m in my_thread["messages"] for a in m["attachments"]}
    assert str(f_staff_int.id) not in all_att_ids
    assert str(f_staff_pub.id) in all_att_ids

    # Requester download f1 succeeds and enforces attachment disposition (image=False)
    dl_req = await client.get(
        f"{TICKETS}/{tid}/attachments/{f1.id}/download", headers=u_headers
    )
    assert dl_req.status_code == 200
    assert dl_req.headers.get("x-content-type-options") == "nosniff"
    assert dl_req.json()["download_url"].startswith("https://")
    assert fake_storage.downloads[-1][4] is False  # image=False => Content-Disposition: attachment

    # Requester CANNOT download internal note attachment -> 404
    dl_int = await client.get(
        f"{TICKETS}/{tid}/attachments/{f_staff_int.id}/download", headers=u_headers
    )
    assert dl_int.status_code == 404

    # Admin can download any attachment (including internal) and it is audited
    dl_adm = await client.get(
        f"{A_TICKETS}/{tid}/attachments/{f_staff_int.id}/download", headers=admin.headers
    )
    assert dl_adm.status_code == 200
    assert dl_adm.headers.get("x-content-type-options") == "nosniff"
    audit_row = (
        await db_session.execute(
            select(AuditEvent).where(
                AuditEvent.target_id == uuid.UUID(tid),
                AuditEvent.action == AuditAction.support_ticket_attachment_downloaded,
            )
        )
    ).scalar_one_or_none()
    assert audit_row is not None


async def test_ticket_attachment_validation_and_idor(
    client: AsyncClient, db_session: AsyncSession, fake_storage: MemoryStorage
) -> None:
    u1 = await make_user(db_session, "u1@example.com", roles=(UserRole.jobseeker,))
    u2 = await make_user(db_session, "u2@example.com", roles=(UserRole.startup,))
    h1 = await user_headers(client, "u1@example.com")
    h2 = await user_headers(client, "u2@example.com")
    admin = await admin_with_session(client, db_session, "staff@example.com", "support")

    # > 5 per message -> 422
    six_files = [str(uuid.uuid4()) for _ in range(6)]
    r6 = await client.post(
        TICKETS,
        json={"subject": "Too many", "body": "six files", "attachment_file_ids": six_files},
        headers=h1,
    )
    assert r6.status_code == 422

    # Pending, infected, wrong-kind, foreign file -> 422
    f_pending = await _make_support_file(
        db_session, u1.id, upload_status=UploadStatus.uploaded, scan_status=ScanStatus.pending
    )
    f_infected = await _make_support_file(
        db_session, u1.id, upload_status=UploadStatus.uploaded, scan_status=ScanStatus.infected
    )
    f_resume = await _make_support_file(
        db_session, u1.id, kind=FileKind.resume, file_name="cv.pdf", mime_type="application/pdf"
    )
    f_foreign = await _make_support_file(db_session, u2.id)

    for bad_file in (f_pending, f_infected, f_resume, f_foreign):
        r = await client.post(
            TICKETS,
            json={"subject": "Bad file", "body": "test", "attachment_file_ids": [str(bad_file.id)]},
            headers=h1,
        )
        assert r.status_code == 422

    # Extra fields rejected -> 422
    r_extra = await client.post(
        TICKETS,
        json={"subject": "Extra", "body": "test", "priority": "urgent"},
        headers=h1,
    )
    assert r_extra.status_code == 422

    # Reuse already-linked file -> 422
    f_ok = await _make_support_file(db_session, u1.id)
    t1 = await raise_ticket(client, h1, attachment_file_ids=[str(f_ok.id)])
    r_reuse = await client.post(
        TICKETS,
        json={"subject": "Reuse", "body": "test", "attachment_file_ids": [str(f_ok.id)]},
        headers=h1,
    )
    assert r_reuse.status_code == 422

    # IDOR: u2 cannot download u1's attachment -> 404
    assert (
        await client.get(f"{TICKETS}/{t1['id']}/attachments/{f_ok.id}/download", headers=h2)
    ).status_code == 404

    # Unauthenticated -> 401
    assert (
        await client.get(f"{TICKETS}/{t1['id']}/attachments/{f_ok.id}/download")
    ).status_code == 401
    assert (
        await client.get(f"{A_TICKETS}/{t1['id']}/attachments/{f_ok.id}/download")
    ).status_code == 401

    # Non-admin on admin download -> 401/403
    assert (
        await client.get(f"{A_TICKETS}/{t1['id']}/attachments/{f_ok.id}/download", headers=h1)
    ).status_code in (401, 403)

    # > 25 attachments per ticket -> 422
    # Attach 5 batches of 5 = 25, then 1 more fails
    t_cap = await raise_ticket(client, h1, subject="Cap test")
    for _ in range(5):
        batch = [str((await _make_support_file(db_session, u1.id)).id) for _ in range(5)]
        resp = await client.post(
            f"{TICKETS}/{t_cap['id']}/messages",
            json={"body": "batch", "attachment_file_ids": batch},
            headers=h1,
        )
        assert resp.status_code == 201
    f_26 = await _make_support_file(db_session, u1.id)
    resp_26 = await client.post(
        f"{TICKETS}/{t_cap['id']}/messages",
        json={"body": "over cap", "attachment_file_ids": [str(f_26.id)]},
        headers=h1,
    )
    assert resp_26.status_code == 422
    assert admin is not None


async def test_admin_role_filter_org_check_polling_and_notifications(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    founder = await make_user(db_session, "f@example.com", roles=(UserRole.startup,))
    await make_user(db_session, "s@example.com", roles=(UserRole.jobseeker,))
    h_founder = await user_headers(client, "f@example.com")
    h_seeker = await user_headers(client, "s@example.com")
    admin = await admin_with_session(client, db_session, "staff@example.com", "support")

    # Org check: non-member -> 422; member -> 201
    org = await make_org(db_session, founder, role=OrgRole.owner)
    bad_org_resp = await client.post(
        TICKETS,
        json={"subject": "Org issue", "body": "help", "organization_id": str(org.id)},
        headers=h_seeker,
    )
    assert bad_org_resp.status_code == 422

    t_founder = await raise_ticket(
        client, h_founder, subject="Startup org issue", organization_id=str(org.id)
    )
    t_seeker = await raise_ticket(client, h_seeker, subject="Jobseeker issue")

    # Admin role filter
    r_startup = await client.get(f"{A_TICKETS}?role=startup", headers=admin.headers)
    assert r_startup.status_code == 200
    assert [i["id"] for i in r_startup.json()["items"]] == [t_founder["id"]]

    r_seeker = await client.get(f"{A_TICKETS}?role=jobseeker", headers=admin.headers)
    assert r_seeker.status_code == 200
    assert [i["id"] for i in r_seeker.json()["items"]] == [t_seeker["id"]]

    # Polling: ETag & since -> 304
    g1 = await client.get(f"{TICKETS}/{t_founder['id']}", headers=h_founder)
    assert g1.status_code == 200
    etag = g1.headers["etag"]
    g_etag = await client.get(
        f"{TICKETS}/{t_founder['id']}", headers={**h_founder, "If-None-Match": etag}
    )
    assert g_etag.status_code == 304

    updated_at = g1.json()["updated_at"]
    g_since = await client.get(
        f"{TICKETS}/{t_founder['id']}", params={"since": updated_at}, headers=h_founder
    )
    assert g_since.status_code == 304

    # Assign ticket to admin, then staff public reply + internal note + requester reply -> notifications
    await client.patch(
        f"{A_TICKETS}/{t_founder['id']}",
        json={"assignee_id": str(admin.user.id), "reason": "Taking ticket"},
        headers=admin.headers,
    )
    await client.post(
        f"{A_TICKETS}/{t_founder['id']}/messages",
        json={"body": "Internal note only", "internal": True},
        headers=admin.headers,
    )
    await client.post(
        f"{A_TICKETS}/{t_founder['id']}/messages",
        json={"body": "Public staff reply", "internal": False},
        headers=admin.headers,
    )
    await client.post(
        f"{TICKETS}/{t_founder['id']}/messages",
        json={"body": "Requester follow up"},
        headers=h_founder,
    )

    notifs = (
        await db_session.execute(
            select(Notification).where(Notification.entity_id == t_founder["id"])
        )
    ).scalars().all()
    event_keys = {n.event_key for n in notifs}
    assert "support_ticket_created" in event_keys
    assert "support_ticket_staff_replied" in event_keys
    assert "support_ticket_requester_replied" in event_keys
    # Only 2 notifications for founder (created + public reply), never internal note
    founder_notifs = [n for n in notifs if n.user_id == founder.id]
    assert len(founder_notifs) == 2
