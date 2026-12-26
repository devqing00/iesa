"""TIMP — The IESA Mentoring Project routes."""

from datetime import datetime, timezone
from typing import Optional
import re

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pymongo.errors import DuplicateKeyError
from pydantic import BaseModel, Field

from ..core.permissions import get_current_user, get_current_session, require_permission, invalidate_permissions_cache
from ..core.security import require_ipe_student
from ..core.audit import AuditLogger
from ..db import get_database
from ..models.timp import (
    MentorApplicationCreate,
    MentorApplicationResponse,
    MentorApplicationReview,
    MentorApplicationStatus,
    CreatePairRequest,
    PairResponse,
    PairStatus,
    FeedbackCreate,
    FeedbackResponse,
)

router = APIRouter(prefix="/api/v1/timp", tags=["TIMP Mentoring"])


# ── Helper ────────────────────────────────────────────────────────


def _normalize_level(level: object) -> Optional[str]:
    """Normalize mixed legacy level formats to the response string shape."""
    if level is None:
        return None
    if isinstance(level, int):
        return f"{level}L"
    if isinstance(level, str):
        cleaned = level.strip()
        if not cleaned:
            return None
        # Support legacy numeric strings like "400".
        if cleaned.isdigit():
            return f"{cleaned}L"
        return cleaned
    return str(level)


def _normalize_max_mentees(value: object, *, default: int = 2) -> int:
    """Normalize maxMentees values coming from mixed legacy docs."""
    if isinstance(value, bool):
        return default
    if isinstance(value, int):
        return value if value >= 1 else default
    if isinstance(value, str):
        cleaned = value.strip()
        if cleaned.isdigit():
            parsed = int(cleaned)
            return parsed if parsed >= 1 else default
    return default


def _normalize_app_status(value: object) -> str:
    """Normalize legacy status values to supported enum strings."""
    if isinstance(value, str):
        lowered = value.strip().lower()
        if lowered in {
            MentorApplicationStatus.pending.value,
            MentorApplicationStatus.approved.value,
            MentorApplicationStatus.rejected.value,
        }:
            return lowered
    return MentorApplicationStatus.pending.value


def _app_to_response(doc: dict) -> MentorApplicationResponse:
    # Backward compatibility: older docs used studentId without userId.
    canonical_user_id = doc.get("userId") or doc.get("studentId") or ""
    return MentorApplicationResponse(
        id=str(doc["_id"]),
        userId=canonical_user_id,
        userName=doc.get("userName", "Unknown applicant"),
        userLevel=_normalize_level(doc.get("userLevel")),
        motivation=doc.get("motivation", ""),
        skills=doc.get("skills", ""),
        availability=doc.get("availability", ""),
        maxMentees=_normalize_max_mentees(doc.get("maxMentees"), default=2),
        status=_normalize_app_status(doc.get("status")),
        feedback=doc.get("feedback"),
        sessionId=doc.get("sessionId", ""),
        reviewedBy=doc.get("reviewedBy"),
        createdAt=doc.get("createdAt") or datetime.now(timezone.utc),
        updatedAt=doc.get("updatedAt"),
        alreadyApplied=doc.get("alreadyApplied"),
        reason=doc.get("reason"),
    )


def _pair_to_response(doc: dict) -> PairResponse:
    return PairResponse(
        id=str(doc["_id"]),
        mentorId=doc["mentorId"],
        mentorName=doc["mentorName"],
        menteeId=doc["menteeId"],
        menteeName=doc["menteeName"],
        status=doc["status"],
        sessionId=doc["sessionId"],
        feedbackCount=doc.get("feedbackCount", 0),
        createdAt=doc["createdAt"],
        updatedAt=doc.get("updatedAt"),
        lastActivityAt=doc.get("lastActivityAt"),
        feedbackStreak=doc.get("feedbackStreak", 0),
    )


def _fb_to_response(doc: dict) -> FeedbackResponse:
    return FeedbackResponse(
        id=str(doc["_id"]),
        pairId=doc["pairId"],
        submittedBy=doc["submittedBy"],
        submitterName=doc["submitterName"],
        submitterRole=doc["submitterRole"],
        rating=doc["rating"],
        notes=doc["notes"],
        concerns=doc.get("concerns"),
        topicsCovered=doc.get("topicsCovered"),
        weekNumber=doc["weekNumber"],
        createdAt=doc["createdAt"],
    )


def _compute_feedback_streak(weeks: Optional[list]) -> int:
    if not weeks:
        return 0
    week_set: set[int] = set()
    for w in weeks:
        try:
            w_int = int(w)
        except (TypeError, ValueError):
            continue
        if w_int > 0:
            week_set.add(w_int)
    if not week_set:
        return 0
    max_week = max(week_set)
    streak = 1
    cursor = max_week - 1
    while cursor in week_set:
        streak += 1
        cursor -= 1
    return streak


async def _is_timp_lead(db, user_id: str, session_id: str) -> bool:
    """Check whether a user has an active TIMP lead role in the given session."""
    role = await db.roles.find_one({
        "userId": user_id,
        "sessionId": session_id,
        "position": "timp_lead",
        "isActive": True,
    })
    return role is not None


async def _sync_pair_role_tags(db, session_id: str, mentor_id: str, mentee_id: str) -> None:
    """Ensure TIMP mentor/mentee role tags match active pair state."""
    now = datetime.now(timezone.utc)

    mentor_active_pairs = await db.timpPairs.count_documents({
        "mentorId": mentor_id,
        "sessionId": session_id,
        "status": PairStatus.active.value,
    })
    mentee_active_pairs = await db.timpPairs.count_documents({
        "menteeId": mentee_id,
        "sessionId": session_id,
        "status": PairStatus.active.value,
    })

    async def _upsert_active_role(user_id: str, position: str, permissions: list[str]):
        existing = await db.roles.find_one({
            "userId": user_id,
            "sessionId": session_id,
            "position": position,
            "isActive": True,
        })
        if existing:
            return

        dormant = await db.roles.find_one({
            "userId": user_id,
            "sessionId": session_id,
            "position": position,
        })
        if dormant:
            await db.roles.update_one(
                {"_id": dormant["_id"]},
                {"$set": {"isActive": True, "permissions": permissions, "updatedAt": now}},
            )
        else:
            await db.roles.insert_one({
                "userId": user_id,
                "sessionId": session_id,
                "position": position,
                "permissions": permissions,
                "assignedBy": "system:timp_pair_activation",
                "isActive": True,
                "createdAt": now,
                "updatedAt": now,
            })

    async def _deactivate_role(user_id: str, position: str):
        await db.roles.update_many(
            {
                "userId": user_id,
                "sessionId": session_id,
                "position": position,
                "isActive": True,
            },
            {"$set": {"isActive": False, "updatedAt": now}},
        )

    if mentor_active_pairs > 0:
        await _upsert_active_role(mentor_id, "timp_mentor", ["timp:view", "announcement:view"])
    else:
        await _deactivate_role(mentor_id, "timp_mentor")

    if mentee_active_pairs > 0:
        await _upsert_active_role(mentee_id, "timp_mentee", ["timp:view", "announcement:view"])
    else:
        await _deactivate_role(mentee_id, "timp_mentee")

    invalidate_permissions_cache(mentor_id)
    invalidate_permissions_cache(mentee_id)


# ═══════════════════════════════════════════════════════════════════
# SETTINGS — form open/close toggle
# ═══════════════════════════════════════════════════════════════════


@router.get("/settings")
async def get_timp_settings(
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """Get TIMP settings (form open status) for the current session."""
    db = get_database()
    sid = str(session["_id"])
    settings = await db.timpSettings.find_one({"sessionId": sid})
    return {"formOpen": settings.get("formOpen", True) if settings else True}


@router.patch("/settings", dependencies=[Depends(require_permission("timp:manage"))])
async def update_timp_settings(
    request: Request,
    user: dict = Depends(get_current_user),
    session: dict = Depends(get_current_session),
    formOpen: bool = Query(..., description="Whether the TIMP application form is open"),
):
    """Toggle the TIMP application form open/closed. Requires timp:manage."""
    db = get_database()
    sid = str(session["_id"])
    before_settings = await db.timpSettings.find_one({"sessionId": sid})
    await db.timpSettings.update_one(
        {"sessionId": sid},
        {"$set": {"formOpen": formOpen, "updatedAt": datetime.now(timezone.utc)}},
        upsert=True,
    )

    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.TIMP_SETTINGS_UPDATED,
        resource_type="timp",
        resource_id=sid,
        session_id=sid,
        details={"formOpen": formOpen},
        before={"formOpen": before_settings.get("formOpen", True) if before_settings else True},
        after={"formOpen": formOpen},
    )

    return {"formOpen": formOpen}


# ═══════════════════════════════════════════════════════════════════
# MENTOR APPLICATIONS
# ═══════════════════════════════════════════════════════════════════


@router.post("/apply", response_model=MentorApplicationResponse, status_code=201)
async def apply_as_mentor(
    response: Response,
    data: MentorApplicationCreate,
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """Student applies to be a TIMP mentor."""
    db = get_database()
    uid = str(user["_id"])
    sid = str(session["_id"])

    # Check if TIMP application form is open
    settings = await db.timpSettings.find_one({"sessionId": sid})
    if settings and not settings.get("formOpen", True):
        raise HTTPException(
            status_code=400,
            detail="TIMP mentor applications are currently closed",
        )

    # Check student level — only 200L and above can apply as mentors
    user_level = user.get("level") or user.get("currentLevel")
    level_num = None
    if user_level:
        try:
            level_str = str(user_level).replace("L", "").replace("l", "").strip()
            level_num = int(level_str)
        except (ValueError, TypeError):
            pass
    if level_num is not None and level_num < 200:
        raise HTTPException(
            status_code=400,
            detail="Only students in 200 level and above can apply as mentors. 100L students will be matched with mentors by the TIMP lead.",
        )

    # Check if already has pending/approved application this session
    existing = await db.timpApplications.find_one({
        "$or": [{"userId": uid}, {"studentId": uid}],
        "sessionId": sid,
        "status": {"$in": ["pending", "approved"]},
    })
    if existing:
        response.status_code = 200
        return _app_to_response({
            **existing,
            "alreadyApplied": True,
            "reason": "already_applied",
        })

    raw_level = user.get("level") or user.get("currentLevel")
    stored_level = _normalize_level(raw_level)

    doc = {
        "userId": uid,
        "studentId": uid,
        "userName": f"{user.get('firstName', '')} {user.get('lastName', '')}".strip(),
        "userLevel": stored_level,
        "motivation": data.motivation,
        "skills": data.skills,
        "availability": data.availability,
        "maxMentees": data.maxMentees,
        "status": MentorApplicationStatus.pending.value,
        "feedback": None,
        "sessionId": sid,
        "reviewedBy": None,
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": None,
    }
    try:
        result = await db.timpApplications.insert_one(doc)
    except DuplicateKeyError:
        existing_after = await db.timpApplications.find_one({
            "$or": [{"userId": uid}, {"studentId": uid}],
            "sessionId": sid,
            "status": {"$in": ["pending", "approved"]},
        })
        if existing_after:
            response.status_code = 200
            return _app_to_response({
                **existing_after,
                "alreadyApplied": True,
                "reason": "already_applied",
            })
        raise HTTPException(
            status_code=400,
            detail="Unable to complete TIMP application at the moment. Please try again.",
        )
    doc["_id"] = result.inserted_id
    return _app_to_response(doc)


@router.get("/applications")
async def list_mentor_applications(
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None, description="Search by applicant name"),
    limit: int = Query(20, ge=1, le=100),
    skip: int = Query(0, ge=0),
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """TIMP lead lists mentor applications for the current session."""
    db = get_database()
    query: dict = {"sessionId": str(session["_id"])}
    if status:
        query["status"] = status
    if search:
        query["userName"] = {"$regex": re.escape(search), "$options": "i"}
    total = await db.timpApplications.count_documents(query)
    cursor = db.timpApplications.find(query).sort("createdAt", -1).skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    return {"items": [_app_to_response(d) for d in docs], "total": total}


@router.patch("/applications/{app_id}/review", response_model=MentorApplicationResponse)
async def review_mentor_application(
    app_id: str,
    data: MentorApplicationReview,
    request: Request,
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """TIMP lead approves or rejects a mentor application."""
    db = get_database()
    if not ObjectId.is_valid(app_id):
        raise HTTPException(status_code=400, detail="Invalid application ID")

    # Only allow approving or rejecting (not setting back to pending)
    if data.status == MentorApplicationStatus.pending:
        raise HTTPException(status_code=400, detail="Review status must be 'approved' or 'rejected'")

    # Fetch current application to validate state
    current = await db.timpApplications.find_one({"_id": ObjectId(app_id)})
    if not current:
        raise HTTPException(status_code=404, detail="Application not found")

    # Session gating — prevent modifying apps from other sessions
    session_id = str(session["_id"])
    if current.get("sessionId") != session_id:
        raise HTTPException(status_code=403, detail="Cannot modify applications from a different session")

    # Prevent re-reviewing already reviewed applications
    if current.get("status") != "pending":
        raise HTTPException(
            status_code=400,
            detail=f"Application has already been {current['status']}. Only pending applications can be reviewed.",
        )

    result = await db.timpApplications.find_one_and_update(
        {"_id": ObjectId(app_id)},
        {
            "$set": {
                "status": data.status.value,
                "feedback": data.feedback,
                "reviewedBy": str(user["_id"]),
                "updatedAt": datetime.now(timezone.utc),
            }
        },
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Application not found")

    await AuditLogger.log(
        action=f"timp.application_{data.status.value}",
        actor_id=str(user["_id"]),
        actor_email=user.get("email", "unknown"),
        resource_type="timp_application",
        resource_id=app_id,
        details={"status": data.status.value, "applicant": result.get("userName"), "feedback": data.feedback},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    # Notify the applicant about the review result
    applicant_id = result.get("userId") or result.get("studentId")
    if applicant_id:
        try:
            from app.routers.notifications import create_notification
            status_label = "approved" if data.status.value == "approved" else "rejected"
            await create_notification(
                user_id=applicant_id,
                type="timp",
                title=f"TIMP Application {status_label.title()}",
                message=f"Your TIMP mentor application has been {status_label}.{(' Feedback: ' + data.feedback) if data.feedback else ''}",
                link="/dashboard/timp",
                category="timp",
            )
        except Exception:
            pass  # Non-critical

    return _app_to_response(result)


@router.get("/my-application", response_model=Optional[MentorApplicationResponse])
async def get_my_application(
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """Get the current user's mentor application for this session."""
    db = get_database()
    uid = str(user["_id"])
    doc = await db.timpApplications.find_one({
        "$or": [{"userId": uid}, {"studentId": uid}],
        "sessionId": str(session["_id"]),
    })
    if not doc:
        return None
    return _app_to_response(doc)


@router.patch("/my-application", response_model=MentorApplicationResponse)
async def update_my_application(
    data: MentorApplicationCreate,
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """Allow applicant to edit their mentor application while still pending."""
    db = get_database()
    uid = str(user["_id"])
    sid = str(session["_id"])
    doc = await db.timpApplications.find_one({
        "$or": [{"userId": uid}, {"studentId": uid}],
        "sessionId": sid,
    })
    if not doc:
        raise HTTPException(status_code=404, detail="No mentor application found")
    if doc.get("status") != MentorApplicationStatus.pending.value:
        raise HTTPException(status_code=400, detail="Only pending applications can be edited")

    updates = {
        "motivation": data.motivation.strip(),
        "skills": data.skills.strip(),
        "availability": data.availability.strip(),
        "maxMentees": data.maxMentees,
        "updatedAt": datetime.now(timezone.utc),
    }
    updated = await db.timpApplications.find_one_and_update(
        {"_id": doc["_id"]},
        {"$set": updates},
        return_document=True,
    )
    return _app_to_response(updated)


@router.delete("/my-application")
async def withdraw_my_application(
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """Allow applicant to withdraw their pending mentor application."""
    db = get_database()
    uid = str(user["_id"])
    sid = str(session["_id"])
    doc = await db.timpApplications.find_one({
        "$or": [{"userId": uid}, {"studentId": uid}],
        "sessionId": sid,
    })
    if not doc:
        raise HTTPException(status_code=404, detail="No mentor application found")
    if doc.get("status") != MentorApplicationStatus.pending.value:
        raise HTTPException(status_code=400, detail="Only pending applications can be withdrawn")

    await db.timpApplications.delete_one({"_id": doc["_id"]})
    return {"message": "Application withdrawn"}


# ═══════════════════════════════════════════════════════════════════
# ADMIN: ENRICHED MENTOR & MENTEE CANDIDATE DATA
# ═══════════════════════════════════════════════════════════════════


@router.get("/admin/mentors")
async def get_enriched_mentors(
    search: Optional[str] = Query(None, description="Search by name"),
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """
    Get approved mentors with full user details + active pair counts.
    Used by the TIMP admin assignment page.
    """
    db = get_database()
    sid = str(session["_id"])

    query: dict = {"sessionId": sid, "status": "approved"}
    if search:
        query["userName"] = {"$regex": re.escape(search), "$options": "i"}

    apps = await db.timpApplications.find(query).sort("userName", 1).to_list(length=500)

    # Include active TIMP leads as implicit approved mentors (even without applications)
    lead_roles = await db.roles.find(
        {
            "sessionId": sid,
            "position": "timp_lead",
            "isActive": True,
        },
        {"userId": 1},
    ).to_list(length=20)
    lead_user_ids = [r.get("userId") for r in lead_roles if r.get("userId")]

    # Batch-fetch user docs and pair counts
    app_user_ids = [
        a.get("userId") or a.get("studentId")
        for a in apps
        if a.get("userId") or a.get("studentId")
    ]
    all_user_ids = sorted(set([*app_user_ids, *lead_user_ids]))
    user_oids = [ObjectId(uid) for uid in all_user_ids if ObjectId.is_valid(uid)]
    users_cursor = db.users.find({"_id": {"$in": user_oids}})
    users_map = {str(u["_id"]): u async for u in users_cursor}

    # Add implicit mentor entries for leads not already in approved applications
    existing_user_ids = set(app_user_ids)
    for lead_uid in lead_user_ids:
        if lead_uid in existing_user_ids:
            continue
        lead_user = users_map.get(lead_uid)
        if not lead_user:
            continue
        apps.append({
            "_id": f"lead-{lead_uid}",
            "userId": lead_uid,
            "userName": f"{lead_user.get('firstName', '')} {lead_user.get('lastName', '')}".strip(),
            "skills": "TIMP Lead",
            "availability": "Coordinated by TIMP lead",
            "motivation": "Implicit mentor role via TIMP leadership",
            "maxMentees": 10,
        })

    # Count active pairs per mentor
    pipeline = [
        {"$match": {"mentorId": {"$in": all_user_ids}, "sessionId": sid, "status": "active"}},
        {"$group": {"_id": "$mentorId", "count": {"$sum": 1}}},
    ]
    pair_counts = {doc["_id"]: doc["count"] async for doc in db.timpPairs.aggregate(pipeline)}

    result = []
    for a in apps:
        canonical_user_id = a.get("userId") or a.get("studentId") or ""
        if not canonical_user_id:
            continue
        max_mentees = _normalize_max_mentees(a.get("maxMentees"), default=2)
        u = users_map.get(canonical_user_id, {})
        result.append({
            "applicationId": str(a["_id"]),
            "userId": canonical_user_id,
            "userName": a.get("userName", "Unknown applicant"),
            "email": u.get("email", ""),
            "matricNumber": u.get("matricNumber", ""),
            "level": _normalize_level(u.get("currentLevel") or a.get("userLevel")),
            "phone": u.get("phone"),
            "gender": u.get("gender") or u.get("sex"),
            "skills": a.get("skills", ""),
            "availability": a.get("availability", ""),
            "motivation": a.get("motivation", ""),
            "maxMentees": max_mentees,
            "activePairs": pair_counts.get(canonical_user_id, 0),
            "isFull": pair_counts.get(canonical_user_id, 0) >= max_mentees,
            "profilePictureUrl": u.get("profilePictureUrl"),
        })

    return {"items": result, "total": len(result)}


@router.get("/admin/mentee-candidates")
async def get_mentee_candidates(
    search: Optional[str] = Query(None, description="Search by name or matric"),
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """
    Get 100L freshmen who are potential mentees.
    Excludes students already paired as mentees in the current session.
    """
    db = get_database()
    sid = str(session["_id"])

    # Get all 100L students
    user_query: dict = {"currentLevel": "100L"}
    if search:
        search_regex = {"$regex": re.escape(search), "$options": "i"}
        user_query["$or"] = [
            {"firstName": search_regex},
            {"lastName": search_regex},
            {"matricNumber": search_regex},
            {"email": search_regex},
        ]

    freshmen = await db.users.find(
        user_query,
        {"_id": 1, "firstName": 1, "lastName": 1, "email": 1, "matricNumber": 1,
         "currentLevel": 1, "phone": 1, "profilePictureUrl": 1}
    ).sort("firstName", 1).to_list(length=1000)

    # Get IDs of students already paired as mentees this session
    paired_cursor = db.timpPairs.find(
        {"sessionId": sid, "status": {"$in": ["active", "paused"]}},
        {"menteeId": 1}
    )
    paired_ids = {doc["menteeId"] async for doc in paired_cursor}

    result = []
    for f in freshmen:
        uid = str(f["_id"])
        result.append({
            "userId": uid,
            "firstName": f.get("firstName", ""),
            "lastName": f.get("lastName", ""),
            "email": f.get("email", ""),
            "matricNumber": f.get("matricNumber", ""),
            "level": f.get("currentLevel", "100L"),
            "phone": f.get("phone"),
            "gender": f.get("gender") or f.get("sex"),
            "profilePictureUrl": f.get("profilePictureUrl"),
            "alreadyPaired": uid in paired_ids,
        })

    return {"items": result, "total": len(result)}


@router.get("/admin/user/{user_id}")
async def get_timp_user_details(
    user_id: str,
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """Get detailed info about a student for the TIMP admin view."""
    db = get_database()
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=400, detail="Invalid user ID")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    sid = str(session["_id"])

    # Get TIMP application if exists
    app_doc = await db.timpApplications.find_one({
        "$or": [{"userId": user_id}, {"studentId": user_id}],
        "sessionId": sid,
    })

    # Get active pairs
    pairs_cursor = db.timpPairs.find({
        "$or": [{"mentorId": user_id}, {"menteeId": user_id}],
        "sessionId": sid,
    })
    pairs = await pairs_cursor.to_list(length=20)

    return {
        "userId": user_id,
        "firstName": target.get("firstName", ""),
        "lastName": target.get("lastName", ""),
        "email": target.get("email", ""),
        "gender": target.get("gender") or target.get("sex"),
        "matricNumber": target.get("matricNumber", ""),
        "level": target.get("currentLevel"),
        "phone": target.get("phone"),
        "bio": target.get("bio"),
        "skills": target.get("skills", []),
        "profilePictureUrl": target.get("profilePictureUrl"),
        "application": _app_to_response(app_doc) if app_doc else None,
        "pairs": [_pair_to_response(p) for p in pairs],
    }


# ═══════════════════════════════════════════════════════════════════
# MENTORSHIP PAIRS
# ═══════════════════════════════════════════════════════════════════


@router.post("/pairs", response_model=PairResponse, status_code=201)
async def create_pair(
    data: CreatePairRequest,
    request: Request,
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """TIMP lead creates a mentor-mentee pair."""
    db = get_database()
    sid = str(session["_id"])

    # Verify mentor is approved
    mentor_app = await db.timpApplications.find_one({
        "$or": [{"userId": data.mentorId}, {"studentId": data.mentorId}],
        "sessionId": sid,
        "status": "approved",
    })
    if not mentor_app:
        mentor_is_lead = await _is_timp_lead(db, data.mentorId, sid)
        if mentor_is_lead:
            mentor_app = {"maxMentees": 10}
        else:
            raise HTTPException(status_code=400, detail="Mentor has no approved application")

    # Count existing active pairs for this mentor
    active_count = await db.timpPairs.count_documents({
        "mentorId": data.mentorId,
        "sessionId": sid,
        "status": PairStatus.active.value,
    })
    if active_count >= mentor_app.get("maxMentees", 2):
        raise HTTPException(
            status_code=400,
            detail=f"Mentor already has {active_count} active mentees (max: {mentor_app.get('maxMentees', 2)})",
        )

    # Check duplicate pair
    existing = await db.timpPairs.find_one({
        "mentorId": data.mentorId,
        "menteeId": data.menteeId,
        "sessionId": sid,
        "status": {"$in": ["active", "paused"]},
    })
    if existing:
        raise HTTPException(status_code=400, detail="This pair already exists")

    # Get user names
    if not ObjectId.is_valid(data.mentorId) or not ObjectId.is_valid(data.menteeId):
        raise HTTPException(status_code=400, detail="Invalid mentor or mentee ID")
    if data.mentorId == data.menteeId:
        raise HTTPException(status_code=400, detail="Mentor and mentee cannot be the same person")
    mentor = await db.users.find_one({"_id": ObjectId(data.mentorId)})
    mentee = await db.users.find_one({"_id": ObjectId(data.menteeId)})
    if not mentor or not mentee:
        raise HTTPException(status_code=404, detail="Mentor or mentee user not found")

    doc = {
        "mentorId": data.mentorId,
        "mentorName": f"{mentor.get('firstName', '')} {mentor.get('lastName', '')}".strip(),
        "menteeId": data.menteeId,
        "menteeName": f"{mentee.get('firstName', '')} {mentee.get('lastName', '')}".strip(),
        "status": PairStatus.active.value,
        "sessionId": sid,
        "feedbackCount": 0,
        "createdBy": str(user["_id"]),
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": None,
    }
    result = await db.timpPairs.insert_one(doc)
    doc["_id"] = result.inserted_id

    try:
        await _sync_pair_role_tags(db, sid, data.mentorId, data.menteeId)
    except Exception:
        pass

    # Automatically accept DM connection between mentor & mentee so Open DM works immediately
    try:
        now = datetime.now(timezone.utc)
        existing_conn = await db.dm_connections.find_one({
            "$or": [
                {"fromUserId": data.mentorId, "toUserId": data.menteeId},
                {"fromUserId": data.menteeId, "toUserId": data.mentorId},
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
                "fromUserId": data.mentorId,
                "toUserId": data.menteeId,
                "status": "accepted",
                "createdAt": now,
                "acceptedAt": now,
            })
    except Exception:
        pass  # Non-critical: never block pairing on DM upsert

    await AuditLogger.log(
        action="timp.pair_created",
        actor_id=str(user["_id"]),
        actor_email=user.get("email", "unknown"),
        resource_type="timp_pair",
        resource_id=str(result.inserted_id),
        details={"mentor": doc["mentorName"], "mentee": doc["menteeName"]},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return _pair_to_response(doc)


@router.get("/pairs")
async def list_pairs(
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None, description="Search by mentor or mentee name"),
    limit: int = Query(20, ge=1, le=100),
    skip: int = Query(0, ge=0),
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """List mentorship pairs. TIMP leads see all; others see only their own."""
    db = get_database()
    uid = str(user["_id"])
    sid = str(session["_id"])
    role = user.get("role", "student")

    query: dict = {"sessionId": sid}
    if status:
        query["status"] = status

    # Non-admin/exco users only see pairs they're part of
    if role not in ("admin", "exco"):
        auth_filter = [{"mentorId": uid}, {"menteeId": uid}]
        if search:
            search_regex = {"$regex": re.escape(search), "$options": "i"}
            query["$and"] = [
                {"$or": auth_filter},
                {"$or": [{"mentorName": search_regex}, {"menteeName": search_regex}]},
            ]
        else:
            query["$or"] = auth_filter
    elif search:
        search_regex = {"$regex": re.escape(search), "$options": "i"}
        query["$or"] = [{"mentorName": search_regex}, {"menteeName": search_regex}]

    total = await db.timpPairs.count_documents(query)
    cursor = db.timpPairs.find(query).sort("createdAt", -1).skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    pair_ids = [str(d["_id"]) for d in docs]
    feedback_meta: dict[str, dict] = {}
    message_meta: dict[str, datetime] = {}

    if pair_ids:
        feedback_cursor = db.timpFeedback.aggregate([
            {"$match": {"pairId": {"$in": pair_ids}}},
            {
                "$group": {
                    "_id": "$pairId",
                    "lastFeedbackAt": {"$max": "$createdAt"},
                    "weeks": {"$addToSet": "$weekNumber"},
                }
            },
        ])
        async for fb in feedback_cursor:
            feedback_meta[fb["_id"]] = fb

        message_cursor = db.timpMessages.aggregate([
            {"$match": {"pairId": {"$in": pair_ids}}},
            {"$group": {"_id": "$pairId", "lastMessageAt": {"$max": "$createdAt"}}},
        ])
        async for msg in message_cursor:
            message_meta[msg["_id"]] = msg.get("lastMessageAt")

    for doc in docs:
        pid = str(doc["_id"])
        fb = feedback_meta.get(pid, {})
        last_feedback_at = fb.get("lastFeedbackAt")
        last_message_at = message_meta.get(pid)
        last_activity_at = last_feedback_at
        if last_message_at and (not last_activity_at or last_message_at > last_activity_at):
            last_activity_at = last_message_at

        doc["lastActivityAt"] = last_activity_at
        doc["feedbackStreak"] = _compute_feedback_streak(fb.get("weeks"))

    return {"items": [_pair_to_response(d) for d in docs], "total": total}


@router.patch("/pairs/{pair_id}/status")
async def update_pair_status(
    pair_id: str,
    status: PairStatus,
    request: Request,
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
    _perm=Depends(require_permission("timp:manage")),
):
    """Update pair status (pause, complete, reactivate)."""
    db = get_database()
    if not ObjectId.is_valid(pair_id):
        raise HTTPException(status_code=400, detail="Invalid pair ID")

    # Session gating — prevent modifying pairs from other sessions
    current = await db.timpPairs.find_one({"_id": ObjectId(pair_id)})
    if not current:
        raise HTTPException(status_code=404, detail="Pair not found")
    session_id = str(session["_id"])
    if current.get("sessionId") != session_id:
        raise HTTPException(status_code=403, detail="Cannot modify pairs from a different session")

    result = await db.timpPairs.find_one_and_update(
        {"_id": ObjectId(pair_id)},
        {"$set": {"status": status.value, "updatedAt": datetime.now(timezone.utc)}},
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Pair not found")

    try:
        await _sync_pair_role_tags(db, session_id, result.get("mentorId", ""), result.get("menteeId", ""))
    except Exception:
        pass

    await AuditLogger.log(
        action=f"timp.pair_{status.value}",
        actor_id=str(user["_id"]),
        actor_email=user.get("email", "unknown"),
        resource_type="timp_pair",
        resource_id=pair_id,
        details={"status": status.value, "mentor": result.get("mentorName"), "mentee": result.get("menteeName")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    # Notify both mentor and mentee about the pair status change
    try:
        from app.routers.notifications import create_bulk_notifications
        pair_user_ids = [uid for uid in [result.get("mentorId"), result.get("menteeId")] if uid]
        if pair_user_ids:
            import asyncio
            asyncio.create_task(create_bulk_notifications(
                user_ids=pair_user_ids,
                type="timp",
                title=f"TIMP Pair {status.value.title()}",
                message=f"Your mentorship pair has been {status.value}.",
                link="/dashboard/timp",
                category="timp",
            ))
    except Exception:
        pass  # Non-critical

    return _pair_to_response(result)


# ═══════════════════════════════════════════════════════════════════
# WEEKLY FEEDBACK
# ═══════════════════════════════════════════════════════════════════


@router.post("/pairs/{pair_id}/feedback", response_model=FeedbackResponse, status_code=201)
async def submit_feedback(
    pair_id: str,
    data: FeedbackCreate,
    user: dict = Depends(require_ipe_student),
):
    """Submit weekly feedback for a mentorship pair."""
    db = get_database()
    if not ObjectId.is_valid(pair_id):
        raise HTTPException(status_code=400, detail="Invalid pair ID")

    pair = await db.timpPairs.find_one({"_id": ObjectId(pair_id)})
    if not pair:
        raise HTTPException(status_code=404, detail="Pair not found")

    uid = str(user["_id"])
    if uid == pair["mentorId"]:
        role = "mentor"
    elif uid == pair["menteeId"]:
        role = "mentee"
    else:
        raise HTTPException(status_code=403, detail="You are not part of this mentorship pair")

    if pair["status"] != PairStatus.active.value:
        raise HTTPException(status_code=400, detail="This pair is not currently active")

    # Calculate week number since pair creation
    days_since = (datetime.now(timezone.utc) - pair["createdAt"]).days
    week_number = (days_since // 7) + 1

    # Check if already submitted this week
    existing = await db.timpFeedback.find_one({
        "pairId": pair_id,
        "submittedBy": uid,
        "weekNumber": week_number,
    })
    if existing:
        raise HTTPException(status_code=400, detail=f"You already submitted feedback for week {week_number}")

    doc = {
        "pairId": pair_id,
        "sessionId": str(pair.get("sessionId", "")),
        "submittedBy": uid,
        "submitterName": f"{user.get('firstName', '')} {user.get('lastName', '')}".strip(),
        "submitterRole": role,
        "rating": data.rating,
        "notes": data.notes,
        "concerns": data.concerns,
        "topicsCovered": data.topicsCovered,
        "weekNumber": week_number,
        "createdAt": datetime.now(timezone.utc),
    }
    result = await db.timpFeedback.insert_one(doc)
    doc["_id"] = result.inserted_id

    # Increment feedback count on pair
    await db.timpPairs.update_one(
        {"_id": ObjectId(pair_id)},
        {"$inc": {"feedbackCount": 1}},
    )

    return _fb_to_response(doc)


@router.get("/pairs/{pair_id}/feedback", response_model=list[FeedbackResponse])
async def get_pair_feedback(
    pair_id: str,
    user: dict = Depends(require_ipe_student),
):
    """Get feedback history for a mentorship pair."""
    db = get_database()
    if not ObjectId.is_valid(pair_id):
        raise HTTPException(status_code=400, detail="Invalid pair ID")

    pair = await db.timpPairs.find_one({"_id": ObjectId(pair_id)})
    if not pair:
        raise HTTPException(status_code=404, detail="Pair not found")

    uid = str(user["_id"])
    role = user.get("role", "student")
    # Only pair members or admins/exco can see feedback
    if role not in ("admin", "exco") and uid not in (pair["mentorId"], pair["menteeId"]):
        raise HTTPException(status_code=403, detail="Access denied")

    cursor = db.timpFeedback.find({"pairId": pair_id}).sort("weekNumber", 1)
    docs = await cursor.to_list(length=100)
    return [_fb_to_response(d) for d in docs]


# ═══════════════════════════════════════════════════════════════════
# MY TIMP INFO
# ═══════════════════════════════════════════════════════════════════


@router.get("/my")
async def get_my_timp_info(
    user: dict = Depends(require_ipe_student),
    session: dict = Depends(get_current_session),
):
    """Get the current user's full TIMP involvement — application + pairs."""
    db = get_database()
    uid = str(user["_id"])
    sid = str(session["_id"])

    application = await db.timpApplications.find_one({
        "$or": [{"userId": uid}, {"studentId": uid}],
        "sessionId": sid,
    })

    pairs_cursor = db.timpPairs.find({
        "$or": [{"mentorId": uid}, {"menteeId": uid}],
        "sessionId": sid,
    }).sort("createdAt", -1)
    pairs = await pairs_cursor.to_list(length=20)

    user_ids = {
        pid
        for pair in pairs
        for pid in [pair.get("mentorId"), pair.get("menteeId")]
        if pid and ObjectId.is_valid(pid)
    }
    user_map: dict[str, dict] = {}
    if user_ids:
        user_docs = await db.users.find(
            {"_id": {"$in": [ObjectId(pid) for pid in user_ids]}},
            {
                "firstName": 1,
                "lastName": 1,
                "email": 1,
                "phone": 1,
                "currentLevel": 1,
                "level": 1,
                "profilePictureUrl": 1,
                "bio": 1,
                "skills": 1,
            },
        ).to_list(length=len(user_ids))
        user_map = {str(u["_id"]): u for u in user_docs}

    def _pair_person(user_doc: Optional[dict], fallback_name: str, user_id: str) -> dict:
        name = fallback_name
        if user_doc:
            first = user_doc.get("firstName", "") or ""
            last = user_doc.get("lastName", "") or ""
            full = f"{first} {last}".strip()
            if full:
                name = full
        return {
            "id": user_id,
            "name": name,
            "email": user_doc.get("email") if user_doc else None,
            "phone": user_doc.get("phone") if user_doc else None,
            "level": (user_doc.get("currentLevel") or user_doc.get("level")) if user_doc else None,
            "profilePictureUrl": user_doc.get("profilePictureUrl") if user_doc else None,
            "bio": user_doc.get("bio") if user_doc else None,
            "skills": user_doc.get("skills") if user_doc else None,
        }

    # Batch fetch latest feedback timestamp per pair (zero N+1)
    pair_ids = [str(p["_id"]) for p in pairs]
    last_feedback_map: dict[str, str] = {}
    if pair_ids:
        agg = await db.timpFeedback.aggregate([
            {"$match": {"pairId": {"$in": pair_ids}}},
            {"$group": {"_id": "$pairId", "lastAt": {"$max": "$createdAt"}}},
        ]).to_list(length=len(pair_ids))
        for row in agg:
            val = row.get("lastAt")
            if isinstance(val, datetime):
                last_feedback_map[str(row["_id"])] = val.isoformat()
            elif val:
                last_feedback_map[str(row["_id"])] = str(val)

    pairs_payload = []
    for pair in pairs:
        pair_data = _pair_to_response(pair).model_dump()
        mentor_id = pair.get("mentorId", "")
        mentee_id = pair.get("menteeId", "")
        pair_data["mentor"] = _pair_person(user_map.get(mentor_id), pair.get("mentorName", ""), mentor_id)
        pair_data["mentee"] = _pair_person(user_map.get(mentee_id), pair.get("menteeName", ""), mentee_id)
        pair_data["lastFeedbackAt"] = last_feedback_map.get(str(pair["_id"]))
        pairs_payload.append(pair_data)

    # Get form open status
    settings = await db.timpSettings.find_one({"sessionId": sid})
    form_open = settings.get("formOpen", True) if settings else True

    # Get user level info
    user_level = user.get("level") or user.get("currentLevel")
    level_num = None
    if user_level:
        try:
            level_str = str(user_level).replace("L", "").replace("l", "").strip()
            level_num = int(level_str)
        except (ValueError, TypeError):
            pass

    is_timp_lead = await _is_timp_lead(db, uid, sid)

    return {
        "application": _app_to_response(application) if application else None,
        "pairs": pairs_payload,
        "isMentor": (application is not None and application["status"] == "approved") or is_timp_lead,
        "isMentee": any(p["menteeId"] == uid for p in pairs),
        "formOpen": form_open,
        "userLevel": level_num,
    }


# ═══════════════════════════════════════════════════════════════════
# ADMIN ANALYTICS
# ═══════════════════════════════════════════════════════════════════

@router.get("/analytics")
async def get_timp_analytics(
    user: dict = Depends(require_permission("timp:manage")),
    session: dict = Depends(get_current_session),
):
    """TIMP programme health dashboard."""
    db = get_database()
    sid = str(session["_id"])

    import asyncio

    (
        total_apps,
        pending_apps,
        approved_apps,
        rejected_apps,
        active_pairs,
        paused_pairs,
        completed_pairs,
        total_feedback,
    ) = await asyncio.gather(
        db.timpApplications.count_documents({"sessionId": sid}),
        db.timpApplications.count_documents({"sessionId": sid, "status": "pending"}),
        db.timpApplications.count_documents({"sessionId": sid, "status": "approved"}),
        db.timpApplications.count_documents({"sessionId": sid, "status": "rejected"}),
        db.timpPairs.count_documents({"sessionId": sid, "status": "active"}),
        db.timpPairs.count_documents({"sessionId": sid, "status": "paused"}),
        db.timpPairs.count_documents({"sessionId": sid, "status": "completed"}),
        db.timpFeedback.count_documents({"sessionId": sid}),
    )

    avg_rating_result = await db.timpFeedback.aggregate([
        {"$match": {"sessionId": sid}},
        {"$group": {"_id": None, "avg": {"$avg": "$rating"}}},
    ]).to_list(length=1)

    avg_rating = round(avg_rating_result[0]["avg"], 1) if avg_rating_result else 0

    return {
        "applications": {
            "total": total_apps,
            "pending": pending_apps,
            "approved": approved_apps,
            "rejected": rejected_apps,
            "approvalRate": round(approved_apps / total_apps * 100, 1) if total_apps else 0,
        },
        "pairs": {
            "active": active_pairs,
            "paused": paused_pairs,
            "completed": completed_pairs,
            "total": active_pairs + paused_pairs + completed_pairs,
        },
        "feedback": {
            "total": total_feedback,
            "averageRating": avg_rating,
        },
    }


# ═══════════════════════════════════════════════════════════════════
# MENTOR-MENTEE MESSAGING
# ═══════════════════════════════════════════════════════════════════

class TimpMessageCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=2000)


@router.post("/pairs/{pair_id}/messages", deprecated=True)
async def send_pair_message(
    pair_id: str,
    data: TimpMessageCreate,
    user: dict = Depends(require_ipe_student),
):
    """Send a message within a mentor-mentee pair."""
    db = get_database()
    uid = str(user["_id"])

    if not ObjectId.is_valid(pair_id):
        raise HTTPException(status_code=400, detail="Invalid pair ID")

    pair = await db.timpPairs.find_one({"_id": ObjectId(pair_id)})
    if not pair:
        raise HTTPException(status_code=404, detail="Pair not found")

    # Only active pairs allow messaging
    if pair.get("status") != "active":
        raise HTTPException(status_code=400, detail="Messaging is only available for active pairs")

    # Only mentor or mentee of this pair can send messages
    if uid not in (pair["mentorId"], pair["menteeId"]):
        raise HTTPException(status_code=403, detail="You are not part of this pair")

    msg = {
        "pairId": pair_id,
        "senderId": uid,
        "senderName": f"{user.get('firstName', '')} {user.get('lastName', '')}".strip(),
        "senderRole": "mentor" if uid == pair["mentorId"] else "mentee",
        "content": data.content,
        "createdAt": datetime.now(timezone.utc),
    }
    await db.timpMessages.insert_one(msg)

    # Notify the other party
    recipient_id = pair["menteeId"] if uid == pair["mentorId"] else pair["mentorId"]
    try:
        from app.routers.notifications import create_notification
        await create_notification(
            user_id=recipient_id,
            type="timp_message",
            title=f"New message from {msg['senderName']}",
            message=data.content[:100],
            link="/dashboard/timp",
            category="mentoring",
        )
    except Exception:
        pass

    return {"message": "Message sent"}


@router.get("/pairs/{pair_id}/messages", deprecated=True)
async def get_pair_messages(
    pair_id: str,
    user: dict = Depends(require_ipe_student),
    limit: int = Query(50, ge=1, le=200),
):
    """Get messages for a mentor-mentee pair."""
    db = get_database()
    uid = str(user["_id"])

    if not ObjectId.is_valid(pair_id):
        raise HTTPException(status_code=400, detail="Invalid pair ID")

    pair = await db.timpPairs.find_one({"_id": ObjectId(pair_id)})
    if not pair:
        raise HTTPException(status_code=404, detail="Pair not found")

    # Only mentor, mentee, or admin can read messages
    has_manage = False
    try:
        from ..core.permissions import get_user_permissions
        perms = await get_user_permissions(uid, pair.get("sessionId", ""))
        has_manage = "timp:manage" in perms
    except Exception:
        pass

    if uid not in (pair["mentorId"], pair["menteeId"]) and not has_manage:
        raise HTTPException(status_code=403, detail="Access denied")

    cursor = db.timpMessages.find({"pairId": pair_id}).sort("createdAt", -1).limit(limit)
    messages = []
    async for m in cursor:
        m["_id"] = str(m["_id"])
        messages.append(m)
    messages.reverse()  # chronological order
    return messages
