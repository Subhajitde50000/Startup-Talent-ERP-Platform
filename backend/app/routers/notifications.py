"""Notifications router (Step 12a & 12c): in-app inbox and one-click unsubscribe."""

from __future__ import annotations

import json
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, Header, Query, Request, Response, status
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user
from app.core.exceptions import rate_limited, validation_error
from app.core.request_ip import client_ip
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.notification import (
    ClearNotificationsResponse,
    MarkAllReadRequest,
    MarkAllReadResponse,
    NotificationPage,
    NotificationRead,
    ResubscribeRequest,
    UnreadCountRead,
    UnsubscribeRequest,
    UnsubscribeResponse,
)
from app.services import notification_service
from app.services.rate_limiter import rate_limiter

router = APIRouter(prefix="/notifications", tags=["Notifications"])

DB = Annotated[AsyncSession, Depends(get_db)]
Actor = Annotated[User, Depends(get_current_user)]


async def _enforce_user_rate(scope: str, user_id: uuid.UUID, limit: int = 20, window: int = 60) -> None:
    if not await rate_limiter.check(f"notifications:{scope}:user:{user_id}", limit, window):
        raise rate_limited()


async def _enforce_ip_rate(scope: str, request: Request, limit: int = 20, window: int = 60) -> None:
    ip = client_ip(request) or "unknown"
    if not await rate_limiter.check(f"notifications:{scope}:ip:{ip}", limit, window):
        raise rate_limited()


async def _parse_json_body(request: Request) -> Any:
    raw = await request.body()
    if not raw or not raw.strip():
        return None
    try:
        return json.loads(raw)
    except ValueError:
        raise validation_error("Invalid JSON request body.") from None


@router.get(
    "",
    response_model=NotificationPage,
    summary="List current user's notifications",
)
async def list_notifications(
    db: DB,
    user: Actor,
    role: UserRole | None = None,
    category: str | None = None,
    unread_only: bool = False,
    urgent_only: bool = False,
    q: Annotated[str | None, Query(max_length=100)] = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> NotificationPage:
    return await notification_service.list_notifications(
        db,
        user.id,
        role=role,
        category=category,
        unread_only=unread_only,
        urgent_only=urgent_only,
        q=q,
        limit=limit,
        cursor=cursor,
    )


@router.get(
    "/unread-count",
    response_model=UnreadCountRead,
    summary="Get unread notification counts",
)
async def get_unread_count(db: DB, user: Actor) -> UnreadCountRead:
    return await notification_service.get_unread_counts(db, user.id)


@router.post(
    "/read-all",
    response_model=MarkAllReadResponse,
    summary="Mark all notifications as read",
)
async def mark_all_read(
    db: DB,
    user: Actor,
    payload: Annotated[MarkAllReadRequest | None, Body()] = None,
) -> MarkAllReadResponse:
    await _enforce_user_rate("read_all", user.id)
    updated = await notification_service.mark_all_read(
        db,
        user.id,
        role=payload.role if payload is not None else None,
        category=payload.category if payload is not None else None,
    )
    return MarkAllReadResponse(updated=updated)


@router.post(
    "/clear",
    response_model=ClearNotificationsResponse,
    summary="Clear (soft-delete) notifications",
)
async def clear_notifications(
    db: DB,
    user: Actor,
    role: UserRole | None = None,
    payload: Annotated[MarkAllReadRequest | None, Body()] = None,
) -> ClearNotificationsResponse:
    await _enforce_user_rate("clear", user.id)
    effective_role = payload.role if (payload is not None and payload.role is not None) else role
    deleted = await notification_service.clear_notifications(db, user.id, role=effective_role)
    return ClearNotificationsResponse(deleted=deleted)


@router.get(
    "/unsubscribe",
    response_model=UnsubscribeResponse,
    summary="One-click email unsubscribe (GET)",
)
async def unsubscribe_get(
    request: Request,
    db: DB,
    token: Annotated[str, Query(min_length=10, max_length=1024)],
) -> UnsubscribeResponse:
    await _enforce_ip_rate("unsubscribe", request)
    return await notification_service.unsubscribe_by_token(db, token)


@router.post(
    "/unsubscribe",
    response_model=UnsubscribeResponse,
    summary="One-click email unsubscribe (POST / RFC 8058)",
)
async def unsubscribe_post(
    request: Request,
    db: DB,
    token: Annotated[str | None, Query(min_length=10, max_length=1024)] = None,
) -> UnsubscribeResponse:
    await _enforce_ip_rate("unsubscribe", request)
    resolved_token = token
    if resolved_token is None:
        data = await _parse_json_body(request)
        if data is None:
            raise validation_error("Unsubscribe token is required.")
        try:
            req = UnsubscribeRequest.model_validate(data)
        except ValidationError as exc:
            raise validation_error("Invalid unsubscribe request.", exc.errors()) from None
        resolved_token = req.token
    return await notification_service.unsubscribe_by_token(db, resolved_token)


@router.post(
    "/resubscribe",
    response_model=UnsubscribeResponse,
    summary="Resubscribe to a notification category/channel",
)
async def resubscribe(
    request: Request,
    db: DB,
    token: Annotated[str | None, Query(min_length=10, max_length=1024)] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> UnsubscribeResponse:
    if token is not None:
        await _enforce_ip_rate("resubscribe", request)
        user_id, category, channel = notification_service.verify_unsubscribe_token(token)
        return await notification_service.resubscribe(db, user_id, category, channel)

    data = await _parse_json_body(request)
    if isinstance(data, dict) and "token" in data and "category" not in data:
        await _enforce_ip_rate("resubscribe", request)
        try:
            tok_req = UnsubscribeRequest.model_validate(data)
        except ValidationError as exc:
            raise validation_error("Invalid resubscribe request.", exc.errors()) from None
        user_id, category, channel = notification_service.verify_unsubscribe_token(tok_req.token)
        return await notification_service.resubscribe(db, user_id, category, channel)

    user = await get_current_user(db=db, authorization=authorization)
    await _enforce_user_rate("resubscribe", user.id)
    if data is None:
        raise validation_error("category and channel are required.")
    try:
        req = ResubscribeRequest.model_validate(data)
    except ValidationError as exc:
        raise validation_error("Invalid resubscribe request.", exc.errors()) from None
    return await notification_service.resubscribe(db, user.id, req.category, req.channel)


@router.post(
    "/{notification_id}/read",
    response_model=NotificationRead,
    summary="Mark a single notification as read",
)
async def mark_notification_read(
    notification_id: uuid.UUID,
    db: DB,
    user: Actor,
) -> NotificationRead:
    return await notification_service.mark_read(db, user.id, notification_id)


@router.delete(
    "/{notification_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a notification",
)
async def delete_notification(
    notification_id: uuid.UUID,
    db: DB,
    user: Actor,
) -> Response:
    await notification_service.delete_notification(db, user.id, notification_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
