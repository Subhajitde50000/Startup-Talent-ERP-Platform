"""Shared Forma email layout and template rendering (HTML + plain-text)."""

from __future__ import annotations

import html
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.notification import MessageTemplate
from app.models.profile import NotificationChannel
from app.models.user import UserRole
from app.services.notification_catalog import (
    CATEGORIES,
    EVENT_CATALOG,
    EventDefinition,
    render_event_template,
)


@dataclass(frozen=True, slots=True)
class RenderedEmail:
    to: str
    subject: str
    text_body: str
    html_body: str
    headers: dict[str, str]


def sanitize_header_value(value: str) -> str:
    """Strip CR/LF characters to prevent email header injection."""
    return value.replace("\r", "").replace("\n", "").strip()


def _safe_relative_path(action_url: str | None) -> str:
    if not action_url:
        return "/notifications"
    cleaned = action_url.strip()
    if not cleaned.startswith("/") or cleaned.startswith("//"):
        return "/notifications"
    if any(ch in cleaned for ch in ("\r", "\n", "\x00")):
        return "/notifications"
    return cleaned


def _escape_context(context: dict[str, Any] | None) -> dict[str, str]:
    if not context:
        return {}
    return {
        str(k): html.escape(str(v), quote=True)
        for k, v in context.items()
        if v is not None
    }


def _role_label(role: UserRole | str | None) -> str | None:
    if role is None:
        return None
    val = role.value if isinstance(role, UserRole) else str(role)
    labels = {
        "startup": "Startup",
        "mentor": "Mentor",
        "investor": "Investor",
        "jobseeker": "Job Seeker",
        "employer": "Employer",
        "admin": "Admin",
    }
    return labels.get(val, val.title())


async def _get_active_platform_template(
    db: AsyncSession | None,
    event_key: str,
) -> MessageTemplate | None:
    if db is None:
        return None
    stmt = (
        select(MessageTemplate)
        .where(
            MessageTemplate.scope == "platform",
            MessageTemplate.status == "active",
            MessageTemplate.name == event_key,
            MessageTemplate.channel == NotificationChannel.email,
            MessageTemplate.deleted_at.is_(None),
        )
        .order_by(MessageTemplate.version.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


def _build_html_layout(
    *,
    escaped_title: str,
    escaped_body: str,
    escaped_role_line: str | None,
    escaped_cta_url: str,
    escaped_cta_label: str,
    escaped_footer_note: str,
    escaped_unsubscribe_url: str | None,
) -> str:
    role_html = (
        f'<p style="margin:0 0 12px;font-size:13px;color:#6b7280;">{escaped_role_line}</p>'
        if escaped_role_line
        else ""
    )
    unsub_html = (
        f' &middot; <a href="{escaped_unsubscribe_url}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>'
        if escaped_unsubscribe_url
        else ""
    )
    body_paragraphs = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1f2937;">{line}</p>'
        for line in escaped_body.splitlines()
        if line.strip()
    )
    return (
        "<!DOCTYPE html>"
        '<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>{escaped_title}</title></head>"
        '<body style="margin:0;padding:0;background-color:#f5f2ed;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="600" cellspacing="0" cellpadding="0" '
        'style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;border:1px solid #e7e2da;overflow:hidden;">'
        '<tr><td style="padding:24px 28px;border-bottom:1px solid #f0ece4;background:#faf8f5;">'
        '<span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#111827;">Forma</span>'
        "</td></tr>"
        '<tr><td style="padding:28px;">'
        f"{role_html}"
        f'<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#111827;">{escaped_title}</h1>'
        f"{body_paragraphs}"
        '<div style="margin:24px 0 8px;">'
        f'<a href="{escaped_cta_url}" '
        'style="display:inline-block;padding:11px 20px;background:#111827;color:#ffffff;'
        'text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">'
        f"{escaped_cta_label}</a></div>"
        "</td></tr>"
        '<tr><td style="padding:18px 28px;border-top:1px solid #f0ece4;background:#faf8f5;'
        'font-size:12px;line-height:1.5;color:#6b7280;">'
        f"{escaped_footer_note}{unsub_html}"
        "</td></tr>"
        "</table></td></tr></table></body></html>"
    )


async def render_notification_email(
    db: AsyncSession | None,
    *,
    to_email: str,
    event_key: str,
    context: dict[str, Any] | None = None,
    action_url: str | None = None,
    role: UserRole | str | None = None,
    user_id: uuid.UUID | None = None,
    unsubscribe_url: str | None = None,
) -> RenderedEmail:
    """Render subject, text body, HTML body, and headers for a notification event."""
    if event_key not in EVENT_CATALOG:
        raise ValueError(f"Unknown notification event_key: {event_key}")

    event: EventDefinition = EVENT_CATALOG[event_key]
    settings = get_settings()
    base_url = settings.FRONTEND_BASE_URL.rstrip("/")
    safe_path = _safe_relative_path(action_url)
    cta_url = f"{base_url}{safe_path}"

    db_tpl = await _get_active_platform_template(db, event_key)
    subject_tpl = (
        db_tpl.subject
        if db_tpl is not None and db_tpl.subject
        else event.email_subject_template
    )
    body_tpl = db_tpl.body if db_tpl is not None and db_tpl.body else event.email_body_template

    raw_subject = sanitize_header_value(render_event_template(subject_tpl, context))
    raw_body = render_event_template(body_tpl, context)
    raw_title = render_event_template(event.title_template, context)
    clean_to = sanitize_header_value(to_email)

    role_name = _role_label(role or event.default_role)
    role_line = f"As a {role_name} on Forma" if role_name else None

    headers: dict[str, str] = {}
    resolved_unsub_url = unsubscribe_url
    if not event.is_mandatory:
        if resolved_unsub_url is None and user_id is not None:
            from app.services.notification_service import create_unsubscribe_token

            token = create_unsubscribe_token(user_id, event.category, NotificationChannel.email)
            resolved_unsub_url = f"{base_url}/notifications/unsubscribe?token={token}"
        if resolved_unsub_url:
            clean_unsub = sanitize_header_value(resolved_unsub_url)
            headers["List-Unsubscribe"] = f"<{clean_unsub}>"
            headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
            resolved_unsub_url = clean_unsub
    else:
        resolved_unsub_url = None

    cat_meta = CATEGORIES.get(event.category)
    cat_label = cat_meta.label if cat_meta else event.category
    footer_note = (
        f"This is a mandatory {cat_label} notice from Forma."
        if event.is_mandatory
        else f"You received this {cat_label} notification from Forma."
    )

    text_parts = []
    if role_line:
        text_parts.append(role_line)
    text_parts.append(raw_body)
    text_parts.append(f"{event.action_label}: {cta_url}")
    text_parts.append(f"---\n{footer_note}")
    if resolved_unsub_url:
        text_parts.append(f"Unsubscribe: {resolved_unsub_url}")
    text_body = "\n\n".join(text_parts)

    escaped_ctx = _escape_context(context)
    escaped_body = render_event_template(html.escape(body_tpl, quote=False), escaped_ctx)
    escaped_title = render_event_template(
        html.escape(event.title_template, quote=False), escaped_ctx
    )
    if not escaped_title:
        escaped_title = html.escape(raw_title or raw_subject, quote=True)

    html_body = _build_html_layout(
        escaped_title=escaped_title,
        escaped_body=escaped_body,
        escaped_role_line=html.escape(role_line, quote=True) if role_line else None,
        escaped_cta_url=html.escape(cta_url, quote=True),
        escaped_cta_label=html.escape(event.action_label, quote=True),
        escaped_footer_note=html.escape(footer_note, quote=True),
        escaped_unsubscribe_url=(
            html.escape(resolved_unsub_url, quote=True) if resolved_unsub_url else None
        ),
    )

    return RenderedEmail(
        to=clean_to,
        subject=raw_subject,
        text_body=text_body,
        html_body=html_body,
        headers=headers,
    )
