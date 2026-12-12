"""Business logic for resume CRUD, profile prefill, and public sharing."""

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import ColumnElement, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import forbidden, not_found
from app.models.profile import Skill
from app.models.resume import Resume, ResumeEducation, ResumeExperience, ResumeSkill
from app.models.talent import TalentProfile, TalentProfileSkill
from app.models.user import User
from app.schemas.resume import (
    ProfilePrefillRead,
    ResumeCreate,
    ResumeEducationInput,
    ResumeExperienceInput,
    ResumeSkillInput,
    ResumeSort,
    ResumeStatus,
    ResumeSummaryRead,
    ResumeUpdate,
)

_SORT_MAP: dict[str, ColumnElement] = {
    "updated_at_desc": Resume.updated_at.desc(),
    "updated_at_asc": Resume.updated_at.asc(),
    "created_at_desc": Resume.created_at.desc(),
    "title_asc": Resume.title.asc(),
}


def _resume_load_options() -> tuple:
    return (
        selectinload(Resume.experiences),
        selectinload(Resume.education),
        selectinload(Resume.skills),
    )


async def get_owned_resume(
    db: AsyncSession,
    user: User,
    resume_id: uuid.UUID,
    *,
    with_children: bool = True,
) -> Resume:
    stmt = select(Resume).where(Resume.id == resume_id, Resume.deleted_at.is_(None))
    if with_children:
        stmt = stmt.options(*_resume_load_options())
    resume = (await db.execute(stmt)).scalar_one_or_none()
    if resume is None:
        raise not_found("Resume not found.")
    if resume.user_id != user.id:
        raise forbidden("You do not have permission to access this resume.")
    return resume


async def get_profile_prefill(db: AsyncSession, user: User) -> ProfilePrefillRead:
    profile = (
        await db.execute(select(TalentProfile).where(TalentProfile.user_id == user.id))
    ).scalar_one_or_none()

    skill_rows = (
        await db.execute(
            select(TalentProfileSkill.skill_id, Skill.name)
            .join(Skill, Skill.id == TalentProfileSkill.skill_id)
            .where(TalentProfileSkill.user_id == user.id)
            .order_by(Skill.name.asc())
        )
    ).all()

    return ProfilePrefillRead(
        full_name=user.display_name or None,
        email=user.primary_email or None,
        phone=user.phone or None,
        location=(profile.current_location if profile else None) or user.region or None,
        linkedin_url=user.linkedin_url or None,
        github_url=user.github_url or None,
        website_url=user.website_url or None,
        target_role=(profile.headline if profile else None) or user.headline or None,
        summary=(profile.summary if profile else None) or user.bio or None,
        skills=[
            ResumeSkillInput(skill_id=row.skill_id, name=row.name, sort_order=idx)
            for idx, row in enumerate(skill_rows)
        ],
    )


async def list_resumes(
    db: AsyncSession,
    user: User,
    *,
    search: str | None = None,
    status: ResumeStatus | None = None,
    sort: ResumeSort = "updated_at_desc",
    limit: int = 20,
    offset: int = 0,
) -> dict:
    filters = [Resume.user_id == user.id, Resume.deleted_at.is_(None)]
    if status is not None:
        filters.append(Resume.status == status)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(Resume.title.ilike(pattern) | Resume.target_role.ilike(pattern))

    total = int(
        (await db.execute(select(func.count(Resume.id)).where(*filters))).scalar_one() or 0
    )

    order_col = _SORT_MAP.get(sort, Resume.updated_at.desc())
    stmt = (
        select(Resume)
        .where(*filters)
        .options(*_resume_load_options())
        .order_by(Resume.is_default.desc(), order_col)
        .limit(limit)
        .offset(offset)
    )
    rows = (await db.execute(stmt)).scalars().all()

    items = [
        ResumeSummaryRead(
            id=r.id,
            title=r.title,
            target_role=r.target_role,
            status=r.status,  # type: ignore[arg-type]
            source=r.source,  # type: ignore[arg-type]
            is_default=r.is_default,
            share_token=r.share_token,
            experience_count=len(r.experiences),
            education_count=len(r.education),
            skill_count=len(r.skills),
            created_at=r.created_at,
            updated_at=r.updated_at,
        )
        for r in rows
    ]
    return {"items": items, "total": total, "limit": limit, "offset": offset}


async def _clear_default(db: AsyncSession, user_id: uuid.UUID, exclude_id: uuid.UUID | None = None) -> None:
    stmt = (
        update(Resume)
        .where(Resume.user_id == user_id, Resume.deleted_at.is_(None), Resume.is_default.is_(True))
        .values(is_default=False)
    )
    if exclude_id is not None:
        stmt = stmt.where(Resume.id != exclude_id)
    await db.execute(stmt)


def _build_experiences(
    resume_id: uuid.UUID, items: list[ResumeExperienceInput]
) -> list[ResumeExperience]:
    return [
        ResumeExperience(
            resume_id=resume_id,
            job_title=item.job_title,
            company=item.company,
            location=item.location,
            start_date=item.start_date,
            end_date=item.end_date,
            is_current=item.is_current,
            bullets=item.bullets,
            sort_order=item.sort_order if item.sort_order else idx,
        )
        for idx, item in enumerate(items)
    ]


def _build_education(
    resume_id: uuid.UUID, items: list[ResumeEducationInput]
) -> list[ResumeEducation]:
    return [
        ResumeEducation(
            resume_id=resume_id,
            degree=item.degree,
            institution=item.institution,
            field_of_study=item.field_of_study,
            start_year=item.start_year,
            end_year=item.end_year,
            grade=item.grade,
            sort_order=item.sort_order if item.sort_order else idx,
        )
        for idx, item in enumerate(items)
    ]


def _build_skills(resume_id: uuid.UUID, items: list[ResumeSkillInput]) -> list[ResumeSkill]:
    return [
        ResumeSkill(
            resume_id=resume_id,
            skill_id=item.skill_id,
            name=item.name,
            sort_order=item.sort_order if item.sort_order else idx,
        )
        for idx, item in enumerate(items)
    ]


async def create_resume(db: AsyncSession, user: User, payload: ResumeCreate) -> Resume:
    if payload.is_default:
        await _clear_default(db, user.id)

    resume = Resume(
        user_id=user.id,
        title=payload.title,
        target_role=payload.target_role,
        status=payload.status,
        source=payload.source,
        is_default=payload.is_default,
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        location=payload.location,
        linkedin_url=payload.linkedin_url,
        github_url=payload.github_url,
        website_url=payload.website_url,
        summary=payload.summary,
    )
    db.add(resume)
    await db.flush()

    db.add_all(_build_experiences(resume.id, payload.experiences))
    db.add_all(_build_education(resume.id, payload.education))
    db.add_all(_build_skills(resume.id, payload.skills))
    await db.commit()

    return await get_owned_resume(db, user, resume.id, with_children=True)


async def update_resume(
    db: AsyncSession, user: User, resume_id: uuid.UUID, payload: ResumeUpdate
) -> Resume:
    resume = await get_owned_resume(db, user, resume_id, with_children=True)

    scalar_updates = payload.model_dump(
        exclude_unset=True, exclude={"experiences", "education", "skills"}
    )
    if scalar_updates.get("is_default") is True:
        await _clear_default(db, user.id, exclude_id=resume.id)

    for field, value in scalar_updates.items():
        setattr(resume, field, value)

    if payload.experiences is not None:
        resume.experiences = _build_experiences(resume.id, payload.experiences)
    if payload.education is not None:
        resume.education = _build_education(resume.id, payload.education)
    if payload.skills is not None:
        resume.skills = _build_skills(resume.id, payload.skills)

    resume.updated_at = datetime.now(UTC)
    await db.commit()
    db.expire(resume)
    return await get_owned_resume(db, user, resume_id, with_children=True)


async def delete_resume(db: AsyncSession, user: User, resume_id: uuid.UUID) -> None:
    resume = await get_owned_resume(db, user, resume_id, with_children=False)
    resume.deleted_at = datetime.now(UTC)
    resume.is_default = False
    resume.share_token = None
    await db.commit()


async def share_resume(db: AsyncSession, user: User, resume_id: uuid.UUID) -> dict[str, str]:
    resume = await get_owned_resume(db, user, resume_id, with_children=False)
    if not resume.share_token:
        resume.share_token = secrets.token_urlsafe(32)
        await db.commit()
    return {
        "share_token": resume.share_token,
        "share_path": f"/resumes/share/{resume.share_token}",
    }


async def get_public_resume(db: AsyncSession, share_token: str) -> Resume:
    stmt = (
        select(Resume)
        .where(Resume.share_token == share_token, Resume.deleted_at.is_(None))
        .options(*_resume_load_options())
    )
    resume = (await db.execute(stmt)).scalar_one_or_none()
    if resume is None:
        raise not_found("Shared resume not found.")
    return resume
