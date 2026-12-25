"""
Alumni Ecosystem Router

Connects three pillars without clutter:
1. Alumni Network & Global Career Identity (/directory, /public-spotlight)
2. Undergraduate Campus Pulse & 1:1 Mentorship Requests (/campus-pulse, /mentorship-requests)
3. Alumni-Posted Opportunities & Outside-World Partnerships (/opportunities, /external-inquiry)
"""

from __future__ import annotations

import logging
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Literal, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, EmailStr, Field

from app.core.rate_limiting import limiter
from app.core.sanitization import sanitize_string, validate_no_scripts
from app.core.security import get_current_user
from app.core.error_handling import fire_and_forget
from app.core.email import (
    send_mentorship_update_email,
    send_opportunity_alert_email,
    EmailTemplate,
    get_email_service,
)
from app.db import get_database
from app.routers.notifications import create_notification, create_bulk_notifications

logger = logging.getLogger("iesa_backend")

router = APIRouter()

ALUMNI_LEVELS = ["Alumni", "alumni", "ALUMNI", "Graduated", "graduated", "600L", "700L"]


def _is_alumni_user(user: dict) -> bool:
    level = str(user.get("currentLevel") or "").strip().lower()
    return level in {"alumni", "graduated", "600l", "700l"}


def _is_verified_alumni(user: dict) -> bool:
    if not _is_alumni_user(user):
        return False
    return user.get("alumniVerificationStatus") not in ("pending", "rejected")


def _require_verified_alumni(user: dict) -> None:
    if user.get("role") in ("admin", "exco"):
        return
    if not _is_alumni_user(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only verified alumni or department executives can perform this action.",
        )
    status_val = user.get("alumniVerificationStatus")
    if status_val == "pending":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your alumni profile is awaiting verification by UI IPE Alumni Relations.",
        )
    if status_val == "rejected":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your alumni verification was declined. Contact the UI IPE secretariat for assistance.",
        )


def _is_opportunity_expired(deadline: Optional[str]) -> bool:
    if not deadline or not str(deadline).strip():
        return False
    raw = str(deadline).strip()[:10]
    try:
        from datetime import date as date_type
        d = date_type.fromisoformat(raw)
        return d < datetime.now(timezone.utc).date()
    except ValueError:
        return False


def _clean_optional_url(raw: Optional[str], max_length: int = 300) -> Optional[str]:
    if not raw:
        return None
    cleaned = sanitize_string(raw.strip(), max_length=max_length)
    if not cleaned:
        return None
    if not validate_no_scripts(cleaned):
        raise HTTPException(status_code=400, detail="Invalid URL input")
    if not re.match(r"^https?://", cleaned, flags=re.IGNORECASE):
        cleaned = f"https://{cleaned}"
    return cleaned


def _safe_oid(value: str, label: str = "ID") -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")
    return ObjectId(value)


def _serialize_alumni_profile(
    doc: dict,
    include_private_contact: bool = False,
    viewer_id: Optional[str] = None,
    monthly_used_map: Optional[dict[str, int]] = None,
) -> dict:
    uid = str(doc["_id"])
    cap = int(doc.get("monthlyMentorshipCap") or 4)
    used = (monthly_used_map or {}).get(uid, 0)
    show_email = bool(doc.get("showEmailInDirectory", False))
    is_self = bool(viewer_id and viewer_id == uid)

    item = {
        "id": uid,
        "firstName": doc.get("firstName", ""),
        "lastName": doc.get("lastName", ""),
        "currentLevel": doc.get("currentLevel", "Alumni"),
        "admissionYear": doc.get("admissionYear"),
        "graduationYear": doc.get("graduationYear"),
        "department": doc.get("department", "Industrial Engineering"),
        "profilePictureUrl": doc.get("profilePictureUrl"),
        "openToMentorship": bool(doc.get("openToMentorship", False)),
        "openToReferrals": bool(doc.get("openToReferrals", False)),
        "publicSpotlightOptIn": bool(doc.get("publicSpotlightOptIn", False)),
        "showEmailInDirectory": show_email,
        "bookingUrl": doc.get("bookingUrl"),
        "monthlyMentorshipCap": cap,
        "monthlyMentorshipUsed": used,
        "remainingMentorshipSlots": max(0, cap - used),
        "alumniVerificationStatus": doc.get("alumniVerificationStatus") or "verified",
        "mentorshipBio": doc.get("mentorshipBio"),
        "currentCompany": doc.get("currentCompany"),
        "currentRole": doc.get("currentRole"),
        "industry": doc.get("industry"),
        "location": doc.get("location"),
        "linkedinUrl": doc.get("linkedinUrl"),
        "portfolioUrl": doc.get("portfolioUrl"),
        "skills": doc.get("skills") or [],
        "bio": doc.get("bio"),
    }
    if is_self or (include_private_contact and show_email):
        item["email"] = doc.get("email")
    return item


# ── Pydantic Models ──────────────────────────────────────────────

OpportunityType = Literal[
    "SIWES / Internship",
    "Graduate Role",
    "Referral",
    "Research",
    "Scholarship",
]
WorkMode = Literal["Remote", "Hybrid", "On-site"]


class OpportunityCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=140)
    company: str = Field(..., min_length=2, max_length=120)
    opportunityType: OpportunityType
    location: str = Field(default="Nigeria / Remote", min_length=2, max_length=120)
    workMode: WorkMode = "Hybrid"
    description: str = Field(..., min_length=15, max_length=3000)
    applyUrl: Optional[str] = Field(None, max_length=300)
    contactEmail: Optional[EmailStr] = None
    deadline: Optional[str] = Field(None, max_length=40)
    referralAvailable: bool = True


class OpportunityUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=140)
    company: Optional[str] = Field(None, min_length=2, max_length=120)
    opportunityType: Optional[OpportunityType] = None
    location: Optional[str] = Field(None, min_length=2, max_length=120)
    workMode: Optional[WorkMode] = None
    description: Optional[str] = Field(None, min_length=15, max_length=3000)
    applyUrl: Optional[str] = Field(None, max_length=300)
    contactEmail: Optional[EmailStr] = None
    deadline: Optional[str] = Field(None, max_length=40)
    referralAvailable: Optional[bool] = None
    isOpen: Optional[bool] = None


class OpportunityInterestCreate(BaseModel):
    note: str = Field(..., min_length=10, max_length=1000)
    portfolioUrl: Optional[str] = Field(None, max_length=300)


class MentorshipRequestCreate(BaseModel):
    alumniId: str = Field(..., min_length=12, max_length=64)
    topic: Literal[
        "Career Direction & Industry Prep",
        "SIWES & Internship Strategy",
        "CV & Portfolio Review",
        "Graduate School & Scholarships",
        "Company Referral Chat",
    ]
    preferredFormat: Literal["Virtual Call", "WhatsApp / Chat", "Email Thread"] = "Virtual Call"
    message: str = Field(..., min_length=15, max_length=1200)


class MentorshipRequestAction(BaseModel):
    status: Literal["accepted", "declined", "cancelled", "completed"]
    responseNote: Optional[str] = Field(None, max_length=1000)
    meetingLink: Optional[str] = Field(None, max_length=300)


class MeetingLinkUpdate(BaseModel):
    meetingLink: str = Field(..., min_length=6, max_length=300)
    meetingNote: Optional[str] = Field(None, max_length=300)


class OpportunityAlertPreferencesUpdate(BaseModel):
    opportunityTypes: list[str] = Field(default_factory=list, max_length=10)
    industries: list[str] = Field(default_factory=list, max_length=15)
    workModes: list[str] = Field(default_factory=list, max_length=5)
    emailEnabled: bool = True
    inAppEnabled: bool = True


class ExternalPartnerInquiry(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    organization: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    inquiryType: Literal[
        "Hire UI IPE Graduates",
        "SIWES / Internship Slots",
        "Sponsor Cohort or Event",
        "Alumni Re-connection",
    ]
    message: str = Field(..., min_length=15, max_length=3000)


# ── 1. Alumni Directory (Authenticated Students + Alumni) ────────

@router.get("/directory")
async def get_alumni_directory(
    search: Optional[str] = Query(None, max_length=100),
    industry: Optional[str] = Query(None, max_length=100),
    graduation_year: Optional[int] = Query(None, ge=1980, le=2035),
    open_to_mentorship: Optional[bool] = None,
    open_to_referrals: Optional[bool] = None,
    mentors_only: Optional[bool] = None,
    referrals_only: Optional[bool] = None,
    current_user: dict = Depends(get_current_user),
):
    """
    Fetch verified alumni for both the Alumni Network and Student Alumni Bridge.
    Respects email visibility preferences and computes live monthly mentorship capacity.
    """
    db = get_database()

    want_mentors = (open_to_mentorship is True) or (mentors_only is True)
    want_referrals = (open_to_referrals is True) or (referrals_only is True)

    query: dict = {
        "currentLevel": {"$in": ALUMNI_LEVELS},
        "isActive": {"$ne": False},
        "alumniVerificationStatus": {"$nin": ["pending", "rejected"]},
    }

    if industry and industry.strip().lower() != "all":
        query["industry"] = {"$regex": f"^{re.escape(industry.strip())}$", "$options": "i"}
    if graduation_year is not None:
        query["graduationYear"] = graduation_year
    if want_mentors:
        query["openToMentorship"] = True
    if want_referrals:
        query["openToReferrals"] = True
    if search and search.strip():
        raw_search = search.strip()
        escaped = re.escape(raw_search)
        or_clauses: list[dict] = [
            {"firstName": {"$regex": escaped, "$options": "i"}},
            {"lastName": {"$regex": escaped, "$options": "i"}},
            {"currentCompany": {"$regex": escaped, "$options": "i"}},
            {"currentRole": {"$regex": escaped, "$options": "i"}},
            {"industry": {"$regex": escaped, "$options": "i"}},
            {"location": {"$regex": escaped, "$options": "i"}},
            {"skills": {"$regex": escaped, "$options": "i"}},
        ]
        if raw_search.isdigit() and 1980 <= int(raw_search) <= 2035:
            or_clauses.append({"graduationYear": int(raw_search)})
        query["$or"] = or_clauses

    cursor = db.users.find(
        query,
        {
            "_id": 1,
            "firstName": 1,
            "lastName": 1,
            "currentLevel": 1,
            "admissionYear": 1,
            "graduationYear": 1,
            "department": 1,
            "profilePictureUrl": 1,
            "openToMentorship": 1,
            "openToReferrals": 1,
            "publicSpotlightOptIn": 1,
            "showEmailInDirectory": 1,
            "bookingUrl": 1,
            "monthlyMentorshipCap": 1,
            "alumniVerificationStatus": 1,
            "mentorshipBio": 1,
            "currentCompany": 1,
            "currentRole": 1,
            "industry": 1,
            "location": 1,
            "linkedinUrl": 1,
            "portfolioUrl": 1,
            "skills": 1,
            "bio": 1,
            "email": 1,
        },
    ).sort([("openToMentorship", -1), ("openToReferrals", -1), ("graduationYear", -1), ("firstName", 1)])

    alumni_list = await cursor.to_list(length=1000)

    # Compute accepted mentorship requests this calendar month for live remaining slots
    now = datetime.now(timezone.utc)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    monthly_used_map: dict[str, int] = {}
    if alumni_list:
        uid_strs = [str(a["_id"]) for a in alumni_list]
        agg = await db.alumni_mentorship_requests.aggregate([
            {
                "$match": {
                    "alumniId": {"$in": uid_strs},
                    "status": "accepted",
                    "updatedAt": {"$gte": month_start},
                }
            },
            {"$group": {"_id": "$alumniId", "count": {"$sum": 1}}},
        ]).to_list(length=1000)
        monthly_used_map = {row["_id"]: int(row["count"]) for row in agg}

    viewer_id = current_user.get("_id")
    return [
        _serialize_alumni_profile(
            item,
            include_private_contact=True,
            viewer_id=viewer_id,
            monthly_used_map=monthly_used_map,
        )
        for item in alumni_list
    ]


# ── 2. Public External Spotlight (No Auth Required) ──────────────

@router.get("/public-spotlight")
async def get_public_alumni_spotlight():
    """
    Public showcase connecting UI IPE Alumni to recruiters, employers, and prospective partners.
    Never exposes private email addresses, matric numbers, or phone numbers.
    """
    db = get_database()

    alumni_docs = await db.users.find(
        {
            "currentLevel": {"$in": ALUMNI_LEVELS},
            "isActive": {"$ne": False},
            "alumniVerificationStatus": {"$nin": ["pending", "rejected"]},
        },
        {
            "_id": 1,
            "firstName": 1,
            "lastName": 1,
            "currentLevel": 1,
            "admissionYear": 1,
            "graduationYear": 1,
            "department": 1,
            "profilePictureUrl": 1,
            "openToMentorship": 1,
            "openToReferrals": 1,
            "publicSpotlightOptIn": 1,
            "mentorshipBio": 1,
            "currentCompany": 1,
            "currentRole": 1,
            "industry": 1,
            "location": 1,
            "linkedinUrl": 1,
            "portfolioUrl": 1,
            "skills": 1,
            "bio": 1,
        },
    ).to_list(length=1000)

    opp_docs_all = (
        await db.alumni_opportunities.find(
            {"isOpen": True},
            {
                "_id": 1,
                "title": 1,
                "company": 1,
                "opportunityType": 1,
                "location": 1,
                "workMode": 1,
                "description": 1,
                "applyUrl": 1,
                "referralAvailable": 1,
                "deadline": 1,
                "postedByName": 1,
                "postedByGradYear": 1,
                "createdAt": 1,
            },
        )
        .sort("createdAt", -1)
        .limit(500)
        .to_list(length=500)
    )
    active_opps = [o for o in opp_docs_all if not _is_opportunity_expired(o.get("deadline"))]
    open_opportunities_count = len(active_opps)
    opp_docs = active_opps[:8]

    industries = Counter(
        (doc.get("industry") or "").strip()
        for doc in alumni_docs
        if (doc.get("industry") or "").strip()
    )
    locations = Counter(
        (doc.get("location") or "").strip()
        for doc in alumni_docs
        if (doc.get("location") or "").strip()
    )
    grad_years = sorted(
        {
            int(doc["graduationYear"])
            for doc in alumni_docs
            if doc.get("publicSpotlightOptIn") and doc.get("graduationYear")
        },
        reverse=True,
    )

    spotlight_profiles = [
        _serialize_alumni_profile(doc, include_private_contact=False)
        for doc in alumni_docs
        if doc.get("publicSpotlightOptIn")
    ]

    public_opps = [
        {
            "id": str(o["_id"]),
            "title": o.get("title"),
            "company": o.get("company"),
            "opportunityType": o.get("opportunityType"),
            "location": o.get("location"),
            "workMode": o.get("workMode"),
            "description": (o.get("description") or "")[:360],
            "applyUrl": o.get("applyUrl"),
            "referralAvailable": bool(o.get("referralAvailable", False)),
            "deadline": o.get("deadline"),
            "postedByName": o.get("postedByName"),
            "postedByGradYear": o.get("postedByGradYear"),
        }
        for o in opp_docs
    ]

    return {
        "metrics": {
            "totalAlumni": len(alumni_docs),
            "mentorsCount": sum(1 for d in alumni_docs if d.get("openToMentorship")),
            "referralsOpenCount": sum(1 for d in alumni_docs if d.get("openToReferrals")),
            "openOpportunitiesCount": open_opportunities_count,
            "spotlightCount": len(spotlight_profiles),
            "topIndustries": [{"name": k, "count": v} for k, v in industries.most_common(6)],
            "topLocations": [{"name": k, "count": v} for k, v in locations.most_common(6)],
            "gradYears": grad_years,
        },
        "spotlightProfiles": spotlight_profiles[:24],
        "publicOpportunities": public_opps,
    }


# ── 3. Undergraduate Campus Pulse (For Alumni Dashboard) ─────────

@router.get("/campus-pulse")
async def get_undergraduate_campus_pulse(current_user: dict = Depends(get_current_user)):
    """
    Feeds live departmental undergraduate activity directly into the Alumni Portal:
    - Current session conclusion / graduating 500L snapshot
    - Upcoming chapter events
    - Published Student Press dispatches
    - Pending 1:1 student mentorship requests for this user
    """
    db = get_database()
    now = datetime.now(timezone.utc)

    active_session = await db.sessions.find_one({"isActive": True})
    session_info = None
    upcoming_events = []

    if active_session:
        sid = str(active_session["_id"])
        sem2_end = active_session.get("semester2EndDate") or active_session.get("endDate")
        if sem2_end and sem2_end.tzinfo is None:
            sem2_end = sem2_end.replace(tzinfo=timezone.utc)
        is_concluded = bool(sem2_end and sem2_end < now)
        session_info = {
            "id": sid,
            "name": active_session.get("name"),
            "currentSemester": active_session.get("currentSemester", 2),
            "endDate": sem2_end.isoformat() if sem2_end else None,
            "isConcluded": is_concluded,
        }

        ev_cursor = (
            db.events.find(
                {"sessionId": sid, "date": {"$gte": now}},
                {"title": 1, "category": 1, "date": 1, "location": 1, "description": 1},
            )
            .sort("date", 1)
            .limit(4)
        )
        raw_events = await ev_cursor.to_list(length=4)
        upcoming_events = [
            {
                "id": str(ev["_id"]),
                "title": ev.get("title", ""),
                "category": ev.get("category", "General"),
                "date": ev.get("date").isoformat() if ev.get("date") else None,
                "location": ev.get("location", "UI Ibadan"),
                "description": (ev.get("description") or "")[:140],
            }
            for ev in raw_events
        ]

    press_cursor = (
        db.press_articles.find(
            {"status": "published"},
            {"title": 1, "slug": 1, "excerpt": 1, "category": 1, "publishedAt": 1, "authorName": 1},
        )
        .sort("publishedAt", -1)
        .limit(4)
    )
    raw_press = await press_cursor.to_list(length=4)
    recent_press = [
        {
            "id": str(p["_id"]),
            "title": p.get("title", ""),
            "slug": p.get("slug", ""),
            "excerpt": (p.get("excerpt") or "")[:150],
            "category": p.get("category", "Editorial"),
            "authorName": p.get("authorName", "IESA Press"),
            "publishedAt": p.get("publishedAt").isoformat() if p.get("publishedAt") else None,
        }
        for p in raw_press
    ]

    pending_incoming = await db.alumni_mentorship_requests.count_documents(
        {"alumniId": current_user["_id"], "status": "pending"}
    )
    open_opp_docs = await db.alumni_opportunities.find(
        {"isOpen": True},
        {"deadline": 1},
    ).to_list(length=1000)
    open_opps = sum(1 for o in open_opp_docs if not _is_opportunity_expired(o.get("deadline")))

    return {
        "activeSession": session_info,
        "upcomingEvents": upcoming_events,
        "recentPress": recent_press,
        "incomingMentorshipCount": pending_incoming,
        "openOpportunitiesCount": open_opps,
    }


# ── 4. Opportunities Board (Alumni Post -> Undergrads Apply) ─────

@router.get("/opportunities")
async def list_opportunities(
    opportunity_type: Optional[str] = Query(None, max_length=60),
    open_only: bool = Query(True),
    mine_only: bool = Query(False),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    query: dict = {}
    if open_only and not mine_only:
        query["isOpen"] = True
    if opportunity_type and opportunity_type.lower() != "all":
        query["opportunityType"] = opportunity_type
    if mine_only:
        query["postedById"] = current_user["_id"]

    docs = (
        await db.alumni_opportunities.find(query)
        .sort("createdAt", -1)
        .limit(200)
        .to_list(length=200)
    )

    opp_ids = [str(d["_id"]) for d in docs]
    interest_docs = []
    if opp_ids:
        interest_docs = await db.opportunity_interests.find(
            {"opportunityId": {"$in": opp_ids}},
            {"opportunityId": 1, "studentId": 1},
        ).to_list(length=2000)

    counts: Counter = Counter(i["opportunityId"] for i in interest_docs)
    applied_set = {i["opportunityId"] for i in interest_docs if i["studentId"] == current_user["_id"]}

    results = []
    for d in docs:
        is_expired = _is_opportunity_expired(d.get("deadline"))
        is_open = bool(d.get("isOpen", True)) and not is_expired
        if open_only and not mine_only and not is_open:
            continue
        results.append(
            {
                "id": str(d["_id"]),
                "title": d.get("title"),
                "company": d.get("company"),
                "opportunityType": d.get("opportunityType"),
                "location": d.get("location"),
                "workMode": d.get("workMode"),
                "description": d.get("description"),
                "applyUrl": d.get("applyUrl"),
                "contactEmail": d.get("contactEmail"),
                "deadline": d.get("deadline"),
                "referralAvailable": bool(d.get("referralAvailable", False)),
                "isOpen": is_open,
                "isExpired": is_expired,
                "postedById": d.get("postedById"),
                "postedByName": d.get("postedByName"),
                "postedByRole": d.get("postedByRole"),
                "postedByCompany": d.get("postedByCompany"),
                "postedByGradYear": d.get("postedByGradYear"),
                "applicantsCount": counts.get(str(d["_id"]), 0),
                "hasExpressedInterest": str(d["_id"]) in applied_set,
                "createdAt": d.get("createdAt").isoformat() if d.get("createdAt") else None,
            }
        )
    return results


@router.post("/opportunities", status_code=status.HTTP_201_CREATED)
async def create_opportunity(
    payload: OpportunityCreate,
    current_user: dict = Depends(get_current_user),
):
    _require_verified_alumni(current_user)

    title = sanitize_string(payload.title, max_length=140)
    company = sanitize_string(payload.company, max_length=120)
    location = sanitize_string(payload.location, max_length=120)
    description = sanitize_string(payload.description, max_length=3000)
    deadline = sanitize_string(payload.deadline, max_length=40) if payload.deadline else None
    apply_url = _clean_optional_url(payload.applyUrl)

    for text in (title, company, location, description, deadline or ""):
        if not validate_no_scripts(text):
            raise HTTPException(status_code=400, detail="Invalid input detected")

    now = datetime.now(timezone.utc)
    doc = {
        "title": title,
        "company": company,
        "opportunityType": payload.opportunityType,
        "location": location,
        "workMode": payload.workMode,
        "description": description,
        "applyUrl": apply_url,
        "contactEmail": str(payload.contactEmail).strip().lower() if payload.contactEmail else current_user.get("email"),
        "deadline": deadline,
        "referralAvailable": payload.referralAvailable,
        "isOpen": True,
        "postedById": current_user["_id"],
        "postedByName": f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip() or "IESA Alumnus",
        "postedByRole": current_user.get("currentRole"),
        "postedByCompany": current_user.get("currentCompany"),
        "postedByGradYear": current_user.get("graduationYear"),
        "createdAt": now,
        "updatedAt": now,
    }

    db = get_database()
    result = await db.alumni_opportunities.insert_one(doc)
    opp_id = str(result.inserted_id)

    # Dispatch Saved Search & Industry Alerts to matching students asynchronously
    async def _dispatch_opportunity_alerts() -> None:
        try:
            alerts = await db.alumni_opportunity_alerts.find(
                {"$or": [{"inAppEnabled": True}, {"emailEnabled": True}]}
            ).to_list(length=1000)
            if not alerts:
                return
            mentor_industry = str(current_user.get("industry") or "").lower()
            searchable = f"{title} {company} {description} {mentor_industry}".lower()
            in_app_ids: list[str] = []
            email_uid_list: list[str] = []

            for al in alerts:
                uid = str(al.get("userId") or "")
                if not uid or uid == current_user["_id"]:
                    continue
                types_filter = [t for t in (al.get("opportunityTypes") or []) if t]
                modes_filter = [m for m in (al.get("workModes") or []) if m]
                inds_filter = [i.lower() for i in (al.get("industries") or []) if i]

                if types_filter and payload.opportunityType not in types_filter:
                    continue
                if modes_filter and payload.workMode not in modes_filter:
                    continue
                if inds_filter and not any(ind in searchable for ind in inds_filter):
                    continue

                if al.get("inAppEnabled", True):
                    in_app_ids.append(uid)
                if al.get("emailEnabled", True):
                    email_uid_list.append(uid)

            if in_app_ids:
                await create_bulk_notifications(
                    user_ids=list(dict.fromkeys(in_app_ids)),
                    type="system",
                    title=f"Matching {payload.opportunityType}: {title}",
                    message=f"{company} ({payload.workMode}, {location}) posted by {doc['postedByName']}.",
                    link="/dashboard/alumni",
                    related_id=opp_id,
                )
            if email_uid_list:
                oids = [ObjectId(u) for u in list(dict.fromkeys(email_uid_list)) if ObjectId.is_valid(u)]
                if oids:
                    users_cur = await db.users.find(
                        {"_id": {"$in": oids}, "isActive": {"$ne": False}},
                        {"email": 1, "firstName": 1, "lastName": 1},
                    ).to_list(length=300)
                    for u in users_cur:
                        if u.get("email"):
                            s_name = f"{u.get('firstName', '')} {u.get('lastName', '')}".strip() or "Student"
                            await send_opportunity_alert_email(
                                to=u["email"],
                                student_name=s_name,
                                title=doc["title"],
                                company=doc["company"],
                                opportunity_type=doc["opportunityType"],
                                location=doc["location"],
                                work_mode=doc["workMode"],
                                posted_by=doc["postedByName"],
                                deadline=doc.get("deadline") or "",
                            )
        except Exception:
            logger.warning("Failed dispatching opportunity alerts", exc_info=True)

    fire_and_forget(_dispatch_opportunity_alerts())

    return {
        "id": opp_id,
        "title": doc["title"],
        "company": doc["company"],
        "opportunityType": doc["opportunityType"],
        "isOpen": True,
        "createdAt": now.isoformat(),
    }


@router.patch("/opportunities/{opp_id}")
async def update_opportunity(
    opp_id: str,
    payload: OpportunityUpdate,
    current_user: dict = Depends(get_current_user),
):
    oid = _safe_oid(opp_id, "opportunity ID")
    db = get_database()
    existing = await db.alumni_opportunities.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    if existing.get("postedById") != current_user["_id"] and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="You can only update your own opportunities")

    updates = payload.model_dump(exclude_unset=True)
    if "applyUrl" in updates:
        updates["applyUrl"] = _clean_optional_url(updates["applyUrl"])
    for key in ("title", "company", "location", "description", "deadline"):
        if key in updates and updates[key] is not None:
            cleaned = sanitize_string(updates[key], max_length=3000)
            if not validate_no_scripts(cleaned):
                raise HTTPException(status_code=400, detail="Invalid input detected")
            updates[key] = None if (key == "deadline" and not cleaned) else cleaned
    if "contactEmail" in updates and updates["contactEmail"]:
        updates["contactEmail"] = str(updates["contactEmail"]).strip().lower()

    if not updates:
        raise HTTPException(status_code=400, detail="No updates provided")

    updates["updatedAt"] = datetime.now(timezone.utc)
    await db.alumni_opportunities.update_one({"_id": oid}, {"$set": updates})
    return {"ok": True, "id": opp_id}


@router.delete("/opportunities/{opp_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_opportunity(
    opp_id: str,
    current_user: dict = Depends(get_current_user),
):
    oid = _safe_oid(opp_id, "opportunity ID")
    db = get_database()
    existing = await db.alumni_opportunities.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    if existing.get("postedById") != current_user["_id"] and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="You can only delete your own opportunities")

    await db.alumni_opportunities.delete_one({"_id": oid})
    await db.opportunity_interests.delete_many({"opportunityId": opp_id})
    return None


@router.post("/opportunities/{opp_id}/interest", status_code=status.HTTP_201_CREATED)
async def express_opportunity_interest(
    opp_id: str,
    payload: OpportunityInterestCreate,
    current_user: dict = Depends(get_current_user),
):
    oid = _safe_oid(opp_id, "opportunity ID")
    db = get_database()
    opp = await db.alumni_opportunities.find_one({"_id": oid})
    if not opp or not opp.get("isOpen", True) or _is_opportunity_expired(opp.get("deadline")):
        raise HTTPException(status_code=404, detail="Open opportunity not found")

    if opp.get("postedById") == current_user["_id"]:
        raise HTTPException(status_code=400, detail="You cannot apply to your own listing")

    existing = await db.opportunity_interests.find_one(
        {"opportunityId": opp_id, "studentId": current_user["_id"]}
    )
    if existing:
        raise HTTPException(status_code=409, detail="You have already submitted interest for this role")

    note = sanitize_string(payload.note, max_length=1000)
    if not validate_no_scripts(note):
        raise HTTPException(status_code=400, detail="Invalid input detected")
    portfolio = _clean_optional_url(payload.portfolioUrl)

    now = datetime.now(timezone.utc)
    student_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip()
    doc = {
        "opportunityId": opp_id,
        "studentId": current_user["_id"],
        "studentName": student_name,
        "studentEmail": current_user.get("email"),
        "studentLevel": current_user.get("currentLevel"),
        "studentDepartment": current_user.get("department"),
        "note": note,
        "portfolioUrl": portfolio,
        "createdAt": now,
    }
    res = await db.opportunity_interests.insert_one(doc)

    if opp.get("postedById"):
        try:
            await create_notification(
                user_id=opp["postedById"],
                type="alumni_opportunity",
                title=f"Referral Interest: {opp.get('title')}",
                message=f"{student_name} ({current_user.get('currentLevel', 'Student')}) expressed interest in {opp.get('company')}.",
                link="/alumni/opportunities",
                related_id=opp_id,
                scope="alumni",
            )
        except Exception:
            logger.warning("Failed to send opportunity interest notification", exc_info=True)

    return {"id": str(res.inserted_id), "ok": True}


@router.get("/opportunities/{opp_id}/interests")
async def list_opportunity_interests(
    opp_id: str,
    current_user: dict = Depends(get_current_user),
):
    oid = _safe_oid(opp_id, "opportunity ID")
    db = get_database()
    opp = await db.alumni_opportunities.find_one({"_id": oid})
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    if opp.get("postedById") != current_user["_id"] and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Only the listing owner can view applicants")

    docs = (
        await db.opportunity_interests.find({"opportunityId": opp_id})
        .sort("createdAt", -1)
        .to_list(length=200)
    )
    return [
        {
            "id": str(d["_id"]),
            "studentId": d.get("studentId"),
            "studentName": d.get("studentName"),
            "studentEmail": d.get("studentEmail"),
            "studentLevel": d.get("studentLevel"),
            "studentDepartment": d.get("studentDepartment"),
            "note": d.get("note"),
            "portfolioUrl": d.get("portfolioUrl"),
            "createdAt": d.get("createdAt").isoformat() if d.get("createdAt") else None,
        }
        for d in docs
    ]


# ── 5. Direct Student <-> Alumni 1:1 Mentorship Requests ──────────

@router.post("/mentorship-requests", status_code=status.HTTP_201_CREATED)
async def create_mentorship_request(
    payload: MentorshipRequestCreate,
    current_user: dict = Depends(get_current_user),
):
    """
    Undergraduate (or junior graduate) requests a focused 1:1 career chat or CV review
    with an Alumni mentor (separate from TIMP peer mentoring).
    """
    alumni_oid = _safe_oid(payload.alumniId, "alumni ID")
    if str(alumni_oid) == current_user["_id"]:
        raise HTTPException(status_code=400, detail="Cannot send a mentorship request to yourself")

    db = get_database()
    target = await db.users.find_one({"_id": alumni_oid, "isActive": {"$ne": False}})
    if not target or not _is_verified_alumni(target):
        raise HTTPException(status_code=404, detail="Verified alumni mentor not found")

    if not (target.get("openToMentorship") or target.get("openToReferrals")):
        raise HTTPException(status_code=400, detail="This alumnus is not currently accepting mentorship requests")

    cap = int(target.get("monthlyMentorshipCap") or 4)
    now = datetime.now(timezone.utc)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    accepted_this_month = await db.alumni_mentorship_requests.count_documents({
        "alumniId": str(alumni_oid),
        "status": "accepted",
        "updatedAt": {"$gte": month_start},
    })
    if accepted_this_month >= cap:
        raise HTTPException(
            status_code=409,
            detail=f"{target.get('firstName', 'This mentor')} has filled all {cap} advice slots for this month.",
        )

    duplicate = await db.alumni_mentorship_requests.find_one(
        {"studentId": current_user["_id"], "alumniId": payload.alumniId, "status": "pending"}
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="You already have a pending request with this alumnus")

    message = sanitize_string(payload.message, max_length=1200)
    if not validate_no_scripts(message):
        raise HTTPException(status_code=400, detail="Invalid input detected")

    student_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip()
    alumni_name = f"{target.get('firstName', '')} {target.get('lastName', '')}".strip()

    doc = {
        "studentId": current_user["_id"],
        "studentName": student_name,
        "studentEmail": current_user.get("email"),
        "studentLevel": current_user.get("currentLevel"),
        "studentDepartment": current_user.get("department"),
        "alumniId": str(alumni_oid),
        "alumniName": alumni_name,
        "alumniCompany": target.get("currentCompany"),
        "alumniRole": target.get("currentRole"),
        "topic": payload.topic,
        "preferredFormat": payload.preferredFormat,
        "message": message,
        "status": "pending",
        "responseNote": None,
        "meetingLink": None,
        "createdAt": now,
        "updatedAt": now,
    }
    res = await db.alumni_mentorship_requests.insert_one(doc)

    try:
        await create_notification(
            user_id=str(alumni_oid),
            type="alumni_mentorship",
            title=f"Career Chat Request from {student_name}",
            message=f"{current_user.get('currentLevel', 'Student')} asked for {payload.topic}.",
            link="/alumni/mentorship?tab=inbox",
            related_id=str(res.inserted_id),
            scope="alumni",
        )
    except Exception:
        logger.warning("Failed to send mentorship request notification", exc_info=True)

    return {"id": str(res.inserted_id), "status": "pending", "createdAt": now.isoformat()}


@router.get("/mentorship-requests")
async def list_my_mentorship_requests(current_user: dict = Depends(get_current_user)):
    db = get_database()
    uid = current_user["_id"]

    incoming = (
        await db.alumni_mentorship_requests.find({"alumniId": uid})
        .sort("createdAt", -1)
        .limit(100)
        .to_list(length=100)
    )
    outgoing = (
        await db.alumni_mentorship_requests.find({"studentId": uid})
        .sort("createdAt", -1)
        .limit(100)
        .to_list(length=100)
    )

    def _fmt(doc: dict) -> dict:
        return {
            "id": str(doc["_id"]),
            "studentId": doc.get("studentId"),
            "studentName": doc.get("studentName"),
            "studentEmail": doc.get("studentEmail"),
            "studentLevel": doc.get("studentLevel"),
            "studentDepartment": doc.get("studentDepartment"),
            "alumniId": doc.get("alumniId"),
            "alumniName": doc.get("alumniName"),
            "alumniCompany": doc.get("alumniCompany"),
            "alumniRole": doc.get("alumniRole"),
            "topic": doc.get("topic"),
            "preferredFormat": doc.get("preferredFormat"),
            "message": doc.get("message"),
            "status": doc.get("status"),
            "responseNote": doc.get("responseNote"),
            "meetingLink": doc.get("meetingLink"),
            "meetingNote": doc.get("meetingNote"),
            "meetingLinkUpdatedByName": doc.get("meetingLinkUpdatedByName"),
            "createdAt": doc.get("createdAt").isoformat() if doc.get("createdAt") else None,
            "updatedAt": doc.get("updatedAt").isoformat() if doc.get("updatedAt") else None,
        }

    return {
        "incoming": [_fmt(d) for d in incoming],
        "outgoing": [_fmt(d) for d in outgoing],
    }


@router.get("/mentorship-requests/with/{peer_id}")
async def get_mentorship_context_with_peer(
    peer_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Return the latest active or completed mentorship request shared with peer_id."""
    db = get_database()
    uid = str(current_user["_id"])
    pid = str(peer_id).strip()
    if not pid:
        return {"request": None}

    doc = await db.alumni_mentorship_requests.find_one(
        {
            "$or": [
                {"studentId": uid, "alumniId": pid},
                {"studentId": pid, "alumniId": uid},
            ],
            "status": {"$in": ["accepted", "completed", "pending"]},
        },
        sort=[("updatedAt", -1)],
    )
    if not doc:
        return {"request": None}

    return {
        "request": {
            "id": str(doc["_id"]),
            "studentId": doc.get("studentId"),
            "studentName": doc.get("studentName"),
            "alumniId": doc.get("alumniId"),
            "alumniName": doc.get("alumniName"),
            "topic": doc.get("topic"),
            "preferredFormat": doc.get("preferredFormat"),
            "status": doc.get("status"),
            "responseNote": doc.get("responseNote"),
            "meetingLink": doc.get("meetingLink"),
            "meetingNote": doc.get("meetingNote"),
            "meetingLinkUpdatedByName": doc.get("meetingLinkUpdatedByName"),
            "isMentor": str(doc.get("alumniId")) == uid,
            "createdAt": doc.get("createdAt").isoformat() if doc.get("createdAt") else None,
            "updatedAt": doc.get("updatedAt").isoformat() if doc.get("updatedAt") else None,
        }
    }


@router.patch("/mentorship-requests/{req_id}")
async def respond_to_mentorship_request(
    req_id: str,
    payload: MentorshipRequestAction,
    current_user: dict = Depends(get_current_user),
):
    oid = _safe_oid(req_id, "request ID")
    db = get_database()
    doc = await db.alumni_mentorship_requests.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Mentorship request not found")

    uid = current_user["_id"]
    if payload.status == "cancelled":
        if doc.get("studentId") != uid:
            raise HTTPException(status_code=403, detail="Only the requester can cancel")
    elif payload.status == "completed":
        if doc.get("studentId") != uid and doc.get("alumniId") != uid:
            raise HTTPException(status_code=403, detail="Only participants can mark this session completed")
    else:
        _require_verified_alumni(current_user)
        if doc.get("alumniId") != uid:
            raise HTTPException(status_code=403, detail="Only the assigned alumni mentor can respond")

    note = sanitize_string(payload.responseNote, max_length=1000) if payload.responseNote else None
    if note and not validate_no_scripts(note):
        raise HTTPException(status_code=400, detail="Invalid input detected")
    meeting_link = _clean_optional_url(payload.meetingLink)
    if payload.status == "accepted" and not meeting_link and current_user.get("bookingUrl"):
        meeting_link = _clean_optional_url(current_user.get("bookingUrl"))

    now = datetime.now(timezone.utc)
    await db.alumni_mentorship_requests.update_one(
        {"_id": oid},
        {
            "$set": {
                "status": payload.status,
                "responseNote": note,
                "meetingLink": meeting_link,
                "updatedAt": now,
            }
        },
    )

    if payload.status == "accepted" and doc.get("studentId"):
        try:
            from app.routers.messages import _conversation_key, dm_manager
            stu_id = str(doc["studentId"])
            existing_conn = await db.dm_connections.find_one({
                "$or": [
                    {"fromUserId": stu_id, "toUserId": uid},
                    {"fromUserId": uid, "toUserId": stu_id},
                ]
            })
            if existing_conn:
                if existing_conn.get("status") != "accepted":
                    await db.dm_connections.update_one(
                        {"_id": existing_conn["_id"]},
                        {"$set": {"status": "accepted", "acceptedAt": now}},
                    )
            else:
                await db.dm_connections.insert_one({
                    "fromUserId": stu_id,
                    "toUserId": uid,
                    "status": "accepted",
                    "createdAt": now,
                    "acceptedAt": now,
                })

            conv_key = _conversation_key(stu_id, uid)
            parts = [f"Career advice accepted ({doc.get('topic', 'Mentorship')})."]
            if note:
                parts.append(note)
            if meeting_link:
                parts.append(f"Booking / Call link: {meeting_link}")
            kickoff_text = " ".join(parts)

            dm_res = await db.direct_messages.insert_one({
                "conversationKey": conv_key,
                "senderId": uid,
                "recipientId": stu_id,
                "content": kickoff_text,
                "isRead": False,
                "createdAt": now,
                "deliveredAt": now if dm_manager.is_online(stu_id) else None,
            })
            sender_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip()
            await dm_manager.notify(stu_id, {
                "type": "new_message",
                "data": {
                    "id": str(dm_res.inserted_id),
                    "conversationKey": conv_key,
                    "senderId": uid,
                    "senderName": sender_name or "Alumni Mentor",
                    "recipientId": stu_id,
                    "content": kickoff_text,
                    "isRead": False,
                    "createdAt": now.isoformat(),
                    "attachments": [],
                },
            })
        except Exception:
            logger.warning("Failed to open DM thread after mentorship acceptance", exc_info=True)

    if payload.status in ("accepted", "declined") and doc.get("studentId"):
        try:
            verb = "accepted" if payload.status == "accepted" else "responded to"
            await create_notification(
                user_id=doc["studentId"],
                type="message_request_accepted" if payload.status == "accepted" else "system",
                title=f"Mentorship Update: {doc.get('alumniName')}",
                message=f"{doc.get('alumniName')} {verb} your {doc.get('topic')} request.",
                link="/dashboard/alumni",
                related_id=req_id,
            )
            if payload.status == "accepted" and doc.get("studentEmail"):
                fire_and_forget(
                    send_mentorship_update_email(
                        to=doc["studentEmail"],
                        recipient_name=doc.get("studentName") or "Student",
                        peer_name=doc.get("alumniName") or "Alumni Mentor",
                        topic=doc.get("topic") or "Career Advice",
                        status_label="Accepted — Chat Thread Open",
                        headline=f"{doc.get('alumniName') or 'Your mentor'} accepted your chat request.",
                        subject=f"Mentorship Accepted: {doc.get('topic', 'Career Chat')} — iesaui®",
                        ecosystem="student",
                        note=note,
                        meeting_link=meeting_link,
                    )
                )
        except Exception:
            logger.warning("Failed to notify student of mentorship response", exc_info=True)

    return {"ok": True, "id": req_id, "status": payload.status}


@router.patch("/mentorship-requests/{req_id}/meeting-link")
async def update_shared_mentorship_meeting_link(
    req_id: str,
    payload: MeetingLinkUpdate,
    current_user: dict = Depends(get_current_user),
):
    """
    Allows EITHER the student or alumni mentor on a mentorship thread to drop
    or update their agreed meeting link (Google Meet / Zoom / Cal.com) + time note.
    """
    oid = _safe_oid(req_id, "request ID")
    db = get_database()
    doc = await db.alumni_mentorship_requests.find_one({"_id": oid})
    if not doc:
        raise HTTPException(status_code=404, detail="Mentorship request not found")

    uid = current_user["_id"]
    is_student = doc.get("studentId") == uid
    is_alumni = doc.get("alumniId") == uid
    if not (is_student or is_alumni):
        raise HTTPException(status_code=403, detail="Only participants can update the meeting link")
    if doc.get("status") in ("declined", "cancelled"):
        raise HTTPException(status_code=400, detail="Cannot attach a meeting link to a closed request")

    cleaned_link = _clean_optional_url(payload.meetingLink)
    if not cleaned_link:
        raise HTTPException(status_code=400, detail="Please enter a valid http/https meeting URL")
    meeting_note = sanitize_string(payload.meetingNote, max_length=300) if payload.meetingNote else None
    if meeting_note and not validate_no_scripts(meeting_note):
        raise HTTPException(status_code=400, detail="Invalid input detected")

    updater_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip() or "Participant"
    now = datetime.now(timezone.utc)
    await db.alumni_mentorship_requests.update_one(
        {"_id": oid},
        {
            "$set": {
                "meetingLink": cleaned_link,
                "meetingNote": meeting_note,
                "meetingLinkUpdatedBy": uid,
                "meetingLinkUpdatedByName": updater_name,
                "updatedAt": now,
            }
        },
    )

    other_id = doc.get("alumniId") if is_student else doc.get("studentId")
    other_email = None
    other_name = doc.get("alumniName") if is_student else doc.get("studentName")
    if other_id and ObjectId.is_valid(str(other_id)):
        other_user = await db.users.find_one({"_id": ObjectId(str(other_id))}, {"email": 1, "firstName": 1, "lastName": 1})
        if other_user:
            other_email = other_user.get("email")

    # Drop a concise update inside the active DM thread + notification + email
    if doc.get("studentId") and doc.get("alumniId"):
        try:
            from app.routers.messages import _conversation_key, dm_manager
            conv_key = _conversation_key(str(doc["studentId"]), str(doc["alumniId"]))
            note_part = f" ({meeting_note})" if meeting_note else ""
            text = f"Updated shared meeting link{note_part}: {cleaned_link}"
            dm_res = await db.direct_messages.insert_one({
                "conversationKey": conv_key,
                "senderId": uid,
                "recipientId": str(other_id),
                "content": text,
                "isRead": False,
                "createdAt": now,
                "deliveredAt": now if other_id and dm_manager.is_online(str(other_id)) else None,
            })
            if other_id:
                await dm_manager.notify(str(other_id), {
                    "type": "new_message",
                    "data": {
                        "id": str(dm_res.inserted_id),
                        "conversationKey": conv_key,
                        "senderId": uid,
                        "senderName": updater_name,
                        "recipientId": str(other_id),
                        "content": text,
                        "isRead": False,
                        "createdAt": now.isoformat(),
                        "attachments": [],
                    },
                })
        except Exception:
            logger.warning("Failed pushing meeting link DM notice", exc_info=True)

    if other_id:
        try:
            target_link = "/alumni/mentorship?tab=inbox" if is_student else "/dashboard/alumni"
            await create_notification(
                user_id=str(other_id),
                type="system",
                title=f"Meeting Link Dropped by {updater_name}",
                message=f"Link for {doc.get('topic')}: {cleaned_link}",
                link=target_link,
                related_id=req_id,
            )
            if other_email:
                fire_and_forget(
                    send_mentorship_update_email(
                        to=other_email,
                        recipient_name=other_name or "Member",
                        peer_name=updater_name,
                        topic=doc.get("topic") or "Career Chat",
                        status_label="Meeting Link Shared",
                        headline=f"{updater_name} added a meeting link.",
                        subject=f"Meeting Link Shared: {doc.get('topic', 'Career Chat')} — iesaui®",
                        ecosystem="alumni" if is_student else "student",
                        note=meeting_note,
                        meeting_link=cleaned_link,
                    )
                )
        except Exception:
            pass

    return {
        "ok": True,
        "id": req_id,
        "meetingLink": cleaned_link,
        "meetingNote": meeting_note,
        "meetingLinkUpdatedByName": updater_name,
    }


@router.get("/opportunity-alerts")
async def get_my_opportunity_alerts(current_user: dict = Depends(get_current_user)):
    """Fetch the signed-in student's saved job/SIWES & industry alert preferences."""
    db = get_database()
    doc = await db.alumni_opportunity_alerts.find_one({"userId": current_user["_id"]})
    if not doc:
        return {
            "opportunityTypes": [],
            "industries": [],
            "workModes": [],
            "emailEnabled": True,
            "inAppEnabled": True,
        }
    return {
        "opportunityTypes": doc.get("opportunityTypes", []),
        "industries": doc.get("industries", []),
        "workModes": doc.get("workModes", []),
        "emailEnabled": bool(doc.get("emailEnabled", True)),
        "inAppEnabled": bool(doc.get("inAppEnabled", True)),
        "updatedAt": doc.get("updatedAt").isoformat() if doc.get("updatedAt") else None,
    }


@router.put("/opportunity-alerts")
async def save_my_opportunity_alerts(
    payload: OpportunityAlertPreferencesUpdate,
    current_user: dict = Depends(get_current_user),
):
    """Save a student's Saved Search & Industry Alert filters for newly posted openings."""
    db = get_database()
    now = datetime.now(timezone.utc)
    clean_types = [sanitize_string(t, max_length=60) for t in payload.opportunityTypes if t.strip()][:10]
    clean_industries = [sanitize_string(i, max_length=80) for i in payload.industries if i.strip()][:15]
    clean_modes = [sanitize_string(m, max_length=30) for m in payload.workModes if m.strip()][:5]

    await db.alumni_opportunity_alerts.update_one(
        {"userId": current_user["_id"]},
        {
            "$set": {
                "userId": current_user["_id"],
                "opportunityTypes": clean_types,
                "industries": clean_industries,
                "workModes": clean_modes,
                "emailEnabled": payload.emailEnabled,
                "inAppEnabled": payload.inAppEnabled,
                "updatedAt": now,
            }
        },
        upsert=True,
    )
    return {
        "ok": True,
        "opportunityTypes": clean_types,
        "industries": clean_industries,
        "workModes": clean_modes,
        "emailEnabled": payload.emailEnabled,
        "inAppEnabled": payload.inAppEnabled,
    }


@router.get("/class-leaderboard")
async def get_alumni_class_leaderboard(current_user: dict = Depends(get_current_user)):
    """
    Aggregates strictly anonymized class-set mobilization metrics (total collective
    support, gift counts, and active mentor participation) grouped by graduation year.
    """
    db = get_database()

    grad_buckets: dict[int, dict] = {}

    # 1. Aggregate verified alumni donations anonymously by studentGradYear
    don_cursor = db.bachsTransactions.find(
        {"type": "alumni_donation", "status": "verified", "studentGradYear": {"$ne": None}},
        {"studentGradYear": 1, "amount": 1},
    )
    async for d in don_cursor:
        try:
            yr = int(d.get("studentGradYear"))
        except (TypeError, ValueError):
            continue
        b = grad_buckets.setdefault(
            yr,
            {"graduationYear": yr, "raisedAmount": 0.0, "giftsCount": 0, "verifiedAlumniCount": 0, "mentorsCount": 0},
        )
        b["raisedAmount"] += float(d.get("amount") or 0)
        b["giftsCount"] += 1

    # 2. Aggregate verified alumni & active mentors by graduationYear
    user_cursor = db.users.find(
        {
            "currentLevel": {"$in": ALUMNI_LEVELS},
            "isActive": {"$ne": False},
            "graduationYear": {"$ne": None},
            "$or": [
                {"alumniVerificationStatus": {"$exists": False}},
                {"alumniVerificationStatus": None},
                {"alumniVerificationStatus": "verified"},
            ],
        },
        {"graduationYear": 1, "openToMentorship": 1, "openToReferrals": 1},
    )
    async for u in user_cursor:
        try:
            yr = int(u.get("graduationYear"))
        except (TypeError, ValueError):
            continue
        b = grad_buckets.setdefault(
            yr,
            {"graduationYear": yr, "raisedAmount": 0.0, "giftsCount": 0, "verifiedAlumniCount": 0, "mentorsCount": 0},
        )
        b["verifiedAlumniCount"] += 1
        if u.get("openToMentorship") or u.get("openToReferrals"):
            b["mentorsCount"] += 1

    # Sort primarily by collective raisedAmount, then active mentorsCount, then verifiedAlumniCount
    ranked = sorted(
        grad_buckets.values(),
        key=lambda x: (x["raisedAmount"], x["mentorsCount"], x["verifiedAlumniCount"], x["graduationYear"]),
        reverse=True,
    )

    for idx, item in enumerate(ranked, start=1):
        item["rank"] = idx

    return {
        "myGraduationYear": current_user.get("graduationYear"),
        "leaderboard": ranked[:15],
    }


# ── 6. External Industry / Recruiter Inquiry (No Auth Required) ──

@router.post("/external-inquiry", status_code=status.HTTP_201_CREATED)
@limiter.limit("3/minute")
async def submit_external_partner_inquiry(
    request: Request,
    payload: ExternalPartnerInquiry,
):
    """
    Allows employers, industry partners, and disconnected alumni outside the portal
    to reach the UI IPE chapter cleanly via the admin contact desk.
    """
    name = sanitize_string(payload.name, max_length=100)
    org = sanitize_string(payload.organization, max_length=120)
    msg = sanitize_string(payload.message, max_length=3000)

    for text in (name, org, msg):
        if not validate_no_scripts(text):
            raise HTTPException(status_code=400, detail="Invalid input detected")

    now = datetime.now(timezone.utc)
    doc = {
        "name": f"{name} ({org})",
        "email": str(payload.email).strip().lower(),
        "subject": f"[Alumni Network · {payload.inquiryType}] {org}",
        "message": msg,
        "status": "unread",
        "category": "alumni_world_partner",
        "adminNote": None,
        "repliedAt": None,
        "createdAt": now,
        "updatedAt": now,
    }
    db = get_database()
    result = await db.contact_messages.insert_one(doc)
    return {
        "ok": True,
        "id": str(result.inserted_id),
        "message": "Your partnership note has reached the UI IPE secretariat.",
    }


# ── 7. Give Back Beyond Money (Talks, Plant Tours & IEPOD) ──────

OfferType = Literal[
    "Factory / Plant Tour",
    "Technical Workshop / Talk",
    "IEPOD Judge / Panelist",
    "Project / Cohort Sponsorship",
]


class ContributionOfferCreate(BaseModel):
    offerType: OfferType
    title: str = Field(..., min_length=4, max_length=140)
    organization: Optional[str] = Field(None, max_length=120)
    preferredTimeline: Optional[str] = Field(None, max_length=120)
    location: Optional[str] = Field(None, max_length=120)
    details: str = Field(..., min_length=15, max_length=2500)


class ContributionStatusUpdate(BaseModel):
    status: Literal["pending", "scheduled", "completed", "declined"]
    adminNote: Optional[str] = Field(None, max_length=800)


class AlumniVerificationAction(BaseModel):
    action: Literal["approve", "reject"]
    note: Optional[str] = Field(None, max_length=500)


class InquiryStatusUpdate(BaseModel):
    status: Literal["unread", "read", "replied"]
    adminNote: Optional[str] = Field(None, max_length=1000)


class DonationStatusAction(BaseModel):
    action: Literal["verify", "decline"]
    note: Optional[str] = Field(None, max_length=600)


async def _require_alumni_ops_access(current_user: dict) -> None:
    """Allow admins, excos, finance officers, and active Alumni & External Relations / Secretariat leads."""
    if current_user.get("role") in ("admin", "exco"):
        return
    db = get_database()
    active_session = await db.sessions.find_one({"isActive": True})
    if not active_session:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    role_doc = await db.roles.find_one({
        "userId": current_user["_id"],
        "sessionId": str(active_session["_id"]),
        "isActive": True,
        "position": {
            "$in": [
                "president",
                "vice_president",
                "general_secretary",
                "assistant_general_secretary",
                "financial_secretary",
                "treasurer",
                "public_relations_officer",
                "team_head_alumni_relations",
                "team_alumni_relations_member",
                "iepod_lead",
                "team_head_industrial_visit",
            ]
        },
    })
    if not role_doc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires Admin, Exco, or Alumni & External Relations access.",
        )


@router.post("/contribute-offer", status_code=status.HTTP_201_CREATED)
async def create_contribution_offer(
    payload: ContributionOfferCreate,
    current_user: dict = Depends(get_current_user),
):
    """
    Allows Alumni to offer Factory Tours, Technical Talks, IEPOD Judging,
    or Cohort Project Sponsorship directly to chapter organizers.
    """
    _require_verified_alumni(current_user)

    title = sanitize_string(payload.title, max_length=140)
    org = sanitize_string(payload.organization, max_length=120) if payload.organization else current_user.get("currentCompany")
    timeline = sanitize_string(payload.preferredTimeline, max_length=120) if payload.preferredTimeline else None
    loc = sanitize_string(payload.location, max_length=120) if payload.location else current_user.get("location")
    details = sanitize_string(payload.details, max_length=2500)

    for text in (title, org or "", timeline or "", loc or "", details):
        if not validate_no_scripts(text):
            raise HTTPException(status_code=400, detail="Invalid input detected")

    now = datetime.now(timezone.utc)
    alumni_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip() or "IESA Alumnus"
    doc = {
        "alumniId": current_user["_id"],
        "alumniName": alumni_name,
        "alumniEmail": current_user.get("email"),
        "alumniGradYear": current_user.get("graduationYear"),
        "offerType": payload.offerType,
        "title": title,
        "organization": org,
        "preferredTimeline": timeline,
        "location": loc,
        "details": details,
        "status": "pending",
        "adminNote": None,
        "createdAt": now,
        "updatedAt": now,
    }
    db = get_database()
    res = await db.alumni_contributions.insert_one(doc)

    # Notify Alumni Relations / IEPOD / Admin leads
    try:
        from app.routers.notifications import create_bulk_notifications
        target_ids: list[str] = []
        admins = await db.users.find({"role": "admin", "isActive": {"$ne": False}}, {"_id": 1}).to_list(length=30)
        target_ids.extend(str(a["_id"]) for a in admins)
        active_session = await db.sessions.find_one({"isActive": True})
        if active_session:
            r_cursor = db.roles.find({
                "sessionId": str(active_session["_id"]),
                "position": {"$in": ["team_head_alumni_relations", "team_alumni_relations_member", "iepod_lead", "general_secretary"]},
                "isActive": True,
            }, {"userId": 1})
            async for r in r_cursor:
                if r.get("userId"):
                    target_ids.append(str(r["userId"]))
        unique_ids = list(dict.fromkeys(target_ids))
        if unique_ids:
            await create_bulk_notifications(
                user_ids=unique_ids,
                type="admin_alumni",
                title=f"Alumni Offer: {payload.offerType}",
                message=f"{alumni_name} offered: {title}.",
                link="/admin/alumni",
                related_id=str(res.inserted_id),
                scope="admin",
            )
    except Exception:
        logger.warning("Failed to notify team leads of contribution offer", exc_info=True)

    return {
        "id": str(res.inserted_id),
        "offerType": doc["offerType"],
        "title": doc["title"],
        "status": "pending",
        "createdAt": now.isoformat(),
    }


@router.get("/contribute-offer")
async def list_my_contribution_offers(current_user: dict = Depends(get_current_user)):
    db = get_database()
    docs = (
        await db.alumni_contributions.find({"alumniId": current_user["_id"]})
        .sort("createdAt", -1)
        .limit(50)
        .to_list(length=50)
    )
    return [
        {
            "id": str(d["_id"]),
            "offerType": d.get("offerType"),
            "title": d.get("title"),
            "organization": d.get("organization"),
            "preferredTimeline": d.get("preferredTimeline"),
            "location": d.get("location"),
            "details": d.get("details"),
            "status": d.get("status", "pending"),
            "adminNote": d.get("adminNote"),
            "createdAt": d.get("createdAt").isoformat() if d.get("createdAt") else None,
        }
        for d in docs
    ]


# ── 8. Alumni & External Relations Ops Desk ──────────────────────

@router.get("/ops/overview")
async def get_alumni_ops_overview(current_user: dict = Depends(get_current_user)):
    """Operations desk data for Admins, Exco, and Alumni & External Relations members."""
    await _require_alumni_ops_access(current_user)
    db = get_database()

    pending_docs = (
        await db.users.find(
            {
                "currentLevel": {"$in": ALUMNI_LEVELS},
                "alumniVerificationStatus": {"$in": ["pending", "rejected"]},
                "isActive": {"$ne": False},
            },
            {
                "_id": 1,
                "firstName": 1,
                "lastName": 1,
                "email": 1,
                "matricNumber": 1,
                "phone": 1,
                "graduationYear": 1,
                "currentRole": 1,
                "currentCompany": 1,
                "location": 1,
                "linkedinUrl": 1,
                "alumniVerificationStatus": 1,
                "alumniVerificationNote": 1,
                "createdAt": 1,
            },
        )
        .sort("createdAt", -1)
        .limit(100)
        .to_list(length=100)
    )

    inquiries = (
        await db.contact_messages.find({"category": "alumni_world_partner"})
        .sort("createdAt", -1)
        .limit(100)
        .to_list(length=100)
    )

    offers = (
        await db.alumni_contributions.find({})
        .sort("createdAt", -1)
        .limit(100)
        .to_list(length=100)
    )

    donation_docs = (
        await db.bachsTransactions.find({"type": "alumni_donation"})
        .sort("createdAt", -1)
        .limit(250)
        .to_list(length=250)
    )

    # True aggregate totals across ALL donation records (never capped by the 250-row display slice)
    status_agg = await db.bachsTransactions.aggregate([
        {"$match": {"type": "alumni_donation"}},
        {
            "$group": {
                "_id": "$status",
                "totalAmount": {"$sum": {"$toDouble": {"$ifNull": ["$amount", 0]}}},
                "count": {"$sum": 1},
            }
        },
    ]).to_list(length=20)
    status_totals = {str(r.get("_id") or "pending"): (float(r.get("totalAmount") or 0), int(r.get("count") or 0)) for r in status_agg}

    cause_agg = await db.bachsTransactions.aggregate([
        {"$match": {"type": "alumni_donation", "status": "verified"}},
        {
            "$group": {
                "_id": {"$ifNull": ["$fundTitle", "General Chapter Support"]},
                "raisedAmount": {"$sum": {"$toDouble": {"$ifNull": ["$amount", 0]}}},
                "verifiedCount": {"$sum": 1},
            }
        },
        {"$sort": {"raisedAmount": -1}},
    ]).to_list(length=100)
    by_cause_list = [
        {
            "fundTitle": str(c.get("_id") or "General Chapter Support").strip() or "General Chapter Support",
            "raisedAmount": float(c.get("raisedAmount") or 0),
            "verifiedCount": int(c.get("verifiedCount") or 0),
        }
        for c in cause_agg
    ]

    total_raised, verified_count = status_totals.get("verified", (0.0, 0))
    pending_amount, pending_count = status_totals.get("pending", (0.0, 0))
    failed_count = sum(
        status_totals.get(st, (0.0, 0))[1] for st in ("failed", "declined", "reversed")
    )

    formatted_donations = [
        {
            "id": str(d["_id"]),
            "reference": d.get("reference"),
            "bankTransferReference": d.get("bankTransferReference"),
            "donorId": d.get("studentId"),
            "donorName": d.get("studentName") or "Alumnus",
            "donorEmail": d.get("studentEmail"),
            "donorGradYear": d.get("studentGradYear"),
            "donorLevel": d.get("studentLevel"),
            "fundTitle": d.get("fundTitle") or "General Chapter Support",
            "amount": float(d.get("amount", 0)),
            "currency": d.get("currency", "NGN"),
            "status": d.get("status", "pending"),
            "paymentMethod": d.get("paymentMethod") or ("bank_transfer" if d.get("provider") == "manual_transfer" else "online"),
            "note": d.get("note"),
            "showOnDonorRoll": d.get("showOnDonorRoll", True),
            "adminNote": d.get("adminNote"),
            "verifiedAt": d.get("verifiedAt").isoformat() if d.get("verifiedAt") else None,
            "createdAt": d.get("createdAt").isoformat() if d.get("createdAt") else None,
        }
        for d in donation_docs
    ]

    return {
        "pendingAlumni": [
            {
                "id": str(u["_id"]),
                "firstName": u.get("firstName", ""),
                "lastName": u.get("lastName", ""),
                "email": u.get("email"),
                "matricNumber": u.get("matricNumber"),
                "phone": u.get("phone"),
                "graduationYear": u.get("graduationYear"),
                "currentRole": u.get("currentRole"),
                "currentCompany": u.get("currentCompany"),
                "location": u.get("location"),
                "linkedinUrl": u.get("linkedinUrl"),
                "status": u.get("alumniVerificationStatus", "pending"),
                "note": u.get("alumniVerificationNote"),
                "createdAt": u.get("createdAt").isoformat() if u.get("createdAt") else None,
            }
            for u in pending_docs
        ],
        "partnerInquiries": [
            {
                "id": str(c["_id"]),
                "name": c.get("name"),
                "email": c.get("email"),
                "subject": c.get("subject"),
                "message": c.get("message"),
                "status": c.get("status", "unread"),
                "adminNote": c.get("adminNote"),
                "createdAt": c.get("createdAt").isoformat() if c.get("createdAt") else None,
            }
            for c in inquiries
        ],
        "contributionOffers": [
            {
                "id": str(o["_id"]),
                "alumniId": o.get("alumniId"),
                "alumniName": o.get("alumniName"),
                "alumniEmail": o.get("alumniEmail"),
                "alumniGradYear": o.get("alumniGradYear"),
                "offerType": o.get("offerType"),
                "title": o.get("title"),
                "organization": o.get("organization"),
                "preferredTimeline": o.get("preferredTimeline"),
                "location": o.get("location"),
                "details": o.get("details"),
                "status": o.get("status", "pending"),
                "adminNote": o.get("adminNote"),
                "createdAt": o.get("createdAt").isoformat() if o.get("createdAt") else None,
            }
            for o in offers
        ],
        "donationsSummary": {
            "totalRaised": total_raised,
            "verifiedCount": verified_count,
            "pendingAmount": pending_amount,
            "pendingCount": pending_count,
            "failedCount": failed_count,
            "byCause": by_cause_list,
            "donations": formatted_donations,
            "recentDonations": [d for d in formatted_donations if d["status"] == "verified"][:25],
        },
    }


@router.patch("/ops/verifications/{user_id}")
async def review_alumni_verification(
    request: Request,
    user_id: str,
    payload: AlumniVerificationAction,
    current_user: dict = Depends(get_current_user),
):
    await _require_alumni_ops_access(current_user)
    oid = _safe_oid(user_id, "user ID")
    db = get_database()
    target = await db.users.find_one({"_id": oid})
    if not target:
        raise HTTPException(status_code=404, detail="Alumni account not found")

    new_status = "verified" if payload.action == "approve" else "rejected"
    note = sanitize_string(payload.note, max_length=500) if payload.note else None
    now = datetime.now(timezone.utc)

    update_fields: dict = {
        "alumniVerificationStatus": new_status,
        "alumniVerificationNote": note,
        "updatedAt": now,
    }
    if new_status == "verified":
        update_fields["alumniVerifiedAt"] = now

    await db.users.update_one({"_id": oid}, {"$set": update_fields})

    try:
        await create_notification(
            user_id=user_id,
            type="system",
            title="Alumni Verification Approved" if new_status == "verified" else "Alumni Verification Update",
            message=(
                "Your UI IPE Alumni profile is now verified. You can now post jobs, mentor students, and appear on the public showcase."
                if new_status == "verified"
                else f"Your alumni verification was declined.{f' Note: {note}' if note else ''}"
            ),
            link="/alumni/dashboard",
            related_id=user_id,
            scope="alumni",
        )
        if new_status == "verified" and target.get("email"):
            email_service = get_email_service()
            t_name = f"{target.get('firstName', '')} {target.get('lastName', '')}".strip() or "Graduate"
            subj, html = email_service._render_template(
                EmailTemplate.MENTORSHIP_UPDATE,
                {
                    "ecosystem": "alumni",
                    "kicker": "VERIFICATION UNLOCKED",
                    "headline": "Your Alumni Profile Is Verified.",
                    "subject": "UI IPE Alumni Verification Approved — iesaui®",
                    "recipient_name": t_name,
                    "peer_name": "UI IPE Alumni Relations Desk",
                    "topic": f"Class of {target.get('graduationYear') or 'UI IPE'}",
                    "status_label": "Verified — Full Portal Active",
                    "note": note or "You can now publish job/SIWES openings, mentor UI students, offer plant tours, and opt into the public showcase.",
                    "cta_label": "Enter Alumni Portal",
                    "cta_href": None,
                },
            )
            fire_and_forget(email_service.send_email(target["email"], subj, html))
    except Exception:
        logger.warning("Failed to notify user of alumni verification update", exc_info=True)

    from app.core.audit import AuditLogger
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.ALUMNI_VERIFICATION_REVIEWED,
        resource_type="alumni",
        resource_id=user_id,
        resource_label=target.get("email"),
        details={"targetEmail": target.get("email"), "note": note},
        before={"alumniVerificationStatus": target.get("alumniVerificationStatus")},
        after={"alumniVerificationStatus": new_status},
    )

    return {"ok": True, "userId": user_id, "status": new_status}


@router.patch("/ops/inquiries/{inquiry_id}")
async def update_partner_inquiry_status(
    request: Request,
    inquiry_id: str,
    payload: InquiryStatusUpdate,
    current_user: dict = Depends(get_current_user),
):
    await _require_alumni_ops_access(current_user)
    oid = _safe_oid(inquiry_id, "inquiry ID")
    db = get_database()
    before_doc = await db.contact_messages.find_one({"_id": oid})
    note = sanitize_string(payload.adminNote, max_length=1000) if payload.adminNote else None
    now = datetime.now(timezone.utc)
    res = await db.contact_messages.update_one(
        {"_id": oid},
        {
            "$set": {
                "status": payload.status,
                "adminNote": note,
                "updatedAt": now,
                **({"repliedAt": now} if payload.status == "replied" else {}),
            }
        },
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Inquiry not found")
    from app.core.audit import AuditLogger
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.ALUMNI_INQUIRY_UPDATED,
        resource_type="alumni",
        resource_id=inquiry_id,
        resource_label=(before_doc or {}).get("subject") or (before_doc or {}).get("email"),
        details={"note": note, "senderEmail": (before_doc or {}).get("email")},
        before={"status": (before_doc or {}).get("status")},
        after={"status": payload.status},
    )
    return {"ok": True, "id": inquiry_id, "status": payload.status}


@router.patch("/ops/contributions/{offer_id}")
async def update_contribution_offer_status(
    request: Request,
    offer_id: str,
    payload: ContributionStatusUpdate,
    current_user: dict = Depends(get_current_user),
):
    await _require_alumni_ops_access(current_user)
    oid = _safe_oid(offer_id, "offer ID")
    db = get_database()
    existing = await db.alumni_contributions.find_one({"_id": oid})
    if not existing:
        raise HTTPException(status_code=404, detail="Contribution offer not found")

    note = sanitize_string(payload.adminNote, max_length=800) if payload.adminNote else None
    now = datetime.now(timezone.utc)
    await db.alumni_contributions.update_one(
        {"_id": oid},
        {"$set": {"status": payload.status, "adminNote": note, "updatedAt": now}},
    )

    if existing.get("alumniId"):
        try:
            await create_notification(
                user_id=existing["alumniId"],
                type="system",
                title=f"Chapter Update: {existing.get('offerType')}",
                message=f"Your offer '{existing.get('title')}' is marked {payload.status}.{f' {note}' if note else ''}",
                link="/alumni/dashboard",
                related_id=offer_id,
                scope="alumni",
            )
        except Exception:
            pass

    from app.core.audit import AuditLogger
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.ALUMNI_CONTRIBUTION_UPDATED,
        resource_type="alumni",
        resource_id=offer_id,
        resource_label=existing.get("title"),
        details={"title": existing.get("title"), "offerType": existing.get("offerType"), "note": note},
        before={"status": existing.get("status")},
        after={"status": payload.status},
    )

    return {"ok": True, "id": offer_id, "status": payload.status}


@router.patch("/ops/donations/{tx_id}")
async def review_alumni_donation_transaction(
    request: Request,
    tx_id: str,
    payload: DonationStatusAction,
    current_user: dict = Depends(get_current_user),
):
    """Confirm or decline a direct bank transfer alumni donation claim."""
    await _require_alumni_ops_access(current_user)
    oid = _safe_oid(tx_id, "transaction ID")
    db = get_database()
    existing = await db.bachsTransactions.find_one({"_id": oid, "type": "alumni_donation"})
    if not existing:
        raise HTTPException(status_code=404, detail="Donation record not found")

    note = sanitize_string(payload.note, max_length=600) if payload.note else None
    new_status = "verified" if payload.action == "verify" else "failed"
    now = datetime.now(timezone.utc)
    update_doc: dict = {
        "status": new_status,
        "adminNote": note,
        "reviewedBy": current_user.get("_id"),
        "updatedAt": now,
    }
    if new_status == "verified":
        update_doc["verifiedAt"] = now

    await db.bachsTransactions.update_one({"_id": oid}, {"$set": update_doc})

    if existing.get("studentId"):
        try:
            await create_notification(
                user_id=existing["studentId"],
                type="system",
                title="Donation Verified" if new_status == "verified" else "Donation Transfer Update",
                message=(
                    f"Your ₦{float(existing.get('amount', 0)):,.0f} contribution toward {existing.get('fundTitle')} is now verified."
                    if new_status == "verified"
                    else f"Your bank transfer claim ({existing.get('reference')}) was declined.{f' Note: {note}' if note else ''}"
                ),
                link="/alumni/dashboard#support",
                related_id=tx_id,
                scope="alumni",
            )
        except Exception:
            pass

    from app.core.audit import AuditLogger
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.ALUMNI_DONATION_REVIEWED,
        resource_type="alumni",
        resource_id=tx_id,
        resource_label=existing.get("reference"),
        details={
            "reference": existing.get("reference"),
            "fundTitle": existing.get("fundTitle"),
            "amount": existing.get("amount"),
            "note": note,
        },
        before={"status": existing.get("status")},
        after={"status": new_status},
    )

    return {"ok": True, "id": tx_id, "status": new_status}
