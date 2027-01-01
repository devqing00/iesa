"""
Email Notification System

Handles sending transactional emails for important events.
Supports multiple providers (SendGrid, Resend, SMTP).
"""

from typing import Optional, List, Dict, Any
from datetime import datetime, timezone
import os
import logging
import re
from enum import Enum
from html import escape

from pymongo import ReturnDocument

from app.db import get_database

logger = logging.getLogger("iesa_backend")


def _frontend_url(path: str = "") -> str:
    """Build frontend URLs from env, with localhost fallback for local dev."""
    base = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
    if not path:
        return base
    normalized = path if path.startswith("/") else f"/{path}"
    return f"{base}{normalized}"


def _public_asset_url(path: str) -> str:
    """
    Build a publicly reachable HTTPS asset URL for emails.
    Never emits http://localhost:... into outbound mail images.
    """
    candidate = (os.getenv("FRONTEND_URL") or os.getenv("NEXT_PUBLIC_SITE_URL") or "").strip().rstrip("/")
    if candidate and "localhost" not in candidate and "127.0.0.1" not in candidate and candidate.startswith("https://"):
        base = candidate
    else:
        base = "https://iesaui.org"
    normalized = path if path.startswith("/") else f"/{path}"
    return f"{base}{normalized}"


# Exact font stacks matching the PDF & Web Swiss-Brutalist system
_FONT_DISPLAY = "'Bricolage Grotesque',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
_FONT_BODY = "'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
_FONT_MONO = "'JetBrains Mono','Courier New',Courier,monospace"


class EmailProvider(Enum):
    """Supported email providers"""
    SENDGRID = "sendgrid"
    RESEND = "resend"
    SMTP = "smtp"
    CONSOLE = "console"  # For development - prints to console


class EmailTemplate(Enum):
    """Email template types"""
    PAYMENT_RECEIPT = "payment_receipt"
    PAYMENT_REMINDER = "payment_reminder"
    EVENT_REGISTRATION = "event_registration"
    ANNOUNCEMENT = "announcement"
    ROLE_ASSIGNED = "role_assigned"
    WELCOME = "welcome"
    PASSWORD_RESET = "password_reset"
    EMAIL_VERIFICATION = "email_verification"
    ONBOARDING_REMINDER = "onboarding_reminder"
    MENTORSHIP_UPDATE = "mentorship_update"
    OPPORTUNITY_ALERT = "opportunity_alert"
    ALUMNI_VERIFICATION = "alumni_verification"
    BANK_TRANSFER_UPDATE = "bank_transfer_update"
    STUDY_GROUP_INVITE = "study_group_invite"
    TICKET_DISPATCH = "ticket_dispatch"


class EmailService:
    """Unified email service supporting multiple providers"""
    
    def __init__(self):
        self.smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
        self.smtp_port = int(os.getenv("SMTP_PORT", "587"))
        self.smtp_user = os.getenv("SMTP_USER")
        self.smtp_password = os.getenv("SMTP_PASSWORD")
        self.smtp_use_tls = os.getenv("SMTP_USE_TLS", "true").lower() == "true"
        self.provider = self._detect_provider()
        self.from_email = (
            os.getenv("EMAIL_FROM")
            or os.getenv("RESEND_FROM_EMAIL")
            or "noreply@iesaui.org"
        )
        self.from_name = os.getenv("EMAIL_FROM_NAME", "iesaui®")
        self._healthy = False
        self.smtp_fallback_enabled = False
        self.daily_limits_enabled = os.getenv("EMAIL_DAILY_LIMITS_ENABLED", "true").lower() == "true"
        self.daily_limit_total = self._env_int("EMAIL_DAILY_LIMIT_TOTAL", 450)
        self.daily_limit_resend = self._env_int("EMAIL_DAILY_LIMIT_RESEND", 95)
        self.daily_limit_smtp = self._env_int("EMAIL_DAILY_LIMIT_SMTP", 450)
        self.daily_limit_sendgrid = self._env_int("EMAIL_DAILY_LIMIT_SENDGRID", 450)
        self.daily_limit_buffer = max(0, self._env_int("EMAIL_DAILY_LIMIT_BUFFER", 5))
        self._limits_cache_ttl_seconds = 60
        self._limits_cache_loaded_at = 0.0
        self._limits_cache: dict[str, Any] | None = None
        
        if self.provider == EmailProvider.SENDGRID:
            self._init_sendgrid()
        elif self.provider == EmailProvider.RESEND:
            self._init_resend()
        elif self.provider == EmailProvider.SMTP:
            self._init_smtp()
        elif self.provider == EmailProvider.CONSOLE:
            logger.warning("⚠️  Using console email provider (development mode)")
            self._healthy = True

        # Keep SMTP as fallback path when available (attachments + provider outage fallback)
        if self.provider != EmailProvider.SMTP and self._has_smtp_config():
            self.smtp_fallback_enabled = True
            logger.info(
                f"✅ SMTP fallback enabled (Host: {self.smtp_host}, Port: {self.smtp_port})"
            )

    @staticmethod
    def _env_int(name: str, default: int) -> int:
        try:
            return int(os.getenv(name, str(default)))
        except (TypeError, ValueError):
            return default

    @staticmethod
    def _utc_day_key() -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def invalidate_limit_cache(self) -> None:
        self._limits_cache = None
        self._limits_cache_loaded_at = 0.0

    def get_default_limit_config(self) -> dict[str, Any]:
        return {
            "enabled": self.daily_limits_enabled,
            "dailyLimitTotal": self.daily_limit_total,
            "resendLimit": self.daily_limit_resend,
            "smtpLimit": self.daily_limit_smtp,
            "sendgridLimit": self.daily_limit_sendgrid,
            "buffer": self.daily_limit_buffer,
        }

    async def get_effective_limit_config(self) -> dict[str, Any]:
        return await self._resolve_limit_config()

    async def _resolve_limit_config(self) -> dict[str, Any]:
        import time

        now = time.monotonic()
        if self._limits_cache and (now - self._limits_cache_loaded_at) < self._limits_cache_ttl_seconds:
            return self._limits_cache

        defaults = self.get_default_limit_config()
        source = "env"
        effective = defaults.copy()

        try:
            db = get_database()
            doc = await db["platformSettings"].find_one({"_id": "global"}, {"emailLimits": 1})
            overrides = (doc or {}).get("emailLimits") or {}
            if isinstance(overrides, dict) and overrides:
                source = "db_overrides"
                if "enabled" in overrides:
                    effective["enabled"] = bool(overrides["enabled"])
                if "dailyLimitTotal" in overrides:
                    effective["dailyLimitTotal"] = max(0, int(overrides["dailyLimitTotal"]))
                if "resendLimit" in overrides:
                    effective["resendLimit"] = max(0, int(overrides["resendLimit"]))
                if "smtpLimit" in overrides:
                    effective["smtpLimit"] = max(0, int(overrides["smtpLimit"]))
                if "sendgridLimit" in overrides:
                    effective["sendgridLimit"] = max(0, int(overrides["sendgridLimit"]))
                if "buffer" in overrides:
                    effective["buffer"] = max(0, int(overrides["buffer"]))
        except Exception:
            source = "env_fallback"

        effective["source"] = source
        self._limits_cache = effective
        self._limits_cache_loaded_at = now
        return effective

    def _daily_limit_for_provider(self, provider_key: str, limits: dict[str, Any]) -> int:
        provider_limit_map = {
            "resend": int(limits.get("resendLimit", self.daily_limit_resend)),
            "smtp": int(limits.get("smtpLimit", self.daily_limit_smtp)),
            "sendgrid": int(limits.get("sendgridLimit", self.daily_limit_sendgrid)),
        }
        daily_total = max(0, int(limits.get("dailyLimitTotal", self.daily_limit_total)))
        provider_limit = provider_limit_map.get(provider_key, daily_total)
        if daily_total > 0:
            provider_limit = min(provider_limit, daily_total)
        return max(0, provider_limit)

    def _soft_stop_limit(self, provider_key: str, limits: dict[str, Any]) -> int:
        hard_limit = self._daily_limit_for_provider(provider_key, limits)
        buffer_size = max(0, int(limits.get("buffer", self.daily_limit_buffer)))
        if hard_limit <= 0:
            return 0
        return max(0, hard_limit - buffer_size)

    async def _reserve_send_slot(self, provider_key: str) -> tuple[bool, dict[str, int | str | bool]]:
        limits = await self._resolve_limit_config()
        limits_enabled = bool(limits.get("enabled", self.daily_limits_enabled))

        if not limits_enabled:
            return True, {
                "enabled": False,
                "provider": provider_key,
                "day": self._utc_day_key(),
                "hardLimit": 0,
                "softStopAt": 0,
                "sent": 0,
                "remaining": 0,
            }

        day_key = self._utc_day_key()
        hard_limit = self._daily_limit_for_provider(provider_key, limits)
        soft_stop_at = self._soft_stop_limit(provider_key, limits)
        if hard_limit <= 0 or soft_stop_at <= 0:
            return False, {
                "enabled": True,
                "provider": provider_key,
                "day": day_key,
                "hardLimit": hard_limit,
                "softStopAt": soft_stop_at,
                "sent": 0,
                "remaining": 0,
            }

        db = get_database()
        coll = db["email_daily_usage"]
        now = datetime.now(timezone.utc)

        reserved = await coll.find_one_and_update(
            {"day": day_key, "provider": provider_key, "sent": {"$lt": soft_stop_at}},
            {
                "$inc": {"sent": 1, "reserved": 1},
                "$set": {"updatedAt": now},
                "$setOnInsert": {"createdAt": now, "failed": 0, "blocked": 0, "success": 0},
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )

        if reserved:
            sent_count = int(reserved.get("sent", 0))
            return True, {
                "enabled": True,
                "provider": provider_key,
                "day": day_key,
                "hardLimit": hard_limit,
                "softStopAt": soft_stop_at,
                "sent": sent_count,
                "remaining": max(0, soft_stop_at - sent_count),
            }

        existing = await coll.find_one(
            {"day": day_key, "provider": provider_key},
            {"sent": 1, "blocked": 1},
        )
        await coll.update_one(
            {"day": day_key, "provider": provider_key},
            {
                "$inc": {"blocked": 1},
                "$set": {"updatedAt": now},
                "$setOnInsert": {"createdAt": now, "sent": 0, "failed": 0, "success": 0},
            },
            upsert=True,
        )
        sent_count = int((existing or {}).get("sent", 0))
        return False, {
            "enabled": True,
            "provider": provider_key,
            "day": day_key,
            "hardLimit": hard_limit,
            "softStopAt": soft_stop_at,
            "sent": sent_count,
            "remaining": max(0, soft_stop_at - sent_count),
        }

    async def _record_send_result(self, provider_key: str, success: bool) -> None:
        limits = await self._resolve_limit_config()
        if not bool(limits.get("enabled", self.daily_limits_enabled)):
            return
        db = get_database()
        coll = db["email_daily_usage"]
        day_key = self._utc_day_key()
        now = datetime.now(timezone.utc)
        inc = {"reserved": -1, "success": 1} if success else {"reserved": -1, "failed": 1}
        await coll.update_one(
            {"day": day_key, "provider": provider_key},
            {
                "$inc": inc,
                "$set": {"updatedAt": now},
                "$setOnInsert": {"createdAt": now, "sent": 0, "blocked": 0},
            },
            upsert=True,
        )

    async def get_daily_limit_report(self) -> dict[str, Any]:
        limits = await self._resolve_limit_config()
        limits_enabled = bool(limits.get("enabled", self.daily_limits_enabled))
        day_key = self._utc_day_key()
        provider_keys = ["resend", "smtp", "sendgrid"]
        db = get_database()
        coll = db["email_daily_usage"]

        docs = await coll.find({"day": day_key, "provider": {"$in": provider_keys}}).to_list(length=20)
        usage_by_provider = {str(doc.get("provider")): doc for doc in docs}

        providers: dict[str, Any] = {}
        for provider_key in provider_keys:
            hard_limit = self._daily_limit_for_provider(provider_key, limits)
            soft_stop_at = self._soft_stop_limit(provider_key, limits)
            usage = usage_by_provider.get(provider_key, {})
            sent = int(usage.get("sent", 0))
            blocked = int(usage.get("blocked", 0))
            failed = int(usage.get("failed", 0))
            success = int(usage.get("success", 0))
            providers[provider_key] = {
                "hardLimit": hard_limit,
                "softStopAt": soft_stop_at,
                "sent": sent,
                "success": success,
                "failed": failed,
                "blocked": blocked,
                "remaining": max(0, soft_stop_at - sent) if soft_stop_at > 0 else 0,
                "disabled": limits_enabled and soft_stop_at > 0 and sent >= soft_stop_at,
            }

        active_provider = self.provider.value
        active = providers.get(active_provider, {
            "hardLimit": 0,
            "softStopAt": 0,
            "sent": 0,
            "success": 0,
            "failed": 0,
            "blocked": 0,
            "remaining": 0,
            "disabled": False,
        })

        return {
            "enabled": limits_enabled,
            "day": day_key,
            "activeProvider": active_provider,
            "dailyLimit": active["hardLimit"],
            "softStopAt": active["softStopAt"],
            "sentToday": active["sent"],
            "successToday": active["success"],
            "failedToday": active["failed"],
            "blockedToday": active["blocked"],
            "remaining": active["remaining"],
            "disabled": bool(active["disabled"]),
            "buffer": max(0, int(limits.get("buffer", self.daily_limit_buffer))),
            "source": str(limits.get("source", "env")),
            "effective": {
                "dailyLimitTotal": max(0, int(limits.get("dailyLimitTotal", self.daily_limit_total))),
                "resendLimit": max(0, int(limits.get("resendLimit", self.daily_limit_resend))),
                "smtpLimit": max(0, int(limits.get("smtpLimit", self.daily_limit_smtp))),
                "sendgridLimit": max(0, int(limits.get("sendgridLimit", self.daily_limit_sendgrid))),
            },
            "providers": providers,
        }
    
    def _detect_provider(self) -> EmailProvider:
        """Auto-detect email provider based on environment variables"""
        # Prefer modern transactional providers first; keep SMTP as fallback path.
        if os.getenv("RESEND_API_KEY"):
            return EmailProvider.RESEND
        elif os.getenv("SENDGRID_API_KEY"):
            return EmailProvider.SENDGRID
        elif self._has_smtp_config():
            return EmailProvider.SMTP
        else:
            return EmailProvider.CONSOLE

    def _has_smtp_config(self) -> bool:
        """Return True if SMTP credentials are present."""
        return bool(self.smtp_host and self.smtp_user and self.smtp_password)
    
    def _init_sendgrid(self):
        """Initialize SendGrid client"""
        try:
            from sendgrid import SendGridAPIClient
            self.client = SendGridAPIClient(os.getenv("SENDGRID_API_KEY"))
            logger.info("✅ SendGrid email provider initialized")
            self._healthy = True
        except ImportError:
            logger.error("❌ SendGrid not installed. Run: pip install sendgrid")
            self.provider = EmailProvider.CONSOLE
    
    def _init_resend(self):
        """Initialize Resend client"""
        try:
            import resend
            resend.api_key = os.getenv("RESEND_API_KEY")
            self.client = resend
            logger.info("✅ Resend email provider initialized")
            self._healthy = True
        except ImportError:
            logger.error("❌ Resend not installed. Run: pip install resend")
            self.provider = EmailProvider.CONSOLE
    
    def _init_smtp(self):
        """Initialize SMTP client (Gmail or other SMTP servers)"""
        if not self._has_smtp_config():
            logger.error("❌ SMTP credentials not configured. Set SMTP_USER and SMTP_PASSWORD in .env")
            self.provider = EmailProvider.CONSOLE
        else:
            logger.info(f"✅ SMTP email provider initialized (Host: {self.smtp_host}, Port: {self.smtp_port})")
            self._healthy = True
    
    def _build_metadata_headers(
        self,
        *,
        template_key: str | None = None,
        metadata: Optional[Dict[str, str]] = None,
    ) -> Dict[str, str]:
        import uuid

        headers = {
            "Organization": "IESAUI — Dept. of Industrial & Production Engineering, University of Ibadan",
            "X-Mailer": "iesaui® Portal Mailer",
            "X-IESAUI-Source": "iesaui-portal",
            "X-Entity-Ref-ID": uuid.uuid4().hex,
        }
        if template_key:
            headers["X-IESAUI-Template"] = str(template_key)[:80]
        if metadata:
            for k, v in metadata.items():
                clean_k = str(k or "").strip()
                if clean_k and v is not None:
                    headers[clean_k] = str(v).replace("\r", " ").replace("\n", " ")[:180]
        return headers

    async def send_email_detailed(
        self,
        to: str,
        subject: str,
        html_content: str,
        text_content: Optional[str] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
        metadata: Optional[Dict[str, str]] = None,
        template_key: Optional[str] = None,
        from_email: Optional[str] = None,
        from_name: Optional[str] = None,
        reply_to: Optional[str] = None,
    ) -> tuple[bool, Optional[str]]:
        """
        Send an email and return (success, provider_message_id).
        Supports per-message From / Reply-To overrides (used by Admin Domain Inbox replies).
        """
        extra_headers = self._build_metadata_headers(template_key=template_key, metadata=metadata)
        try:
            if self.provider == EmailProvider.SENDGRID:
                success = await self._send_sendgrid(
                    to, subject, html_content, text_content, attachments, extra_headers,
                    from_email=from_email, from_name=from_name, reply_to=reply_to,
                )
                if not success and self.smtp_fallback_enabled:
                    logger.warning("⚠️ SendGrid failed — retrying with SMTP fallback")
                    ok = await self._send_smtp(
                        to, subject, html_content, text_content, attachments, extra_headers,
                        from_email=from_email, from_name=from_name, reply_to=reply_to,
                    )
                    return ok, None
                return success, None
            elif self.provider == EmailProvider.RESEND:
                success, msg_id = await self._send_resend(
                    to, subject, html_content, text_content, attachments, extra_headers,
                    from_email=from_email, from_name=from_name, reply_to=reply_to,
                )
                if not success and self.smtp_fallback_enabled:
                    logger.warning("⚠️ Resend failed — retrying with SMTP fallback")
                    ok = await self._send_smtp(
                        to, subject, html_content, text_content, attachments, extra_headers,
                        from_email=from_email, from_name=from_name, reply_to=reply_to,
                    )
                    return ok, None
                return success, msg_id
            elif self.provider == EmailProvider.SMTP:
                ok = await self._send_smtp(
                    to, subject, html_content, text_content, attachments, extra_headers,
                    from_email=from_email, from_name=from_name, reply_to=reply_to,
                )
                return ok, None
            elif self.provider == EmailProvider.CONSOLE:
                ok = await self._send_console(to, subject, html_content)
                return ok, f"console-{datetime.now(timezone.utc).timestamp()}" if ok else None
            return False, None
        except Exception as e:
            logger.error(f"Failed to send email to {to}: {str(e)}")
            return False, None

    async def send_email(
        self,
        to: str,
        subject: str,
        html_content: str,
        text_content: Optional[str] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
        metadata: Optional[Dict[str, str]] = None,
        template_key: Optional[str] = None,
        from_email: Optional[str] = None,
        from_name: Optional[str] = None,
        reply_to: Optional[str] = None,
    ) -> bool:
        """
        Send an email using the configured provider.
        Returns True if sent successfully, False otherwise.
        """
        success, _ = await self.send_email_detailed(
            to=to,
            subject=subject,
            html_content=html_content,
            text_content=text_content,
            attachments=attachments,
            metadata=metadata,
            template_key=template_key,
            from_email=from_email,
            from_name=from_name,
            reply_to=reply_to,
        )
        return success
    
    async def _send_sendgrid(
        self,
        to,
        subject,
        html_content,
        text_content,
        attachments,
        extra_headers=None,
        from_email=None,
        from_name=None,
        reply_to=None,
    ):
        """Send email via SendGrid"""
        from sendgrid.helpers.mail import Mail, Attachment, FileContent, FileName, FileType, Disposition, Header, Email
        import base64

        allowed, quota = await self._reserve_send_slot("sendgrid")
        if not allowed:
            logger.warning(
                f"🚫 SendGrid daily email soft limit reached ({quota.get('sent')}/{quota.get('softStopAt')}) — email send skipped"
            )
            return False
        
        message = Mail(
            from_email=(from_email or self.from_email, from_name or self.from_name),
            to_emails=to,
            subject=subject,
            html_content=html_content,
            plain_text_content=text_content
        )
        if reply_to:
            message.reply_to = Email(reply_to)
        if extra_headers:
            for hk, hv in extra_headers.items():
                message.add_header(Header(hk, hv))
        
        if attachments:
            for att in attachments:
                encoded = base64.b64encode(att["content"]).decode()
                attachment = Attachment(
                    FileContent(encoded),
                    FileName(att["filename"]),
                    FileType(att.get("type", "application/pdf")),
                    Disposition("attachment")
                )
                message.attachment = attachment
        
        response = self.client.send(message)
        success = response.status_code in [200, 201, 202]
        
        if success:
            logger.info(f"✅ Email sent to {to} via SendGrid")
        else:
            logger.error(f"❌ SendGrid error: {response.status_code}")

        await self._record_send_result("sendgrid", success)
        
        return success
    
    async def _send_resend(
        self,
        to,
        subject,
        html_content,
        text_content,
        attachments=None,
        extra_headers=None,
        from_email=None,
        from_name=None,
        reply_to=None,
    ) -> tuple[bool, Optional[str]]:
        """Send email via Resend"""
        allowed, quota = await self._reserve_send_slot("resend")
        if not allowed:
            logger.warning(
                f"🚫 Resend daily email soft limit reached ({quota.get('sent')}/{quota.get('softStopAt')}) — email send skipped"
            )
            return False, None

        sender_email = from_email or self.from_email
        sender_name = from_name or self.from_name
        params: dict[str, Any] = {
            "from": f"{sender_name} <{sender_email}>",
            "to": [to],
            "subject": subject,
            "html": html_content,
        }
        if reply_to:
            params["reply_to"] = reply_to
        if extra_headers:
            params["headers"] = dict(extra_headers)
        
        if text_content:
            params["text"] = text_content
            
        if attachments:
            params["attachments"] = [
                {
                    "filename": att["filename"],
                    "content": list(att["content"])
                } for att in attachments
            ]
        
        response = self.client.Emails.send(params)
        msg_id = response.get("id") if isinstance(response, dict) else None
        success = msg_id is not None
        
        if success:
            logger.info(f"✅ Email sent to {to} via Resend (id={msg_id})")
        else:
            logger.error(f"❌ Resend error: {response}")

        await self._record_send_result("resend", success)
        
        return success, str(msg_id) if msg_id else None
    
    async def _send_smtp(
        self,
        to,
        subject,
        html_content,
        text_content,
        attachments=None,
        extra_headers=None,
        from_email=None,
        from_name=None,
        reply_to=None,
    ):
        """Send email via SMTP (Gmail or other providers).

        smtplib is synchronous, so we build the message on the current thread
        and offload the blocking network I/O to a thread-pool executor so the
        FastAPI event loop is never stalled.

        Retries up to 3 times with exponential backoff for transient failures.
        """
        import asyncio
        import smtplib
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        from email.mime.application import MIMEApplication

        allowed, quota = await self._reserve_send_slot("smtp")
        if not allowed:
            logger.warning(
                f"🚫 SMTP daily email soft limit reached ({quota.get('sent')}/{quota.get('softStopAt')}) — email send skipped"
            )
            return False

        # Build the MIME message (CPU-only, non-blocking)
        msg = MIMEMultipart("mixed")
        msg["Subject"] = subject
        msg["From"] = f"{from_name or self.from_name} <{self.smtp_user or from_email or self.from_email}>"
        msg["To"] = to
        if reply_to:
            msg["Reply-To"] = reply_to
        if extra_headers:
            for hk, hv in extra_headers.items():
                msg[hk] = hv

        msg_alternative = MIMEMultipart("alternative")
        if text_content:
            msg_alternative.attach(MIMEText(text_content, "plain", "utf-8"))
        msg_alternative.attach(MIMEText(html_content, "html", "utf-8"))
        msg.attach(msg_alternative)

        if attachments:
            for attachment in attachments:
                part = MIMEApplication(attachment["content"], _subtype=attachment.get("subtype", "pdf"))
                part.add_header(
                    "Content-Disposition",
                    "attachment",
                    filename=attachment["filename"]
                )
                msg.attach(part)

        # Capture instance vars for use inside the thread
        smtp_host = self.smtp_host
        smtp_port = self.smtp_port
        smtp_use_tls = self.smtp_use_tls
        smtp_user = self.smtp_user
        smtp_password = self.smtp_password

        def _do_send():
            """Synchronous SMTP send — runs in a thread-pool worker."""
            with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                server.set_debuglevel(0)
                if smtp_use_tls:
                    server.starttls()
                server.login(smtp_user, smtp_password)
                server.send_message(msg)

        max_retries = 3
        for attempt in range(1, max_retries + 1):
            try:
                loop = asyncio.get_running_loop()
                await asyncio.wait_for(
                    loop.run_in_executor(None, _do_send),
                    timeout=20.0
                )
                logger.info(f"✅ Email sent to {to} via SMTP ({smtp_host})")
                await self._record_send_result("smtp", True)
                return True

            except asyncio.TimeoutError:
                logger.error(f"❌ SMTP timed out (>20s) on attempt {attempt}/{max_retries} — check SMTP_HOST/network")
                if attempt < max_retries:
                    wait = 2 ** attempt
                    logger.warning(f"   Retrying in {wait}s...")
                    await asyncio.sleep(wait)
                else:
                    await self._record_send_result("smtp", False)
                    return False
            except smtplib.SMTPAuthenticationError as e:
                logger.error(f"❌ SMTP Authentication failed: {str(e)}")
                logger.error("   Check your SMTP_USER and SMTP_PASSWORD (use App Password for Gmail)")
                await self._record_send_result("smtp", False)
                return False
            except (smtplib.SMTPServerDisconnected, smtplib.SMTPConnectError, OSError) as e:
                # Permanent network errors (unreachable, refused, no route) — fall back to console immediately
                import errno as _errno
                _permanent_errnos = (
                    _errno.ENETUNREACH,   # 101 — Network is unreachable (dev/no internet)
                    _errno.ECONNREFUSED,  # 111 — Connection refused
                    getattr(_errno, 'ENETDOWN', 100),  # 100 — Network is down
                    getattr(_errno, 'EHOSTUNREACH', 113),  # 113 — No route to host
                )
                if isinstance(e, OSError) and getattr(e, 'errno', None) in _permanent_errnos:
                    logger.warning(
                        f"⚠️  SMTP network unreachable ({e}) — falling back to console output. "
                        f"Set EMAIL_PROVIDER=console in .env to suppress this warning in dev."
                    )
                    await self._record_send_result("smtp", False)
                    return await self._send_console(to, subject, html_content)
                # Transient network errors — retry
                if attempt < max_retries:
                    wait = 2 ** attempt
                    logger.warning(f"⚠️  SMTP transient error (attempt {attempt}/{max_retries}), retrying in {wait}s: {e}")
                    await asyncio.sleep(wait)
                else:
                    logger.error(f"❌ SMTP failed after {max_retries} attempts: {str(e)}")
                    await self._record_send_result("smtp", False)
                    return False
            except smtplib.SMTPException as e:
                logger.error(f"❌ SMTP error: {str(e)}")
                await self._record_send_result("smtp", False)
                return False
            except Exception as e:
                logger.error(f"❌ Failed to send email via SMTP: {str(e)}")
                await self._record_send_result("smtp", False)
                return False

        return False
    
    async def _send_console(self, to, subject, html_content):
        """Print email to console (development)"""
        print("\n" + "="*80)
        print("📧 EMAIL (Console Mode)")
        print("="*80)
        print(f"To: {to}")
        print(f"From: {self.from_name} <{self.from_email}>")
        print(f"Subject: {subject}")
        print("-"*80)
        print(html_content[:500] + "..." if len(html_content) > 500 else html_content)
        print("="*80 + "\n")
        return True
    
    async def send_template_email(
        self,
        to: str = "",
        template: EmailTemplate | None = None,
        context: Dict[str, Any] | None = None,
        to_email: str | None = None,
    ) -> bool:
        """
        Send a templated email.
        
        Args:
            to: Recipient email
            template: EmailTemplate enum
            context: Template variables
            to_email: Optional alias for to
        """
        recipient = to or to_email or ""
        if not recipient or not template:
            logger.error("send_template_email missing recipient or template")
            return False
        subject, html = self._render_template(template, context or {})
        return await self.send_email(
            recipient,
            subject,
            html,
            template_key=template.value,
        )
    
    def _eco_theme(self, eco_raw: Any) -> dict[str, str]:
        eco = str(eco_raw or "student").strip().lower()
        if eco == "alumni":
            return {
                "id": "alumni",
                "tag": "ALUMNI NETWORK",
                "accent": "#F02B42",
                "badge_bg": "#F02B42",
                "badge_fg": "#FFFFFF",
                "cta_bg": "#070707",
                "cta_fg": "#FFFFFF",
                "link": "#D82237",
                "footer_sub": "UI IPE Graduate Network · University of Ibadan",
            }
        if eco == "admin":
            return {
                "id": "admin",
                "tag": "ADMIN DESK",
                "accent": "#84CC3D",
                "badge_bg": "#84CC3D",
                "badge_fg": "#070707",
                "cta_bg": "#070707",
                "cta_fg": "#84CC3D",
                "link": "#070707",
                "footer_sub": "Executive & Alumni Relations Desk · University of Ibadan",
            }
        if eco == "public":
            return {
                "id": "public",
                "tag": "UI IPE",
                "accent": "#F02B42",
                "badge_bg": "#F02B42",
                "badge_fg": "#FFFFFF",
                "cta_bg": "#070707",
                "cta_fg": "#FFFFFF",
                "link": "#D82237",
                "footer_sub": "Industrial & Production Engineering · University of Ibadan",
            }
        return {
            "id": "student",
            "tag": "STUDENT PORTAL",
            "accent": "#3EA898",
            "badge_bg": "#3EA898",
            "badge_fg": "#070707",
            "cta_bg": "#070707",
            "cta_fg": "#FFFFFF",
            "link": "#0F766E",
            "footer_sub": "Undergraduate Portal · University of Ibadan",
        }

    def _build_shell(
        self,
        *,
        ecosystem: str = "student",
        kicker: str = "NOTICE",
        headline: str = "iesaui® Dispatch",
        preheader: str = "",
        body_html: str,
        cta_label: str | None = None,
        cta_href: str | None = None,
        show_festive: bool = True,
    ) -> str:
        t = self._eco_theme(ecosystem)
        festive_stamp_html = ""
        if show_festive:
            try:
                from app.core.festive import get_cached_festive_override, resolve_festive_season
                ov = get_cached_festive_override()
                if ov.get("showInEmails", True):
                    season = resolve_festive_season(ov)
                    if season and season.get("emailTag"):
                        f_accent = escape(str(season.get("accent") or "#E0B434"))
                        f_tag = escape(str(season.get("emailTag")))
                        festive_stamp_html = (
                            f'<div style="margin-top:6px;">'
                            f'<span style="display:inline-block;padding:3px 7px;border:1px solid {f_accent};'
                            f'color:{f_accent};background:transparent;font-family:{_FONT_MONO};font-size:8.5px;'
                            f'font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">{f_tag}</span>'
                            f'</div>'
                        )
            except Exception:
                festive_stamp_html = ""
        cta_block = ""
        if cta_label and cta_href:
            cta_block = f"""
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;">
              <tr>
                <td style="background:{t['cta_bg']};border:2px solid #070707;border-bottom:4px solid {t['accent']};padding:0;">
                  <a href="{escape(str(cta_href))}" class="btn-cta" style="display:inline-block;padding:14px 24px;color:{t['cta_fg']} !important;font-family:{_FONT_MONO};font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;text-decoration:none !important;">
                    {escape(str(cta_label))} &rarr;
                  </a>
                </td>
              </tr>
            </table>
            """

        logo_url = escape(_public_asset_url("/assets/images/logo-mail-badge.png"))
        watermark_url = escape(_public_asset_url("/assets/images/logo-watermark.png"))
        meta_desc = escape(str(preheader or headline))
        return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <meta name="author" content="iesaui® — Dept. of Industrial &amp; Production Engineering, University of Ibadan">
  <meta name="application-name" content="iesaui®">
  <meta name="generator" content="iesaui® Portal Mailer">
  <meta name="description" content="{meta_desc}">
  <meta name="iesaui:ecosystem" content="{escape(str(ecosystem))}">
  <meta name="iesaui:template" content="{escape(str(kicker))}">
  <title>{escape(str(headline))} — iesaui®</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@400;700&display=swap');
    body {{ margin: 0; padding: 0; background-color: #F2F2F2; font-family: {_FONT_BODY}; color: #070707; -webkit-font-smoothing: antialiased; }}
    img {{ max-width: 100% !important; height: auto !important; display: block; }}
    a {{ color: {t['link']}; font-weight: 700; }}
    a.btn-cta {{ color: {t['cta_fg']} !important; text-decoration: none !important; }}
    a.btn-att {{ color: #070707 !important; text-decoration: none !important; }}
  </style>
</head>
<body style="margin:0;padding:28px 12px;background-color:#F2F2F2;font-family:{_FONT_BODY};color:#070707;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">{escape(str(preheader))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#FFFFFF;border:2px solid #070707;border-right:5px solid #070707;border-bottom:6px solid #070707;text-align:left;">
          <!-- 5-Segment Swiss Signal Bar -->
          <tr>
            <td style="padding:0;font-size:0;line-height:0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="20%" style="height:6px;background:#F02B42;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="20%" style="height:6px;background:#E0B434;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="20%" style="height:6px;background:#84CC3D;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="20%" style="height:6px;background:#3EA898;font-size:0;line-height:0;">&nbsp;</td>
                  <td width="20%" style="height:6px;background:#8E74D1;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Obsidian Masthead (1:1 match with PDF receipt & ticket masthead) -->
          <tr>
            <td style="background:#070707;padding:20px 26px;border-bottom:2px solid {t['accent']};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;width:54px;padding-right:12px;">
                    <img src="{logo_url}" width="44" height="44" alt="IESA" style="display:block;width:44px;height:44px;border:0;outline:none;text-decoration:none;">
                  </td>
                  <td style="vertical-align:middle;">
                    <div style="font-family:{_FONT_DISPLAY};font-size:24px;line-height:1.05;font-weight:800;letter-spacing:-0.04em;color:#FFFFFF;">iesaui<sup style="font-size:12px;color:{t['accent']};">&reg;</sup></div>
                    <div style="font-family:{_FONT_MONO};font-size:9px;line-height:1.3;letter-spacing:0.12em;text-transform:uppercase;color:#9CA3AF;margin-top:3px;">Industrial &amp; Production Engineering &middot; UI</div>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;padding:5px 10px;background:{t['badge_bg']};color:{t['badge_fg']};font-family:{_FONT_MONO};font-size:9.5px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;">{escape(t['tag'])}</span>
                    {festive_stamp_html}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Headline Band -->
          <tr>
            <td style="padding:26px 26px 20px;border-bottom:1.5px dashed #B4B4BA;background:#FAFAFA;">
              <div style="font-family:{_FONT_MONO};font-size:9.5px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#F02B42;margin-bottom:8px;">// {escape(str(kicker))}</div>
              <h1 style="margin:0;font-family:{_FONT_DISPLAY};font-size:30px;line-height:1.08;font-weight:800;letter-spacing:-0.03em;color:#070707;">{escape(str(headline))}</h1>
            </td>
          </tr>
          <!-- Body Sheet -->
          <tr>
            <td background="{watermark_url}" style="padding:26px;font-family:{_FONT_BODY};font-size:14.5px;line-height:1.65;color:#141417;background-color:#FFFFFF;background-image:url('{watermark_url}');background-repeat:no-repeat;background-position:center center;background-size:240px 240px;">
              {body_html}
              {cta_block}
            </td>
          </tr>
          <!-- Obsidian Architectural Footer -->
          <tr>
            <td style="background:#070707;padding:18px 26px;border-top:2px solid #070707;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-family:{_FONT_MONO};font-size:9.5px;line-height:1.65;letter-spacing:0.08em;color:#A1A1AA;text-transform:uppercase;">
                    IESAUI&reg; &middot; DEPT. OF INDUSTRIAL &amp; PRODUCTION ENGINEERING &middot; UNIVERSITY OF IBADAN<br>
                    <span style="color:#FFFFFF;">{escape(t['footer_sub'])}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    def render_custom_email(
        self,
        *,
        kicker: str,
        headline: str,
        body_html: str,
        ecosystem: str = "student",
        preheader: str = "",
        cta_label: str | None = None,
        cta_href: str | None = None,
    ) -> str:
        """Render any custom email HTML inside the unified Swiss-Brutalist shell."""
        return self._build_shell(
            ecosystem=ecosystem,
            kicker=kicker,
            headline=headline,
            preheader=preheader or headline,
            body_html=body_html,
            cta_label=cta_label,
            cta_href=cta_href,
        )

    def _render_template(self, template: EmailTemplate, context: Dict[str, Any]) -> tuple[str, str]:
        """Render bold Swiss-Brutalist email templates."""
        def _esc(value: Any) -> str:
            return escape(str(value)) if value is not None else ""

        def _shell(**kwargs) -> str:
            return self._build_shell(**kwargs)

        def _data_box(rows: list[tuple[str, str]], accent: str = "#070707") -> str:
            trs = "".join(
                f"""<tr>
                  <td style="padding:8px 0;font-family:{_FONT_MONO};font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#6B7280;width:38%;vertical-align:top;border-bottom:1px solid #E4E4E7;">{_esc(k)}</td>
                  <td style="padding:8px 0;font-family:{_FONT_BODY};font-size:13.5px;font-weight:700;color:#070707;text-align:right;vertical-align:top;border-bottom:1px solid #E4E4E7;">{v}</td>
                </tr>"""
                for k, v in rows
                if v
            )
            return f"""
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;background:#FAFAFA;border:2px solid #070707;border-left:5px solid {accent};padding:6px 18px;">
              {trs}
            </table>"""

        if template == EmailTemplate.PAYMENT_RECEIPT:
            amount = context.get("amount", 0)
            try:
                amount_text = f"₦{float(amount):,.2f}"
            except (TypeError, ValueError):
                amount_text = "₦0.00"

            eco = str(context.get("ecosystem") or ("alumni" if str(context.get("student_level", "")).lower() == "alumni" else "student")).lower()
            is_alumni_eco = eco == "alumni"
            recipient_name = _esc(context.get("student_name", "Member"))
            payment_title = _esc(context.get("payment_title", "Chapter Contribution" if is_alumni_eco else "IESA Payment"))
            session_name = _esc(context.get("session_name") or "")
            raw_session = str(context.get("session_name") or "").strip()
            sess_suffix = f" ({raw_session})" if raw_session else ""
            stamp_color = "#F02B42" if is_alumni_eco else "#84CC3D"
            stamp_fg = "#FFFFFF" if is_alumni_eco else "#070707"
            subject = f"{'Contribution Receipt' if is_alumni_eco else 'Payment Receipt'}: {context.get('payment_title', 'IESAUI')}{sess_suffix}"
            # 1:1 match with the PDF & Web Receipt flush #FAFAFA amount slab + stamped badge
            hero_box = f"""
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;background:#FAFAFA;border:2px solid #070707;border-left:6px solid {stamp_color};">
              <tr>
                <td style="padding:20px 22px;vertical-align:middle;">
                  <div style="font-family:{_FONT_MONO};font-size:9.5px;letter-spacing:0.14em;text-transform:uppercase;color:#6B7280;font-weight:700;margin-bottom:6px;">00 // {'TOTAL CONTRIBUTION' if is_alumni_eco else 'TOTAL AMOUNT SETTLED'}{f' &middot; {session_name}' if session_name else ''}</div>
                  <div style="font-family:{_FONT_DISPLAY};font-size:38px;line-height:1.05;font-weight:800;letter-spacing:-0.04em;color:#070707;">{amount_text}</div>
                </td>
                <td align="right" style="padding:20px 22px;vertical-align:top;white-space:nowrap;">
                  <span style="display:inline-block;padding:6px 10px;background:{stamp_color};color:{stamp_fg};border:1.5px solid #070707;font-family:{_FONT_MONO};font-size:9.5px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;">{'VERIFIED' if is_alumni_eco else 'PAID &middot; SUCCESSFUL'}</span>
                  <div style="font-family:{_FONT_MONO};font-size:9.5px;color:#6B7280;margin-top:8px;">Ref: {_esc(context.get('reference', '—'))}</div>
                </td>
              </tr>
            </table>"""
            rows = [
                ("Fund / Item" if is_alumni_eco else "Payment Item", payment_title),
                ("Academic Session", session_name),
                ("Reference", f"<span style='font-family:{_FONT_MONO};font-size:12px;'>{_esc(context.get('reference', '—'))}</span>"),
                ("Date & Time", _esc(context.get("date", "—"))),
                ("Payer", f"{recipient_name}"),
            ]
            body = f"""
            <p style="margin:0 0 18px;">Hello <strong>{recipient_name}</strong>, {'thank you for backing UI Industrial Engineering — your chapter contribution is verified.' if is_alumni_eco else 'your payment has been confirmed and logged cleanly on your student record.'}</p>
            {hero_box}
            {_data_box(rows, '#F02B42' if is_alumni_eco else '#54C1AF')}
            <p style="margin:0;font-size:13px;color:#4B5563;">Your official PDF receipt is attached to this dispatch. You can also download copies anytime inside your portal ledger.</p>
            """
            html = _shell(
                ecosystem=eco,
                kicker="OFFICIAL RECEIPT" if not is_alumni_eco else "DONATION CONFIRMED",
                headline=f"{payment_title}",
                preheader=f"Confirmed {amount_text} — ref {context.get('reference', '')}",
                body_html=body,
                cta_label="Open Contributions Ledger" if is_alumni_eco else "View Payment History",
                cta_href=_frontend_url("/alumni/dashboard#support" if is_alumni_eco else "/dashboard/payments"),
                show_festive=False,
            )

        elif template == EmailTemplate.WELCOME:
            dashboard_url = str(context.get("dashboard_url") or "")
            raw_level = str(context.get("student_level") or "").strip()
            grad_year = context.get("graduation_year")
            eco_raw = str(context.get("ecosystem") or "").strip().lower()
            is_alumni_eco = eco_raw == "alumni" or raw_level.lower() == "alumni" or "/alumni" in dashboard_url

            name = _esc(context.get("name", "Graduate" if is_alumni_eco else "Student"))
            department = _esc(context.get("department", "Industrial & Production Engineering"))

            if is_alumni_eco:
                target_url = dashboard_url or _frontend_url("/alumni/dashboard")
                set_text = f"Class of {_esc(grad_year)}" if grad_year else "Alumni Track"
                rows = [
                    ("Graduating Set", set_text),
                    ("Department", department),
                    ("Verification", "Pending Alumni Relations Review"),
                    ("Access", "Directory, Support Ledger, Career Profile"),
                ]
                if context.get("current_company") or context.get("current_role"):
                    rows.insert(1, ("Career", _esc(" · ".join(x for x in [context.get("current_role"), context.get("current_company")] if x))))
                subject = "Welcome to the UI IPE Alumni Network — iesaui®"
                body = f"""
                <p style="margin:0 0 16px;">Welcome back, <strong>{name}</strong>.</p>
                <p style="margin:0 0 18px;">Your <strong>UI Industrial &amp; Production Engineering Alumni</strong> profile has been created. Once UI IPE Alumni Relations confirms your graduating set, your public showcase listing, job/SIWES board publishing, plant-tour offers, and student mentoring desk will unlock automatically.</p>
                {_data_box(rows, '#F02B42')}
                <p style="margin:0;font-size:13px;color:#4B5563;">In the meantime, complete your career card, Cal.com booking link, and email privacy controls directly from your Alumni Portal.</p>
                """
                html = _shell(
                    ecosystem="alumni",
                    kicker="GRADUATE ONBOARDING",
                    headline="Welcome to the Alumni Network.",
                    preheader="Your UI IPE Alumni portal account is registered.",
                    body_html=body,
                    cta_label="Open Alumni Portal",
                    cta_href=target_url,
                )
            else:
                target_url = dashboard_url or _frontend_url("/dashboard")
                matric_number = _esc(context.get("matric_number", ""))
                rows = [
                    ("Academic Level", _esc(raw_level or "100L")),
                    ("Matric Number", matric_number or "Pending"),
                    ("Department", department),
                ]
                subject = "Welcome to iesaui® — Your Student Hub is Live"
                body = f"""
                <p style="margin:0 0 16px;">Hello <strong>{name}</strong>, welcome to the official digital hub of the Industrial Engineering Students&apos; Association, University of Ibadan.</p>
                <p style="margin:0 0 18px;">Your student workspace is active — access course materials, live timetables, events &amp; QR passes, dues receipts, study groups, and verified alumni mentorship.</p>
                {_data_box(rows, '#54C1AF')}
                """
                html = _shell(
                    ecosystem="student",
                    kicker="MEMBER ACTIVATED",
                    headline="Welcome to iesaui®.",
                    preheader="Your IESA student hub account is ready.",
                    body_html=body,
                    cta_label="Enter Student Hub",
                    cta_href=target_url,
                )

        elif template == EmailTemplate.ROLE_ASSIGNED:
            permissions = context.get("permissions", [])
            permission_list = "".join(
                f"<li style='margin:0 0 5px;'>{_esc(permission)}</li>" for permission in permissions
            ) or "<li>General administrative &amp; team operations access</li>"
            subject = f"Leadership Role Assigned: {context.get('position', 'Executive Role')} — iesaui®"
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Member'))}</strong>,</p>
            <p style="margin:0 0 18px;">You have been assigned the position of <strong>{_esc(context.get('position', 'Role'))}</strong> for the <strong>{_esc(context.get('session', 'current'))}</strong> academic session.</p>
            <div style="margin:20px 0;padding:16px 18px;background:#FAFAFA;border:2px solid #070707;border-left:5px solid #C8F35B;">
              <div style="font-family:'Courier New',Courier,monospace;font-size:10px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#070707;margin-bottom:8px;">ASSIGNED PERMISSIONS</div>
              <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.65;color:#1F2937;">{permission_list}</ul>
            </div>
            """
            html = _shell(
                ecosystem="admin",
                kicker="ROLE ASSIGNMENT",
                headline=f"{context.get('position', 'Executive Role')}",
                preheader="A leadership role has been assigned to your iesaui account.",
                body_html=body,
                cta_label="Open Operations Desk",
                cta_href=_frontend_url("/admin/dashboard"),
            )

        elif template == EmailTemplate.EMAIL_VERIFICATION:
            verification_url = str(context.get("verification_url", "#"))
            eco = str(context.get("ecosystem", "student")).lower()
            is_secondary = bool(context.get("is_secondary", False))
            subject = f"Confirm Your {'Secondary ' if is_secondary else ''}Email Address — iesaui®"
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Member'))}</strong>,</p>
            <p style="margin:0 0 18px;">Confirm your {'secondary notification email' if is_secondary else 'primary portal email address'} below so receipts, mentorship updates, and security alerts always reach you reliably.</p>
            {_data_box([("Verification", "24-Hour One-Time Security Link"), ("Scope", "Secondary Inbox" if is_secondary else "Primary Account Identity")], '#F02B42' if eco == 'alumni' else '#54C1AF')}
            <p style="margin:20px 0 6px;font-size:12px;color:#6B7280;">If the button below does not open, paste this URL into your browser:</p>
            <p style="margin:0;font-size:12px;word-break:break-all;font-family:monospace;"><a href="{_esc(verification_url)}">{_esc(verification_url)}</a></p>
            """
            html = _shell(
                ecosystem=eco,
                kicker="EMAIL CONFIRMATION",
                headline="Verify Your Email Address.",
                preheader="Confirm your email on iesaui.",
                body_html=body,
                cta_label="Confirm Email Address",
                cta_href=verification_url,
            )

        elif template == EmailTemplate.ONBOARDING_REMINDER:
            eco = str(context.get("ecosystem", "student")).lower()
            default_path = "/alumni/dashboard" if eco == "alumni" else "/dashboard"
            dashboard_url = str(context.get("dashboard_url") or _frontend_url(default_path))
            subject = "Action Required: Complete Your iesaui® Profile"
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Member'))}</strong>,</p>
            <p style="margin:0 0 18px;">{ 'Your UI IPE Alumni profile still needs a few career details (role, company, industry, and location) to help students and fellow graduates discover you.' if eco == 'alumni' else 'You still have a quick onboarding step remaining on the iesaui Student Hub to unlock full class updates, timetables, and receipts.' }</p>
            """
            html = _shell(
                ecosystem=eco,
                kicker="PROFILE SETUP",
                headline="Finish Setting Up Your Card.",
                preheader="Complete your iesaui profile in under a minute.",
                body_html=body,
                cta_label="Complete My Profile",
                cta_href=dashboard_url,
            )

        elif template == EmailTemplate.PASSWORD_RESET:
            reset_url = str(context.get("reset_url", "#"))
            subject = "Reset Your iesaui® Password"
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Member'))}</strong>,</p>
            <p style="margin:0 0 18px;">We received a request to reset the password for your iesaui® account. Use the action button below to set a new password.</p>
            <p style="margin:18px 0 6px;font-size:12px;color:#6B7280;">Direct reset link:</p>
            <p style="margin:0 0 14px;font-size:12px;word-break:break-all;font-family:monospace;"><a href="{_esc(reset_url)}">{_esc(reset_url)}</a></p>
            <p style="margin:0;font-size:12px;color:#6B7280;">If you did not request this change, ignore this message — your current password remains secure.</p>
            """
            html = _shell(
                ecosystem="public",
                kicker="SECURITY DESK",
                headline="Password Reset Request.",
                preheader="Reset your iesaui password safely.",
                body_html=body,
                cta_label="Reset Password",
                cta_href=reset_url,
            )

        elif template == EmailTemplate.ANNOUNCEMENT:
            priority = str(context.get("priority", "normal")).lower()
            kicker = "DISPATCH · NOTICE"
            if priority in ("urgent", "high"):
                kicker = "URGENT DISPATCH"
            elif priority in ("important", "warning"):
                kicker = "IMPORTANT DISPATCH"

            raw_content = str(context.get("content", ""))
            ann_title = str(context.get("title", "New Announcement"))
            target_label = _esc(context.get("target_label", "All Students"))

            if "<" in raw_content and ">" in raw_content:
                safe_html = re.sub(r'<(script|iframe|object|embed)[^>]*>.*?</\1>', '', raw_content, flags=re.IGNORECASE | re.DOTALL)
                safe_html = re.sub(r'on\w+\s*=\s*(["\']).*?\1', '', safe_html, flags=re.IGNORECASE)
                safe_html = re.sub(r'javascript:', '', safe_html, flags=re.IGNORECASE)
                safe_html = re.sub(
                    r'<p(\s*[^>]*)?>\s*(<br\s*/?>)?\s*</p>',
                    '<p style="margin:0 0 14px 0;line-height:1.68;">&nbsp;</p>',
                    safe_html,
                    flags=re.IGNORECASE,
                )

                def _email_p_repl(m):
                    attrs = m.group(1) or ""
                    if 'style=' in attrs:
                        return re.sub(r'style=(["\'])(.*?)\1', r'style=\1margin:0 0 14px 0;line-height:1.68;\2\1', f'<p{attrs}>')
                    return f'<p style="margin:0 0 14px 0;line-height:1.68;"{attrs}>'

                safe_html = re.sub(r'<p(\s+[^>]*)?>', _email_p_repl, safe_html, flags=re.IGNORECASE)
                safe_html = re.sub(r'<img(\s+[^>]*)?>', r'<img style="max-width:100% !important;height:auto !important;display:block;margin:16px 0;border:2px solid #070707;"\1>', safe_html, flags=re.IGNORECASE)
                content_html = safe_html
            else:
                paragraphs = raw_content.split("\n\n")
                url_pattern = re.compile(r'(https?://[^\s<>"]+|(?:www\.)[^\s<>"]+)')

                def _link_repl(match):
                    u = match.group(0)
                    href = u if u.startswith("http") else f"https://{u}"
                    return f'<a href="{_esc(href)}" target="_blank" rel="noopener noreferrer">{_esc(u)}</a>'

                styled_paras = []
                for p in paragraphs:
                    trimmed = p.strip()
                    if trimmed:
                        escaped = _esc(trimmed).replace(chr(10), "<br>")
                        styled_paras.append(f'<p style="margin:0 0 14px 0;line-height:1.68;">{url_pattern.sub(_link_repl, escaped)}</p>')
                content_html = "".join(styled_paras) or "<p>See details inside the portal.</p>"

            attachments = context.get("attachments") or []
            attachments_html = ""
            if attachments and isinstance(attachments, list):
                att_items = []
                for att in attachments:
                    att_name = _esc(att.get("name", "Attachment"))
                    att_url = _esc(att.get("url", "#"))
                    att_size = att.get("size")
                    size_label = ""
                    if isinstance(att_size, (int, float)) and att_size > 0:
                        size_label = f' <span style="font-weight:400;color:#6B7280;">({round(att_size / 1024)} KB)</span>'
                    att_items.append(
                        f'<a href="{att_url}" class="btn-att" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px 8px 4px 0;padding:8px 12px;background:#FAFAFA;border:2px solid #070707;text-decoration:none;color:#070707 !important;font-size:12px;font-weight:700;">📎 {att_name}{size_label}</a>'
                    )
                if att_items:
                    attachments_html = f'<div style="margin-top:20px;padding-top:14px;border-top:2px solid #070707;"><div style="font-family:\'Courier New\',Courier,monospace;font-size:10px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#6B7280;margin-bottom:8px;">ATTACHMENTS</div>{"".join(att_items)}</div>'

            dashboard_url = str(context.get("dashboard_url") or _frontend_url("/dashboard/announcements"))
            prefix = "[URGENT] " if priority in ("urgent", "high") else ("[IMPORTANT] " if priority in ("important", "warning") else "")
            subject = f"{prefix}{ann_title} — iesaui®"
            body = f"""
            <div style="margin-bottom:14px;font-family:'Courier New',Courier,monospace;font-size:10px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#6B7280;">AUDIENCE: {target_label}</div>
            {content_html}
            {attachments_html}
            """
            html = _shell(
                ecosystem=str(context.get("ecosystem", "student")),
                kicker=kicker,
                headline=ann_title,
                preheader=ann_title,
                body_html=body,
                cta_label="Open Full Notice",
                cta_href=dashboard_url,
            )

        elif template == EmailTemplate.MENTORSHIP_UPDATE:
            eco = str(context.get("ecosystem", "student")).lower()
            subject = str(context.get("subject") or "Career Chat Update — iesaui®")
            headline = str(context.get("headline") or "Career Guidance Update")
            summary_rows = [
                ("Topic", _esc(context.get("topic", "Career Advice"))),
                ("From / With", _esc(context.get("peer_name", "UI IPE Member"))),
                ("Status", _esc(context.get("status_label", "Updated"))),
                ("Meeting Link", f"<a href=\"{_esc(context.get('meeting_link'))}\">{_esc(context.get('meeting_link'))}</a>" if context.get("meeting_link") else ""),
            ]
            note_html = f'<p style="margin:0 0 14px;">{_esc(context.get("note"))}</p>' if context.get("note") else ""
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('recipient_name', 'Member'))}</strong>,</p>
            {note_html}
            {_data_box(summary_rows, '#F02B42' if eco == 'alumni' else '#54C1AF')}
            """
            html = _shell(
                ecosystem=eco,
                kicker=str(context.get("kicker") or "ALUMNI <-> STUDENT BRIDGE"),
                headline=headline,
                preheader=headline,
                body_html=body,
                cta_label=str(context.get("cta_label") or ("Open Mentorship Studio" if eco == "alumni" else "Open Alumni Bridge")),
                cta_href=str(context.get("cta_href") or _frontend_url("/alumni/mentorship" if eco == "alumni" else "/dashboard/alumni")),
            )

        elif template == EmailTemplate.OPPORTUNITY_ALERT:
            opp_title = str(context.get("title", "New Opportunity"))
            company = _esc(context.get("company", ""))
            opp_type = _esc(context.get("opportunity_type", "Opportunity"))
            location = _esc(context.get("location", ""))
            work_mode = _esc(context.get("work_mode", ""))
            deadline = _esc(context.get("deadline", ""))
            posted_by = _esc(context.get("posted_by", "Verified Alumni"))
            subject = f"[{context.get('opportunity_type', 'Opening')}] {opp_title} @ {context.get('company', '')} — iesaui®"
            rows = [
                ("Role", _esc(opp_title)),
                ("Organization", company),
                ("Track", f"{opp_type} · {work_mode}" if work_mode else opp_type),
                ("Location", location),
                ("Posted By", posted_by),
                ("Deadline", deadline),
            ]
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('student_name', 'Student'))}</strong>, a newly posted alumni opening matches your saved opportunity alert preferences:</p>
            {_data_box(rows, '#54C1AF')}
            <p style="margin:0;font-size:13px;color:#4B5563;">Express interest or submit a referral pitch directly inside the Alumni Bridge tab on your Student Hub.</p>
            """
            html = _shell(
                ecosystem="student",
                kicker="OPPORTUNITY ALERT MATCH",
                headline=opp_title,
                preheader=f"{opp_title} at {context.get('company', '')} matches your saved alerts.",
                body_html=body,
                cta_label="View Opening & Express Interest",
                cta_href=str(context.get("cta_href") or _frontend_url("/dashboard/alumni")),
            )

        elif template == EmailTemplate.BANK_TRANSFER_UPDATE:
            approved = bool(context.get("approved", False))
            eco = str(context.get("ecosystem", "student")).lower()
            amt = context.get("amount", 0)
            try:
                amt_text = f"₦{float(amt):,.2f}"
            except (TypeError, ValueError):
                amt_text = "₦0.00"
            payment_title = _esc(context.get("payment_title", "Payment"))
            session_name = _esc(context.get("session_name") or "")
            subject = f"Bank Transfer {'Verified' if approved else 'Update'} — {context.get('payment_title', 'IESAUI')}"
            rows = [
                ("Item", payment_title),
                ("Academic Session", session_name),
                ("Amount", amt_text),
                ("Reference", f"<span style='font-family:monospace;'>{_esc(context.get('reference', 'N/A'))}</span>"),
                ("Review", "Approved & Credited" if approved else "Not Approved"),
            ]
            if context.get("note"):
                rows.append(("Reviewer Note", _esc(context.get("note"))))
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Member'))}</strong>,</p>
            <p style="margin:0 0 18px;">{'Your submitted bank transfer has been reviewed and approved.' if approved else 'Your bank transfer claim could not be verified. Please review the reviewer note below and resubmit if necessary.'}</p>
            {_data_box(rows, '#54C1AF' if approved else '#F02B42')}
            """
            html = _shell(
                ecosystem=eco,
                kicker="TRANSFER CONFIRMED" if approved else "TRANSFER REVIEWED",
                headline="Bank Transfer Approved." if approved else "Action Needed on Transfer.",
                preheader=subject,
                body_html=body,
                cta_label="Open Support Ledger" if eco == "alumni" else "Open Payments",
                cta_href=_frontend_url("/alumni/dashboard#support" if eco == "alumni" else "/dashboard/payments"),
            )

        elif template == EmailTemplate.PAYMENT_REMINDER:
            subject = str(context.get("subject") or f"Payment Reminder — {context.get('payment_title', 'IESAUI')}")
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Student'))}</strong>,</p>
            <p style="margin:0 0 18px;">{_esc(context.get('message', 'A class or chapter payment awaits your attention.'))}</p>
            """
            html = _shell(
                ecosystem="student",
                kicker="CLASS TREASURY REMINDER",
                headline=str(context.get("payment_title") or "Payment Reminder"),
                preheader=subject,
                body_html=body,
                cta_label="Open Student Payments",
                cta_href=str(context.get("cta_href") or _frontend_url("/dashboard/payments")),
            )

        elif template == EmailTemplate.STUDY_GROUP_INVITE:
            group_name = str(context.get("group_name") or "Study Group")
            join_instruction = str(context.get("join_instruction") or "join")
            invite_url = str(context.get("invite_url") or _frontend_url("/dashboard/growth/study-groups"))
            subject = f"Study Group Invite: {group_name} — iesaui®"
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Student'))}</strong>,</p>
            <p style="margin:0 0 18px;">You have been invited to {_esc(join_instruction)} the study group <strong>{_esc(group_name)}</strong> on the iesaui® Student Hub.</p>
            """
            html = _shell(
                ecosystem="student",
                kicker="PEER STUDY INVITE",
                headline=group_name,
                preheader=subject,
                body_html=body,
                cta_label="Accept & Open Study Group",
                cta_href=invite_url,
            )

        elif template == EmailTemplate.EVENT_REGISTRATION:
            event_title = str(context.get("event_title") or "IESA Event")
            subject = f"Registration Confirmed: {event_title} — iesaui®"
            rows = [
                ("Event", _esc(event_title)),
                ("Date", _esc(context.get("event_date", ""))),
                ("Venue", _esc(context.get("event_location", ""))),
                ("Reference", f"<span style='font-family:monospace;'>{_esc(context.get('reference', ''))}</span>"),
            ]
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Member'))}</strong>,</p>
            <p style="margin:0 0 18px;">Your spot for <strong>{_esc(event_title)}</strong> is confirmed. Keep your event pass handy for check-in at the door.</p>
            {_data_box(rows, '#3EA898')}
            """
            html = _shell(
                ecosystem=str(context.get("ecosystem", "student")),
                kicker="EVENT CONFIRMED",
                headline=event_title,
                preheader=subject,
                body_html=body,
                cta_label="View Events & Pass",
                cta_href=str(context.get("cta_href") or _frontend_url("/dashboard/events")),
            )

        elif template == EmailTemplate.ALUMNI_VERIFICATION:
            verified = bool(context.get("verified", True))
            subject = f"Alumni Profile {'Verified' if verified else 'Update'} — iesaui®"
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Graduate'))}</strong>,</p>
            <p style="margin:0 0 18px;">{'Your UI IPE Alumni profile has been verified. You now have full access to the graduate directory, mentorship studio, and opportunity board.' if verified else 'Your UI IPE Alumni verification request needs attention. Please review your profile details and resubmit.'}</p>
            {_data_box([("Status", "Verified Graduate" if verified else "Needs Update"), ("Note", _esc(context.get("note", "")))], '#84CC3D' if verified else '#F02B42')}
            """
            html = _shell(
                ecosystem="alumni",
                kicker="ALUMNI VERIFICATION",
                headline="You're Verified." if verified else "Profile Needs Review.",
                preheader=subject,
                body_html=body,
                cta_label="Open Alumni Portal",
                cta_href=_frontend_url("/alumni/dashboard"),
            )

        elif template == EmailTemplate.TICKET_DISPATCH:
            event_title = str(context.get("event_title") or "Event Pass")
            subject = str(context.get("subject") or f"Your Pass: {event_title} — iesaui®")
            body = f"""
            <p style="margin:0 0 16px;">Hello <strong>{_esc(context.get('name', 'Student'))}</strong>,</p>
            <p style="margin:0 0 18px;">Your digital QR pass for <strong>{_esc(event_title)}</strong> is attached to this email as an image. Keep it ready at the entrance check-in desk.</p>
            """
            html = _shell(
                ecosystem="student",
                kicker="DIGITAL EVENT PASS",
                headline=event_title,
                preheader=subject,
                body_html=body,
                cta_label="Open My Ticket Wallet",
                cta_href=_frontend_url("/dashboard/ticket"),
                show_festive=False,
            )

        else:
            subject = "Notice — iesaui®"
            html = _shell(
                ecosystem=str(context.get("ecosystem", "public")),
                kicker="DISPATCH",
                headline="Platform Notification",
                preheader="You have a new notification from iesaui.",
                body_html="<p style='margin:0;'>You have a new update inside your iesaui® portal.</p>",
            )

        return subject, html


# Global email service instance
_email_service: Optional[EmailService] = None


def get_email_service() -> EmailService:
    """Get or create the global email service instance"""
    global _email_service
    if _email_service is None:
        _email_service = EmailService()
    return _email_service


# Convenience functions for common emails

async def send_payment_receipt(
    to: str,
    student_name: str,
    payment_title: str,
    amount: float,
    reference: str,
    date: str,
    student_email: str = None,
    student_level: str = "N/A",
    transaction_id: str = None,
    student_matric: str = None,
    channel: str = "Online Payment",
    session_name: str | None = None,
):
    """Send a payment receipt email with Swiss-Brutalist PDF attachment"""
    from datetime import datetime
    from ..utils.receipt_generator import ReceiptGenerator
    
    service = get_email_service()
    
    # Generate PDF receipt
    pdf_buffer = None
    try:
        generator = ReceiptGenerator()
        pdf_buffer = generator.generate_receipt(
            transaction_id=transaction_id or reference,
            reference=reference,
            student_name=student_name,
            student_email=student_email or to,
            student_level=student_level,
            payment_title=payment_title,
            amount=amount,
            paid_at=datetime.now(),
            channel=channel,
            payment_type=payment_title,
            student_matric=student_matric,
            session_name=session_name,
        )
    except Exception as e:
        logger.error(f"Failed to generate PDF receipt: {e}")
        # Continue without PDF if generation fails
    
    # Prepare email context
    context = {
        "student_name": student_name,
        "payment_title": payment_title,
        "amount": amount,
        "reference": reference,
        "date": date,
        "session_name": session_name,
    }
    
    # Render template
    eco = context.get("ecosystem") or ("alumni" if str(student_level).lower() == "alumni" else "student")
    context["ecosystem"] = eco
    subject, html = service._render_template(EmailTemplate.PAYMENT_RECEIPT, context)
    
    # Prepare attachments
    attachments = None
    if pdf_buffer:
        pdf_buffer.seek(0)
        attachments = [{
            "content": pdf_buffer.read(),
            "filename": f"IESA_Receipt_{reference}.pdf",
            "type": "application/pdf",
            "subtype": "pdf"
        }]
    
    # Send email with attachment and metadata headers
    return await service.send_email(
        to,
        subject,
        html,
        attachments=attachments,
        template_key=EmailTemplate.PAYMENT_RECEIPT.value,
        metadata={
            "X-IESAUI-Reference": str(reference),
            "X-IESAUI-Ecosystem": str(eco),
            "X-IESAUI-Session": str(session_name or ""),
        },
    )


async def send_welcome_email(
    to: str,
    name: str,
    dashboard_url: str,
    student_level: str | None = None,
    matric_number: str | None = None,
    department: str | None = None,
    ecosystem: str | None = None,
    graduation_year: int | None = None,
    current_role: str | None = None,
    current_company: str | None = None,
):
    """Send a welcome email tailored to the Student or Alumni ecosystem."""
    service = get_email_service()
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.WELCOME,
        context={
            "name": name,
            "dashboard_url": dashboard_url,
            "student_level": student_level,
            "matric_number": matric_number,
            "department": department,
            "ecosystem": ecosystem,
            "graduation_year": graduation_year,
            "current_role": current_role,
            "current_company": current_company,
        }
    )


async def send_verification_email(
    to: str,
    name: str,
    verification_url: str,
    ecosystem: str = "student",
    is_secondary: bool = False,
):
    """Send email verification link to new or returning users."""
    service = get_email_service()
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.EMAIL_VERIFICATION,
        context={
            "name": name,
            "verification_url": verification_url,
            "ecosystem": ecosystem,
            "is_secondary": is_secondary,
        }
    )


async def send_mentorship_update_email(
    to: str,
    recipient_name: str,
    peer_name: str,
    topic: str,
    status_label: str,
    headline: str,
    subject: str,
    ecosystem: str = "student",
    note: str | None = None,
    meeting_link: str | None = None,
    cta_href: str | None = None,
):
    """Send styled mentorship request/acceptance/meeting-link email."""
    service = get_email_service()
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.MENTORSHIP_UPDATE,
        context={
            "recipient_name": recipient_name,
            "peer_name": peer_name,
            "topic": topic,
            "status_label": status_label,
            "headline": headline,
            "subject": subject,
            "ecosystem": ecosystem,
            "note": note,
            "meeting_link": meeting_link,
            "cta_href": cta_href,
        },
    )


async def send_opportunity_alert_email(
    to: str,
    student_name: str,
    title: str,
    company: str,
    opportunity_type: str,
    location: str,
    work_mode: str = "",
    posted_by: str = "Verified Alumni",
    deadline: str = "",
):
    """Send opportunity match alert email to subscribed students."""
    service = get_email_service()
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.OPPORTUNITY_ALERT,
        context={
            "student_name": student_name,
            "title": title,
            "company": company,
            "opportunity_type": opportunity_type,
            "location": location,
            "work_mode": work_mode,
            "posted_by": posted_by,
            "deadline": deadline,
        },
    )


async def send_announcement_email(
    to: str,
    student_name: str,
    title: str,
    content: str,
    priority: str,
    target_label: str,
    dashboard_url: str | None = None,
    attachments: list[dict] | None = None,
):
    """Send an announcement notification email to a student."""
    service = get_email_service()
    resolved_dashboard_url = dashboard_url or _frontend_url("/dashboard/announcements")
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.ANNOUNCEMENT,
        context={
            "student_name": student_name,
            "title": title,
            "content": content,
            "priority": priority,
            "target_label": target_label,
            "dashboard_url": resolved_dashboard_url,
            "attachments": attachments or [],
        }
    )


async def send_birthday_email(
    to: str,
    name: str,
    role_appreciation: str | None = None,
    due_reminder: str | None = None,
    dashboard_url: str | None = None,
    ecosystem: str = "student",
):
    """Send a bold ecosystem-styled birthday celebrant email."""
    service = get_email_service()
    resolved_dashboard_url = dashboard_url or _frontend_url("/alumni/dashboard" if ecosystem == "alumni" else "/dashboard")

    extra_blocks = ""
    if role_appreciation:
        extra_blocks += f"""
        <div style="margin:16px 0;padding:14px 18px;background:#FAFAFA;border:2px solid #070707;border-left:5px solid #54C1AF;font-size:14px;">
          <strong>With Appreciation:</strong> {escape(role_appreciation)}
        </div>"""
    if due_reminder:
        extra_blocks += f"""
        <div style="margin:16px 0;padding:14px 18px;background:#FFFBEB;border:2px solid #070707;border-left:5px solid #F02B42;font-size:14px;">
          <strong>Quick Reminder:</strong> {escape(due_reminder)}
        </div>"""

    body_html = f"""
    <div style="margin:0 0 22px;padding:22px 24px;background:#070707;color:#FFFFFF;border:2px solid #070707;border-left:6px solid #E0B434;">
      <div style="font-family:'Courier New',Courier,monospace;font-size:10px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:#E0B434;margin-bottom:6px;">ON THIS DAY</div>
      <div style="font-size:28px;font-weight:900;letter-spacing:-0.03em;color:#FFFFFF;line-height:1.12;">Happy Birthday, {escape(name)}.</div>
    </div>
    <p style="margin:0 0 16px;">The entire Industrial &amp; Production Engineering community at the University of Ibadan celebrates you today &mdash; wishing you great health, steady wins, and a memorable year ahead.</p>
    {extra_blocks}
    """
    subject = f"Happy Birthday, {name}! — iesaui®"
    html = service.render_custom_email(
        ecosystem=ecosystem,
        kicker="CELEBRATING TODAY",
        headline=f"Happy Birthday, {name}.",
        preheader=f"Warm birthday wishes from iesaui®.",
        body_html=body_html,
        cta_label="Open Your Portal",
        cta_href=resolved_dashboard_url,
    )

    return await service.send_email(to=to, subject=subject, html_content=html)


async def send_role_assignment_email(
    to: str,
    name: str,
    position: str,
    session: str,
    permissions: List[str]
):
    """Send role assignment notification"""
    service = get_email_service()
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.ROLE_ASSIGNED,
        context={
            "name": name,
            "position": position,
            "session": session,
            "permissions": permissions
        }
    )


async def send_password_reset_email(to: str, name: str, reset_url: str):
    """Send password reset link email"""
    service = get_email_service()
    return await service.send_template_email(
        to=to,
        template=EmailTemplate.PASSWORD_RESET,
        context={
            "name": name,
            "reset_url": reset_url
        }
    )


async def send_onboarding_reminder_email(
    to: str,
    name: str,
    dashboard_url: str | None = None,
    ecosystem: str = "student",
):
    """Send reminder email to users who have not completed onboarding."""
    service = get_email_service()
    resolved_dashboard_url = dashboard_url or _frontend_url("/alumni/dashboard" if ecosystem == "alumni" else "/dashboard")

    return await service.send_template_email(
        to=to,
        template=EmailTemplate.ONBOARDING_REMINDER,
        context={
            "name": name,
            "dashboard_url": resolved_dashboard_url,
            "ecosystem": ecosystem,
        }
    )


async def check_email_health() -> dict:
    """
    Diagnose the email service:
    - Provider detection
    - SMTP connectivity test (if SMTP)
    - Returns structured status report
    """
    service = get_email_service()
    report = {
        "provider": service.provider.value,
        "healthy": service._healthy,
        "from_email": service.from_email,
        "from_name": service.from_name,
        "smtp_fallback_enabled": service.smtp_fallback_enabled,
        "status": "ok" if service._healthy else "degraded",
    }

    try:
        report["quota"] = await service.get_daily_limit_report()
    except Exception as e:
        report["quota"] = {
            "enabled": service.daily_limits_enabled,
            "error": f"quota-report-failed: {str(e)}",
        }

    if service.provider == EmailProvider.SMTP:
        import smtplib
        import asyncio

        smtp_host = service.smtp_host
        smtp_port = service.smtp_port
        smtp_use_tls = service.smtp_use_tls
        smtp_user = service.smtp_user
        smtp_password = service.smtp_password

        # Skip live SMTP test if credentials aren't configured
        if not smtp_host or not smtp_user or not smtp_password:
            report["smtp_connection"] = "not_configured"
            report["healthy"] = False
            report["error"] = "SMTP credentials not configured (SMTP_HOST / SMTP_USER / SMTP_PASSWORD)"
            report["status"] = "degraded"
            return report

        def _test_connection():
            with smtplib.SMTP(smtp_host, smtp_port, timeout=5) as server:
                if smtp_use_tls:
                    server.starttls()
                server.login(smtp_user, smtp_password)
                return True

        try:
            loop = asyncio.get_running_loop()
            await asyncio.wait_for(
                loop.run_in_executor(None, _test_connection),
                timeout=8.0
            )
            report["smtp_connection"] = "ok"
            report["smtp_host"] = smtp_host
            report["smtp_port"] = smtp_port
            report["smtp_user"] = smtp_user
        except asyncio.TimeoutError:
            report["smtp_connection"] = "timeout"
            report["healthy"] = False
            report["error"] = "SMTP connection timed out (>8s) — check SMTP_HOST and network"
        except smtplib.SMTPAuthenticationError:
            report["smtp_connection"] = "auth_failed"
            report["healthy"] = False
            report["error"] = "SMTP authentication failed — check SMTP_USER and SMTP_PASSWORD"
        except Exception as e:
            report["smtp_connection"] = "unreachable"
            report["healthy"] = False
            report["error"] = f"SMTP connection error: {str(e)}"
    elif service.provider == EmailProvider.CONSOLE:
        report["warning"] = "Using console provider — emails are printed, not sent"
        report["status"] = "degraded"

    if not report.get("healthy", False) and report.get("status") == "ok":
        report["status"] = "degraded"

    return report
