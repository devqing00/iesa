"""
Audit Logging System

Tracks all administrative and privileged actions for security and compliance.
Creates an immutable audit trail of who did what, to which resource, with
before/after diffs, request metadata, and academic session context.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
import logging
import re

from bson import ObjectId
from fastapi import Request

from app.db import get_database

logger = logging.getLogger("iesa_backend")

_SKIP_DIFF_KEYS = {"updatedAt", "updatedBy", "_id", "password", "passwordHash", "secret", "token"}

AUDIT_CATEGORY_RESOURCES: Dict[str, List[str]] = {
    "security": ["role", "user", "platform_settings", "push"],
    "finance": ["payment", "transaction", "bank_account", "bank_transfer", "expense", "support_cause"],
    "people": ["user", "enrollment", "session", "alumni"],
    "comms": ["announcement", "event", "campaign", "contact_message", "push"],
    "programs": ["iepod", "iepod_team", "iepod_quiz", "timp", "team", "team_settings", "resource", "timetable", "class_rep", "academic_calendar", "press"],
    "moderation": ["moderation", "study_group", "contact_message"],
}


def _serialize_value(value: Any) -> Any:
    """Convert BSON/datetime values into JSON-safe values for audit diffs."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): _serialize_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_serialize_value(v) for v in value[:50]]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def _actor_name_from_user(user: Optional[Dict[str, Any]]) -> Optional[str]:
    if not user:
        return None
    full = f"{user.get('firstName', '')} {user.get('lastName', '')}".strip()
    return full or user.get("name") or None


class AuditLogger:
    """Centralized audit logging for administrative and privileged actions."""

    # User & Security
    USER_ROLE_CHANGED = "user.role_changed"
    USER_CREATED = "user.created"
    USER_UPDATED = "user.updated"
    USER_DELETED = "user.deleted"
    USER_ONBOARDING_EMAILS_DISPATCHED = "user.onboarding_emails_dispatched"

    # Sessions
    SESSION_CREATED = "session.created"
    SESSION_ACTIVATED = "session.activated"
    SESSION_UPDATED = "session.updated"
    SESSION_DELETED = "session.deleted"
    SESSION_CONCLUDED = "session.concluded"

    # Roles
    ROLE_ASSIGNED = "role.assigned"
    ROLE_UPDATED = "role.updated"
    ROLE_REVOKED = "role.revoked"

    # Finance & Treasury
    PAYMENT_CREATED = "payment.created"
    PAYMENT_UPDATED = "payment.updated"
    PAYMENT_APPROVED = "payment.approved"
    PAYMENT_DELETED = "payment.deleted"
    PAYMENT_RECORDED_MANUAL = "payment.recorded_manual"
    PAYMENT_REMINDER_SENT = "payment.reminder_sent"
    PAYMENT_TICKET_TEMPLATE_UPLOADED = "payment.ticket_template_uploaded"
    PAYMENT_TICKET_CONFIG_UPDATED = "payment.ticket_config_updated"
    PAYMENT_TICKETS_DISPATCHED = "payment.tickets_dispatched"
    PAYMENT_TICKET_CHECKED_IN = "payment.ticket_checked_in"
    PAYMENT_SYNCED_TO_EVENT = "payment.synced_to_event"

    TRANSACTION_REVERSED = "transaction.reversed"
    TRANSACTION_REFUNDED = "transaction.refunded"
    SUPPORT_CAUSE_TARGET_UPDATED = "support_cause.target_updated"

    BANK_ACCOUNT_CREATED = "bank_account.created"
    BANK_ACCOUNT_UPDATED = "bank_account.updated"
    BANK_ACCOUNT_DELETED = "bank_account.deleted"

    BANK_TRANSFER_APPROVED = "bank_transfer.approved"
    BANK_TRANSFER_REJECTED = "bank_transfer.rejected"

    EXPENSE_CREATED = "expense.created"
    EXPENSE_UPDATED = "expense.updated"
    EXPENSE_DELETED = "expense.deleted"

    # Enrollments
    ENROLLMENT_CREATED = "enrollment.created"
    ENROLLMENT_BULK_CREATED = "enrollment.bulk_created"
    ENROLLMENT_UPDATED = "enrollment.updated"
    ENROLLMENT_DELETED = "enrollment.deleted"

    # Events
    EVENT_CREATED = "event.created"
    EVENT_UPDATED = "event.updated"
    EVENT_DELETED = "event.deleted"
    EVENT_CHECKED_IN = "event.checked_in"
    EVENT_ATTENDANCE_MARKED = "event.attendance_marked"
    EVENT_ATTENDANCE_UNMARKED = "event.attendance_unmarked"
    EVENT_BULK_ATTENDANCE_MARKED = "event.bulk_attendance_marked"
    EVENT_REGISTRATION_REMOVED = "event.registration_removed"

    # Announcements & Comms
    ANNOUNCEMENT_CREATED = "announcement.created"
    ANNOUNCEMENT_UPDATED = "announcement.updated"
    ANNOUNCEMENT_DELETED = "announcement.deleted"
    ANNOUNCEMENT_RESENT = "announcement.resent"
    ANNOUNCEMENT_SCHEDULED_PUBLISHED = "announcement.scheduled_published"
    ANNOUNCEMENT_NOTIFICATIONS_BACKFILLED = "announcement.notifications_backfilled"

    CAMPAIGN_CREATED = "campaign.created"
    CAMPAIGN_UPDATED = "campaign.updated"
    CAMPAIGN_TOGGLED = "campaign.toggled"
    CAMPAIGN_DELETED = "campaign.deleted"

    CONTACT_MESSAGE_UPDATED = "contact_message.updated"
    CONTACT_MESSAGE_REPLIED = "contact_message.replied"
    CONTACT_MESSAGE_DELETED = "contact_message.deleted"

    PUSH_TEST_SENT = "push.test_sent"

    # Resources & Timetable
    RESOURCE_APPROVED = "resource.approved"
    RESOURCE_REJECTED = "resource.rejected"
    RESOURCE_BULK_APPROVED = "resource.bulk_approved"
    RESOURCE_BULK_REJECTED = "resource.bulk_rejected"
    RESOURCE_DELETED = "resource.deleted"

    TIMETABLE_CREATED = "timetable.created"
    TIMETABLE_UPDATED = "timetable.updated"
    TIMETABLE_DELETED = "timetable.deleted"

    # Teams & Units
    TEAM_CREATED = "team.created"
    TEAM_UPDATED = "team.updated"
    TEAM_DELETED = "team.deleted"
    TEAM_HEAD_ASSIGNED = "team.head_assigned"
    TEAM_HEAD_REMOVED = "team.head_removed"
    TEAM_SETTINGS_UPDATED = "team_settings.updated"

    # Moderation
    MODERATION_REPORT_REVIEWED = "moderation.report_reviewed"
    MODERATION_USER_UNMUTED = "moderation.user_unmuted"

    # Alumni
    ALUMNI_VERIFICATION_REVIEWED = "alumni.verification_reviewed"
    ALUMNI_INQUIRY_UPDATED = "alumni.inquiry_updated"
    ALUMNI_CONTRIBUTION_UPDATED = "alumni.contribution_updated"
    ALUMNI_DONATION_REVIEWED = "alumni.donation_reviewed"
    ALUMNI_OPPORTUNITY_UPDATED = "alumni.opportunity_updated"
    ALUMNI_OPPORTUNITY_DELETED = "alumni.opportunity_deleted"

    # Programs
    IEPOD_QUIZ_PAUSED = "iepod.quiz_paused"
    IEPOD_QUIZ_RESUMED = "iepod.quiz_resumed"
    IEPOD_QUIZ_RESYNCED = "iepod.quiz_resynced"
    IEPOD_TEAM_UPDATED = "iepod.team_updated"

    TIMP_SETTINGS_UPDATED = "timp.settings_updated"

    # Study Groups & Class Rep
    STUDY_GROUP_DELETED = "study_group.deleted"
    CLASS_REP_ACTION = "class_rep.action"

    # Settings
    SETTINGS_UPDATED = "settings.updated"

    @staticmethod
    def extract_request_meta(request: Optional[Request]) -> Tuple[Optional[str], Optional[str]]:
        """Safely extract client IP address and User-Agent from a FastAPI Request."""
        if request is None:
            return None, None
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            ip = forwarded.split(",")[0].strip() or None
        else:
            ip = request.client.host if request.client else None
        ua = request.headers.get("user-agent")
        return ip, ua

    @staticmethod
    def compute_diff(
        before: Optional[Dict[str, Any]],
        after: Optional[Dict[str, Any]],
        fields: Optional[List[str]] = None,
    ) -> Dict[str, Dict[str, Any]]:
        """Build a compact before/after diff map containing only changed fields."""
        if not before and not after:
            return {}
        before_map = before or {}
        after_map = after or {}
        keys = fields if fields is not None else sorted(set(before_map.keys()) | set(after_map.keys()))
        changes: Dict[str, Dict[str, Any]] = {}
        for key in keys:
            if key in _SKIP_DIFF_KEYS:
                continue
            old_val = _serialize_value(before_map.get(key))
            new_val = _serialize_value(after_map.get(key))
            if old_val != new_val:
                changes[key] = {"before": old_val, "after": new_val}
        return changes

    @staticmethod
    async def log(
        action: str,
        actor_id: str,
        actor_email: str,
        resource_type: str,
        resource_id: Optional[str] = None,
        session_id: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
        ip_address: Optional[str] = None,
        user_agent: Optional[str] = None,
        actor_name: Optional[str] = None,
        resource_label: Optional[str] = None,
    ):
        """Create an immutable audit log entry."""
        db = get_database()
        audit_logs = db["audit_logs"]

        actor_doc: Dict[str, Any] = {
            "id": str(actor_id),
            "email": actor_email or "unknown",
        }
        if actor_name:
            actor_doc["name"] = actor_name

        resource_doc: Dict[str, Any] = {
            "type": resource_type,
            "id": str(resource_id) if resource_id is not None else None,
        }
        if resource_label:
            resource_doc["label"] = str(resource_label)

        safe_details = _serialize_value(details or {}) if details else {}

        log_entry = {
            "action": action,
            "actor": actor_doc,
            "resource": resource_doc,
            "sessionId": str(session_id) if session_id is not None else None,
            "details": safe_details,
            "metadata": {
                "ipAddress": ip_address,
                "userAgent": user_agent,
            },
            "timestamp": datetime.now(timezone.utc),
        }

        await audit_logs.insert_one(log_entry)

        logger.info(
            "AUDIT: %s by %s on %s:%s",
            action,
            actor_doc["email"],
            resource_type,
            resource_id or "N/A",
        )

    @staticmethod
    async def log_from_request(
        request: Optional[Request],
        current_user: Optional[Dict[str, Any]],
        action: str,
        resource_type: str,
        resource_id: Optional[str] = None,
        session_id: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
        before: Optional[Dict[str, Any]] = None,
        after: Optional[Dict[str, Any]] = None,
        diff_fields: Optional[List[str]] = None,
        resource_label: Optional[str] = None,
    ):
        """Convenience logger extracting actor info, request IP/UA, and field diffs."""
        ip, ua = AuditLogger.extract_request_meta(request)
        actor_id = str((current_user or {}).get("_id") or (current_user or {}).get("sub") or "system")
        actor_email = str((current_user or {}).get("email") or "system")
        actor_name = _actor_name_from_user(current_user)

        merged_details: Dict[str, Any] = dict(details or {})
        if before is not None or after is not None:
            changes = AuditLogger.compute_diff(before, after, fields=diff_fields)
            if changes:
                merged_details["changes"] = changes

        await AuditLogger.log(
            action=action,
            actor_id=actor_id,
            actor_email=actor_email,
            actor_name=actor_name,
            resource_type=resource_type,
            resource_id=resource_id,
            resource_label=resource_label,
            session_id=session_id,
            details=merged_details,
            ip_address=ip,
            user_agent=ua,
        )

    @staticmethod
    def _build_query(
        resource_type: Optional[str] = None,
        resource_id: Optional[str] = None,
        actor_id: Optional[str] = None,
        actor_email: Optional[str] = None,
        action: Optional[str] = None,
        session_id: Optional[str] = None,
        from_date: Optional[datetime] = None,
        to_date: Optional[datetime] = None,
        search: Optional[str] = None,
        category: Optional[str] = None,
    ) -> Dict[str, Any]:
        query: Dict[str, Any] = {}
        if resource_type:
            query["resource.type"] = resource_type
        elif category and category in AUDIT_CATEGORY_RESOURCES:
            query["resource.type"] = {"$in": AUDIT_CATEGORY_RESOURCES[category]}
        if resource_id:
            query["resource.id"] = resource_id
        if actor_id:
            query["actor.id"] = actor_id
        if actor_email:
            query["actor.email"] = {"$regex": re.escape(actor_email), "$options": "i"}
        if action:
            query["action"] = action
        if session_id:
            query["sessionId"] = session_id
        if from_date or to_date:
            ts_filter: Dict[str, Any] = {}
            if from_date:
                ts_filter["$gte"] = from_date
            if to_date:
                ts_filter["$lte"] = to_date
            query["timestamp"] = ts_filter
        if search and search.strip():
            escaped = re.escape(search.strip())
            query["$or"] = [
                {"action": {"$regex": escaped, "$options": "i"}},
                {"actor.email": {"$regex": escaped, "$options": "i"}},
                {"actor.name": {"$regex": escaped, "$options": "i"}},
                {"resource.type": {"$regex": escaped, "$options": "i"}},
                {"resource.id": {"$regex": escaped, "$options": "i"}},
                {"resource.label": {"$regex": escaped, "$options": "i"}},
                {"details.title": {"$regex": escaped, "$options": "i"}},
                {"details.name": {"$regex": escaped, "$options": "i"}},
                {"details.targetEmail": {"$regex": escaped, "$options": "i"}},
                {"details.reference": {"$regex": escaped, "$options": "i"}},
            ]
        return query

    @staticmethod
    async def get_logs(
        resource_type: Optional[str] = None,
        resource_id: Optional[str] = None,
        actor_id: Optional[str] = None,
        actor_email: Optional[str] = None,
        action: Optional[str] = None,
        session_id: Optional[str] = None,
        from_date: Optional[datetime] = None,
        to_date: Optional[datetime] = None,
        search: Optional[str] = None,
        category: Optional[str] = None,
        limit: int = 100,
        skip: int = 0,
    ) -> list:
        """Query audit logs with filters, newest first."""
        db = get_database()
        audit_logs = db["audit_logs"]

        query = AuditLogger._build_query(
            resource_type=resource_type,
            resource_id=resource_id,
            actor_id=actor_id,
            actor_email=actor_email,
            action=action,
            session_id=session_id,
            from_date=from_date,
            to_date=to_date,
            search=search,
            category=category,
        )

        cursor = audit_logs.find(query).sort("timestamp", -1).skip(skip).limit(limit)
        logs = await cursor.to_list(length=limit)

        for log in logs:
            log["_id"] = str(log["_id"])

        return logs

    @staticmethod
    async def count_logs(
        resource_type: Optional[str] = None,
        resource_id: Optional[str] = None,
        actor_id: Optional[str] = None,
        actor_email: Optional[str] = None,
        action: Optional[str] = None,
        session_id: Optional[str] = None,
        from_date: Optional[datetime] = None,
        to_date: Optional[datetime] = None,
        search: Optional[str] = None,
        category: Optional[str] = None,
    ) -> int:
        """Return total count matching the given audit log filters."""
        db = get_database()
        query = AuditLogger._build_query(
            resource_type=resource_type,
            resource_id=resource_id,
            actor_id=actor_id,
            actor_email=actor_email,
            action=action,
            session_id=session_id,
            from_date=from_date,
            to_date=to_date,
            search=search,
            category=category,
        )
        return await db["audit_logs"].count_documents(query)

    @staticmethod
    async def get_summary_stats() -> Dict[str, Any]:
        """Compute summary telemetry for the Admin Audit Logs command view."""
        import asyncio

        db = get_database()
        coll = db["audit_logs"]
        now = datetime.now(timezone.utc)
        last_24h = now - timedelta(hours=24)
        last_7d = now - timedelta(days=7)

        destructive_regex = re.compile(r"(deleted|revoked|refunded|reversed|rejected|unmuted|removed)", re.I)

        (
            total,
            count_24h,
            count_7d,
            destructive_7d,
            unique_actors_7d,
            top_resources,
            distinct_actions,
            distinct_resources,
        ) = await asyncio.gather(
            coll.estimated_document_count(),
            coll.count_documents({"timestamp": {"$gte": last_24h}}),
            coll.count_documents({"timestamp": {"$gte": last_7d}}),
            coll.count_documents({"timestamp": {"$gte": last_7d}, "action": destructive_regex}),
            coll.distinct("actor.email", {"timestamp": {"$gte": last_7d}}),
            coll.aggregate([
                {"$match": {"timestamp": {"$gte": last_7d}}},
                {"$group": {"_id": "$resource.type", "count": {"$sum": 1}}},
                {"$sort": {"count": -1}},
                {"$limit": 6},
            ]).to_list(length=6),
            coll.distinct("action"),
            coll.distinct("resource.type"),
        )

        return {
            "total": int(total),
            "last24h": int(count_24h),
            "last7d": int(count_7d),
            "destructive7d": int(destructive_7d),
            "uniqueActors7d": len([a for a in unique_actors_7d if a]),
            "topResources": [
                {"type": doc["_id"] or "unknown", "count": int(doc["count"])}
                for doc in top_resources
            ],
            "distinctActions": sorted(str(a) for a in distinct_actions if a),
            "distinctResources": sorted(str(r) for r in distinct_resources if r),
        }

    @staticmethod
    async def get_user_history(user_id: str, limit: int = 50) -> list:
        """Get all actions performed by a specific user."""
        return await AuditLogger.get_logs(actor_id=user_id, limit=limit)

    @staticmethod
    async def get_resource_history(resource_type: str, resource_id: str, limit: int = 50) -> list:
        """Get all actions performed on a specific resource."""
        return await AuditLogger.get_logs(
            resource_type=resource_type,
            resource_id=resource_id,
            limit=limit,
        )


# Convenience functions for common audit events

async def audit_user_role_change(
    actor_id: str,
    actor_email: str,
    target_user_id: str,
    old_role: str,
    new_role: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    target_email: Optional[str] = None,
    target_name: Optional[str] = None,
    actor_name: Optional[str] = None,
):
    """Audit a user role change."""
    details: Dict[str, Any] = {
        "oldRole": old_role,
        "newRole": new_role,
        "changes": {"role": {"before": old_role, "after": new_role}},
    }
    if target_email:
        details["targetEmail"] = target_email
    if target_name:
        details["targetName"] = target_name

    await AuditLogger.log(
        action=AuditLogger.USER_ROLE_CHANGED,
        actor_id=actor_id,
        actor_email=actor_email,
        actor_name=actor_name,
        resource_type="user",
        resource_id=target_user_id,
        resource_label=target_name or target_email,
        details=details,
        ip_address=ip_address,
        user_agent=user_agent,
    )


async def audit_session_activation(
    actor_id: str,
    actor_email: str,
    session_id: str,
    session_name: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
):
    """Audit a session activation."""
    await AuditLogger.log(
        action=AuditLogger.SESSION_ACTIVATED,
        actor_id=actor_id,
        actor_email=actor_email,
        resource_type="session",
        resource_id=session_id,
        resource_label=session_name,
        session_id=session_id,
        details={
            "sessionName": session_name,
            "changes": {"isActive": {"before": False, "after": True}},
        },
        ip_address=ip_address,
        user_agent=user_agent,
    )


async def audit_role_assignment(
    actor_id: str,
    actor_email: str,
    target_user_id: str,
    session_id: str,
    position: str,
    permissions: list,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    target_email: Optional[str] = None,
    target_name: Optional[str] = None,
):
    """Audit a role assignment."""
    details: Dict[str, Any] = {
        "position": position,
        "permissions": permissions,
    }
    if target_email:
        details["targetEmail"] = target_email
    if target_name:
        details["targetName"] = target_name
    await AuditLogger.log(
        action=AuditLogger.ROLE_ASSIGNED,
        actor_id=actor_id,
        actor_email=actor_email,
        resource_type="role",
        resource_id=target_user_id,
        resource_label=f"{target_name or target_email or target_user_id} · {position}",
        session_id=session_id,
        details=details,
        ip_address=ip_address,
        user_agent=user_agent,
    )


async def audit_payment_approval(
    actor_id: str,
    actor_email: str,
    payment_id: str,
    transaction_id: str,
    amount: float,
    student_id: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    payment_title: Optional[str] = None,
    session_id: Optional[str] = None,
):
    """Audit a payment approval."""
    details: Dict[str, Any] = {
        "transactionId": transaction_id,
        "amount": amount,
        "studentId": student_id,
    }
    if payment_title:
        details["title"] = payment_title
    await AuditLogger.log(
        action=AuditLogger.PAYMENT_APPROVED,
        actor_id=actor_id,
        actor_email=actor_email,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=payment_title,
        session_id=session_id,
        details=details,
        ip_address=ip_address,
        user_agent=user_agent,
    )


async def audit_resource_deletion(
    actor_id: str,
    actor_email: str,
    resource_type: str,
    resource_id: str,
    session_id: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    resource_label: Optional[str] = None,
):
    """Audit a resource deletion."""
    action = f"{resource_type}.deleted"
    await AuditLogger.log(
        action=action,
        actor_id=actor_id,
        actor_email=actor_email,
        resource_type=resource_type,
        resource_id=resource_id,
        resource_label=resource_label,
        session_id=session_id,
        details=details or {},
        ip_address=ip_address,
        user_agent=user_agent,
    )
