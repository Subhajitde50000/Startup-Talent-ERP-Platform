"""AI-assisted and rule-backed resume tailoring service."""

import json
import logging
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.resume import Resume, ResumeAtsRun
from app.models.user import User
from app.schemas.ats_run import TailorRequest
from app.services import ats_service, resume_service

logger = logging.getLogger("forma")


def _fallback_suggestions(
    resume: Resume, missing_keywords: list[str], matched_keywords: list[str]
) -> list[dict[str, Any]]:
    suggestions: list[dict[str, Any]] = []
    top_missing = missing_keywords[:5]

    if top_missing:
        suggestions.append(
            {
                "section": "skills",
                "priority": "high",
                "original": ", ".join(s.name for s in resume.skills) or None,
                "tailored": ", ".join([*(s.name for s in resume.skills), *top_missing]),
                "rationale": "Adds missing role-aligned skills detected in the target job description.",
                "message": f"Add missing keywords to Skills if you have experience with them: {', '.join(top_missing)}.",
            }
        )

    if resume.summary:
        focus = ", ".join(matched_keywords[:3] or top_missing[:3])
        suggestions.append(
            {
                "section": "summary",
                "priority": "medium",
                "original": resume.summary,
                "tailored": f"{resume.summary.rstrip('.')} Focused on delivering measurable outcomes with {focus}." if focus else resume.summary,
                "rationale": "Aligns your professional summary directly with the job's core priorities.",
                "message": "Tailor your summary to highlight the top requirements of the target role.",
            }
        )
    else:
        suggestions.append(
            {
                "section": "summary",
                "priority": "high",
                "original": None,
                "tailored": f"Results-driven {resume.target_role or 'professional'} experienced in {', '.join((matched_keywords or top_missing)[:4]) or 'modern delivery'}.",
                "rationale": "Adding a concise summary improves ATS relevance and recruiter scan speed.",
                "message": "Add a tailored 2-3 sentence summary at the top of your resume.",
            }
        )

    if resume.experiences and resume.experiences[0].bullets:
        first_bullet = resume.experiences[0].bullets[0]
        suggestions.append(
            {
                "section": "experience",
                "priority": "medium",
                "original": first_bullet,
                "tailored": f"{first_bullet.rstrip('.')} — directly supporting key role outcomes.",
                "rationale": "Connects your most recent experience bullet to the target role's impact areas.",
                "message": "Emphasize quantifiable outcomes in your most recent role.",
            }
        )

    return suggestions


async def _llm_suggestions(
    resume: Resume, job_text: str, missing_keywords: list[str]
) -> list[dict[str, Any]] | None:
    settings = get_settings()
    if not settings.GROQ_API_KEY:
        return None

    try:
        from langchain_groq import ChatGroq

        llm = ChatGroq(
            api_key=settings.GROQ_API_KEY,  # type: ignore[arg-type]
            model=settings.GROQ_MODEL,
            temperature=0.2,
            max_tokens=900,
        )
        prompt = (
            "You are an expert ATS resume coach. Return ONLY a JSON array of 3-5 objects "
            'with keys: "section" (summary|skills|experience), "priority" (high|medium|low), '
            '"original" (string or null), "tailored" (string), "rationale" (string), "message" (string).\n'
            f"Target role: {resume.target_role or 'N/A'}\n"
            f"Summary: {resume.summary or 'N/A'}\n"
            f"Skills: {', '.join(s.name for s in resume.skills)}\n"
            f"Missing keywords: {', '.join(missing_keywords[:10])}\n"
            f"Job description:\n{job_text[:3000]}"
        )
        resp = await llm.ainvoke(prompt)
        content = str(resp.content).strip()
        start = content.find("[")
        end = content.rfind("]")
        if start == -1 or end == -1:
            return None
        parsed = json.loads(content[start : end + 1])
        if isinstance(parsed, list) and parsed:
            return [item for item in parsed if isinstance(item, dict) and "section" in item]
    except Exception as exc:
        logger.warning("Groq tailor fallback triggered: %s", exc)
    return None


async def tailor_resume(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    payload: TailorRequest,
) -> ResumeAtsRun:
    resume = await resume_service.get_owned_resume(db, user, resume_id, with_children=True)
    resolved_job_id, job_text = await ats_service.resolve_job_context(
        db, payload.job_id, payload.job_description
    )
    score, matched, missing, _ = ats_service.analyze_job_match(resume, job_text)

    suggestions = await _llm_suggestions(resume, job_text, missing)
    if not suggestions:
        suggestions = _fallback_suggestions(resume, missing, matched)

    run = ResumeAtsRun(
        resume_id=resume.id,
        user_id=user.id,
        job_id=resolved_job_id,
        run_type="tailor",
        mode="job",
        job_description=job_text,
        score=score,
        matched_keywords=matched,
        missing_keywords=missing,
        suggestions=suggestions,
    )
    db.add(run)
    await db.commit()
    await db.refresh(run)
    return run
