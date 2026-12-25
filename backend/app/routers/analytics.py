"""
Analytics & Early Warning Router

Multi-domain executive analytics across:
- Growth & Cohort Demographics
- Finance, Cashflow & Dues Collection Velocity
- Engagement, Retention (DAU/WAU/MAU) & Content Adoption
- Programs, Events, IEPOD, TIMP, Teams, Alumni & Support SLAs
- At-Risk Students Early Warning
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.core.cache import cache_get, cache_set
from app.core.permissions import require_permission
from app.core.security import get_current_user
from app.db import get_database

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics & Early Warning"])


def _parse_datetime(value) -> datetime | None:
    """Safely coerce a datetime or ISO string to a timezone-aware UTC datetime."""
    if isinstance(value, datetime):
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value
    if isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt
        except ValueError:
            return None
    return None


def _normalize_level(raw) -> str:
    s = str(raw or "").strip().upper()
    if not s:
        return "Unset"
    if s in ("ALUMNI", "GRADUATED"):
        return "Alumni"
    if s.isdigit():
        return f"{s}L"
    return s


def _pct(num: float, den: float) -> float:
    return round((num / den) * 100, 1) if den > 0 else 0.0


async def _const(value):
    return value


async def _compute_at_risk_students(db, now: datetime) -> tuple[list[dict], dict]:
    """Compute at-risk student list and dataset-wide risk summary."""
    active_session = await db["sessions"].find_one({"isActive": True})
    if not active_session:
        return [], {
            "totalFlagged": 0,
            "highRisk": 0,
            "mediumRisk": 0,
            "lowRisk": 0,
            "unpaidDuesCount": 0,
            "inactive14dCount": 0,
            "noStudyGroupCount": 0,
        }

    session_id = str(active_session["_id"])

    mandatory_payments, enrollments, groups = await asyncio.gather(
        db["payments"].find({"sessionId": session_id, "mandatory": True}).to_list(length=100),
        db["enrollments"].find({"sessionId": session_id, "isActive": True}).to_list(length=5000),
        # study_groups uses isOpen, NOT isActive
        db["study_groups"].find({}, {"members.userId": 1}).to_list(length=1000),
    )

    mandatory_paid_sets = [
        {str(x) for x in p.get("paidBy", [])}
        for p in mandatory_payments
    ]

    student_ids = list(dict.fromkeys(
        str(sid)
        for enr in enrollments
        if (sid := enr.get("studentId") or enr.get("userId"))
    ))

    if not student_ids:
        return [], {
            "totalFlagged": 0,
            "highRisk": 0,
            "mediumRisk": 0,
            "lowRisk": 0,
            "unpaidDuesCount": 0,
            "inactive14dCount": 0,
            "noStudyGroupCount": 0,
        }

    object_ids = [ObjectId(sid) for sid in student_ids if ObjectId.is_valid(sid)]
    users_cursor = db["users"].find(
        {"_id": {"$in": object_ids}},
        {
            "firstName": 1,
            "lastName": 1,
            "email": 1,
            "currentLevel": 1,
            "lastLogin": 1,
            "lastSeenAt": 1,
            "profilePictureUrl": 1,
            "profilePhotoURL": 1,
        },
    )
    users = {str(u["_id"]): u async for u in users_cursor}

    users_in_groups: set[str] = set()
    for g in groups:
        for m in g.get("members", []) or []:
            uid = m.get("userId") if isinstance(m, dict) else m
            if uid:
                users_in_groups.add(str(uid))

    at_risk_list: list[dict] = []
    high_risk = 0
    medium_risk = 0
    low_risk = 0
    unpaid_dues_count = 0
    inactive_14d_count = 0
    no_study_group_count = 0

    for uid_str in student_ids:
        user = users.get(uid_str)
        if not user:
            continue

        risk_score = 0
        risk_factors: list[str] = []

        unpaid_count = sum(1 for paid_set in mandatory_paid_sets if uid_str not in paid_set)
        if unpaid_count > 0:
            risk_score += unpaid_count * 15
            risk_factors.append(f"{unpaid_count} unpaid mandatory due(s)")
            unpaid_dues_count += 1

        last_seen = _parse_datetime(user.get("lastSeenAt") or user.get("lastLogin"))
        if not last_seen:
            risk_score += 40
            risk_factors.append("Never logged in")
            inactive_14d_count += 1
        else:
            days_inactive = (now - last_seen).days
            if days_inactive >= 14:
                risk_score += 30
                risk_factors.append(f"Inactive for {days_inactive} days")
                inactive_14d_count += 1

        if uid_str not in users_in_groups:
            risk_score += 10
            risk_factors.append("Not in any study group")
            no_study_group_count += 1

        if risk_score <= 0:
            continue

        if risk_score >= 40:
            risk_level = "High"
            high_risk += 1
        elif risk_score >= 20:
            risk_level = "Medium"
            medium_risk += 1
        else:
            risk_level = "Low"
            low_risk += 1

        at_risk_list.append({
            "id": uid_str,
            "firstName": user.get("firstName", "Unknown"),
            "lastName": user.get("lastName", "Student"),
            "email": user.get("email", ""),
            "level": user.get("currentLevel", "N/A"),
            "profileUrl": user.get("profilePictureUrl") or user.get("profilePhotoURL"),
            "riskScore": risk_score,
            "riskLevel": risk_level,
            "riskFactors": risk_factors,
            "lastLogin": last_seen.isoformat() if last_seen else None,
        })

    at_risk_list.sort(key=lambda x: x["riskScore"], reverse=True)

    summary = {
        "totalFlagged": len(at_risk_list),
        "highRisk": high_risk,
        "mediumRisk": medium_risk,
        "lowRisk": low_risk,
        "unpaidDuesCount": unpaid_dues_count,
        "inactive14dCount": inactive_14d_count,
        "noStudyGroupCount": no_study_group_count,
    }
    return at_risk_list, summary


@router.get("/overview")
async def get_analytics_overview(
    range_days: int = Query(30, ge=7, le=365),
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("admin:dashboard")),
):
    """
    Comprehensive multi-domain executive analytics snapshot across Growth,
    Finance, Engagement, Programs/Operations, and Early Warning Risk.
    """
    cache_key = f"analytics_overview:{range_days}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    db = get_database()
    now = datetime.now(timezone.utc)
    range_start = now - timedelta(days=range_days)
    day_1_ago = now - timedelta(days=1)
    day_7_ago = now - timedelta(days=7)
    day_30_ago = now - timedelta(days=30)
    six_months_ago = now - timedelta(days=180)

    active_session = await db["sessions"].find_one({"isActive": True})
    session_id = str(active_session["_id"]) if active_session else None
    session_name = active_session.get("name") if active_session else None

    # Fetch core collections in parallel
    (
        users_docs,
        active_enrollments_count,
        payments_docs,
        events_docs,
        announcements_docs,
        resources_docs,
        study_groups_docs,
        direct_messages_range,
        ai_active_range,
        growth_agg,
        press_agg,
        pending_transfers_agg,
        expenses_agg,
        monthly_expenses_agg,
        iepod_regs_by_phase,
        iepod_teams_count,
        iepod_quiz_agg,
        timp_apps_count,
        timp_active_pairs_count,
        timp_rating_agg,
        custom_units_count,
        team_apps_total,
        team_apps_pending,
        team_tasks_total,
        team_tasks_done,
        contact_total,
        contact_unread,
        contact_replied,
        mod_reports_total,
        mod_reports_open,
        active_mutes_count,
        alumni_opps_open,
        alumni_mentorship_total,
        alumni_mentorship_accepted,
        alumni_donations_agg,
        risk_result,
    ) = await asyncio.gather(
        # Users projection for accurate demographics, onboarding, DAU/WAU/MAU & daily signups
        db["users"].find(
            {},
            {
                "role": 1,
                "currentLevel": 1,
                "isExternalStudent": 1,
                "department": 1,
                "gender": 1,
                "sex": 1,
                "hasCompletedOnboarding": 1,
                "emailVerified": 1,
                "alumniVerificationStatus": 1,
                "createdAt": 1,
                "lastLogin": 1,
                "lastSeenAt": 1,
            },
        ).to_list(length=20000),
        db["enrollments"].count_documents({"sessionId": session_id, "isActive": True}) if session_id else _const(0),
        db["payments"].find({"sessionId": session_id}).to_list(length=300) if session_id else _const([]),
        db["events"].find(
            {"sessionId": session_id} if session_id else {},
            {"registrations": 1, "attendees": 1},
        ).to_list(length=1000),
        db["announcements"].find(
            {"sessionId": session_id} if session_id else {},
            {"readBy": 1},
        ).to_list(length=1000),
        db["resources"].find(
            {},
            {"isApproved": 1, "viewCount": 1, "createdAt": 1},
        ).to_list(length=5000),
        db["study_groups"].find({}, {"members": 1}).to_list(length=1000),
        db["direct_messages"].count_documents({"createdAt": {"$gte": range_start}}),
        db["ai_rate_limits"].count_documents({"updatedAt": {"$gte": range_start}}),
        db["growth_data"].aggregate([
            {"$group": {"_id": "$tool", "users": {"$addToSet": "$userId"}}},
            {"$project": {"_id": 1, "count": {"$size": "$users"}}},
            {"$sort": {"count": -1}},
        ]).to_list(length=20),
        db["press_articles"].aggregate([
            {"$match": {"status": "published"}},
            {"$group": {"_id": None, "count": {"$sum": 1}, "views": {"$sum": {"$ifNull": ["$viewCount", 0]}}}},
        ]).to_list(length=1),
        db["bankTransfers"].aggregate([
            {"$match": {"status": "pending", **({"sessionId": session_id} if session_id else {})}},
            {"$group": {"_id": None, "count": {"$sum": 1}, "total": {"$sum": "$amount"}}},
        ]).to_list(length=1),
        db["expenses"].aggregate([
            {"$match": {"sessionId": session_id}} if session_id else {"$match": {}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
        ]).to_list(length=1),
        db["expenses"].aggregate([
            {"$match": {"date": {"$gte": six_months_ago}, **({"sessionId": session_id} if session_id else {})}},
            {"$group": {"_id": {"$dateToString": {"format": "%Y-%m", "date": "$date"}}, "amount": {"$sum": "$amount"}}},
            {"$sort": {"_id": 1}},
        ]).to_list(length=12),
        db["iepod_registrations"].aggregate([
            {"$match": {"sessionId": session_id}} if session_id else {"$match": {}},
            {"$group": {"_id": {"$ifNull": ["$phase", "unknown"]}, "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]).to_list(length=20),
        db["iepod_teams"].count_documents({"sessionId": session_id} if session_id else {}),
        db["iepod_quiz_responses"].aggregate([
            {"$group": {"_id": None, "count": {"$sum": 1}, "avgPct": {"$avg": "$percentage"}}},
        ]).to_list(length=1),
        db["timpApplications"].count_documents({"sessionId": session_id} if session_id else {}),
        db["timpPairs"].count_documents({"status": "active", **({"sessionId": session_id} if session_id else {})}),
        db["timpFeedback"].aggregate([
            {"$match": {"rating": {"$ne": None}}},
            {"$group": {"_id": None, "avg": {"$avg": "$rating"}}},
        ]).to_list(length=1),
        db["custom_units"].count_documents({"isActive": {"$ne": False}}),
        db["unit_applications"].count_documents({"sessionId": session_id} if session_id else {}),
        db["unit_applications"].count_documents({"status": "pending", **({"sessionId": session_id} if session_id else {})}),
        db["unit_tasks"].count_documents({"sessionId": session_id} if session_id else {}),
        db["unit_tasks"].count_documents({"status": "completed", **({"sessionId": session_id} if session_id else {})}),
        db["contact_messages"].count_documents({}),
        db["contact_messages"].count_documents({"status": {"$in": ["unread", "new", None]}}),
        db["contact_messages"].count_documents({"status": "replied"}),
        db["dm_reports"].count_documents({}),
        db["dm_reports"].count_documents({"status": {"$ne": "reviewed"}}),
        db["dm_mutes"].count_documents({"mutedUntil": {"$gt": now}}),
        db["alumni_opportunities"].count_documents({"isOpen": {"$ne": False}}),
        db["alumni_mentorship_requests"].count_documents({}),
        db["alumni_mentorship_requests"].count_documents({"status": {"$in": ["accepted", "completed"]}}),
        db["bachsTransactions"].aggregate([
            {"$match": {"type": "alumni_donation", "status": {"$in": ["verified", "success"]}}},
            {"$group": {"_id": None, "count": {"$sum": 1}, "total": {"$sum": "$amount"}}},
        ]).to_list(length=1),
        _compute_at_risk_students(db, now),
    )

    # ── Growth & Demographics aggregation ──
    students_count = 0
    ipe_students = 0
    external_students = 0
    alumni_count = 0
    verified_alumni = 0
    pending_alumni = 0
    staff_count = 0
    onboarded_count = 0
    email_verified_count = 0
    dau = 0
    wau = 0
    mau = 0
    inactive_30d = 0
    new_in_range = 0
    cohort_counts: dict[str, int] = {}
    gender_counts: dict[str, int] = {}
    daily_reg_map: dict[str, int] = {}

    for u in users_docs:
        role = str(u.get("role") or "student").lower()
        lvl = _normalize_level(u.get("currentLevel"))
        if u.get("hasCompletedOnboarding"):
            onboarded_count += 1
        if u.get("emailVerified"):
            email_verified_count += 1

        if role in ("admin", "exco"):
            staff_count += 1

        if lvl == "Alumni":
            alumni_count += 1
            av = u.get("alumniVerificationStatus")
            if av == "verified":
                verified_alumni += 1
            elif av == "pending":
                pending_alumni += 1
        elif role == "student" or lvl in ("100L", "200L", "300L", "400L", "500L"):
            students_count += 1
            if u.get("isExternalStudent") is True:
                external_students += 1
            else:
                ipe_students += 1

        cohort_counts[lvl] = cohort_counts.get(lvl, 0) + 1
        g = str(u.get("gender") or u.get("sex") or "Unspecified").strip().title()
        if g not in ("Male", "Female"):
            g = "Unspecified"
        gender_counts[g] = gender_counts.get(g, 0) + 1

        created = _parse_datetime(u.get("createdAt"))
        if created and created >= range_start:
            new_in_range += 1
            dkey = created.strftime("%Y-%m-%d")
            daily_reg_map[dkey] = daily_reg_map.get(dkey, 0) + 1

        last_seen = _parse_datetime(u.get("lastSeenAt") or u.get("lastLogin"))
        if last_seen:
            if last_seen >= day_1_ago:
                dau += 1
            if last_seen >= day_7_ago:
                wau += 1
            if last_seen >= day_30_ago:
                mau += 1
            else:
                inactive_30d += 1
        else:
            inactive_30d += 1

    # Fill continuous daily registration series (capped nicely at 60 points for chart clarity)
    chart_days = min(range_days, 60)
    daily_registrations = []
    for offset in range(chart_days - 1, -1, -1):
        d = (now - timedelta(days=offset)).strftime("%Y-%m-%d")
        daily_registrations.append({"date": d, "count": daily_reg_map.get(d, 0)})

    level_order = ["100L", "200L", "300L", "400L", "500L", "Alumni", "Unset"]
    cohort_distribution = [
        {"level": lvl, "count": cohort_counts[lvl]}
        for lvl in level_order
        if cohort_counts.get(lvl, 0) > 0
    ]
    for lvl, cnt in sorted(cohort_counts.items()):
        if lvl not in level_order and cnt > 0:
            cohort_distribution.append({"level": lvl, "count": cnt})

    # ── Finance & Cashflow aggregation ──
    payment_ids = [str(p["_id"]) for p in payments_docs]
    paystack_total = 0.0
    bachs_total = 0.0
    bt_approved_total = 0.0
    monthly_rev_map: dict[str, float] = {}

    if session_id:
        bt_pipeline = [
            {"$match": {"status": "approved", "sessionId": session_id}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
        ]
        bt_monthly_pipeline = [
            {"$match": {"status": "approved", "sessionId": session_id, "createdAt": {"$gte": six_months_ago}}},
            {"$group": {"_id": {"$dateToString": {"format": "%Y-%m", "date": "$createdAt"}}, "total": {"$sum": "$amount"}}},
        ]
        ps_pipeline = [
            {"$match": {"status": "success", "paymentId": {"$in": payment_ids}}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
        ]
        ps_monthly_pipeline = [
            {"$match": {"status": "success", "paymentId": {"$in": payment_ids}, "createdAt": {"$gte": six_months_ago}}},
            {"$group": {"_id": {"$dateToString": {"format": "%Y-%m", "date": "$createdAt"}}, "total": {"$sum": "$amount"}}},
        ]
        bc_pipeline = [
            {"$match": {"status": {"$in": ["verified", "success"]}, "paymentId": {"$in": payment_ids}}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
        ]
        bc_monthly_pipeline = [
            {"$match": {"status": {"$in": ["verified", "success"]}, "paymentId": {"$in": payment_ids}, "createdAt": {"$gte": six_months_ago}}},
            {"$group": {"_id": {"$dateToString": {"format": "%Y-%m", "date": "$createdAt"}}, "total": {"$sum": "$amount"}}},
        ]

        bt_res, bt_m, ps_res, ps_m, bc_res, bc_m = await asyncio.gather(
            db["bankTransfers"].aggregate(bt_pipeline).to_list(length=1),
            db["bankTransfers"].aggregate(bt_monthly_pipeline).to_list(length=12),
            db["paystackTransactions"].aggregate(ps_pipeline).to_list(length=1) if payment_ids else _const([]),
            db["paystackTransactions"].aggregate(ps_monthly_pipeline).to_list(length=12) if payment_ids else _const([]),
            db["bachsTransactions"].aggregate(bc_pipeline).to_list(length=1) if payment_ids else _const([]),
            db["bachsTransactions"].aggregate(bc_monthly_pipeline).to_list(length=12) if payment_ids else _const([]),
        )
        bt_approved_total = float(bt_res[0]["total"]) if bt_res else 0.0
        paystack_total = float(ps_res[0]["total"]) if ps_res else 0.0
        bachs_total = float(bc_res[0]["total"]) if bc_res else 0.0
        for bucket in (bt_m, ps_m, bc_m):
            for doc in bucket:
                mkey = doc.get("_id")
                if mkey:
                    monthly_rev_map[mkey] = monthly_rev_map.get(mkey, 0.0) + float(doc.get("total") or 0)

    total_collected = paystack_total + bachs_total + bt_approved_total
    total_expenses = float(expenses_agg[0]["total"]) if expenses_agg else 0.0
    target_students = max(active_enrollments_count, 1)
    expected_mandatory = 0.0
    dues_breakdown = []
    for p in payments_docs:
        amt = float(p.get("amount") or 0)
        is_mandatory = bool(p.get("mandatory", True))
        paid_count = len(p.get("paidBy") or [])
        if is_mandatory:
            expected_mandatory += amt * target_students
        dues_breakdown.append({
            "id": str(p["_id"]),
            "title": p.get("title", "Untitled Due"),
            "amount": amt,
            "mandatory": is_mandatory,
            "category": p.get("category", "General"),
            "paidCount": paid_count,
            "targetCount": active_enrollments_count,
            "rate": _pct(paid_count, active_enrollments_count),
        })
    dues_breakdown.sort(key=lambda d: (not d["mandatory"], -d["paidCount"]))

    monthly_exp_map = {doc["_id"]: float(doc.get("amount") or 0) for doc in monthly_expenses_agg if doc.get("_id")}
    # Build continuous 6-month cashflow timeline
    monthly_cashflow = []
    for i in range(5, -1, -1):
        # approximate previous months reliably
        yr = now.year
        mo = now.month - i
        while mo <= 0:
            mo += 12
            yr -= 1
        mkey = f"{yr:04d}-{mo:02d}"
        monthly_cashflow.append({
            "month": mkey,
            "revenue": round(monthly_rev_map.get(mkey, 0.0), 2),
            "expenses": round(monthly_exp_map.get(mkey, 0.0), 2),
        })

    # ── Engagement & Content ──
    sg_members_unique: set[str] = set()
    for g in study_groups_docs:
        for m in g.get("members") or []:
            uid = m.get("userId") if isinstance(m, dict) else m
            if uid:
                sg_members_unique.add(str(uid))

    resources_total = len(resources_docs)
    resources_pending = sum(1 for r in resources_docs if r.get("isApproved") is False)
    resources_views = sum(int(r.get("viewCount") or 0) for r in resources_docs)
    resources_in_range = sum(
        1 for r in resources_docs
        if (dt := _parse_datetime(r.get("createdAt"))) and dt >= range_start
    )

    ann_total = len(announcements_docs)
    if ann_total > 0 and active_enrollments_count > 0:
        avg_reads = sum(len(a.get("readBy") or []) for a in announcements_docs) / ann_total
        ann_avg_read_rate = min(100.0, _pct(avg_reads, active_enrollments_count))
    else:
        ann_avg_read_rate = 0.0

    # ── Programs & Operations ──
    events_rsvps = sum(len(e.get("registrations") or []) for e in events_docs)
    events_checked_in = sum(len(e.get("attendees") or []) for e in events_docs)

    iepod_total = sum(int(d["count"]) for d in iepod_regs_by_phase)
    iepod_by_phase = [{"phase": str(d["_id"]), "count": int(d["count"])} for d in iepod_regs_by_phase]

    _, risk_summary = risk_result
    total_accounts = len(users_docs)

    result = {
        "meta": {
            "activeSessionId": session_id,
            "activeSessionName": session_name,
            "rangeDays": range_days,
            "generatedAt": now.isoformat(),
        },
        "growth": {
            "totalAccounts": total_accounts,
            "studentsCount": students_count,
            "ipeStudents": ipe_students,
            "externalStudents": external_students,
            "alumniCount": alumni_count,
            "verifiedAlumni": verified_alumni,
            "pendingAlumni": pending_alumni,
            "staffCount": staff_count,
            "enrolledActiveSession": active_enrollments_count,
            "enrollmentRate": _pct(active_enrollments_count, students_count),
            "onboardedCount": onboarded_count,
            "onboardingRate": _pct(onboarded_count, total_accounts),
            "emailVerifiedCount": email_verified_count,
            "emailVerifiedRate": _pct(email_verified_count, total_accounts),
            "newAccountsInRange": new_in_range,
            "dailyRegistrations": daily_registrations,
            "cohortDistribution": cohort_distribution,
            "genderBreakdown": [{"gender": k, "count": v} for k, v in sorted(gender_counts.items())],
        },
        "finance": {
            "totalCollected": round(total_collected, 2),
            "onlinePaystack": round(paystack_total, 2),
            "onlineBachs": round(bachs_total, 2),
            "bankTransferApproved": round(bt_approved_total, 2),
            "pendingTransfersCount": int(pending_transfers_agg[0]["count"]) if pending_transfers_agg else 0,
            "pendingTransfersAmount": float(pending_transfers_agg[0]["total"]) if pending_transfers_agg else 0.0,
            "expectedMandatoryRevenue": round(expected_mandatory, 2),
            "mandatoryCollectionRate": _pct(total_collected, expected_mandatory),
            "totalExpenses": round(total_expenses, 2),
            "netBalance": round(total_collected - total_expenses, 2),
            "duesBreakdown": dues_breakdown,
            "monthlyCashflow": monthly_cashflow,
        },
        "engagement": {
            "dau": dau,
            "wau": wau,
            "mau": mau,
            "stickinessPct": _pct(dau, mau),
            "inactive30dCount": inactive_30d,
            "studyGroupsTotal": len(study_groups_docs),
            "studyGroupsMembersUnique": len(sg_members_unique),
            "resourcesTotal": resources_total,
            "resourcesPending": resources_pending,
            "resourcesViewsTotal": resources_views,
            "resourcesUploadedInRange": resources_in_range,
            "announcementsTotal": ann_total,
            "announcementsAvgReadRate": ann_avg_read_rate,
            "directMessagesInRange": int(direct_messages_range),
            "aiActiveUsersInRange": int(ai_active_range),
            "pressPublished": int(press_agg[0]["count"]) if press_agg else 0,
            "pressTotalViews": int(press_agg[0]["views"]) if press_agg else 0,
            "growthToolUsage": [
                {"tool": str(doc["_id"] or "unknown"), "users": int(doc["count"])}
                for doc in growth_agg
            ],
        },
        "programs": {
            "eventsTotal": len(events_docs),
            "eventsRsvpsTotal": events_rsvps,
            "eventsCheckedInTotal": events_checked_in,
            "eventsAttendanceRate": _pct(events_checked_in, events_rsvps),
            "iepodRegistrations": iepod_total,
            "iepodTeams": int(iepod_teams_count),
            "iepodByPhase": iepod_by_phase,
            "iepodQuizResponses": int(iepod_quiz_agg[0]["count"]) if iepod_quiz_agg else 0,
            "iepodQuizAvgPct": round(float(iepod_quiz_agg[0]["avgPct"] or 0), 1) if iepod_quiz_agg else 0.0,
            "timpApplications": int(timp_apps_count),
            "timpActivePairs": int(timp_active_pairs_count),
            "timpAvgRating": round(float(timp_rating_agg[0]["avg"] or 0), 2) if timp_rating_agg else 0.0,
            "teamsTotal": int(custom_units_count),
            "teamAppsPending": int(team_apps_pending),
            "teamAppsTotal": int(team_apps_total),
            "teamTasksCompleted": int(team_tasks_done),
            "teamTasksTotal": int(team_tasks_total),
            "contactTotal": int(contact_total),
            "contactUnread": int(contact_unread),
            "contactReplyRate": _pct(contact_replied, contact_total),
            "moderationReportsOpen": int(mod_reports_open),
            "moderationReportsTotal": int(mod_reports_total),
            "activeMutes": int(active_mutes_count),
            "alumniOpportunitiesOpen": int(alumni_opps_open),
            "alumniMentorshipTotal": int(alumni_mentorship_total),
            "alumniMentorshipAcceptedRate": _pct(alumni_mentorship_accepted, alumni_mentorship_total),
            "alumniDonationsVerifiedTotal": float(alumni_donations_agg[0]["total"]) if alumni_donations_agg else 0.0,
            "alumniDonationsCount": int(alumni_donations_agg[0]["count"]) if alumni_donations_agg else 0,
        },
        "riskSummary": risk_summary,
    }

    await cache_set(cache_key, result, ttl=60)
    return result


@router.get("/at-risk-students")
async def get_at_risk_students(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=200),
    risk_level: Optional[str] = Query(None, description="Filter by High, Medium, or Low"),
    search: Optional[str] = Query(None, description="Filter by student name or email"),
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("admin:dashboard")),
):
    """
    Fetch students who are 'at risk' based on unpaid mandatory dues,
    inactivity (lastSeenAt/lastLogin >= 14 days), and study group membership.
    """
    cache_key = f"analytics:at_risk:{skip}:{limit}:{(risk_level or 'all').strip().lower()}:{(search or '').strip().lower()}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return cached

    db = get_database()
    now = datetime.now(timezone.utc)
    at_risk_list, summary = await _compute_at_risk_students(db, now)

    filtered = at_risk_list
    if risk_level and risk_level.strip().lower() in ("high", "medium", "low"):
        rl = risk_level.strip().capitalize()
        filtered = [s for s in filtered if s["riskLevel"] == rl]
    if search and search.strip():
        q = search.strip().lower()
        filtered = [
            s for s in filtered
            if q in f"{s['firstName']} {s['lastName']} {s['email']} {s['level']}".lower()
        ]

    total = len(filtered)
    paginated_list = filtered[skip : skip + limit]
    result = {
        "students": paginated_list,
        "total": total,
        "summary": summary,
    }
    await cache_set(cache_key, result, ttl=60)
    return result
