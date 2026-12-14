"""Email service: single send_email() behind EMAIL_PROVIDER.

Providers: smtp, resend, console, memory.
- smtp: Gmail SMTP (STARTTLS on 587 or SSL on 465) / Mailpit locally (port 1025, no TLS).
- resend: production via Resend HTTP API (httpx, no extra SDK).
- console: log the email to stdout (dev, no external service needed).
- memory: record in-memory for tests (never used in prod).
"""

import logging
import smtplib
from email.message import EmailMessage
from typing import Any

import anyio.to_thread
import httpx

from app.core.config import get_settings

logger = logging.getLogger("forma.email")

# Test hook: when EMAIL_PROVIDER=memory, sent emails are recorded here.
SENT_EMAILS: list[dict[str, Any]] = []


def _strip_header_newlines(value: str) -> str:
    return value.replace("\r", "").replace("\n", "").strip()


def _send_smtp(
    to: str,
    subject: str,
    body: str,
    html_body: str | None = None,
    headers: dict[str, str] | None = None,
) -> None:
    settings = get_settings()
    msg = EmailMessage()
    msg["From"] = settings.EMAIL_FROM
    msg["To"] = _strip_header_newlines(to)
    msg["Subject"] = _strip_header_newlines(subject)
    reply_to = getattr(settings, "EMAIL_REPLY_TO", "")
    if reply_to:
        msg["Reply-To"] = _strip_header_newlines(reply_to)
    if headers:
        for key, value in headers.items():
            clean_key = _strip_header_newlines(key)
            if clean_key:
                msg[clean_key] = _strip_header_newlines(value)
    msg.set_content(body)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    try:
        # Port 465 uses implicit SSL; port 587 / 25 / 1025 uses plain/STARTTLS.
        smtp_factory = smtplib.SMTP_SSL if settings.SMTP_PORT == 465 else smtplib.SMTP
        with smtp_factory(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
            smtp.ehlo()
            if settings.SMTP_PORT != 465 and settings.SMTP_TLS:
                smtp.starttls()
                smtp.ehlo()
            if settings.SMTP_USER:
                smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            smtp.send_message(msg)
            logger.info("smtp: sent email to=%s subject=%s", to, subject)
    except (smtplib.SMTPException, OSError, TimeoutError) as exc:
        logger.error("smtp: failed to send email to=%s: %s", to, exc)
        raise


def _send_resend(
    to: str,
    subject: str,
    body: str,
    html_body: str | None = None,
    headers: dict[str, str] | None = None,
) -> None:
    settings = get_settings()
    if not settings.RESEND_API_KEY:
        raise RuntimeError("RESEND_API_KEY is not configured.")
    payload: dict[str, Any] = {
        "from": settings.EMAIL_FROM,
        "to": [_strip_header_newlines(to)],
        "subject": _strip_header_newlines(subject),
        "text": body,
    }
    if html_body:
        payload["html"] = html_body
    if headers:
        payload["headers"] = {
            _strip_header_newlines(k): _strip_header_newlines(v)
            for k, v in headers.items()
            if _strip_header_newlines(k)
        }
    reply_to = getattr(settings, "EMAIL_REPLY_TO", "")
    if reply_to:
        payload["reply_to"] = _strip_header_newlines(reply_to)
    try:
        resp = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json=payload,
            timeout=10.0,
        )
        resp.raise_for_status()
        logger.info("resend: sent email to=%s subject=%s", to, subject)
    except httpx.HTTPError as exc:
        logger.error("resend: failed to send email to=%s: %s", to, exc)
        raise


async def send_email(
    to: str,
    subject: str,
    body: str,
    *,
    html_body: str | None = None,
    headers: dict[str, str] | None = None,
) -> None:
    """Send an email. Raises on failure; callers decide whether to surface it."""
    settings = get_settings()
    provider = settings.EMAIL_PROVIDER
    clean_to = _strip_header_newlines(to)
    clean_subject = _strip_header_newlines(subject)
    if provider == "memory":
        entry: dict[str, Any] = {"to": clean_to, "subject": clean_subject, "body": body}
        if html_body is not None:
            entry["html_body"] = html_body
        if headers is not None:
            entry["headers"] = dict(headers)
        SENT_EMAILS.append(entry)
        logger.info("email (memory) to=%s subject=%s", clean_to, clean_subject)
    elif provider == "console":
        logger.info("email (console) to=%s subject=%s body=%s", clean_to, clean_subject, body)
    elif provider == "smtp":
        # Run blocking socket I/O in thread pool to avoid blocking asyncio loop
        await anyio.to_thread.run_sync(_send_smtp, clean_to, clean_subject, body, html_body, headers)
    elif provider == "resend":
        await anyio.to_thread.run_sync(
            _send_resend, clean_to, clean_subject, body, html_body, headers
        )
    else:  # pragma: no cover - guarded by Literal type
        raise RuntimeError(f"Unknown EMAIL_PROVIDER: {provider}")


async def safe_send_email(
    to: str,
    subject: str,
    body: str,
    *,
    html_body: str | None = None,
    headers: dict[str, str] | None = None,
) -> bool:
    """Send an email safely without propagating exceptions to callers.

    Used by background tasks and auth flows so external mail latency/outages
    do not crash user registrations or request transactions.
    """
    try:
        await send_email(to, subject, body, html_body=html_body, headers=headers)
        return True
    except Exception as exc:
        logger.error("safe_send_email: failed to send email to=%s subject=%s: %s", to, subject, exc)
        return False


def clear_sent_emails() -> None:
    SENT_EMAILS.clear()
