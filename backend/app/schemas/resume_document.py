"""Pydantic v2 schemas for resume supporting documents."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ResumeDocumentSection = Literal[
    "experience",
    "education",
    "projects",
    "skills",
    "certifications",
]


class ResumeDocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    resume_id: uuid.UUID
    section: ResumeDocumentSection
    entry_id: uuid.UUID | None
    file_id: uuid.UUID
    label: str | None
    sort_order: int
    file_name: str
    mime_type: str
    byte_size: int
    created_at: datetime
    updated_at: datetime


class ResumeDocumentListRead(BaseModel):
    items: list[ResumeDocumentRead]
    total: int


class ResumeDocumentReorderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    section: ResumeDocumentSection
    entry_id: uuid.UUID | None = None
    document_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def _check_entry_id(self) -> "ResumeDocumentReorderRequest":
        if self.section == "skills" and self.entry_id is not None:
            raise ValueError("entry_id must be null for the 'skills' section.")
        if self.section != "skills" and self.entry_id is None:
            raise ValueError("entry_id is required for non-skills sections.")
        return self
