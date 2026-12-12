"""Tests for resume CRUD, profile prefill, public sharing, auth, IDOR, and validation."""

import uuid

from sqlalchemy import select

from app.models.profile import Skill
from app.models.talent import TalentProfile, TalentProfileSkill
from app.models.user import User
from app.tests.test_funding_rounds import _signup_verified


def _sample_payload(**overrides) -> dict:
    base = {
        "title": "Senior Backend Engineer Resume",
        "target_role": "Backend Engineer",
        "status": "draft",
        "source": "manual",
        "is_default": True,
        "full_name": "Aarav Sharma",
        "email": "aarav@example.com",
        "phone": "+91-9876543210",
        "location": "Bengaluru, India",
        "linkedin_url": "https://linkedin.com/in/aarav",
        "github_url": "https://github.com/aarav",
        "website_url": "https://aarav.dev",
        "summary": "Backend engineer with 6 years building distributed Python and PostgreSQL systems.",
        "experiences": [
            {
                "job_title": "Senior Software Engineer",
                "company": "Acme Tech",
                "location": "Bengaluru",
                "start_date": "2022-01",
                "end_date": None,
                "is_current": True,
                "bullets": [
                    "Scaled FastAPI services to 50k RPS and reduced p99 latency by 35%.",
                    "Led migration from monolith to async microservices.",
                ],
                "sort_order": 0,
            }
        ],
        "education": [
            {
                "degree": "B.Tech",
                "institution": "IIT Delhi",
                "field_of_study": "Computer Science",
                "start_year": "2015",
                "end_year": "2019",
                "grade": "8.9 CGPA",
                "sort_order": 0,
            }
        ],
        "skills": [
            {"name": "Python", "sort_order": 0},
            {"name": "FastAPI", "sort_order": 1},
            {"name": "PostgreSQL", "sort_order": 2},
        ],
    }
    base.update(overrides)
    return base


async def test_profile_prefill_maps_user_and_talent_profile(client, db_session):
    seeker = await _signup_verified(client, "prefill@resumes.dev", "jobseeker")
    uid = (
        await db_session.execute(select(User.id).where(User.primary_email == "prefill@resumes.dev"))
    ).scalar_one()

    skill = Skill(name="TypeScript")
    db_session.add(skill)
    await db_session.flush()

    db_session.add(
        TalentProfile(
            user_id=uid,
            headline="Full Stack Engineer",
            summary="Building reliable web platforms.",
            current_location="Pune, India",
        )
    )
    await db_session.flush()
    db_session.add(TalentProfileSkill(user_id=uid, skill_id=skill.id))
    await db_session.commit()

    resp = await client.get("/api/v1/resumes/profile-prefill", headers=seeker["headers"])
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["email"] == "prefill@resumes.dev"
    assert data["location"] == "Pune, India"
    assert data["target_role"] == "Full Stack Engineer"
    assert data["summary"] == "Building reliable web platforms."
    assert data["phone"] is None
    assert len(data["skills"]) == 1
    assert data["skills"][0]["name"] == "TypeScript"


async def test_resume_crud_list_filter_and_soft_delete(client):
    seeker = await _signup_verified(client, "crud@resumes.dev", "jobseeker")
    headers = seeker["headers"]

    # Create draft + generated resumes
    r1 = await client.post("/api/v1/resumes", headers=headers, json=_sample_payload())
    assert r1.status_code == 201, r1.text
    d1 = r1.json()
    assert d1["status"] == "draft"
    assert d1["is_default"] is True
    assert len(d1["experiences"]) == 1
    assert len(d1["education"]) == 1
    assert len(d1["skills"]) == 3

    r2 = await client.post(
        "/api/v1/resumes",
        headers=headers,
        json=_sample_payload(title="Frontend CV", target_role="React Developer", status="generated", is_default=True),
    )
    assert r2.status_code == 201, r2.text
    d2 = r2.json()
    assert d2["status"] == "generated"
    assert d2["is_default"] is True

    # Previous default should be cleared
    r1_check = await client.get(f"/api/v1/resumes/{d1['id']}", headers=headers)
    assert r1_check.status_code == 200
    assert r1_check.json()["is_default"] is False

    # List with status filter & search
    listed = await client.get("/api/v1/resumes?status=generated&search=Frontend", headers=headers)
    assert listed.status_code == 200
    page = listed.json()
    assert page["total"] == 1
    assert page["items"][0]["id"] == d2["id"]
    assert page["items"][0]["experience_count"] == 1

    # Patch scalar + replace nested skills
    patched = await client.patch(
        f"/api/v1/resumes/{d1['id']}",
        headers=headers,
        json={
            "title": "Updated Backend CV",
            "status": "generated",
            "skills": [{"name": "Go", "sort_order": 0}],
        },
    )
    assert patched.status_code == 200, patched.text
    p_data = patched.json()
    assert p_data["title"] == "Updated Backend CV"
    assert p_data["status"] == "generated"
    assert [s["name"] for s in p_data["skills"]] == ["Go"]
    assert len(p_data["experiences"]) == 1  # untouched

    # Soft delete
    deleted = await client.delete(f"/api/v1/resumes/{d1['id']}", headers=headers)
    assert deleted.status_code == 204
    assert (await client.get(f"/api/v1/resumes/{d1['id']}", headers=headers)).status_code == 404


async def test_resume_share_and_public_read(client):
    seeker = await _signup_verified(client, "share@resumes.dev", "jobseeker")
    headers = seeker["headers"]

    created = await client.post("/api/v1/resumes", headers=headers, json=_sample_payload(status="generated"))
    assert created.status_code == 201
    rid = created.json()["id"]

    share = await client.post(f"/api/v1/resumes/{rid}/share", headers=headers)
    assert share.status_code == 200, share.text
    share_data = share.json()
    token = share_data["share_token"]
    assert share_data["share_path"] == f"/resumes/share/{token}"

    # Idempotent token on second call
    share_again = await client.post(f"/api/v1/resumes/{rid}/share", headers=headers)
    assert share_again.json()["share_token"] == token

    # Public read without auth
    pub = await client.get(f"/api/v1/public/resumes/{token}")
    assert pub.status_code == 200, pub.text
    pub_data = pub.json()
    assert pub_data["title"] == "Senior Backend Engineer Resume"
    assert "user_id" not in pub_data
    assert "share_token" not in pub_data
    assert "is_default" not in pub_data

    # Unknown token -> 404
    assert (await client.get("/api/v1/public/resumes/nonexistent-token")).status_code == 404

    # Deleted resume invalidates share link
    assert (await client.delete(f"/api/v1/resumes/{rid}", headers=headers)).status_code == 204
    assert (await client.get(f"/api/v1/public/resumes/{token}")).status_code == 404


async def test_resume_auth_idor_and_validation(client):
    owner = await _signup_verified(client, "owner@resumes.dev", "jobseeker")
    other = await _signup_verified(client, "other@resumes.dev", "jobseeker")

    created = await client.post("/api/v1/resumes", headers=owner["headers"], json=_sample_payload())
    assert created.status_code == 201
    rid = created.json()["id"]

    # Unauthenticated -> 401
    assert (await client.get("/api/v1/resumes")).status_code == 401
    assert (await client.get("/api/v1/resumes/profile-prefill")).status_code == 401
    assert (await client.post("/api/v1/resumes", json=_sample_payload())).status_code == 401
    assert (await client.get(f"/api/v1/resumes/{rid}")).status_code == 401

    # Wrong owner (IDOR) -> 403
    assert (await client.get(f"/api/v1/resumes/{rid}", headers=other["headers"])).status_code == 403
    assert (
        await client.patch(f"/api/v1/resumes/{rid}", headers=other["headers"], json={"title": "Hacked"})
    ).status_code == 403
    assert (await client.delete(f"/api/v1/resumes/{rid}", headers=other["headers"])).status_code == 403
    assert (await client.post(f"/api/v1/resumes/{rid}/share", headers=other["headers"])).status_code == 403

    # Validation errors -> 422 (blank title, extra/mass-assignment field)
    assert (
        await client.post("/api/v1/resumes", headers=owner["headers"], json={"title": "   "})
    ).status_code == 422
    assert (
        await client.post(
            "/api/v1/resumes",
            headers=owner["headers"],
            json={**_sample_payload(), "user_id": str(uuid.uuid4())},
        )
    ).status_code == 422
