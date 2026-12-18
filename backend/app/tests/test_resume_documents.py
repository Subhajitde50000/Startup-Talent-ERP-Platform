"""Tests for resume supporting documents: upload, security validation, limits, reorder, combined PDF."""

import io
import uuid

import pytest
from httpx import AsyncClient
from PIL import Image
from pypdf import PdfReader, PdfWriter

from app.tests.test_resumes import _sample_content, _signup_verified


def _make_png_bytes(width: int = 120, height: int = 80, color: tuple[int, int, int] = (20, 90, 60)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buf, format="PNG")
    return buf.getvalue()


def _make_jpg_bytes(width: int = 120, height: int = 80) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), (40, 60, 140)).save(buf, format="JPEG")
    return buf.getvalue()


def _make_pdf_bytes(pages: int = 1, *, encrypt: bool = False) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=400, height=600)
    if encrypt:
        writer.encrypt("secret123")
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


async def _create_resume_with_entries(client: AsyncClient, headers: dict) -> tuple[str, dict[str, str]]:
    exp_id = str(uuid.uuid4())
    edu_id = str(uuid.uuid4())
    proj_id = str(uuid.uuid4())
    cert_id = str(uuid.uuid4())

    content = _sample_content()
    content["experience"][0]["entry_id"] = exp_id
    content["education"][0]["entry_id"] = edu_id
    content["projects"] = [
        {"entry_id": proj_id, "name": "Forma Engine", "highlights": ["Built PDF pipeline"], "tech_stack": ["Python"]}
    ]
    content["certifications"] = [
        {"entry_id": cert_id, "name": "AWS SAA", "issuer": "Amazon", "date": "2024"}
    ]
    res = await client.post(
        "/api/v1/resumes",
        headers=headers,
        json={"title": "Docs Resume", "mode": "candidate", "template": "classic", "content": content},
    )
    assert res.status_code == 201, res.text
    return res.json()["id"], {
        "experience": exp_id,
        "education": edu_id,
        "projects": proj_id,
        "certifications": cert_id,
    }


@pytest.mark.asyncio
async def test_document_auth_role_and_owner_guards(client: AsyncClient) -> None:
    seeker = await _signup_verified(client, "doc_seeker1@example.com")
    other = await _signup_verified(client, "doc_seeker2@example.com")
    employer = await _signup_verified(client, "doc_emp@example.com", role="employer")

    rid, ids = await _create_resume_with_entries(client, seeker["headers"])

    # Unauthenticated -> 401
    assert (await client.get(f"/api/v1/resumes/{rid}/documents")).status_code == 401

    # Wrong role -> 403
    assert (
        await client.get(f"/api/v1/resumes/{rid}/documents", headers=employer["headers"])
    ).status_code == 403

    # Wrong owner -> 403
    assert (
        await client.get(f"/api/v1/resumes/{rid}/documents", headers=other["headers"])
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/resumes/{rid}/documents",
            headers=other["headers"],
            data={"section": "experience", "entry_id": ids["experience"]},
            files={"file": ("offer.pdf", _make_pdf_bytes(), "application/pdf")},
        )
    ).status_code == 403


@pytest.mark.asyncio
async def test_document_validation_and_security_rules(client: AsyncClient) -> None:
    seeker = await _signup_verified(client, "doc_val@example.com")
    rid, ids = await _create_resume_with_entries(client, seeker["headers"])
    url = f"/api/v1/resumes/{rid}/documents"

    # Wrong file type (.txt)
    r_txt = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert r_txt.status_code == 422

    # Fake extension (PNG bytes renamed to .pdf)
    r_fake = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("fake.pdf", _make_png_bytes(), "application/pdf")},
    )
    assert r_fake.status_code == 422

    # Oversized file (> 10 MB)
    r_big = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("big.pdf", b"%PDF-1.4\n" + b"0" * (10 * 1024 * 1024 + 100), "application/pdf")},
    )
    assert r_big.status_code == 422

    # Corrupt PDF
    r_corrupt = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("corrupt.pdf", b"%PDF-1.4\ngarbage%%EOF", "application/pdf")},
    )
    assert r_corrupt.status_code == 422

    # Encrypted PDF
    r_enc = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("enc.pdf", _make_pdf_bytes(encrypt=True), "application/pdf")},
    )
    assert r_enc.status_code == 422

    # Huge image (> 20M pixels)
    r_huge_img = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("huge.png", _make_png_bytes(5000, 5000), "image/png")},
    )
    assert r_huge_img.status_code == 422

    # Empty resume combined PDF returns clear 422 error
    r_empty_pdf = await client.get(f"{url}/combined-pdf", headers=seeker["headers"])
    assert r_empty_pdf.status_code == 422

    # Too many files per entry (> 10)
    for i in range(10):
        ok = await client.post(
            url,
            headers=seeker["headers"],
            data={"section": "experience", "entry_id": ids["experience"], "label": f"Doc {i}"},
            files={"file": (f"doc_{i}.png", _make_png_bytes(), "image/png")},
        )
        assert ok.status_code == 201, ok.text

    r_11 = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "experience", "entry_id": ids["experience"]},
        files={"file": ("doc_11.png", _make_png_bytes(), "image/png")},
    )
    assert r_11.status_code == 422


@pytest.mark.asyncio
async def test_document_limits_per_resume_entry_delete_reorder_combined_pdf_and_share(
    client: AsyncClient,
) -> None:
    seeker = await _signup_verified(client, "doc_flow@example.com")
    rid, ids = await _create_resume_with_entries(client, seeker["headers"])
    url = f"/api/v1/resumes/{rid}/documents"

    # Upload out of section order: cert (1 page), skills (1 page), edu (2-page PDF), exp (1 page JPG)
    d_cert = (
        await client.post(
            url,
            headers=seeker["headers"],
            data={"section": "certifications", "entry_id": ids["certifications"], "label": "AWS Cert"},
            files={"file": ("aws.png", _make_png_bytes(), "image/png")},
        )
    ).json()
    d_skill = (
        await client.post(
            url,
            headers=seeker["headers"],
            data={"section": "skills", "label": "Skill Badge"},
            files={"file": ("badge.png", _make_png_bytes(), "image/png")},
        )
    ).json()
    d_edu = (
        await client.post(
            url,
            headers=seeker["headers"],
            data={"section": "education", "entry_id": ids["education"], "label": "Transcript"},
            files={"file": ("transcript.pdf", _make_pdf_bytes(pages=2), "application/pdf")},
        )
    ).json()
    d_exp1 = (
        await client.post(
            url,
            headers=seeker["headers"],
            data={"section": "experience", "entry_id": ids["experience"], "label": "Offer Letter"},
            files={"file": ("offer.jpg", _make_jpg_bytes(), "image/jpeg")},
        )
    ).json()
    d_exp2 = (
        await client.post(
            url,
            headers=seeker["headers"],
            data={"section": "experience", "entry_id": ids["experience"], "label": "Relieving Letter"},
            files={"file": ("relieving.png", _make_png_bytes(), "image/png")},
        )
    ).json()

    # Reorder experience docs
    reord = await client.patch(
        f"{url}/reorder",
        headers=seeker["headers"],
        json={
            "section": "experience",
            "entry_id": ids["experience"],
            "document_ids": [d_exp2["id"], d_exp1["id"]],
        },
    )
    assert reord.status_code == 200
    items = reord.json()["items"]
    assert [i["id"] for i in items] == [
        d_exp2["id"],
        d_exp1["id"],
        d_edu["id"],
        d_skill["id"],
        d_cert["id"],
    ]

    # Combined PDF: 2 (exp) + 2 (edu 2-page PDF) + 1 (skills) + 1 (cert) = 6 pages
    comb = await client.get(f"{url}/combined-pdf", headers=seeker["headers"])
    assert comb.status_code == 200
    assert comb.headers["content-type"] == "application/pdf"
    reader = PdfReader(io.BytesIO(comb.content))
    assert len(reader.pages) == 6

    # Public share endpoint never returns documents
    sh = await client.post(f"/api/v1/resumes/{rid}/share", headers=seeker["headers"])
    token = sh.json()["share_token"]
    pub = await client.get(f"/api/v1/public/resumes/{token}")
    assert pub.status_code == 200
    assert "documents" not in pub.json()

    # Deleting an entry in PATCH /resumes/{id} soft-deletes its documents
    cur = (await client.get(f"/api/v1/resumes/{rid}", headers=seeker["headers"])).json()
    new_content = cur["content"]
    new_content["certifications"] = []
    upd = await client.patch(
        f"/api/v1/resumes/{rid}",
        headers=seeker["headers"],
        json={"content": new_content},
    )
    assert upd.status_code == 200
    after_list = (await client.get(url, headers=seeker["headers"])).json()["items"]
    assert all(i["id"] != d_cert["id"] for i in after_list)

    # Replace a document in-place (preserves sort_order and updates file)
    rep = await client.put(
        f"{url}/{d_exp2['id']}",
        headers=seeker["headers"],
        files={"file": ("relieving_v2.pdf", _make_pdf_bytes(pages=1), "application/pdf")},
    )
    assert rep.status_code == 200, rep.text
    assert rep.json()["id"] == d_exp2["id"]
    assert rep.json()["file_name"] == "relieving_v2.pdf"
    assert rep.json()["sort_order"] == 0

    # Delete a single document
    del_resp = await client.delete(f"{url}/{d_skill['id']}", headers=seeker["headers"])
    assert del_resp.status_code == 204
    after_del = (await client.get(url, headers=seeker["headers"])).json()["items"]
    assert all(i["id"] != d_skill["id"] for i in after_del)


@pytest.mark.asyncio
async def test_document_50_per_resume_limit(client: AsyncClient) -> None:
    seeker = await _signup_verified(client, "doc_50@example.com")
    exp_ids = [str(uuid.uuid4()) for _ in range(5)]
    content = _sample_content()
    content["experience"] = [
        {"entry_id": eid, "company": f"Co {i}", "position": "Eng", "highlights": []}
        for i, eid in enumerate(exp_ids)
    ]
    res = await client.post(
        "/api/v1/resumes",
        headers=seeker["headers"],
        json={"title": "50 Limit", "mode": "candidate", "template": "classic", "content": content},
    )
    assert res.status_code == 201
    rid = res.json()["id"]
    url = f"/api/v1/resumes/{rid}/documents"
    png = _make_png_bytes(40, 40)

    # 10 docs in each of 5 entries = 50 docs
    for eid in exp_ids:
        for j in range(10):
            r = await client.post(
                url,
                headers=seeker["headers"],
                data={"section": "experience", "entry_id": eid},
                files={"file": (f"d{j}.png", png, "image/png")},
            )
            assert r.status_code == 201

    # 51st doc (in skills) -> 422
    r_51 = await client.post(
        url,
        headers=seeker["headers"],
        data={"section": "skills"},
        files={"file": ("extra.png", png, "image/png")},
    )
    assert r_51.status_code == 422
