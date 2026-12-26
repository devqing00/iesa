"""
Contact Messages Router

Public endpoint for submitting contact form messages (with anti-gibberish validation).
Admin endpoints for viewing, managing, and replying directly via email.
"""

from fastapi import APIRouter, HTTPException, Depends, status, Query, Request
from typing import Optional
from datetime import datetime, timezone
from html import escape
from bson import ObjectId
import logging

from app.models.contact_message import (
    ContactMessageCreate,
    ContactMessageUpdate,
    ContactMessageReply,
)
from app.db import get_database
from app.core.permissions import require_permission
from app.core.sanitization import sanitize_string, validate_no_scripts
from app.core.contact_validation import sanitize_contact_text, validate_contact_submission
from app.core.email import get_email_service
from app.core.rate_limiting import limiter
from app.core.audit import AuditLogger

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/contact", tags=["Contact Messages"])

COLLECTION = "contact_messages"


# ── Public endpoint ─────────────────────────────────────────

@router.post("", status_code=status.HTTP_201_CREATED)
@limiter.limit("3/minute")
async def submit_contact_message(request: Request, payload: ContactMessageCreate):
    """
    Submit a message via the public contact form.
    Rate-limited to 3 per minute per IP.
    Sanitizes and validates against spam/gibberish before saving.
    """
    name = sanitize_contact_text(payload.name, max_length=100, preserve_newlines=False)
    email = str(payload.email).strip().lower()
    subject = sanitize_contact_text(payload.subject, max_length=200, preserve_newlines=False)
    message = sanitize_contact_text(payload.message, max_length=5000, preserve_newlines=True)

    if not validate_no_scripts(name) or not validate_no_scripts(subject) or not validate_no_scripts(message):
        raise HTTPException(status_code=400, detail="Invalid input detected.")

    is_valid, _field, err_msg = validate_contact_submission(
        name=name,
        email=email,
        subject=subject,
        message=message,
        website=payload.website,
    )
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=err_msg or "Please provide a clear, readable message.",
        )

    db = get_database()
    now = datetime.now(timezone.utc)
    doc = {
        "name": name,
        "email": email,
        "subject": subject,
        "message": message,
        "status": "unread",
        "adminNote": None,
        "replyMessage": None,
        "repliedBy": None,
        "repliedAt": None,
        "createdAt": now,
        "updatedAt": now,
    }

    result = await db[COLLECTION].insert_one(doc)
    logger.info(f"Contact message submitted: {result.inserted_id}")

    try:
        from app.core.error_handling import fire_and_forget
        from app.routers.notifications import notify_admins_with_permission
        fire_and_forget(notify_admins_with_permission(
            permission="contact:manage",
            type="admin_contact",
            title="New Contact Message",
            message=f"{name}: {subject}",
            link="/admin/messages",
            related_id=str(result.inserted_id),
        ))
    except Exception:
        pass

    return {
        "message": "Your message has been sent. We'll get back to you soon!",
        "id": str(result.inserted_id),
    }


# ── Admin endpoints ─────────────────────────────────────────

def _serialize(doc: dict) -> dict:
    """Convert MongoDB doc to JSON-safe dict."""
    doc["_id"] = str(doc["_id"])
    return doc


@router.get("")
async def list_contact_messages(
    status_filter: Optional[str] = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=100),
    user=Depends(require_permission("contact:view")),
):
    """List all contact messages (admin only)."""
    db = get_database()
    query: dict = {}
    if status_filter and status_filter in ("unread", "read", "replied", "archived"):
        query["status"] = status_filter

    total = await db[COLLECTION].count_documents(query)
    cursor = (
        db[COLLECTION]
        .find(query)
        .sort("createdAt", -1)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
    )
    messages = [_serialize(doc) async for doc in cursor]
    unread_count = await db[COLLECTION].count_documents({"status": "unread"})

    return {
        "messages": messages,
        "total": total,
        "unreadCount": unread_count,
        "page": page,
        "pageSize": pageSize,
    }


@router.get("/stats")
async def contact_message_stats(
    user=Depends(require_permission("contact:view")),
):
    """Get message counts by status."""
    db = get_database()
    pipeline = [{"$group": {"_id": "$status", "count": {"$sum": 1}}}]
    counts = {}
    async for doc in db[COLLECTION].aggregate(pipeline):
        counts[doc["_id"]] = doc["count"]

    return {
        "total": sum(counts.values()),
        "unread": counts.get("unread", 0),
        "read": counts.get("read", 0),
        "replied": counts.get("replied", 0),
        "archived": counts.get("archived", 0),
    }


@router.get("/{message_id}")
async def get_contact_message(
    message_id: str,
    user=Depends(require_permission("contact:view")),
):
    """Get a single contact message and auto-mark as read if unread."""
    db = get_database()
    try:
        oid = ObjectId(message_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid message ID")

    doc = await db[COLLECTION].find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Message not found")

    if doc.get("status") == "unread":
        await db[COLLECTION].update_one(
            {"_id": oid},
            {"$set": {"status": "read", "updatedAt": datetime.now(timezone.utc)}},
        )
        doc["status"] = "read"

    return _serialize(doc)


@router.patch("/{message_id}")
async def update_contact_message(
    message_id: str,
    payload: ContactMessageUpdate,
    request: Request,
    user=Depends(require_permission("contact:manage")),
):
    """Update message status or add admin note."""
    db = get_database()
    try:
        oid = ObjectId(message_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid message ID")

    doc = await db[COLLECTION].find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Message not found")

    update: dict = {"updatedAt": datetime.now(timezone.utc)}

    if payload.status is not None:
        update["status"] = payload.status
        if payload.status == "replied":
            update["repliedAt"] = datetime.now(timezone.utc)

    if payload.adminNote is not None:
        note = sanitize_string(payload.adminNote, max_length=2000)
        if not validate_no_scripts(note):
            raise HTTPException(status_code=400, detail="Invalid input detected")
        update["adminNote"] = note

    await db[COLLECTION].update_one({"_id": oid}, {"$set": update})

    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.CONTACT_MESSAGE_UPDATED,
        resource_type="contact_message",
        resource_id=message_id,
        resource_label=doc.get("subject") or doc.get("email"),
        details={
            "senderEmail": doc.get("email"),
            "subject": doc.get("subject"),
            "hasNote": payload.adminNote is not None,
        },
        before={"status": doc.get("status")},
        after={"status": payload.status if payload.status is not None else doc.get("status")},
    )

    updated_doc = await db[COLLECTION].find_one({"_id": oid})
    return _serialize(updated_doc)


@router.post("/{message_id}/reply")
async def reply_contact_message(
    message_id: str,
    payload: ContactMessageReply,
    request: Request,
    user=Depends(require_permission("contact:manage")),
):
    """Send a real email reply to a contact message sender and record it."""
    db = get_database()
    try:
        oid = ObjectId(message_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid message ID")

    doc = await db[COLLECTION].find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Message not found")

    reply_body = sanitize_contact_text(
        payload.replyMessage, max_length=5000, preserve_newlines=True
    )
    default_subject = f"Re: {doc.get('subject', 'Your Inquiry')}"
    reply_subject = sanitize_contact_text(
        payload.subject or default_subject, max_length=200, preserve_newlines=False
    )

    if not reply_body or len(reply_body) < 3:
        raise HTTPException(status_code=422, detail="Reply message cannot be empty.")
    if not validate_no_scripts(reply_body) or not validate_no_scripts(reply_subject):
        raise HTTPException(status_code=400, detail="Invalid input detected.")

    sender_name = escape(str(doc.get("name", "there")))
    original_subject = escape(str(doc.get("subject", "")))
    original_message_html = escape(str(doc.get("message", ""))).replace("\n", "<br>")
    reply_html_body = escape(reply_body).replace("\n", "<br>")
    admin_name = (
        f"{user.get('firstName', '')} {user.get('lastName', '')}".strip()
        or user.get("email", "IESA Executive Desk")
    )
    safe_admin_name = escape(admin_name)

    email_service = get_email_service()
    body_html = f"""
    <p style="margin:0 0 16px;">Hello <strong>{sender_name}</strong>,</p>
    <div style="margin:0 0 20px;">{reply_html_body}</div>
    <p style="margin:20px 0 0;font-size:13px;color:#3f3f46;">
      Warm regards,<br />
      <strong>{safe_admin_name}</strong><br />
      Industrial &amp; Production Engineering &middot; University of Ibadan
    </p>
    <div style="margin-top:24px;padding:14px 16px;background:#FAFAFA;border:2px solid #070707;border-left:4px solid #F02B42;font-size:12px;color:#52525B;">
      <div style="font-family:'Courier New',Courier,monospace;font-size:10px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#070707;margin-bottom:6px;">ORIGINAL INQUIRY &middot; {original_subject}</div>
      <div>{original_message_html}</div>
    </div>
    """
    html_content = email_service.render_custom_email(
        ecosystem="public",
        kicker="EXECUTIVE DESK REPLY",
        headline="Response to Your Message.",
        preheader=reply_subject,
        body_html=body_html,
    )

    text_content = (
        f"Hello {doc.get('name', 'there')},\n\n"
        f"{reply_body}\n\n"
        f"Warm regards,\n"
        f"{admin_name}\n"
        f"Industrial & Production Engineering · University of Ibadan\n\n"
        f"--- Original inquiry: {doc.get('subject', '')} ---\n"
        f"{doc.get('message', '')}"
    )

    delivered = await email_service.send_email(
        to=doc["email"],
        subject=reply_subject,
        html_content=html_content,
        text_content=text_content,
        from_email="info@iesaui.org",
        from_name="iesaui®",
        reply_to="info@iesaui.org",
    )

    if not delivered:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to deliver reply email. Check email provider configuration in System Health.",
        )

    now = datetime.now(timezone.utc)
    await db[COLLECTION].update_one(
        {"_id": oid},
        {
            "$set": {
                "status": "replied",
                "replyMessage": reply_body,
                "repliedBy": admin_name,
                "repliedAt": now,
                "updatedAt": now,
            }
        },
    )

    await AuditLogger.log(
        action="contact_message.replied",
        actor_id=str(user["_id"]),
        actor_email=user.get("email", "unknown"),
        resource_type="contact_message",
        resource_id=message_id,
        details={
            "to": doc["email"],
            "subject": reply_subject,
            "provider": email_service.provider.value,
        },
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    updated_doc = await db[COLLECTION].find_one({"_id": oid})
    return {
        "message": _serialize(updated_doc),
        "emailDelivered": True,
        "provider": email_service.provider.value,
    }


@router.delete("/{message_id}")
async def delete_contact_message(
    message_id: str,
    request: Request,
    user=Depends(require_permission("contact:manage")),
):
    """Delete a contact message permanently."""
    db = get_database()
    try:
        oid = ObjectId(message_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid message ID")

    doc = await db[COLLECTION].find_one({"_id": oid})
    result = await db[COLLECTION].delete_one({"_id": oid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Message not found")

    await AuditLogger.log(
        action="contact_message.deleted",
        actor_id=str(user["_id"]),
        actor_email=user.get("email", "unknown"),
        resource_type="contact_message",
        resource_id=message_id,
        details={"subject": doc.get("subject") if doc else None},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    logger.info(f"Contact message deleted: {message_id}")
    return {"message": "Message deleted"}
