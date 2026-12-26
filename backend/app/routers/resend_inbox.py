"""
Resend Inbound Mail & Webhook Events Router

Handles ALL Resend webhook events via a single signed endpoint:
  - POST /api/v1/webhooks/resend/inbound  (Svix HMAC-SHA256 verified)
  - POST /api/v1/webhooks/resend          (alias)

Features:
  - Svix signature verification with 5-minute replay protection & secret rotation
  - Idempotent deduplication via unique indexes (svixId, emailId)
  - Full inbound body, headers & attachment metadata fetch via Resend REST API
    (GET https://api.resend.com/emails/receiving/{email_id})
  - Safe fallback storage if the Resend API fetch temporarily fails (plus /refetch)
  - Loop / auto-reply / bounce detection (never spams admin bell)
  - Thread grouping via In-Reply-To / References / normalized subject + sender
  - Defense-in-depth HTML sanitization (server-side strip + client DOMPurify)
  - Secure authenticated attachment download proxy (never exposes RESEND_API_KEY)
  - Outbound event logging (delivered, bounced, complained, opened, clicked, failed)
  - Automatic suppression list upserts for hard bounces & spam complaints
  - Admin Inbox API (/api/v1/admin/inbox) with per-inbox filters, search, notes,
    threaded replies (with In-Reply-To & References), archive, delete, and audit logs.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from email.utils import parseaddr
from html import escape
from typing import Any, Optional

import httpx
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.core.audit import AuditLogger
from app.core.contact_validation import sanitize_contact_text
from app.core.email import get_email_service
from app.core.permissions import require_permission
from app.core.sanitization import validate_no_scripts
from app.db import get_database

logger = logging.getLogger("iesa_backend")

INBOUND_COLL = "inbound_emails"
EVENTS_COLL = "email_events"
WEBHOOK_DEDUP_COLL = "resend_webhook_events"
SUPPRESSIONS_COLL = "email_suppressions"

RESEND_API_BASE = "https://api.resend.com"
SVIX_TOLERANCE_SECONDS = 300  # 5 minutes

# Default allowed sending addresses for Domain Inbox replies
DEFAULT_DOMAIN = "iesaui.org"
DEFAULT_INBOX_ADDRESSES = (
    "info@iesaui.org",
    "support@iesaui.org",
    "noreply@iesaui.org",
)

webhook_router = APIRouter(prefix="/api/v1/webhooks/resend", tags=["Resend Webhooks"])
admin_router = APIRouter(prefix="/api/v1/admin/inbox", tags=["Admin Domain Inbox"])


# ── Models ──────────────────────────────────────────────────

class InboxUpdatePayload(BaseModel):
    status: Optional[str] = Field(None, pattern="^(unread|read|replied|archived)$")
    adminNote: Optional[str] = Field(None, max_length=2000)


class InboxReplyPayload(BaseModel):
    replyMessage: str = Field(..., min_length=2, max_length=10000)
    subject: Optional[str] = Field(None, max_length=250)
    fromAddress: Optional[str] = Field(None, max_length=150)


# ── Helpers ─────────────────────────────────────────────────

def _parse_iso(ts: Any) -> datetime:
    if isinstance(ts, datetime):
        return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
    if isinstance(ts, str) and ts.strip():
        try:
            normalized = ts.strip().replace("Z", "+00:00")
            parsed = datetime.fromisoformat(normalized)
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except Exception:
            pass
    return datetime.now(timezone.utc)


def _normalize_subject(subject: str) -> str:
    s = (subject or "").strip()
    while True:
        new_s = re.sub(r"^\s*(re|fwd|fw)\s*(\[\d+\])?\s*:\s*", "", s, flags=re.IGNORECASE)
        if new_s == s:
            break
        s = new_s
    return re.sub(r"\s+", " ", s).strip().lower()


def _split_sender(raw: Any) -> tuple[str, str]:
    """Parse 'Ada Lovelace <ada@example.com>' -> ('Ada Lovelace', 'ada@example.com')."""
    text = str(raw or "").strip()
    name, addr = parseaddr(text)
    addr = (addr or "").strip().lower()
    if not addr and "@" in text:
        addr = text.lower()
    clean_name = (name or "").strip().strip('"')
    if not clean_name and addr:
        clean_name = addr.split("@", 1)[0]
    return clean_name, addr


def _normalize_address_list(value: Any) -> list[str]:
    if not value:
        return []
    items = value if isinstance(value, list) else [value]
    out: list[str] = []
    for item in items:
        _, addr = _split_sender(item)
        if addr and addr not in out:
            out.append(addr)
    return out


def _get_header(headers: Any, target: str) -> Optional[str]:
    """Case-insensitive header lookup for dict or list-of-dicts payloads."""
    if not headers:
        return None
    target_l = target.lower()
    if isinstance(headers, dict):
        for k, v in headers.items():
            if str(k).lower() == target_l and v is not None:
                return str(v).strip()
    elif isinstance(headers, list):
        for row in headers:
            if isinstance(row, dict) and str(row.get("name", "")).lower() == target_l:
                val = row.get("value")
                if val is not None:
                    return str(val).strip()
    return None


def _is_auto_reply(sender_email: str, subject: str, headers: Any) -> bool:
    auto_submitted = (_get_header(headers, "auto-submitted") or "").lower()
    if auto_submitted and auto_submitted != "no":
        return True
    precedence = (_get_header(headers, "precedence") or "").lower()
    if precedence in {"auto_reply", "bulk", "junk", "list"}:
        return True
    x_auto = (_get_header(headers, "x-autoreply") or _get_header(headers, "x-autorespond") or "").lower()
    if x_auto in {"yes", "true", "1"}:
        return True
    local = (sender_email or "").split("@", 1)[0].lower()
    if local in {"mailer-daemon", "postmaster", "auto-reply", "autoreply", "bounces"}:
        return True
    subj_l = (subject or "").lower()
    if any(tok in subj_l for tok in ("automatic reply:", "out of office", "undeliverable:", "mail delivery failed")):
        return True
    return False


def _basic_sanitize_html(raw_html: Optional[str]) -> Optional[str]:
    """Server-side defense-in-depth strip of active HTML before storage/rendering."""
    if not raw_html:
        return None
    cleaned = str(raw_html)
    # Strip script/style/iframe/object/embed/form/meta/link tags with bodies
    cleaned = re.sub(
        r"<\s*(script|style|iframe|object|embed|form|noscript|svg|math)[^>]*>.*?<\s*/\s*\1\s*>",
        "",
        cleaned,
        flags=re.IGNORECASE | re.DOTALL,
    )
    cleaned = re.sub(
        r"<\s*(script|iframe|object|embed|link|meta|base|input|button)[^>]*/?\s*>",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    # Strip inline on* event handlers and javascript:/data: href/src
    cleaned = re.sub(r"""\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"""(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text/html)[^"']*\2""", r'\1="#"', cleaned, flags=re.IGNORECASE)
    return cleaned.strip()


def _allowed_sender_addresses() -> list[str]:
    configured = os.getenv("RESEND_INBOX_ADDRESSES", "")
    out: list[str] = []
    for raw in [*(configured.split(",") if configured else []), *DEFAULT_INBOX_ADDRESSES]:
        addr = raw.strip().lower()
        if addr and "@" in addr and addr not in out:
            out.append(addr)
    env_from = (os.getenv("EMAIL_FROM") or os.getenv("RESEND_FROM_EMAIL") or "").strip().lower()
    if env_from and "@" in env_from and env_from not in out:
        out.insert(0, env_from)
    return out


def _verify_svix_signature(raw_body: bytes, headers: dict[str, str], secret: str) -> bool:
    """Verify Svix webhook signature (used by Resend)."""
    svix_id = headers.get("svix-id")
    svix_ts = headers.get("svix-timestamp")
    svix_sig = headers.get("svix-signature")
    if not svix_id or not svix_ts or not svix_sig:
        return False

    try:
        ts_int = int(svix_ts)
    except (TypeError, ValueError):
        return False
    if abs(int(time.time()) - ts_int) > SVIX_TOLERANCE_SECONDS:
        logger.warning("Resend webhook rejected: timestamp outside 5-minute tolerance")
        return False

    raw_secret = secret.strip()
    if raw_secret.startswith("whsec_"):
        raw_secret = raw_secret[len("whsec_"):]
    try:
        secret_bytes = base64.b64decode(raw_secret)
    except Exception:
        logger.error("RESEND_WEBHOOK_SECRET is not valid base64 after whsec_ prefix")
        return False

    signed_content = f"{svix_id}.{svix_ts}.".encode("utf-8") + raw_body
    digest = hmac.new(secret_bytes, signed_content, hashlib.sha256).digest()
    expected = base64.b64encode(digest).decode("ascii")

    for part in svix_sig.split(" "):
        part = part.strip()
        if not part:
            continue
        if "," in part:
            version, sig_val = part.split(",", 1)
            if version == "v1" and hmac.compare_digest(expected, sig_val):
                return True
    return False


async def _fetch_resend_receiving_email(email_id: str) -> tuple[Optional[dict[str, Any]], Optional[str]]:
    """Fetch full inbound email body, headers & attachment list from Resend REST API."""
    api_key = (os.getenv("RESEND_API_KEY") or "").strip()
    if not api_key:
        return None, "RESEND_API_KEY is not configured"

    url = f"{RESEND_API_BASE}/emails/receiving/{email_id}"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url, headers={"Authorization": f"Bearer {api_key}"})
        if resp.status_code == 200:
            data = resp.json()
            return (data if isinstance(data, dict) else None), None
        return None, f"Resend API returned HTTP {resp.status_code}"
    except Exception as exc:
        logger.warning("Failed to fetch receiving email %s from Resend: %s", email_id, exc)
        return None, str(exc)[:240]


async def _fetch_resend_attachment_meta(email_id: str, attachment_id: str) -> tuple[Optional[dict[str, Any]], Optional[str]]:
    api_key = (os.getenv("RESEND_API_KEY") or "").strip()
    if not api_key:
        return None, "RESEND_API_KEY is not configured"

    url = f"{RESEND_API_BASE}/emails/receiving/{email_id}/attachments/{attachment_id}"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url, headers={"Authorization": f"Bearer {api_key}"})
        if resp.status_code == 200:
            data = resp.json()
            return (data if isinstance(data, dict) else None), None
        return None, f"Resend API returned HTTP {resp.status_code}"
    except Exception as exc:
        return None, str(exc)[:240]


def _normalize_attachments(raw_atts: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_atts, list):
        return []
    out: list[dict[str, Any]] = []
    for att in raw_atts:
        if not isinstance(att, dict):
            continue
        att_id = str(att.get("id") or "").strip()
        if not att_id:
            continue
        out.append({
            "id": att_id,
            "filename": str(att.get("filename") or "attachment")[:180],
            "contentType": str(att.get("content_type") or att.get("contentType") or "application/octet-stream")[:120],
            "size": int(att.get("size") or 0) if str(att.get("size") or "").isdigit() else 0,
            "contentDisposition": str(att.get("content_disposition") or "attachment")[:40],
        })
    return out


async def _compute_thread_id(
    db,
    *,
    sender_email: str,
    subject: str,
    in_reply_to: Optional[str],
    references: Optional[str],
) -> str:
    """Group messages into threads via RFC 5322 headers first, then normalized subject+sender."""
    candidate_ids: list[str] = []
    if in_reply_to:
        candidate_ids.extend(re.findall(r"<[^>]+>|\S+", in_reply_to))
    if references:
        candidate_ids.extend(re.findall(r"<[^>]+>|\S+", references))
    candidate_ids = [cid.strip() for cid in candidate_ids if cid.strip()]

    if candidate_ids:
        existing = await db[INBOUND_COLL].find_one(
            {
                "$or": [
                    {"messageId": {"$in": candidate_ids}},
                    {"replies.messageId": {"$in": candidate_ids}},
                ]
            },
            {"threadId": 1},
        )
        if existing and existing.get("threadId"):
            return str(existing["threadId"])

    norm_subj = _normalize_subject(subject)
    seed = f"{sender_email.lower()}|{norm_subj}"
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:16]


def _serialize_inbound(doc: dict[str, Any], *, include_body: bool = True) -> dict[str, Any]:
    out: dict[str, Any] = {
        "_id": str(doc["_id"]),
        "emailId": doc.get("emailId"),
        "threadId": doc.get("threadId"),
        "messageId": doc.get("messageId"),
        "fromName": doc.get("fromName") or "",
        "fromEmail": doc.get("fromEmail") or "",
        "fromRaw": doc.get("fromRaw") or "",
        "to": doc.get("to") or [],
        "primaryInbox": doc.get("primaryInbox") or "",
        "cc": doc.get("cc") or [],
        "replyTo": doc.get("replyTo"),
        "subject": doc.get("subject") or "(No Subject)",
        "preview": doc.get("preview") or "",
        "status": doc.get("status") or "unread",
        "isAutoReply": bool(doc.get("isAutoReply")),
        "adminNote": doc.get("adminNote"),
        "attachments": doc.get("attachments") or [],
        "attachmentCount": len(doc.get("attachments") or []),
        "replyCount": len(doc.get("replies") or []),
        "fetchError": doc.get("fetchError"),
        "receivedAt": doc["receivedAt"].isoformat() if isinstance(doc.get("receivedAt"), datetime) else doc.get("receivedAt"),
        "createdAt": doc["createdAt"].isoformat() if isinstance(doc.get("createdAt"), datetime) else doc.get("createdAt"),
        "updatedAt": doc["updatedAt"].isoformat() if isinstance(doc.get("updatedAt"), datetime) else doc.get("updatedAt"),
        "repliedAt": doc["repliedAt"].isoformat() if isinstance(doc.get("repliedAt"), datetime) else doc.get("repliedAt"),
    }
    if include_body:
        out["text"] = doc.get("text") or ""
        out["html"] = doc.get("html") or ""
        out["inReplyTo"] = doc.get("inReplyTo")
        out["references"] = doc.get("references")
        replies_out = []
        for r in doc.get("replies") or []:
            r_copy = dict(r)
            if isinstance(r_copy.get("sentAt"), datetime):
                r_copy["sentAt"] = r_copy["sentAt"].isoformat()
            replies_out.append(r_copy)
        out["replies"] = replies_out
    return out


# ── Webhook Handlers ────────────────────────────────────────

async def _handle_email_received(db, data: dict[str, Any], now: datetime) -> dict[str, Any]:
    email_id = str(data.get("email_id") or data.get("id") or "").strip()
    if not email_id:
        return {"status": "ignored", "reason": "missing_email_id"}

    # Check existing for fast idempotency
    if await db[INBOUND_COLL].find_one({"emailId": email_id}, {"_id": 1}):
        return {"status": "duplicate", "emailId": email_id}

    # Fetch full content & headers from Resend Receiving API
    full_doc, fetch_error = await _fetch_resend_receiving_email(email_id)
    src = full_doc or data

    from_raw = str(src.get("from") or data.get("from") or "").strip()
    from_name, from_email = _split_sender(from_raw)
    to_list = _normalize_address_list(src.get("to") or data.get("to"))
    cc_list = _normalize_address_list(src.get("cc") or data.get("cc"))
    subject = str(src.get("subject") or data.get("subject") or "(No Subject)").strip()[:500]
    message_id = str(src.get("message_id") or data.get("message_id") or "").strip() or None

    raw_headers = src.get("headers") or {}
    in_reply_to = _get_header(raw_headers, "in-reply-to")
    references = _get_header(raw_headers, "references")
    reply_to_list = _normalize_address_list(src.get("reply_to") or _get_header(raw_headers, "reply-to"))
    reply_to = reply_to_list[0] if reply_to_list else None

    raw_text = src.get("text") or ""
    if not isinstance(raw_text, str):
        raw_text = str(raw_text)
    raw_html = src.get("html") if isinstance(src.get("html"), str) else None
    safe_html = _basic_sanitize_html(raw_html)

    # Preview snippet
    preview_src = raw_text.strip()
    if not preview_src and safe_html:
        preview_src = re.sub(r"<[^>]+>", " ", safe_html)
    preview = re.sub(r"\s+", " ", preview_src).strip()[:220]

    attachments = _normalize_attachments(src.get("attachments") or data.get("attachments"))
    is_auto = _is_auto_reply(from_email, subject, raw_headers)
    received_at = _parse_iso(src.get("created_at") or data.get("created_at"))
    primary_inbox = to_list[0] if to_list else f"noreply@{DEFAULT_DOMAIN}"

    thread_id = await _compute_thread_id(
        db,
        sender_email=from_email,
        subject=subject,
        in_reply_to=in_reply_to,
        references=references,
    )

    doc = {
        "emailId": email_id,
        "threadId": thread_id,
        "messageId": message_id,
        "inReplyTo": in_reply_to,
        "references": references,
        "fromRaw": from_raw,
        "fromName": from_name,
        "fromEmail": from_email,
        "to": to_list,
        "primaryInbox": primary_inbox,
        "cc": cc_list,
        "replyTo": reply_to,
        "subject": subject,
        "preview": preview,
        "text": raw_text,
        "html": safe_html,
        "attachments": attachments,
        "isAutoReply": is_auto,
        "status": "read" if is_auto else "unread",
        "adminNote": None,
        "replies": [],
        "fetchError": fetch_error,
        "receivedAt": received_at,
        "repliedAt": None,
        "createdAt": now,
        "updatedAt": now,
    }

    try:
        res = await db[INBOUND_COLL].insert_one(doc)
        inserted_id = str(res.inserted_id)
    except DuplicateKeyError:
        return {"status": "duplicate", "emailId": email_id}

    # Notify admins immediately unless it's an automated bounce/OOO
    if not is_auto:
        try:
            from app.core.error_handling import fire_and_forget
            from app.routers.notifications import notify_admins_with_permission

            short_inbox = primary_inbox.split("@", 1)[0]
            fire_and_forget(notify_admins_with_permission(
                permission="contact:manage",
                type="admin_contact",
                title=f"New Email → {short_inbox}@",
                message=f"{from_name or from_email}: {subject[:120]}",
                link="/admin/messages?tab=inbox",
                related_id=inserted_id,
            ))
        except Exception as exc:
            logger.warning("Failed to dispatch admin notification for inbound email %s: %s", email_id, exc)

    return {"status": "stored", "id": inserted_id, "emailId": email_id, "isAutoReply": is_auto}


async def _handle_other_event(db, event_type: str, svix_id: Optional[str], data: dict[str, Any], now: datetime) -> dict[str, Any]:
    email_id = str(data.get("email_id") or data.get("id") or "").strip() or None
    to_list = _normalize_address_list(data.get("to"))
    primary_recipient = to_list[0] if to_list else None
    subject = str(data.get("subject") or "")[:300] or None

    event_doc = {
        "svixId": svix_id,
        "type": event_type,
        "emailId": email_id,
        "recipient": primary_recipient,
        "recipients": to_list,
        "from": str(data.get("from") or "")[:200] or None,
        "subject": subject,
        "bounce": data.get("bounce"),
        "click": data.get("click"),
        "createdAt": now,
    }
    await db[EVENTS_COLL].insert_one(event_doc)

    # Automatic reputation protection for hard bounces & spam complaints
    if event_type in {"email.bounced", "email.complained"} and to_list:
        bounce_info = data.get("bounce") if isinstance(data.get("bounce"), dict) else {}
        bounce_type = str(bounce_info.get("type") or "").lower()
        is_hard_bounce = event_type == "email.bounced" and bounce_type in {"permanent", "hard", ""}
        is_complaint = event_type == "email.complained"

        if is_hard_bounce or is_complaint:
            reason = "complaint" if is_complaint else f"bounce:{bounce_type or 'permanent'}"
            for addr in to_list:
                await db[SUPPRESSIONS_COLL].update_one(
                    {"email": addr},
                    {
                        "$set": {
                            "email": addr,
                            "reason": reason,
                            "eventType": event_type,
                            "lastEventAt": now,
                            "emailId": email_id,
                            "details": bounce_info.get("message") or bounce_info.get("subType"),
                        },
                        "$setOnInsert": {"createdAt": now},
                    },
                    upsert=True,
                )

            if is_complaint:
                try:
                    from app.core.error_handling import fire_and_forget
                    from app.routers.notifications import notify_admins_with_permission

                    fire_and_forget(notify_admins_with_permission(
                        permission="contact:manage",
                        type="admin_report",
                        title="Email Spam Complaint",
                        message=f"{primary_recipient} marked '{subject or 'an email'}' as spam — added to suppression list.",
                        link="/admin/messages?tab=events",
                        related_id=email_id,
                    ))
                except Exception:
                    pass

    return {"status": "logged", "type": event_type, "emailId": email_id}


async def _process_resend_webhook(request: Request) -> dict[str, Any]:
    raw_body = await request.body()
    headers = {k.lower(): v for k, v in request.headers.items()}
    secret = (os.getenv("RESEND_WEBHOOK_SECRET") or "").strip()
    env = (os.getenv("ENVIRONMENT") or os.getenv("ENV") or "development").strip().lower()

    if secret:
        if not _verify_svix_signature(raw_body, headers, secret):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature")
    elif env == "production":
        logger.error("RESEND_WEBHOOK_SECRET is missing in production — rejecting webhook")
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Webhook secret not configured")
    else:
        logger.warning("RESEND_WEBHOOK_SECRET not set (non-production) — skipping signature verification")

    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid webhook payload")

    event_type = str(payload.get("type") or "").strip()
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    svix_id = headers.get("svix-id")
    now = datetime.now(timezone.utc)
    db = get_database()

    # Deduplicate webhook delivery by svix-id
    if svix_id:
        try:
            await db[WEBHOOK_DEDUP_COLL].insert_one({
                "svixId": svix_id,
                "type": event_type,
                "createdAt": now,
            })
        except DuplicateKeyError:
            return {"ok": True, "status": "duplicate_delivery", "type": event_type}

    if event_type == "email.received":
        result = await _handle_email_received(db, data, now)
        return {"ok": True, "type": event_type, **result}

    result = await _handle_other_event(db, event_type or "unknown", svix_id, data, now)
    return {"ok": True, **result}


@webhook_router.post("/inbound")
async def resend_inbound_webhook(request: Request):
    """Primary Resend webhook endpoint (handles email.received and all other Resend events)."""
    return await _process_resend_webhook(request)


@webhook_router.post("")
async def resend_webhook_alias(request: Request):
    """Alias endpoint for /api/v1/webhooks/resend."""
    return await _process_resend_webhook(request)


# ── Admin Domain Inbox Endpoints ────────────────────────────

@admin_router.get("")
async def list_inbound_emails(
    inbox: Optional[str] = Query(None, description="Filter by recipient address or prefix (e.g. info or info@iesaui.org)"),
    status_filter: Optional[str] = Query(None, alias="status", pattern="^(unread|read|replied|archived|auto)$"),
    search: Optional[str] = Query(None, max_length=120),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=100),
    user=Depends(require_permission("contact:view")),
):
    db = get_database()
    query: dict[str, Any] = {}

    if inbox and inbox.strip().lower() not in {"all", ""}:
        clean = inbox.strip().lower()
        if "@" in clean:
            query["to"] = clean
        else:
            query["to"] = {"$regex": f"^{re.escape(clean)}@", "$options": "i"}

    if status_filter == "auto":
        query["isAutoReply"] = True
    elif status_filter:
        query["status"] = status_filter
        if status_filter == "unread":
            query["isAutoReply"] = {"$ne": True}

    if search and search.strip():
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        query["$or"] = [
            {"subject": rx},
            {"fromEmail": rx},
            {"fromName": rx},
            {"preview": rx},
            {"to": rx},
        ]

    total = await db[INBOUND_COLL].count_documents(query)
    skip = (page - 1) * pageSize
    cursor = db[INBOUND_COLL].find(query).sort("receivedAt", -1).skip(skip).limit(pageSize)
    items = [_serialize_inbound(doc, include_body=False) async for doc in cursor]

    return {
        "emails": items,
        "total": total,
        "page": page,
        "pageSize": pageSize,
        "inboxes": _allowed_sender_addresses(),
    }


@admin_router.get("/stats")
async def get_inbox_stats(user=Depends(require_permission("contact:view"))):
    db = get_database()
    since_7d = datetime.now(timezone.utc) - timedelta(days=7)

    pipeline = [
        {
            "$group": {
                "_id": "$status",
                "count": {"$sum": 1},
            }
        }
    ]
    by_status = {row["_id"]: row["count"] async for row in db[INBOUND_COLL].aggregate(pipeline)}
    total = sum(by_status.values())
    unread = await db[INBOUND_COLL].count_documents({"status": "unread", "isAutoReply": {"$ne": True}})
    auto_count = await db[INBOUND_COLL].count_documents({"isAutoReply": True})

    inbox_pipeline = [
        {"$unwind": "$to"},
        {"$group": {"_id": "$to", "total": {"$sum": 1}, "unread": {"$sum": {"$cond": [{"$and": [{"$eq": ["$status", "unread"]}, {"$ne": ["$isAutoReply", True]}]}, 1, 0]}}}},
    ]
    per_inbox: dict[str, dict[str, int]] = {addr: {"total": 0, "unread": 0} for addr in _allowed_sender_addresses()}
    async for row in db[INBOUND_COLL].aggregate(inbox_pipeline):
        addr = str(row["_id"] or "").lower()
        if addr:
            per_inbox[addr] = {"total": row["total"], "unread": row["unread"]}

    events_pipeline = [
        {"$match": {"createdAt": {"$gte": since_7d}}},
        {"$group": {"_id": "$type", "count": {"$sum": 1}}},
    ]
    events_7d = {row["_id"]: row["count"] async for row in db[EVENTS_COLL].aggregate(events_pipeline)}
    suppressions_count = await db[SUPPRESSIONS_COLL].count_documents({})

    return {
        "total": total,
        "unread": unread,
        "read": by_status.get("read", 0),
        "replied": by_status.get("replied", 0),
        "archived": by_status.get("archived", 0),
        "autoReplies": auto_count,
        "perInbox": per_inbox,
        "inboxes": _allowed_sender_addresses(),
        "events7d": events_7d,
        "suppressionsCount": suppressions_count,
    }


@admin_router.get("/events")
async def list_email_events(
    event_type: Optional[str] = Query(None, alias="type"),
    page: int = Query(1, ge=1),
    pageSize: int = Query(25, ge=1, le=100),
    user=Depends(require_permission("contact:view")),
):
    db = get_database()
    query: dict[str, Any] = {}
    if event_type and event_type.strip().lower() not in {"all", ""}:
        query["type"] = event_type.strip()

    total = await db[EVENTS_COLL].count_documents(query)
    skip = (page - 1) * pageSize
    cursor = db[EVENTS_COLL].find(query).sort("createdAt", -1).skip(skip).limit(pageSize)
    items = []
    async for doc in cursor:
        items.append({
            "_id": str(doc["_id"]),
            "type": doc.get("type"),
            "emailId": doc.get("emailId"),
            "recipient": doc.get("recipient"),
            "subject": doc.get("subject"),
            "from": doc.get("from"),
            "bounce": doc.get("bounce"),
            "click": doc.get("click"),
            "createdAt": doc["createdAt"].isoformat() if isinstance(doc.get("createdAt"), datetime) else doc.get("createdAt"),
        })

    suppressions = []
    async for s in db[SUPPRESSIONS_COLL].find({}).sort("lastEventAt", -1).limit(50):
        suppressions.append({
            "email": s.get("email"),
            "reason": s.get("reason"),
            "eventType": s.get("eventType"),
            "details": s.get("details"),
            "lastEventAt": s["lastEventAt"].isoformat() if isinstance(s.get("lastEventAt"), datetime) else s.get("lastEventAt"),
        })

    return {
        "events": items,
        "total": total,
        "page": page,
        "pageSize": pageSize,
        "suppressions": suppressions,
    }


@admin_router.delete("/suppressions/{email}")
async def remove_suppression(
    email: str,
    user=Depends(require_permission("contact:manage")),
):
    db = get_database()
    clean = email.strip().lower()
    res = await db[SUPPRESSIONS_COLL].delete_one({"email": clean})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Suppression entry not found")
    return {"message": f"Removed {clean} from suppression list"}


@admin_router.get("/{doc_id}")
async def get_inbound_email(
    doc_id: str,
    markRead: bool = Query(True),
    user=Depends(require_permission("contact:view")),
):
    if not ObjectId.is_valid(doc_id):
        raise HTTPException(status_code=400, detail="Invalid email ID")
    db = get_database()
    oid = ObjectId(doc_id)
    doc = await db[INBOUND_COLL].find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Email not found")

    if markRead and doc.get("status") == "unread":
        now = datetime.now(timezone.utc)
        await db[INBOUND_COLL].update_one(
            {"_id": oid},
            {"$set": {"status": "read", "updatedAt": now}},
        )
        doc["status"] = "read"
        doc["updatedAt"] = now

    return _serialize_inbound(doc, include_body=True)


@admin_router.patch("/{doc_id}")
async def update_inbound_email(
    doc_id: str,
    payload: InboxUpdatePayload,
    user=Depends(require_permission("contact:manage")),
):
    if not ObjectId.is_valid(doc_id):
        raise HTTPException(status_code=400, detail="Invalid email ID")
    db = get_database()
    oid = ObjectId(doc_id)
    updates: dict[str, Any] = {"updatedAt": datetime.now(timezone.utc)}
    if payload.status is not None:
        updates["status"] = payload.status
    if payload.adminNote is not None:
        updates["adminNote"] = sanitize_contact_text(payload.adminNote, max_length=2000, preserve_newlines=True)

    updated = await db[INBOUND_COLL].find_one_and_update(
        {"_id": oid},
        {"$set": updates},
        return_document=True,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Email not found")
    return _serialize_inbound(updated, include_body=True)


@admin_router.post("/{doc_id}/refetch")
async def refetch_inbound_email(
    doc_id: str,
    user=Depends(require_permission("contact:manage")),
):
    if not ObjectId.is_valid(doc_id):
        raise HTTPException(status_code=400, detail="Invalid email ID")
    db = get_database()
    oid = ObjectId(doc_id)
    doc = await db[INBOUND_COLL].find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Email not found")

    email_id = doc.get("emailId")
    if not email_id:
        raise HTTPException(status_code=400, detail="Missing Resend emailId")

    full_doc, err = await _fetch_resend_receiving_email(email_id)
    if not full_doc:
        raise HTTPException(status_code=502, detail=f"Resend API refetch failed: {err}")

    raw_text = full_doc.get("text") or ""
    safe_html = _basic_sanitize_html(full_doc.get("html"))
    raw_headers = full_doc.get("headers") or {}
    preview_src = raw_text.strip() or (re.sub(r"<[^>]+>", " ", safe_html) if safe_html else "")
    preview = re.sub(r"\s+", " ", preview_src).strip()[:220]
    attachments = _normalize_attachments(full_doc.get("attachments"))

    updated = await db[INBOUND_COLL].find_one_and_update(
        {"_id": oid},
        {
            "$set": {
                "text": raw_text,
                "html": safe_html,
                "preview": preview,
                "attachments": attachments,
                "inReplyTo": _get_header(raw_headers, "in-reply-to") or doc.get("inReplyTo"),
                "references": _get_header(raw_headers, "references") or doc.get("references"),
                "fetchError": None,
                "updatedAt": datetime.now(timezone.utc),
            }
        },
        return_document=True,
    )
    return _serialize_inbound(updated, include_body=True)


@admin_router.get("/{doc_id}/attachments/{attachment_id}")
async def download_inbound_attachment(
    doc_id: str,
    attachment_id: str,
    user=Depends(require_permission("contact:view")),
):
    if not ObjectId.is_valid(doc_id):
        raise HTTPException(status_code=400, detail="Invalid email ID")
    db = get_database()
    doc = await db[INBOUND_COLL].find_one({"_id": ObjectId(doc_id)}, {"emailId": 1, "attachments": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="Email not found")

    email_id = doc.get("emailId")
    meta_local = next((a for a in (doc.get("attachments") or []) if a.get("id") == attachment_id), None)
    if not meta_local or not email_id:
        raise HTTPException(status_code=404, detail="Attachment not found")

    meta, err = await _fetch_resend_attachment_meta(email_id, attachment_id)
    if not meta:
        raise HTTPException(status_code=502, detail=f"Could not load attachment metadata: {err}")

    download_url = meta.get("download_url")
    if not download_url:
        raise HTTPException(status_code=404, detail="Attachment download URL unavailable")

    async def _stream():
        async with httpx.AsyncClient(timeout=30.0) as client:
            async with client.stream("GET", download_url) as r:
                r.raise_for_status()
                async for chunk in r.aiter_bytes():
                    yield chunk

    filename = re.sub(r'[^a-zA-Z0-9._ -]', '_', str(meta.get("filename") or meta_local.get("filename") or "attachment"))
    content_type = str(meta.get("content_type") or meta_local.get("contentType") or "application/octet-stream")
    return StreamingResponse(
        _stream(),
        media_type=content_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@admin_router.post("/{doc_id}/reply")
async def reply_inbound_email(
    doc_id: str,
    payload: InboxReplyPayload,
    request: Request,
    user=Depends(require_permission("contact:manage")),
):
    if not ObjectId.is_valid(doc_id):
        raise HTTPException(status_code=400, detail="Invalid email ID")
    db = get_database()
    oid = ObjectId(doc_id)
    doc = await db[INBOUND_COLL].find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Email not found")

    reply_body = sanitize_contact_text(payload.replyMessage, max_length=10000, preserve_newlines=True)
    if not reply_body or len(reply_body) < 2:
        raise HTTPException(status_code=422, detail="Reply message cannot be empty.")
    if not validate_no_scripts(reply_body):
        raise HTTPException(status_code=400, detail="Invalid input detected.")

    orig_subj = str(doc.get("subject") or "Your Email").strip()
    default_subj = orig_subj if orig_subj.lower().startswith("re:") else f"Re: {orig_subj}"
    reply_subject = sanitize_contact_text(payload.subject or default_subj, max_length=250, preserve_newlines=False)

    # Validate From address against allowed @iesaui.org addresses
    allowed_senders = _allowed_sender_addresses()
    preferred_from = (payload.fromAddress or doc.get("primaryInbox") or "").strip().lower()
    if preferred_from not in allowed_senders:
        preferred_from = "info@iesaui.org" if "info@iesaui.org" in allowed_senders else allowed_senders[0]

    # Don't send to noreply? Wait: users can still pick it, default replies back to chosen inbox
    recipient_email = doc.get("replyTo") or doc.get("fromEmail")
    if not recipient_email:
        raise HTTPException(status_code=400, detail="No valid recipient email address found on this message.")

    sender_name = escape(str(doc.get("fromName") or recipient_email))
    admin_name = (
        f"{user.get('firstName', '')} {user.get('lastName', '')}".strip()
        or user.get("email", "IESAUI Desk")
    )
    orig_excerpt_html = escape((doc.get("text") or doc.get("preview") or "")[:1500]).replace("\n", "<br>")
    reply_html_body = escape(reply_body).replace("\n", "<br>")

    email_service = get_email_service()
    body_html = f"""
    <p style="margin:0 0 16px;">Hello <strong>{sender_name}</strong>,</p>
    <div style="margin:0 0 20px;">{reply_html_body}</div>
    <p style="margin:20px 0 0;font-size:13px;color:#3f3f46;">
      Warm regards,<br />
      <strong>{escape(admin_name)}</strong><br />
      Industrial &amp; Production Engineering &middot; University of Ibadan
    </p>
    <div style="margin-top:24px;padding:14px 16px;background:#FAFAFA;border:2px solid #070707;border-left:4px solid #3EA898;font-size:12px;color:#52525B;">
      <div style="font-family:'JetBrains Mono','Courier New',monospace;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#070707;margin-bottom:6px;">PREVIOUS MESSAGE &middot; {escape(orig_subj)}</div>
      <div>{orig_excerpt_html}</div>
    </div>
    """
    html_content = email_service.render_custom_email(
        ecosystem="public",
        kicker="INBOX REPLY",
        headline=reply_subject,
        preheader=reply_body[:140],
        body_html=body_html,
    )
    text_content = (
        f"Hello {doc.get('fromName') or recipient_email},\n\n"
        f"{reply_body}\n\n"
        f"Warm regards,\n{admin_name}\n"
        f"Industrial & Production Engineering · University of Ibadan\n\n"
        f"--- Previous message: {orig_subj} ---\n"
        f"{(doc.get('text') or doc.get('preview') or '')[:1500]}"
    )

    # RFC 5322 threading headers so Gmail/Outlook/Apple Mail group replies in the same thread
    metadata_headers: dict[str, str] = {
        "X-IESAUI-Thread-ID": str(doc.get("threadId") or ""),
        "X-IESAUI-Inbox": preferred_from,
    }
    in_reply_to_id = doc.get("messageId")
    if in_reply_to_id:
        metadata_headers["In-Reply-To"] = in_reply_to_id
        refs_chain = [r for r in [doc.get("references"), in_reply_to_id] if r]
        metadata_headers["References"] = " ".join(refs_chain)[:400]

    sent, provider_msg_id = await email_service.send_email_detailed(
        to=recipient_email,
        subject=reply_subject,
        html_content=html_content,
        text_content=text_content,
        metadata=metadata_headers,
        template_key="admin_inbox_reply",
        from_email=preferred_from,
        from_name="iesaui®",
        reply_to=preferred_from if not preferred_from.startswith("noreply@") else "info@iesaui.org",
    )
    if not sent:
        raise HTTPException(
            status_code=502,
            detail="Failed to send reply via email provider. Check Resend/SMTP configuration.",
        )

    now = datetime.now(timezone.utc)
    reply_record = {
        "messageId": f"<{provider_msg_id}@resend.dev>" if provider_msg_id else None,
        "providerMessageId": provider_msg_id,
        "fromAddress": preferred_from,
        "toAddress": recipient_email,
        "subject": reply_subject,
        "body": reply_body,
        "sentBy": admin_name,
        "sentByEmail": user.get("email"),
        "sentAt": now,
    }
    updated = await db[INBOUND_COLL].find_one_and_update(
        {"_id": oid},
        {
            "$push": {"replies": reply_record},
            "$set": {"status": "replied", "repliedAt": now, "updatedAt": now},
        },
        return_document=True,
    )

    try:
        await AuditLogger.log(
            actor_id=str(user.get("_id")),
            actor_email=user.get("email", ""),
            action="inbound_email.replied",
            resource_type="inbound_email",
            resource_id=doc_id,
            details={"from": preferred_from, "to": recipient_email, "subject": reply_subject},
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )
    except Exception:
        pass

    return {"message": f"Reply sent to {recipient_email}", "email": _serialize_inbound(updated, include_body=True)}


@admin_router.delete("/{doc_id}")
async def delete_inbound_email(
    doc_id: str,
    request: Request,
    user=Depends(require_permission("contact:manage")),
):
    if not ObjectId.is_valid(doc_id):
        raise HTTPException(status_code=400, detail="Invalid email ID")
    db = get_database()
    oid = ObjectId(doc_id)
    doc = await db[INBOUND_COLL].find_one_and_delete({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Email not found")

    try:
        await AuditLogger.log(
            actor_id=str(user.get("_id")),
            actor_email=user.get("email", ""),
            action="inbound_email.deleted",
            resource_type="inbound_email",
            resource_id=doc_id,
            details={"subject": doc.get("subject"), "from": doc.get("fromEmail")},
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )
    except Exception:
        pass

    return {"message": "Email deleted"}
