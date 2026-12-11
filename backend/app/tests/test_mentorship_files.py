"""Tests for mentorship shared files (/api/v1/mentorships/{id}/files)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agreement import AgreementStatus, AgreementType, MentorAgreement
from app.models.file import File
from app.tests.test_session import _pair, _signup

pytestmark = pytest.mark.asyncio
API = "/api/v1"


def _ready_file(
    *,
    owner_org_id: uuid.UUID | None,
    uploaded_by: uuid.UUID,
    name: str = "pitch.pdf",
    ready: bool = True,
) -> File:
    now = datetime.now(UTC)
    key_prefix = f"org/{owner_org_id}" if owner_org_id else f"personal/{uploaded_by}"
    return File(
        id=uuid.uuid4(),
        owner_org_id=owner_org_id,
        uploaded_by=uploaded_by,
        kind="pitch_deck" if owner_org_id else "document",
        file_name=name,
        storage_key=f"{key_prefix}/{uuid.uuid4()}-{name}",
        mime_type="application/pdf",
        byte_size=2048,
        checksum_sha256="a" * 64 if ready else None,
        scan_status="clean" if ready else "pending",
        upload_status="ready" if ready else "uploaded",
        scanned_at=now if ready else None,
        confirmed_at=now if ready else None,
        upload_expires_at=now + timedelta(hours=1),
    )


async def test_mentorship_files_requires_auth(client: AsyncClient) -> None:
    mid = uuid.uuid4()
    assert (await client.get(f"{API}/mentorships/{mid}/files")).status_code == 401
    assert (await client.post(f"{API}/mentorships/{mid}/files", json={"file_id": str(uuid.uuid4())})).status_code == 401


async def test_mentorship_files_agreement_gate_and_permissions(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pair = await _pair(client, "mf")
    founder_headers = pair["founder"]["headers"]
    founder_id = pair["founder"]["id"]
    mentor_headers = pair["mentor"]["headers"]
    mentor_id = pair["mentor"]["id"]
    org_id = pair["org_id"]
    mid = pair["mid"]
    outsider = await _signup(client, "outsider_mf@test.in")
    outsider_headers = outsider["headers"]

    org_file = _ready_file(owner_org_id=uuid.UUID(org_id), uploaded_by=uuid.UUID(founder_id))
    pending_file = _ready_file(
        owner_org_id=uuid.UUID(org_id),
        uploaded_by=uuid.UUID(founder_id),
        name="pending.pdf",
        ready=False,
    )
    db_session.add_all([org_file, pending_file])
    await db_session.commit()

    # Outsider gets 404
    assert (await client.get(f"{API}/mentorships/{mid}/files", headers=outsider_headers)).status_code == 404

    # Pending file cannot be shared
    bad_share = await client.post(
        f"{API}/mentorships/{mid}/files",
        headers=founder_headers,
        json={"file_id": str(pending_file.id)},
    )
    assert bad_share.status_code == 409

    # Extra field rejected
    assert (
        await client.post(
            f"{API}/mentorships/{mid}/files",
            headers=founder_headers,
            json={"file_id": str(org_file.id), "extra": 1},
        )
    ).status_code == 422

    # Startup shares ready file
    shared = await client.post(
        f"{API}/mentorships/{mid}/files",
        headers=founder_headers,
        json={"file_id": str(org_file.id)},
    )
    assert shared.status_code == 201, shared.text
    share_id = shared.json()["id"]

    # Idempotent re-share returns same share_id
    again = await client.post(
        f"{API}/mentorships/{mid}/files",
        headers=founder_headers,
        json={"file_id": str(org_file.id)},
    )
    assert again.status_code == 201 and again.json()["id"] == share_id

    # Before agreement is signed: mentor sees agreement_signed=False, items=[], download=403
    m_list_before = await client.get(f"{API}/mentorships/{mid}/files", headers=mentor_headers)
    assert m_list_before.status_code == 200
    assert m_list_before.json()["agreement_signed"] is False
    assert m_list_before.json()["items"] == []

    m_dl_before = await client.post(
        f"{API}/mentorships/{mid}/files/{share_id}/download-url",
        headers=mentor_headers,
    )
    assert m_dl_before.status_code == 403

    # Sign agreement
    ag = MentorAgreement(
        id=uuid.uuid4(),
        mentorship_id=uuid.UUID(mid),
        version=1,
        proposed_by_side="mentor",
        status=AgreementStatus.signed.value,
        agreement_type=AgreementType.pro_bono.value,
        currency="INR",
        created_by=uuid.UUID(mentor_id),
        mentor_signed_at=datetime.now(UTC),
        startup_signed_at=datetime.now(UTC),
    )
    db_session.add(ag)
    await db_session.commit()

    # After agreement is signed: mentor sees the file and gets download URL
    m_list_after = await client.get(f"{API}/mentorships/{mid}/files", headers=mentor_headers)
    assert m_list_after.status_code == 200
    assert m_list_after.json()["agreement_signed"] is True
    assert len(m_list_after.json()["items"]) == 1
    assert m_list_after.json()["items"][0]["file_name"] == "pitch.pdf"

    m_dl_after = await client.post(
        f"{API}/mentorships/{mid}/files/{share_id}/download-url",
        headers=mentor_headers,
    )
    assert m_dl_after.status_code == 200
    assert m_dl_after.json()["url"]

    # Mentor cannot delete a file shared by the startup (403)
    assert (
        await client.delete(f"{API}/mentorships/{mid}/files/{share_id}", headers=mentor_headers)
    ).status_code == 403

    # Startup can unshare (204)
    assert (
        await client.delete(f"{API}/mentorships/{mid}/files/{share_id}", headers=founder_headers)
    ).status_code == 204
