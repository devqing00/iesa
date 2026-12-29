"""
Admin Stats Router

Single aggregation endpoint that returns all dashboard metrics in one trip.
Replaces the pattern where the frontend does 7+ parallel full-collection dumps.
"""

from typing import Optional
from bson import ObjectId
from fastapi import APIRouter, Depends, Query
from app.core.security import get_current_user
from app.core.permissions import require_any_permission, require_permission
from app.core.cache import cache_get, cache_set
from app.core.academic_context import get_academic_context
from app.db import get_database
import asyncio
from datetime import date, datetime, timedelta, timezone

router = APIRouter(prefix="/api/v1/admin", tags=["Admin Stats"])

CACHE_KEY = "admin_stats"


async def _const(value):
    """Async helper returning a constant — replaces asyncio.coroutine (removed in Python 3.11+)."""
    return value
CACHE_TTL = 60  # seconds


def _safe_birthday_for_year(dob: date, year: int) -> date:
    """Return birthday date in a given year (handles Feb 29 on non-leap years)."""
    if dob.month == 2 and dob.day == 29:
        try:
            return date(year, 2, 29)
        except ValueError:
            return date(year, 2, 28)
    return date(year, dob.month, dob.day)


async def _fetch_upcoming_birthdays(db, days_ahead: int = 14, limit: int = 8) -> list[dict]:
    """Return upcoming active user birthdays within the next N days."""
    users = await db["users"].find(
        {
            "isActive": {"$ne": False},
            "dateOfBirth": {"$exists": True, "$ne": None},
        },
        {
            "firstName": 1,
            "lastName": 1,
            "dateOfBirth": 1,
            "gender": 1,
            "sex": 1,
            "currentLevel": 1,
            "department": 1,
            "profilePictureUrl": 1,
            "profilePhotoURL": 1,
        },
    ).to_list(length=5000)

    today = datetime.now(timezone.utc).date()
    upcoming: list[dict] = []

    for user in users:
        dob_value = user.get("dateOfBirth")
        if isinstance(dob_value, datetime):
            dob = dob_value.date()
        elif isinstance(dob_value, date):
            dob = dob_value
        elif isinstance(dob_value, str):
            try:
                dob = datetime.fromisoformat(dob_value.replace("Z", "+00:00")).date()
            except ValueError:
                continue
        else:
            continue
        this_year_birthday = _safe_birthday_for_year(dob, today.year)
        next_birthday = this_year_birthday if this_year_birthday >= today else _safe_birthday_for_year(dob, today.year + 1)
        days_until = (next_birthday - today).days

        if 0 <= days_until <= days_ahead:
            upcoming.append(
                {
                    "id": str(user["_id"]),
                    "firstName": user.get("firstName", ""),
                    "lastName": user.get("lastName", ""),
                    "gender": user.get("gender") or user.get("sex"),
                    "currentLevel": user.get("currentLevel"),
                    "department": user.get("department"),
                    "profilePictureUrl": user.get("profilePictureUrl") or user.get("profilePhotoURL"),
                    "daysUntil": days_until,
                    "birthdayMonth": next_birthday.month,
                    "birthdayDay": next_birthday.day,
                }
            )

    upcoming.sort(key=lambda item: (item["daysUntil"], item["firstName"], item["lastName"]))
    return upcoming[:limit]


@router.get("/stats")
async def get_admin_stats(
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("admin:dashboard")),
):
    """
    Aggregate dashboard statistics in a single database round-trip.

    Returns counts, chart breakdowns, active session info, and recent audit logs.
    Results are cached in Redis for 60 s.
    """
    # Try cache first
    cached = await cache_get(CACHE_KEY)
    if cached is not None:
        return cached

    db = get_database()

    # --- Run all lightweight count / aggregation queries in parallel ---
    now = datetime.now(timezone.utc)
    seven_days_ago = now - timedelta(days=7)
    active_window = now - timedelta(minutes=3)
    seen_24h_window = now - timedelta(hours=24)

    # Resolve active session first so parallel aggregations can safely scope to it
    active_session_doc = await db["sessions"].find_one({"isActive": True})

    (
        total_students,
        total_enrollments,
        total_payments,
        total_events,
        total_announcements,
        enrollments_by_level,
        payments_by_status,
        recent_audit_logs,
        external_students_count,
        ipe_students_count,
        announcements_by_audience,
        # ── Engagement metrics ──
        total_study_groups,
        total_resources,
        total_press_articles,
        total_ai_chats,
        total_growth_entries,
        registrations_7d,
        upcoming_birthdays,
        chat_active_now,
        chat_seen_24h,
    ) = await asyncio.gather(
        # Counts
        db["users"].count_documents({}),
        db["enrollments"].count_documents({}),
        db["payments"].count_documents({}),
        db["events"].count_documents({}),
        db["announcements"].count_documents({}),
        # Enrollments grouped by level — scope to active session & normalise int (400) / string (400L)
        db["enrollments"].aggregate([
            {"$match": {"sessionId": str(active_session_doc["_id"]), "isActive": True}} if active_session_doc else {"$match": {"isActive": True}},
            {"$addFields": {
                "_levelNorm": {
                    "$cond": [
                        {"$regexMatch": {"input": {"$toString": "$level"}, "regex": "L$"}},
                        {"$toString": "$level"},
                        {"$concat": [{"$toString": "$level"}, "L"]}
                    ]
                }
            }},
            {"$group": {"_id": "$_levelNorm", "count": {"$sum": 1}}},
            {"$sort": {"_id": 1}},
        ]).to_list(length=100),
        # Payment / transfer statuses (real status field lives on transactions & bankTransfers, not payments)
        db["transactions"].aggregate([
            {"$group": {"_id": "$status", "count": {"$sum": 1}}},
        ]).to_list(length=20),
        # 5 most recent audit log entries
        db["audit_logs"].find(
            {},
            {
                "_id": 1,
                "action": 1,
                "actor": 1,
                "resource": 1,
                "timestamp": 1,
            },
        ).sort("timestamp", -1).to_list(length=5),
        # Department breakdown
        db["users"].count_documents({"isExternalStudent": True}),
        db["users"].count_documents({"$or": [
            {"isExternalStudent": False},
            {"isExternalStudent": {"$exists": False}},
        ]}),
        # Announcements by target audience
        db["announcements"].aggregate([
            {"$group": {"_id": {"$ifNull": ["$targetAudience", "all"]}, "count": {"$sum": 1}}},
        ]).to_list(length=10),
        # ── Engagement metrics ────────────────────────────────────
        db["study_groups"].count_documents({}),
        db["resources"].count_documents({}),
        db["press_articles"].count_documents({}),
        db["ai_rate_limits"].count_documents({}),
        db["growth_data"].count_documents({}),
        # Registrations in last 7 days (grouped by day)
        db["users"].aggregate([
            {"$match": {"createdAt": {"$gte": seven_days_ago}}},
            {"$group": {
                "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$createdAt"}},
                "count": {"$sum": 1},
            }},
            {"$sort": {"_id": 1}},
        ]).to_list(length=10),
        # Upcoming birthdays in next 14 days
        _fetch_upcoming_birthdays(db, days_ahead=14, limit=8),
        # Chat presence (based on lastSeenAt)
        db["users"].count_documents({
            "role": "student",
            "lastSeenAt": {"$gte": active_window},
        }),
        db["users"].count_documents({
            "role": "student",
            "lastSeenAt": {"$gte": seen_24h_window},
        }),
    )

    academic_context = await get_academic_context(db, active_session_doc) if active_session_doc else {}

    enrollments_by_level = enrollments_by_level or []
    payments_by_status = payments_by_status or []
    recent_audit_logs = recent_audit_logs or []
    announcements_by_audience = announcements_by_audience or []
    registrations_7d = registrations_7d or []
    upcoming_birthdays = upcoming_birthdays or []

    # --- Normalise enrollments by level into ordered list ---
    level_order = ["100L", "200L", "300L", "400L", "500L"]
    level_map_full = {doc["_id"]: doc["count"] for doc in enrollments_by_level if doc["_id"]}
    ordered_levels = []
    for lvl in level_order:
        if lvl in level_map_full:
            ordered_levels.append({"level": lvl, "count": level_map_full[lvl]})
    # Append any extra levels not in the standard order
    for lvl, cnt in level_map_full.items():
        if lvl not in level_order:
            ordered_levels.append({"level": lvl, "count": cnt})

    # --- Normalise payments by status ---
    status_data = [
        {"name": doc["_id"] or "unknown", "value": doc["count"]}
        for doc in payments_by_status
        if doc["_id"]
    ]

    # --- Normalise audit logs (stringify _id) ---
    logs = []
    for log in recent_audit_logs:
        logs.append({
            "id": str(log["_id"]),
            "action": log.get("action", ""),
            "actor": log.get("actor", {}),
            "resource": log.get("resource", {}),
            "timestamp": log.get("timestamp", "").isoformat()
            if hasattr(log.get("timestamp", ""), "isoformat")
            else str(log.get("timestamp", "")),
        })

    # --- Normalise announcements by audience ---
    audience_map = {doc["_id"]: doc["count"] for doc in announcements_by_audience}

    result = {
        "totalStudents": total_students,
        "totalEnrollments": total_enrollments,
        "totalPayments": total_payments,
        "totalEvents": total_events,
        "totalAnnouncements": total_announcements,
        "activeSession": active_session_doc["name"] if active_session_doc else None,
        "academicContext": academic_context,
        "enrollmentsByLevel": ordered_levels,
        "paymentsByStatus": status_data,
        "recentActivity": logs,
        # Department breakdown
        "ipeStudents": ipe_students_count,
        "externalStudents": external_students_count,
        # Announcements by audience
        "announcementsByAudience": {
            "all": audience_map.get("all", 0),
            "ipe": audience_map.get("ipe", 0),
            "external": audience_map.get("external", 0),
        },
        # ── Engagement metrics ──
        "engagement": {
            "studyGroups": total_study_groups,
            "resources": total_resources,
            "pressArticles": total_press_articles,
            "aiChats": total_ai_chats,
            "growthEntries": total_growth_entries,
            "registrations7d": [
                {"date": doc["_id"], "count": doc["count"]}
                for doc in registrations_7d
            ],
        },
        "chatPresence": {
            "activeNow": chat_active_now,
            "seen24h": chat_seen_24h,
            "windowMinutes": 3,
        },
        "upcomingBirthdays": upcoming_birthdays,
    }

    # Store in cache
    await cache_set(CACHE_KEY, result, ttl=CACHE_TTL)

    return result


# ═══════════════════════════════════════════════════════════════════
# ENGAGEMENT ANALYTICS — Actionable metrics beyond totals
# ═══════════════════════════════════════════════════════════════════

@router.get("/engagement")
async def get_engagement_analytics(
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_any_permission([
        "user:view_all", "audit:view"
    ])),
):
    """
    Detailed engagement metrics:
    - Inactive students (no login in 30+ days)
    - Unenrolled students for current session
    - IEPOD completion rates
    - Library upload/download velocity (last 30 days)
    """
    cache_key = "admin_stats:engagement"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    db = get_database()
    now = datetime.now(timezone.utc)
    thirty_days_ago = now - timedelta(days=30)
    seven_days_ago = now - timedelta(days=7)

    # Get active session
    active_session = await db["sessions"].find_one({"isActive": True})
    session_id = str(active_session["_id"]) if active_session else None

    # Run all queries in parallel
    inactive_students, total_users, unenrolled_count, iepod_stats, library_30d, library_7d, ai_7d, login_activity = await asyncio.gather(
        # Students who haven't logged in for 30+ days
        db["users"].count_documents({
            "role": "student",
            "$or": [
                {"lastLogin": {"$lt": thirty_days_ago}},
                {"lastLogin": {"$exists": False}},
            ],
        }),
        db["users"].count_documents({"role": "student"}),
        # Students not enrolled in current session
        _count_unenrolled(db, session_id) if session_id else _const(0),
        # IEPOD completion stats
        _iepod_stats(db, session_id) if session_id else _const({}),

        # Library uploads last 30 days
        db["resources"].count_documents({"createdAt": {"$gte": thirty_days_ago}}),
        # Library uploads last 7 days
        db["resources"].count_documents({"createdAt": {"$gte": seven_days_ago}}),
        # AI usage last 7 days
        db["ai_rate_limits"].count_documents({"updatedAt": {"$gte": seven_days_ago}}),
        # Login activity last 7 days (distinct users)
        db["users"].count_documents({
            "role": "student",
            "lastLogin": {"$gte": seven_days_ago},
        }),
    )

    result = {
        "inactiveStudents": inactive_students,
        "totalStudents": total_users,
        "activeStudents7d": login_activity,
        "unenrolledStudents": unenrolled_count,
        "iepod": iepod_stats,
        "library": {
            "uploads30d": library_30d,
            "uploads7d": library_7d,
        },
        "aiUsage7d": ai_7d,
    }
    await cache_set(cache_key, result, ttl=60)
    return result


async def _count_unenrolled(db, session_id: str) -> int:
    """Count students who have an account but no active enrollment for the session."""
    enrolled_ids = set()
    cursor = db["enrollments"].find({"sessionId": session_id, "isActive": True}, {"studentId": 1, "userId": 1})
    async for e in cursor:
        sid = e.get("studentId") or e.get("userId")
        if sid:
            enrolled_ids.add(sid)
    total_students = await db["users"].count_documents({"role": "student"})
    return max(0, total_students - len(enrolled_ids))


async def _iepod_stats(db, session_id: str) -> dict:
    """Get IEPOD completion rates for the session."""
    total_regs = await db["iepod_registrations"].count_documents({"sessionId": session_id})
    if total_regs == 0:
        return {"totalRegistrations": 0, "completionRate": 0, "byPhase": {}}
    pipeline = [
        {"$match": {"sessionId": session_id}},
        {"$group": {"_id": {"$ifNull": ["$phase", "unknown"]}, "count": {"$sum": 1}}},
    ]
    by_phase = {doc["_id"]: doc["count"] async for doc in db["iepod_registrations"].aggregate(pipeline)}
    completed = by_phase.get("completed", 0) + by_phase.get("pitch", 0)
    return {
        "totalRegistrations": total_regs,
        "completionRate": round(completed / total_regs * 100, 1) if total_regs else 0,
        "byPhase": by_phase,
    }


# ═══════════════════════════════════════════════════════════════════
# PAYMENT FINANCIAL ANALYTICS
# ═══════════════════════════════════════════════════════════════════

@router.get("/payment-analytics")
async def get_payment_analytics(
    session_id: Optional[str] = Query(None, description="Optional session ID (defaults to active session)"),
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_any_permission(["payment:view_all"])),
):
    """
    Comprehensive financial-level payment analytics:
    - Total collected (Paystack + Bachs + Bank Transfers) & outstanding gap
    - Level-by-level compliance breakdown (100L–500L paid vs unpaid)
    - Channel revenue & transaction count split
    - Collection rate by payment category and per due
    - Unified 6-month revenue & volume trend across all payment rails
    """
    db = get_database()
    if session_id and ObjectId.is_valid(session_id):
        target_session = await db["sessions"].find_one({"_id": ObjectId(session_id)})
    else:
        target_session = await db["sessions"].find_one({"isActive": True})
    if not target_session:
        return {"error": "No active session"}
    sid = str(target_session["_id"])

    cache_key = f"admin_stats:payment_analytics:{sid}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    now = datetime.now(timezone.utc)
    six_months_ago = now - timedelta(days=185)

    # Fetch dues and active enrollments for this session in parallel
    payments, active_enrollments = await asyncio.gather(
        db["payments"].find({"sessionId": sid}).to_list(length=200),
        db["enrollments"].find(
            {"sessionId": sid, "isActive": True},
            {"studentId": 1, "level": 1},
        ).to_list(length=2000),
    )

    # Resolve enrolled cohort levels (fallback to users.currentLevel when enrollment.level is null)
    enrolled_ids = [str(e.get("studentId")) for e in active_enrollments if e.get("studentId")]
    missing_lvl_oids = [
        ObjectId(e["studentId"])
        for e in active_enrollments
        if not e.get("level") and e.get("studentId") and ObjectId.is_valid(str(e["studentId"]))
    ]
    fallback_levels: dict[str, str] = {}
    if missing_lvl_oids:
        async for u in db["users"].find({"_id": {"$in": missing_lvl_oids}}, {"currentLevel": 1}):
            if u.get("currentLevel"):
                fallback_levels[str(u["_id"])] = str(u["currentLevel"])

    def _norm_lvl(raw) -> str:
        s = str(raw or "").strip().upper()
        if s in {"100", "200", "300", "400", "500"}:
            return f"{s}L"
        if s in {"100L", "200L", "300L", "400L", "500L"}:
            return s
        return "Other"

    enrolled_level_map: dict[str, str] = {}
    for e in active_enrollments:
        uid = str(e.get("studentId") or "")
        if not uid:
            continue
        enrolled_level_map[uid] = _norm_lvl(e.get("level") or fallback_levels.get(uid))

    # Fallback if session has no enrollment rows yet: use active non-alumni IPE students
    if not enrolled_level_map:
        async for u in db["users"].find(
            {"isActive": {"$ne": False}, "role": {"$nin": ["alumni"]}},
            {"currentLevel": 1, "department": 1},
        ):
            lvl = _norm_lvl(u.get("currentLevel"))
            if lvl != "Other":
                enrolled_level_map[str(u["_id"])] = lvl

    total_enrolled = len(enrolled_level_map)
    target_count = max(total_enrolled, 1)
    payment_ids = [str(p["_id"]) for p in payments]

    # Unique payers across session dues & primary Basic Dues compliance per level
    unique_payers: set[str] = set()
    primary_due = next(
        (p for p in payments if "basic" in str(p.get("title", "")).lower() or str(p.get("category", "")).lower() == "dues"),
        payments[0] if payments else None,
    )
    primary_paid_set = {str(uid) for uid in (primary_due.get("paidBy", []) if primary_due else [])}

    total_expected = 0.0
    by_category: dict[str, dict] = {}
    payment_dues_out = []

    for p in payments:
        amount = float(p.get("amount", 0) or 0)
        paid_by = [str(uid) for uid in (p.get("paidBy", []) or [])]
        paid_count = len(paid_by)
        unique_payers.update(paid_by)
        category = p.get("category") or "Dues"
        expected_for_due = amount * target_count
        collected_for_due = amount * paid_count
        total_expected += expected_for_due

        if category not in by_category:
            by_category[category] = {
                "title": p.get("title", ""),
                "amount": 0.0,
                "expected": 0.0,
                "paidCount": 0,
                "totalTarget": 0,
            }
        by_category[category]["amount"] += collected_for_due
        by_category[category]["expected"] += expected_for_due
        by_category[category]["paidCount"] += paid_count
        by_category[category]["totalTarget"] += target_count

        payment_dues_out.append({
            "id": str(p["_id"]),
            "title": p.get("title", ""),
            "amount": amount,
            "category": category,
            "paidCount": paid_count,
            "unpaidCount": max(0, total_enrolled - paid_count),
            "targetCount": target_count,
            "collectedAmount": round(collected_for_due, 2),
            "expectedAmount": round(expected_for_due, 2),
            "rate": round((paid_count / target_count) * 100, 1) if target_count else 0.0,
            "deadline": p.get("deadline", "").isoformat() if hasattr(p.get("deadline", ""), "isoformat") else str(p.get("deadline", "")),
        })

    # Per-level breakdown (100L–500L)
    level_buckets: dict[str, dict] = {
        lvl: {"level": lvl, "enrolled": 0, "paidCount": 0, "unpaidCount": 0, "collectedAmount": 0.0}
        for lvl in ("100L", "200L", "300L", "400L", "500L")
    }
    primary_amount = float(primary_due.get("amount", 0) or 0) if primary_due else 0.0
    for uid, lvl in enrolled_level_map.items():
        if lvl not in level_buckets:
            continue
        level_buckets[lvl]["enrolled"] += 1
        if uid in primary_paid_set:
            level_buckets[lvl]["paidCount"] += 1
            level_buckets[lvl]["collectedAmount"] += primary_amount
        else:
            level_buckets[lvl]["unpaidCount"] += 1

    by_level_out = []
    for lvl in ("100L", "200L", "300L", "400L", "500L"):
        b = level_buckets[lvl]
        enr = b["enrolled"]
        by_level_out.append({
            **b,
            "collectedAmount": round(b["collectedAmount"], 2),
            "rate": round((b["paidCount"] / enr) * 100, 1) if enr else 0.0,
        })

    # Channel totals + unified monthly trend across Paystack, Bachs, and Bank Transfers
    paystack_pipeline = [
        {"$match": {"status": "success", "paymentId": {"$in": payment_ids}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}, "count": {"$sum": 1}}},
    ]
    bachs_pipeline = [
        {"$match": {"status": {"$in": ["verified", "success"]}, "paymentId": {"$in": payment_ids}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}, "count": {"$sum": 1}}},
    ]
    bt_pipeline = [
        {"$match": {"status": "approved", "sessionId": sid}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}, "count": {"$sum": 1}}},
    ]

    ps_monthly_pipeline = [
        {"$match": {"status": "success", "paymentId": {"$in": payment_ids}, "createdAt": {"$gte": six_months_ago}}},
        {"$group": {
            "_id": {"$dateToString": {"format": "%Y-%m", "date": {"$ifNull": ["$paidAt", "$createdAt"]}}},
            "amount": {"$sum": "$amount"},
            "count": {"$sum": 1},
        }},
    ]
    bt_monthly_pipeline = [
        {"$match": {"status": "approved", "sessionId": sid, "createdAt": {"$gte": six_months_ago}}},
        {"$group": {
            "_id": {"$dateToString": {"format": "%Y-%m", "date": {"$ifNull": ["$reviewedAt", "$createdAt"]}}},
            "amount": {"$sum": "$amount"},
            "count": {"$sum": 1},
        }},
    ]
    pending_bt_count_coro = db["bankTransfers"].count_documents({"status": "pending", "sessionId": sid})

    (
        paystack_result,
        bachs_result,
        bt_result,
        ps_monthly,
        bt_monthly,
        pending_transfers_count,
    ) = await asyncio.gather(
        db["paystackTransactions"].aggregate(paystack_pipeline).to_list(length=1) if payment_ids else _const([]),
        db["bachsTransactions"].aggregate(bachs_pipeline).to_list(length=1) if payment_ids else _const([]),
        db["bankTransfers"].aggregate(bt_pipeline).to_list(length=1),
        db["paystackTransactions"].aggregate(ps_monthly_pipeline).to_list(length=12) if payment_ids else _const([]),
        db["bankTransfers"].aggregate(bt_monthly_pipeline).to_list(length=12),
        pending_bt_count_coro,
    )

    total_collected_paystack = float(paystack_result[0]["total"]) if paystack_result else 0.0
    paystack_count = int(paystack_result[0]["count"]) if paystack_result else 0
    total_collected_bachs = float(bachs_result[0]["total"]) if bachs_result else 0.0
    bachs_count = int(bachs_result[0]["count"]) if bachs_result else 0
    total_collected_transfer = float(bt_result[0]["total"]) if bt_result else 0.0
    transfer_count = int(bt_result[0]["count"]) if bt_result else 0

    total_collected = total_collected_paystack + total_collected_bachs + total_collected_transfer
    outstanding_amount = max(0.0, total_expected - total_collected)

    # Merge monthly trend across rails
    monthly_map: dict[str, dict] = {}
    for row in ps_monthly:
        m = row["_id"]
        if not m:
            continue
        entry = monthly_map.setdefault(m, {"month": m, "amount": 0.0, "online": 0.0, "transfer": 0.0, "count": 0})
        entry["online"] += float(row["amount"] or 0)
        entry["amount"] += float(row["amount"] or 0)
        entry["count"] += int(row["count"] or 0)
    for row in bt_monthly:
        m = row["_id"]
        if not m:
            continue
        entry = monthly_map.setdefault(m, {"month": m, "amount": 0.0, "online": 0.0, "transfer": 0.0, "count": 0})
        entry["transfer"] += float(row["amount"] or 0)
        entry["amount"] += float(row["amount"] or 0)
        entry["count"] += int(row["count"] or 0)

    monthly_trend = sorted(monthly_map.values(), key=lambda x: x["month"])

    by_channel = [
        {"channel": "Bank Transfer", "amount": round(total_collected_transfer, 2), "count": transfer_count, "color": "#E0B434"},
        {"channel": "Paystack", "amount": round(total_collected_paystack, 2), "count": paystack_count, "color": "#3EA898"},
    ]
    if total_collected_bachs > 0 or bachs_count > 0:
        by_channel.append({"channel": "Bachs", "amount": round(total_collected_bachs, 2), "count": bachs_count, "color": "#8E74D1"})

    result = {
        "sessionId": sid,
        "sessionName": target_session.get("name"),
        "primaryDueTitle": primary_due.get("title") if primary_due else None,
        "totalEnrolled": total_enrolled,
        "uniquePayers": len(unique_payers),
        "payerCoverageRate": round((len(unique_payers) / target_count) * 100, 1) if total_enrolled else 0.0,
        "pendingTransfersCount": pending_transfers_count,
        "totalCollected": round(total_collected, 2),
        "totalCollectedOnline": round(total_collected_paystack + total_collected_bachs, 2),
        "totalCollectedPaystack": round(total_collected_paystack + total_collected_bachs, 2),
        "totalCollectedBachs": round(total_collected_bachs, 2),
        "totalCollectedTransfer": round(total_collected_transfer, 2),
        "totalExpected": round(total_expected, 2),
        "outstandingAmount": round(outstanding_amount, 2),
        "collectionRate": round(total_collected / total_expected * 100, 1) if total_expected else 0.0,
        "byChannel": by_channel,
        "byLevel": by_level_out,
        "byCategory": [
            {
                "category": k,
                **v,
                "rate": round((v["paidCount"] / v["totalTarget"]) * 100, 1) if v["totalTarget"] else 0.0,
            }
            for k, v in by_category.items()
        ],
        "monthlyTrend": monthly_trend,
        "paymentDues": payment_dues_out,
    }
    await cache_set(cache_key, result, ttl=60)
    return result