"""Pydantic v2 schemas for resume-engine backed resumes, ATS checks, AI actions, and export."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from resume_engine import (
    AtsIssue,
    AtsReport,
    CertificationItem,
    EducationItem,
    ExperienceItem,
    ProjectItem,
    TailorResult,
    TemplateInfo,
)
from resume_engine import (
    Resume as EngineResume,
)

ResumeMode = Literal["candidate", "tailored"]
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


class ErpExperienceItem(ExperienceItem):
    entry_id: uuid.UUID | None = None


class ErpEducationItem(EducationItem):
    entry_id: uuid.UUID | None = None


class ErpProjectItem(ProjectItem):
    entry_id: uuid.UUID | None = None


class ErpCertificationItem(CertificationItem):
    entry_id: uuid.UUID | None = None


class ErpResumeContent(EngineResume):
    experience: list[ErpExperienceItem] = Field(default_factory=list)  # type: ignore[assignment]
    education: list[ErpEducationItem] = Field(default_factory=list)  # type: ignore[assignment]
    projects: list[ErpProjectItem] = Field(default_factory=list)  # type: ignore[assignment]
    certifications: list[ErpCertificationItem] = Field(default_factory=list)  # type: ignore[assignment]


class ResumeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=160)
    mode: ResumeMode = "candidate"
    template: str = Field(default="classic", min_length=1, max_length=64)
    target_role: str | None = Field(default=None, max_length=160)
    target_company: str | None = Field(default=None, max_length=160)
    job_description: str | None = Field(default=None, max_length=20000)
    is_default: bool = False
    content: ErpResumeContent

    @field_validator("title", "template")
    @classmethod
    def _req(cls, v: str) -> str:
        return _strip_required(v)

    @field_validator("target_role", "target_company", "job_description")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class ResumeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=160)
    mode: ResumeMode | None = None
    template: str | None = Field(default=None, min_length=1, max_length=64)
    target_role: str | None = Field(default=None, max_length=160)
    target_company: str | None = Field(default=None, max_length=160)
    job_description: str | None = Field(default=None, max_length=20000)
    is_default: bool | None = None
    content: ErpResumeContent | None = None

    @field_validator("title", "template")
    @classmethod
    def _req_opt(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _strip_required(v)

    @field_validator("target_role", "target_company", "job_description")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class ResumeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    mode: ResumeMode
    template: str
    target_role: str | None
    target_company: str | None
    job_description: str | None
    is_default: bool
    share_token: str | None
    content: ErpResumeContent
    ats_score: int | None
    ats_report: AtsReport | None
    created_at: datetime
    updated_at: datetime


class ResumeSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    mode: ResumeMode
    template: str
    target_role: str | None
    target_company: str | None
    is_default: bool
    share_token: str | None
    ats_score: int | None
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
    mode: ResumeMode
    template: str
    target_role: str | None
    target_company: str | None
    content: ErpResumeContent
    updated_at: datetime


class ProfilePrefillRead(BaseModel):
    content: EngineResume
    missing_fields: list[str]


class MissingFieldsRead(BaseModel):
    missing_fields: list[str]


class TemplateListRead(BaseModel):
    items: list[TemplateInfo]


class AtsCheckRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_description: str | None = Field(default=None, max_length=20000)

    @field_validator("job_description")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class AiRewriteBulletRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bullet: str = Field(min_length=1, max_length=1000)
    context: str | None = Field(default=None, max_length=300)

    @field_validator("bullet")
    @classmethod
    def _req(cls, v: str) -> str:
        return _strip_required(v)

    @field_validator("context")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class AiRewriteBulletRead(BaseModel):
    bullet: str


class AiWriteSummaryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_role: str | None = Field(default=None, max_length=160)

    @field_validator("target_role")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


class AiWriteSummaryRead(BaseModel):
    summary: str


class AiTailorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_description: str | None = Field(default=None, max_length=20000)
    target_role: str | None = Field(default=None, max_length=160)
    target_company: str | None = Field(default=None, max_length=160)

    @field_validator("job_description", "target_role", "target_company")
    @classmethod
    def _opt(cls, v: str | None) -> str | None:
        return _strip_optional(v)


__all__ = [
    "AiRewriteBulletRead",
    "AiRewriteBulletRequest",
    "AiTailorRequest",
    "AiWriteSummaryRead",
    "AiWriteSummaryRequest",
    "AtsCheckRequest",
    "AtsIssue",
    "AtsReport",
    "MissingFieldsRead",
    "ProfilePrefillRead",
    "PublicResumeRead",
    "ResumeCreate",
    "ResumeMode",
    "ResumePage",
    "ResumeRead",
    "ResumeShareRead",
    "ResumeSort",
    "ResumeSummaryRead",
    "ResumeUpdate",
    "TailorResult",
    "TemplateInfo",
    "TemplateListRead",
]
