"""Rule-based ATS analysis service supporting general and job-targeted modes."""

import re
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import not_found
from app.models.job import Job, JobSkill
from app.models.profile import Skill
from app.models.resume import Resume, ResumeAtsRun
from app.models.user import User
from app.schemas.ats_run import AtsRunCreate
from app.services import resume_service

_STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
    "in", "is", "it", "of", "on", "or", "that", "the", "to", "was", "were", "will",
    "with", "you", "your", "we", "our", "they", "their", "this", "these", "those",
    "can", "could", "should", "would", "may", "might", "must", "shall", "such",
    "about", "above", "after", "all", "also", "any", "been", "being", "both",
    "but", "each", "more", "most", "other", "over", "some", "than", "then",
    "into", "only", "very", "well", "work", "working", "team", "role", "experience",
    "years", "year", "using", "used", "strong", "good", "great", "ability",
}

_ACTION_VERBS = {
    "achieved", "architected", "automated", "built", "created", "delivered",
    "designed", "developed", "drove", "engineered", "established", "executed",
    "improved", "increased", "launched", "led", "managed", "mentored",
    "migrated", "optimized", "orchestrated", "reduced", "scaled", "shipped",
    "spearheaded", "streamlined",
}


def _resume_text(resume: Resume) -> str:
    parts = [
        resume.title or "",
        resume.target_role or "",
        resume.summary or "",
        " ".join(s.name for s in resume.skills),
    ]
    for exp in resume.experiences:
        parts.extend([exp.job_title, exp.company, " ".join(exp.bullets or [])])
    for edu in resume.education:
        parts.extend([edu.degree, edu.institution, edu.field_of_study or ""])
    return " ".join(parts).lower()


def _extract_keywords(text: str, limit: int = 25) -> list[str]:
    tokens = re.findall(r"[a-zA-Z][a-zA-Z0-9+#.\-]{1,30}", text.lower())
    freq: dict[str, int] = {}
    for tok in tokens:
        cleaned = tok.strip(".-")
        if len(cleaned) < 2 or cleaned in _STOP_WORDS:
            continue
        freq[cleaned] = freq.get(cleaned, 0) + 1
    ranked = sorted(freq.items(), key=lambda kv: (-kv[1], kv[0]))
    return [k for k, _ in ranked[:limit]]


async def resolve_job_context(
    db: AsyncSession, job_id: uuid.UUID | None, job_description: str | None
) -> tuple[uuid.UUID | None, str]:
    if job_id is None:
        return None, (job_description or "").strip()

    job = (await db.execute(select(Job).where(Job.id == job_id))).scalar_one_or_none()
    if job is None:
        raise not_found("Job not found.")

    skill_names = (
        await db.execute(
            select(Skill.name)
            .join(JobSkill, JobSkill.skill_id == Skill.id)
            .where(JobSkill.job_id == job.id)
        )
    ).scalars().all()

    parts = [
        job.title or "",
        job.description or "",
        job.requirements or "",
        job.responsibilities or "",
        " ".join(skill_names),
        job_description or "",
    ]
    combined = "\n".join(p.strip() for p in parts if p and p.strip())
    return job.id, combined


def _analyze_general(resume: Resume) -> tuple[int, list[str], list[str], list[dict[str, Any]]]:
    score = 0
    matched: list[str] = []
    missing: list[str] = []
    suggestions: list[dict[str, Any]] = []

    if resume.full_name and resume.email and resume.phone:
        score += 15
        matched.append("contact_info")
    else:
        missing.append("contact_info")
        suggestions.append(
            {
                "section": "header",
                "priority": "high",
                "message": "Include full name, email address, and phone number in your header.",
            }
        )

    if resume.target_role:
        score += 10
        matched.append("target_role")
    else:
        missing.append("target_role")
        suggestions.append(
            {
                "section": "header",
                "priority": "medium",
                "message": "Add a clear target role so recruiters and ATS parsers can classify your profile.",
            }
        )

    summary_words = len((resume.summary or "").split())
    if summary_words >= 25:
        score += 15
        matched.append("professional_summary")
    elif summary_words > 0:
        score += 8
        suggestions.append(
            {
                "section": "summary",
                "priority": "medium",
                "message": "Expand your professional summary to 2-4 concise sentences highlighting impact and domain.",
            }
        )
    else:
        missing.append("professional_summary")
        suggestions.append(
            {
                "section": "summary",
                "priority": "high",
                "message": "Add a professional summary tailored to your target role.",
            }
        )

    if resume.experiences:
        score += 20
        matched.append("work_experience")
        all_bullets = [b for exp in resume.experiences for b in (exp.bullets or [])]
        if any(re.search(r"\d+%|\$\d+|\d+\+?", b) for b in all_bullets):
            score += 10
            matched.append("quantified_impact")
        else:
            missing.append("quantified_impact")
            suggestions.append(
                {
                    "section": "experience",
                    "priority": "high",
                    "message": "Add measurable metrics (percentages, revenue, latency, or scale) to experience bullets.",
                }
            )
        if any(b.split()[0].lower() in _ACTION_VERBS for b in all_bullets if b.split()):
            score += 5
            matched.append("action_verbs")
        else:
            suggestions.append(
                {
                    "section": "experience",
                    "priority": "low",
                    "message": "Start experience bullet points with strong action verbs (Built, Scaled, Reduced).",
                }
            )
    else:
        missing.append("work_experience")
        suggestions.append(
            {
                "section": "experience",
                "priority": "high",
                "message": "Add at least one work or project experience entry with bulleted accomplishments.",
            }
        )

    if resume.education:
        score += 10
        matched.append("education")
    else:
        missing.append("education")
        suggestions.append(
            {
                "section": "education",
                "priority": "medium",
                "message": "Include your education history or relevant certifications.",
            }
        )

    if len(resume.skills) >= 5:
        score += 15
        matched.append("skills")
    elif resume.skills:
        score += 8
        suggestions.append(
            {
                "section": "skills",
                "priority": "medium",
                "message": "List at least 5-8 core technical or domain skills for better ATS keyword coverage.",
            }
        )
    else:
        missing.append("skills")
        suggestions.append(
            {
                "section": "skills",
                "priority": "high",
                "message": "Add a dedicated skills section with relevant tools and technologies.",
            }
        )

    return min(score, 100), matched, missing, suggestions


def analyze_job_match(
    resume: Resume, job_text: str
) -> tuple[int, list[str], list[str], list[dict[str, Any]]]:
    keywords = _extract_keywords(job_text, limit=25)
    body = _resume_text(resume)
    matched = [kw for kw in keywords if kw in body]
    missing = [kw for kw in keywords if kw not in body]

    general_score, _, _, general_suggestions = _analyze_general(resume)
    keyword_ratio = (len(matched) / len(keywords)) if keywords else 1.0
    score = round(0.7 * (keyword_ratio * 100) + 0.3 * general_score)

    suggestions: list[dict[str, Any]] = []
    if missing:
        top_missing = ", ".join(missing[:6])
        suggestions.append(
            {
                "section": "skills",
                "priority": "high",
                "message": f"Consider incorporating relevant job keywords where accurate: {top_missing}.",
            }
        )
    suggestions.extend(general_suggestions[:3])
    return min(max(score, 0), 100), matched, missing, suggestions


async def run_ats_check(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    payload: AtsRunCreate,
) -> ResumeAtsRun:
    resume = await resume_service.get_owned_resume(db, user, resume_id, with_children=True)
    resolved_job_id, job_text = await resolve_job_context(db, payload.job_id, payload.job_description)

    if payload.mode == "general":
        score, matched, missing, suggestions = _analyze_general(resume)
    else:
        score, matched, missing, suggestions = analyze_job_match(resume, job_text)

    run = ResumeAtsRun(
        resume_id=resume.id,
        user_id=user.id,
        job_id=resolved_job_id,
        run_type="ats",
        mode=payload.mode,
        job_description=job_text if payload.mode == "job" else None,
        score=score,
        matched_keywords=matched,
        missing_keywords=missing,
        suggestions=suggestions,
    )
    db.add(run)
    await db.commit()
    await db.refresh(run)
    return run


async def list_ats_runs(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
) -> dict[str, Any]:
    await resume_service.get_owned_resume(db, user, resume_id, with_children=False)
    rows = (
        await db.execute(
            select(ResumeAtsRun)
            .where(ResumeAtsRun.resume_id == resume_id)
            .order_by(ResumeAtsRun.created_at.desc())
        )
    ).scalars().all()
    return {"items": list(rows), "total": len(rows)}
