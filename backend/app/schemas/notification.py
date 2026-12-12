"""Pydantic v2 schemas for Step 12 notifications, outbox/jobs, and preferences."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.profile import NotificationChannel
from app.models.user import UserRole

# ---------------------------------------------------------------------------
# 12a: In-app notifications
# ---------------------------------------------------------------------------


class NotificationRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    role: UserRole | None = None
    event_key: str
    category: str
    title: str
    detail: str | None = None
    icon: str | None = None
    action_url: str | None = None
    action_label: str | None = None
    is_urgent: bool
    is_read: bool
    read_at: datetime | None = None
    expires_at: datetime | None = None
    org_id: uuid.UUID | None = None
    entity_type: str | None = None
    entity_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    archived_at: datetime | None = None
    created_at: datetime


class NotificationPage(BaseModel):
    items: list[NotificationRead]
    unread_count: int
    next_cursor: str | None = None
    has_more: bool = False


class UnreadCountRead(BaseModel):
    total: int
    urgent: int
    by_role: dict[str, int] = Field(default_factory=dict)


class MarkAllReadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: UserRole | None = None
    category: str | None = Field(default=None, max_length=64)


class MarkAllReadResponse(BaseModel):
    updated: int


class ClearNotificationsResponse(BaseModel):
    deleted: int


# ---------------------------------------------------------------------------
# 12b: Deliveries & background jobs (admin/internal)
# ---------------------------------------------------------------------------


class NotificationDeliveryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    notification_id: uuid.UUID | None = None
    channel: NotificationChannel
    provider: str | None = None
    recipient_email: str | None = None
    provider_message_id: str | None = None
    status: str
    attempts: int
    error: str | None = None
    sent_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class NotificationDeliveryPage(BaseModel):
    items: list[NotificationDeliveryRead]
    total: int
    limit: int
    offset: int


class BackgroundJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_type: str
    payload: dict[str, Any]
    status: str
    attempts: int
    max_attempts: int
    run_after: datetime
    locked_at: datetime | None = None
    locked_by: str | None = None
    last_error: str | None = None
    created_at: datetime
    updated_at: datetime


class BackgroundJobPage(BaseModel):
    items: list[BackgroundJobRead]
    total: int
    limit: int
    offset: int


# ---------------------------------------------------------------------------
# 12c: Preferences & one-click unsubscribe
# ---------------------------------------------------------------------------


class NotificationCategoryInfo(BaseModel):
    category: str
    label: str
    description: str
    is_mandatory: bool
    in_app: bool
    email: bool
    push: bool = False


class EffectivePreferencesRead(BaseModel):
    categories: list[NotificationCategoryInfo]


class PreferenceUpdateItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(min_length=1, max_length=80)
    channel: NotificationChannel
    is_enabled: bool


class PreferenceBulkUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[PreferenceUpdateItem] = Field(min_length=1, max_length=100)


class UnsubscribeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=10, max_length=512)


class ResubscribeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(min_length=1, max_length=80)
    channel: NotificationChannel = NotificationChannel.email


class UnsubscribeResponse(BaseModel):
    category: str
    channel: NotificationChannel
    is_enabled: bool
    message: str
