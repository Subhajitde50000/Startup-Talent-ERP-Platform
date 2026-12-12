"""Tests for ATS breakdown (general & job modes), tailoring, auth, IDOR, and validation."""

import uuid

from app.tests.test_funding_rounds import _signup_verified
from app.tests.test_job_discovery import marketplace
from app.tests.test_jobs import jobs_workspace
from app.tests.test_resumes import _sample_payload

__all__ = ["marketplace", "jobs_workspace"]


async def test_ats_general_and_job_modes(client, marketplace):
    w = marketplace
    seeker = w["candidate"]
    headers = seeker["headers"]

    created = await client.post("/api/v1/resumes", headers=headers, json=_sample_payload())
    assert created.status_code == 201
    rid = created.json()["id"]

    # General mode (default)
    general = await client.post(f"/api/v1/resumes/{rid}/ats-runs", headers=headers, json={})
    assert general.status_code == 201, general.text
    g_data = general.json()
    assert g_data["run_type"] == "ats"
    assert g_data["mode"] == "general"
    assert 0 <= g_data["score"] <= 100
    assert isinstance(g_data["suggestions"], list)

    # Job mode via pasted job_description
    jd_run = await client.post(
        f"/api/v1/resumes/{rid}/ats-runs",
        headers=headers,
        json={
            "mode": "job",
            "job_description": "Looking for a Python FastAPI PostgreSQL engineer with Kubernetes and Redis experience.",
        },
    )
    assert jd_run.status_code == 201, jd_run.text
    jd_data = jd_run.json()
    assert jd_data["mode"] == "job"
    assert "python" in jd_data["matched_keywords"]
    assert "kubernetes" in jd_data["missing_keywords"]

    # Job mode via job_id
    job_run = await client.post(
        f"/api/v1/resumes/{rid}/ats-runs",
        headers=headers,
        json={"mode": "job", "job_id": w["job"]["id"]},
    )
    assert job_run.status_code == 201, job_run.text
    assert job_run.json()["job_id"] == w["job"]["id"]

    # List ATS runs
    listed = await client.get(f"/api/v1/resumes/{rid}/ats-runs", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 3


async def test_tailor_resume_and_validation_and_security(client, marketplace):
    w = marketplace
    owner = w["candidate"]
    other = await _signup_verified(client, "other-ats@resumes.dev", "jobseeker")

    created = await client.post("/api/v1/resumes", headers=owner["headers"], json=_sample_payload())
    rid = created.json()["id"]

    # Tailor with job_description
    tailored = await client.post(
        f"/api/v1/resumes/{rid}/tailor",
        headers=owner["headers"],
        json={"job_description": "Seeking Backend Engineer skilled in Python, FastAPI, Docker, and Kafka."},
    )
    assert tailored.status_code == 201, tailored.text
    t_data = tailored.json()
    assert t_data["run_type"] == "tailor"
    assert t_data["mode"] == "job"
    assert len(t_data["suggestions"]) >= 1

    # Tailor with job_id
    tailored_job = await client.post(
        f"/api/v1/resumes/{rid}/tailor",
        headers=owner["headers"],
        json={"job_id": w["job"]["id"]},
    )
    assert tailored_job.status_code == 201, tailored_job.text

    # Validation errors -> 422
    assert (
        await client.post(f"/api/v1/resumes/{rid}/ats-runs", headers=owner["headers"], json={"mode": "job"})
    ).status_code == 422
    assert (
        await client.post(f"/api/v1/resumes/{rid}/tailor", headers=owner["headers"], json={})
    ).status_code == 422
    assert (
        await client.post(
            f"/api/v1/resumes/{rid}/ats-runs",
            headers=owner["headers"],
            json={"mode": "general", "extra_field": "x"},
        )
    ).status_code == 422

    # Missing job -> 404
    assert (
        await client.post(
            f"/api/v1/resumes/{rid}/ats-runs",
            headers=owner["headers"],
            json={"mode": "job", "job_id": str(uuid.uuid4())},
        )
    ).status_code == 404

    # Auth -> 401
    assert (await client.post(f"/api/v1/resumes/{rid}/ats-runs", json={})).status_code == 401
    assert (await client.get(f"/api/v1/resumes/{rid}/ats-runs")).status_code == 401
    assert (
        await client.post(f"/api/v1/resumes/{rid}/tailor", json={"job_description": "Python"})
    ).status_code == 401

    # IDOR -> 403
    assert (
        await client.post(f"/api/v1/resumes/{rid}/ats-runs", headers=other["headers"], json={})
    ).status_code == 403
    assert (
        await client.get(f"/api/v1/resumes/{rid}/ats-runs", headers=other["headers"])
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/resumes/{rid}/tailor",
            headers=other["headers"],
            json={"job_description": "Python"},
        )
    ).status_code == 403
