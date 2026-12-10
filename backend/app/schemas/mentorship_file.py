"""Schemas for mentorship shared files."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class MentorshipFileCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    file_id: uuid.UUID


class MentorshipFileRead(BaseModel):
    id: uuid.UUID
    mentorship_id: uuid.UUID
    file_id: uuid.UUID
    file_name: str
    kind: str
    mime_type: str
    byte_size: int
    shared_by: uuid.UUID | None
    shared_by_name: str | None
    created_at: datetime


class MentorshipFilePage(BaseModel):
    items: list[MentorshipFileRead]
    total: int
    agreement_signed: bool
