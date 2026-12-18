"""Tests for resume-engine backed resumes API (CRUD, roles, ownership, PDF, ATS, AI, export)."""

import uuid
from unittest.mock import MagicMock, patch

import pytest
from httpx import AsyncClient
from resume_engine import TailorResult
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.file import File
from app.models.talent import TalentProfile
from app.models.user import User

PASSWORD = "Str0ng!Password99"


async def _signup_verified(
    client: AsyncClient, email: str, role: str = "jobseeker", display_name: str = "Aarav Sharma"
) -> dict:
    from app.services import email_service

    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": PASSWORD,
            "display_name": display_name,
            "role": role,
        },
    )
    assert resp.status_code in (200, 201), resp.text
    code = email_service.SENT_EMAILS[-1]["body"]
    import re

    m = re.search(r"(\d{6})", code)
    assert m
    ver = await client.post(
        "/api/v1/auth/verify-email", json={"email": email, "code": m.group(1)}
    )
    assert ver.status_code == 200, ver.text
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return {"email": email, "headers": {"Authorization": f"Bearer {token}"}}


def _sample_content() -> dict:
    return {
        "mode": "candidate",
        "contact": {
            "full_name": "Aarav Sharma",
            "headline": "Backend Engineer",
            "email": "aarav@example.com",
            "phone": "+91 98765 43210",
            "location": "Bengaluru, India",
        },
        "summary": "Backend engineer with 3 years of experience building FastAPI APIs.",
        "experience": [
            {
                "company": "Acme Tech",
                "position": "Software Engineer",
                "start_date": "2022-06",
                "end_date": "present",
                "highlights": ["Built FastAPI microservices handling 5,000 requests/sec."],
            }
        ],
        "education": [
            {
                "institution": "NIT Trichy",
                "degree": "B.Tech",
                "area": "Computer Science",
                "end_date": "2022-05",
            }
        ],
        "skills": [{"category": "Languages", "items": ["Python", "SQL", "FastAPI"]}],
    }


@pytest.mark.asyncio
async def test_resume_auth_and_role_guards(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/resumes")).status_code == 401
    assert (await client.get("/api/v1/resumes/templates")).status_code == 401
    assert (await client.post("/api/v1/resumes", json={})).status_code == 401

    employer = await _signup_verified(client, "emp_res@example.com", role="employer")
    assert (await client.get("/api/v1/resumes", headers=employer["headers"])).status_code == 403
    assert (
        await client.get("/api/v1/resumes/templates", headers=employer["headers"])
    ).status_code == 403


@pytest.mark.asyncio
async def test_resume_crud_search_filter_sort_default_share_delete(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    seeker = await _signup_verified(client, "seeker1@example.com")
    other = await _signup_verified(client, "seeker2@example.com")

    # Templates & profile prefill
    tpl_resp = await client.get("/api/v1/resumes/templates", headers=seeker["headers"])
    assert tpl_resp.status_code == 200
    names = {t["name"] for t in tpl_resp.json()["items"]}
    assert {"classic", "india_fresher", "india_corporate"}.issubset(names)

    prefill = await client.get("/api/v1/resumes/profile-prefill", headers=seeker["headers"])
    assert prefill.status_code == 200
    assert prefill.json()["content"]["contact"]["full_name"] == "Aarav Sharma"
    assert "contact.phone" in prefill.json()["missing_fields"]

    # Create two resumes (candidate + tailored)
    r1 = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={
            "title": "Backend Resume",
            "mode": "candidate",
            "template": "india_corporate",
            "target_role": "Backend Engineer",
            "is_default": True,
            "content": _sample_content(),
        },
    )
    assert r1.status_code == 201, r1.text
    id1 = r1.json()["id"]

    r2 = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={
            "title": "Acme Tailored",
            "mode": "tailored",
            "template": "classic",
            "target_role": "Staff Engineer",
            "target_company": "Acme",
            "job_description": "Looking for Python and FastAPI.",
            "content": _sample_content(),
        },
    )
    assert r2.status_code == 201, r2.text
    id2 = r2.json()["id"]

    # TalentProfile.resume_id synced on default
    user_row = (
        await db_session.execute(select(User).where(User.primary_email == "seeker1@example.com"))
    ).scalar_one()
    tp = TalentProfile(user_id=user_row.id)
    db_session.add(tp)
    await db_session.commit()

    def_resp = await client.post(f"/api/v1/resumes/{id2}/default", headers=seeker["headers"])
    assert def_resp.status_code == 200
    assert def_resp.json()["is_default"] is True
    await db_session.refresh(tp)
    assert str(tp.resume_id) == id2

    # List: search, filter, sort
    lst = await client.get(
        "/api/v1/resumes?search=Acme&mode=tailored&template=classic&sort=title_asc",
        headers=seeker["headers"],
    )
    assert lst.status_code == 200
    assert lst.json()["total"] == 1
    assert lst.json()["items"][0]["id"] == id2

    # Wrong owner -> 403
    assert (await client.get(f"/api/v1/resumes/{id1}", headers=other["headers"])).status_code == 403
    assert (
        await client.patch(f"/api/v1/resumes/{id1}", headers=other["headers"], json={"title": "X"})
    ).status_code == 403
    assert (
        await client.delete(f"/api/v1/resumes/{id1}", headers=other["headers"])
    ).status_code == 403

    # Update & missing fields
    upd = await client.patch(
        f"/api/v1/resumes/{id1}",
        headers=seeker["headers"],
        json={"title": "Backend Resume v2"},
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "Backend Resume v2"

    mf = await client.get(f"/api/v1/resumes/{id1}/missing-fields", headers=seeker["headers"])
    assert mf.status_code == 200
    assert isinstance(mf.json()["missing_fields"], list)

    # Share + public + revoke
    sh = await client.post(f"/api/v1/resumes/{id1}/share", headers=seeker["headers"])
    assert sh.status_code == 200
    token = sh.json()["share_token"]
    pub = await client.get(f"/api/v1/public/resumes/{token}")
    assert pub.status_code == 200
    assert pub.json()["id"] == id1

    rev = await client.delete(f"/api/v1/resumes/{id1}/share", headers=seeker["headers"])
    assert rev.status_code == 204
    assert (await client.get(f"/api/v1/public/resumes/{token}")).status_code == 404

    # Soft delete clears default & talent_profiles.resume_id
    d2 = await client.delete(f"/api/v1/resumes/{id2}", headers=seeker["headers"])
    assert d2.status_code == 204
    assert (await client.get(f"/api/v1/resumes/{id2}", headers=seeker["headers"])).status_code == 404
    await db_session.refresh(tp)
    assert tp.resume_id is None


@pytest.mark.asyncio
async def test_resume_validation_errors(client: AsyncClient) -> None:
    seeker = await _signup_verified(client, "seeker_val@example.com")
    # Blank-string dates normalize to None and render cleanly (no 500)
    blank_dates_content = _sample_content()
    blank_dates_content["experience"].append(
        {
            "company": "Startup",
            "position": "Intern",
            "start_date": "",
            "end_date": "",
            "location": "",
            "highlights": [],
        }
    )
    blank_res = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={"title": "Blank Dates", "template": "classic", "content": blank_dates_content},
    )
    assert blank_res.status_code == 201
    blank_pdf = await client.post(
        f"/api/v1/resumes/{blank_res.json()['id']}/render-pdf",
        headers=seeker["headers"],
    )
    assert blank_pdf.status_code == 200
    assert blank_pdf.content.startswith(b"%PDF-")

    # Invalid phone for RenderCV returns clean 422 VALIDATION_ERROR instead of 500
    bad_phone_content = _sample_content()
    bad_phone_content["contact"]["phone"] = "07063727974"
    bad_phone_res = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={"title": "Bad Phone", "template": "classic", "content": bad_phone_content},
    )
    assert bad_phone_res.status_code == 201
    bad_phone_pdf = await client.post(
        f"/api/v1/resumes/{bad_phone_res.json()['id']}/render-pdf",
        headers=seeker["headers"],
    )
    assert bad_phone_pdf.status_code == 422
    assert bad_phone_pdf.json()["error"]["code"] == "VALIDATION_ERROR"

    # Unknown template
    bad_tpl = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={"title": "T", "template": "nonexistent", "content": _sample_content()},
    )
    assert bad_tpl.status_code == 422

    # Extra forbidden field
    bad_extra = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={"title": "T", "unknown_field": 1, "content": _sample_content()},
    )
    assert bad_extra.status_code == 422


@pytest.mark.asyncio
async def test_resume_pdf_ats_ai_and_export_file(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    seeker = await _signup_verified(client, "seeker_pdf@example.com")
    r = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={
            "title": "Exportable Resume",
            "mode": "candidate",
            "template": "india_corporate",
            "target_role": "Backend Engineer",
            "content": _sample_content(),
        },
    )
    assert r.status_code == 201
    rid = r.json()["id"]

    # Render PDF
    pdf = await client.post(f"/api/v1/resumes/{rid}/render-pdf", headers=seeker["headers"])
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-")

    # ATS check
    ats = await client.post(
        f"/api/v1/resumes/{rid}/ats",
        headers=seeker["headers"],
        json={"job_description": "Seeking Python FastAPI engineer with SQL."},
    )
    assert ats.status_code == 200
    assert 0 <= ats.json()["score"] <= 100

    # Export to File (for job applications)
    exp = await client.post(f"/api/v1/resumes/{rid}/export-file", headers=seeker["headers"])
    assert exp.status_code == 201, exp.text
    file_id = exp.json()["id"]
    file_row = (await db_session.execute(select(File).where(File.id == uuid.UUID(file_id)))).scalar_one()
    assert file_row.kind == "resume"
    assert file_row.upload_status == "ready"
    assert file_row.scan_status == "clean"

    # AI unconfigured -> 503 AI_NOT_CONFIGURED (no fake text)
    settings = get_settings()
    orig_key = settings.GROQ_API_KEY
    settings.GROQ_API_KEY = ""
    try:
        no_ai = await client.post(
            f"/api/v1/resumes/{rid}/ai/rewrite-bullet",
            headers=seeker["headers"],
            json={"bullet": "Worked on APIs"},
        )
        assert no_ai.status_code == 503
        assert no_ai.json()["error"]["code"] == "AI_NOT_CONFIGURED"
    finally:
        settings.GROQ_API_KEY = orig_key

    # AI configured -> mocked AIWriter
    mock_writer = MagicMock()
    mock_writer.rewrite_bullet.return_value = "Architected FastAPI microservices handling 5k RPS."
    mock_writer.write_summary.return_value = "Backend engineer specializing in Python and FastAPI."
    mock_writer.tailor.return_value = TailorResult(
        tailored_summary="Tailored summary",
        bullet_suggestions=["Quantify latency reductions."],
        missing_metrics_questions=["What p95 latency did you achieve?"],
    )
    with patch("app.services.resume_service._get_ai_writer", return_value=mock_writer):
        rb = await client.post(
            f"/api/v1/resumes/{rid}/ai/rewrite-bullet",
            headers=seeker["headers"],
            json={"bullet": "Worked on APIs"},
        )
        assert rb.status_code == 200
        assert rb.json()["bullet"] == "Architected FastAPI microservices handling 5k RPS."

        ws = await client.post(
            f"/api/v1/resumes/{rid}/ai/summary",
            headers=seeker["headers"],
            json={"target_role": "Senior Backend Engineer"},
        )
        assert ws.status_code == 200
        assert "Backend engineer" in ws.json()["summary"]

        tl = await client.post(
            f"/api/v1/resumes/{rid}/ai/tailor",
            headers=seeker["headers"],
            json={"job_description": "Python FastAPI engineer"},
        )
        assert tl.status_code == 200
        assert tl.json()["tailored_summary"] == "Tailored summary"
