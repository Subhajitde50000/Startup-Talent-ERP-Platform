"""Pydantic v2 schemas for ATS checks and AI resume tailoring."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

AtsMode = Literal["general", "job"]
AtsRunType = Literal["ats", "tailor"]


class AtsSuggestion(BaseModel):
    model_config = ConfigDict(extra="ignore")

    section: str
    priority: str = "medium"
    message: str = ""
    original: str | None = None
    tailored: str | None = None
    rationale: str | None = None


class AtsRunCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: AtsMode = "general"
    job_id: uuid.UUID | None = None
    job_description: str | None = Field(default=None, max_length=15000)

    @model_validator(mode="after")
    def _validate_job_mode(self) -> "AtsRunCreate":
        if self.job_description is not None:
            self.job_description = self.job_description.strip() or None
        if self.mode == "job" and self.job_id is None and not self.job_description:
            raise ValueError("Provide either job_id or job_description when mode is 'job'.")
        return self


class TailorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: uuid.UUID | None = None
    job_description: str | None = Field(default=None, max_length=15000)

    @model_validator(mode="after")
    def _validate_target(self) -> "TailorRequest":
        if self.job_description is not None:
            self.job_description = self.job_description.strip() or None
        if self.job_id is None and not self.job_description:
            raise ValueError("Provide either job_id or job_description.")
        return self


class AtsRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    resume_id: uuid.UUID
    user_id: uuid.UUID | None
    job_id: uuid.UUID | None
    run_type: AtsRunType
    mode: AtsMode
    job_description: str | None
    score: int | None
    matched_keywords: list[str]
    missing_keywords: list[str]
    suggestions: list[AtsSuggestion]
    created_at: datetime
    updated_at: datetime


class AtsRunListRead(BaseModel):
    items: list[AtsRunRead]
    total: int
