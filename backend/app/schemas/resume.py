"""Pydantic v2 schemas for resumes, nested sections, profile prefill, and sharing."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ResumeStatus = Literal["draft", "generated"]
ResumeSource = Literal["profile", "manual"]
ResumeSort = Literal["updated_at_desc", "updated_at_asc", "created_at_desc", "title_asc"]


def _strip_required(v: str) -> str:
    cleaned = v.strip()
    if not cleaned:
        raise ValueError("Must not be blank.")
    return cleaned


def _strip_optional(v: str | None) -> str | None:
    if v is None:
        return None
    cleaned = v.strip()
    return cleaned or None


class ResumeExperienceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_title: str = Field(min_length=1, max_length=160)
    company: str = Field(min_length=1, max_length=160)
    location: str | None = Field(default=None, max_length=160)
    start_date: str | None = Field(default=None, max_length=32)
    end_date: str | None = Field(default=None, max_length=32)
    is_current: bool = False
    bullets: list[str] = Field(default_factory=list, max_length=20)
    sort_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("job_title", "company")
    @classmethod
    def _req(cls, v: str) -> str:
        return _strip_required(v)

    @field_validator("location", "start_date", "end_date")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)

    @field_validator("bullets")
    @classmethod
    def _clean_bullets(cls, v: list[str]) -> list[str]:
        return [b.strip() for b in v if b and b.strip()]


class ResumeExperienceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    resume_id: uuid.UUID
    job_title: str
    company: str
    location: str | None
    start_date: str | None
    end_date: str | None
    is_current: bool
    bullets: list[str]
    sort_order: int
    created_at: datetime
    updated_at: datetime


class ResumeEducationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    degree: str = Field(min_length=1, max_length=160)
    institution: str = Field(min_length=1, max_length=200)
    field_of_study: str | None = Field(default=None, max_length=160)
    start_year: str | None = Field(default=None, max_length=16)
    end_year: str | None = Field(default=None, max_length=16)
    grade: str | None = Field(default=None, max_length=64)
    sort_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("degree", "institution")
    @classmethod
    def _req(cls, v: str) -> str:
        return _strip_required(v)

    @field_validator("field_of_study", "start_year", "end_year", "grade")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class ResumeEducationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    resume_id: uuid.UUID
    degree: str
    institution: str
    field_of_study: str | None
    start_year: str | None
    end_year: str | None
    grade: str | None
    sort_order: int
    created_at: datetime
    updated_at: datetime


class ResumeSkillInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    skill_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=120)
    sort_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("name")
    @classmethod
    def _req(cls, v: str) -> str:
        return _strip_required(v)


class ResumeSkillRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    resume_id: uuid.UUID
    skill_id: uuid.UUID | None
    name: str
    sort_order: int
    created_at: datetime
    updated_at: datetime


class ResumeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=160)
    target_role: str | None = Field(default=None, max_length=160)
    status: ResumeStatus = "draft"
    source: ResumeSource = "manual"
    is_default: bool = False
    full_name: str | None = Field(default=None, max_length=160)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=32)
    location: str | None = Field(default=None, max_length=160)
    linkedin_url: str | None = Field(default=None, max_length=500)
    github_url: str | None = Field(default=None, max_length=500)
    website_url: str | None = Field(default=None, max_length=500)
    summary: str | None = Field(default=None, max_length=5000)
    experiences: list[ResumeExperienceInput] = Field(default_factory=list, max_length=50)
    education: list[ResumeEducationInput] = Field(default_factory=list, max_length=20)
    skills: list[ResumeSkillInput] = Field(default_factory=list, max_length=100)

    @field_validator("title")
    @classmethod
    def _req_title(cls, v: str) -> str:
        return _strip_required(v)

    @field_validator(
        "target_role",
        "full_name",
        "email",
        "phone",
        "location",
        "linkedin_url",
        "github_url",
        "website_url",
        "summary",
    )
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class ResumeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=160)
    target_role: str | None = Field(default=None, max_length=160)
    status: ResumeStatus | None = None
    source: ResumeSource | None = None
    is_default: bool | None = None
    full_name: str | None = Field(default=None, max_length=160)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=32)
    location: str | None = Field(default=None, max_length=160)
    linkedin_url: str | None = Field(default=None, max_length=500)
    github_url: str | None = Field(default=None, max_length=500)
    website_url: str | None = Field(default=None, max_length=500)
    summary: str | None = Field(default=None, max_length=5000)
    experiences: list[ResumeExperienceInput] | None = Field(default=None, max_length=50)
    education: list[ResumeEducationInput] | None = Field(default=None, max_length=20)
    skills: list[ResumeSkillInput] | None = Field(default=None, max_length=100)

    @field_validator("title")
    @classmethod
    def _opt_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _strip_required(v)

    @field_validator(
        "target_role",
        "full_name",
        "email",
        "phone",
        "location",
        "linkedin_url",
        "github_url",
        "website_url",
        "summary",
    )
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class ResumeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    target_role: str | None
    status: ResumeStatus
    source: ResumeSource
    is_default: bool
    share_token: str | None
    full_name: str | None
    email: str | None
    phone: str | None
    location: str | None
    linkedin_url: str | None
    github_url: str | None
    website_url: str | None
    summary: str | None
    experiences: list[ResumeExperienceRead]
    education: list[ResumeEducationRead]
    skills: list[ResumeSkillRead]
    created_at: datetime
    updated_at: datetime


class ResumeSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    target_role: str | None
    status: ResumeStatus
    source: ResumeSource
    is_default: bool
    share_token: str | None
    experience_count: int = 0
    education_count: int = 0
    skill_count: int = 0
    created_at: datetime
    updated_at: datetime


class ResumePage(BaseModel):
    items: list[ResumeSummaryRead]
    total: int
    limit: int
    offset: int


class ResumeShareRead(BaseModel):
    share_token: str
    share_path: str


class PublicResumeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    target_role: str | None
    full_name: str | None
    email: str | None
    phone: str | None
    location: str | None
    linkedin_url: str | None
    github_url: str | None
    website_url: str | None
    summary: str | None
    experiences: list[ResumeExperienceRead]
    education: list[ResumeEducationRead]
    skills: list[ResumeSkillRead]
    updated_at: datetime


class ProfilePrefillRead(BaseModel):
    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    website_url: str | None = None
    target_role: str | None = None
    summary: str | None = None
    skills: list[ResumeSkillInput] = Field(default_factory=list)
