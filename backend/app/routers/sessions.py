"""
Session Management Router

Handles academic session CRUD operations and session switching.
This is the core of the "time travel" feature.
"""

from fastapi import APIRouter, HTTPException, Depends, Query, status
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone
from bson import ObjectId

from app.models.session import Session, SessionCreate, SessionUpdate, SessionSummary
from app.db import get_database, get_database_client
from app.core.security import verify_token
from app.core.permissions import require_permission
from app.core.transactions import activate_session_atomically, delete_session_with_data
from app.core.audit import AuditLogger
from app.routers.notifications import create_bulk_notifications

router = APIRouter(prefix="/api/v1/sessions", tags=["Sessions"])

IPE_DEPARTMENTS = ["Industrial Engineering", "Industrial and Production Engineering"]
ROLLOVER_ORDER = [
    ("500L", "Alumni"),
    ("400L", "500L"),
    ("300L", "400L"),
    ("200L", "300L"),
    ("100L", "200L"),
]


class SessionRolloverRequest(BaseModel):
    graduationYear: int = Field(..., ge=2000, le=2040)
    graduateFinalYear: bool = True
    promoteUndergraduates: bool = True
    ipeOnly: bool = True
    sendAlumniWelcomeNotification: bool = True
    targetSessionId: Optional[str] = None
    autoEnrollInTargetSession: bool = True
    activateTargetSession: bool = False
    enterHolidayMode: bool = True
    holidayLabel: Optional[str] = None
    holidayMessage: Optional[str] = None
    expectedResumptionDate: Optional[str] = None
    excludeUserIds: List[str] = Field(default_factory=list)
    revokeSuperAdminOnGraduation: bool = False
    closeConcludedTimpPairs: bool = True
    revokeOldClassRepsOnPromote: bool = True
    closeGraduatedTeamApplications: bool = True


def _infer_graduation_year(session_doc: dict) -> int:
    name = str(session_doc.get("name") or "")
    parts = name.split("/")
    if len(parts) == 2 and parts[1].isdigit():
        return int(parts[1])
    end_dt = session_doc.get("semester2EndDate") or session_doc.get("endDate")
    if isinstance(end_dt, datetime):
        return end_dt.year
    return datetime.now(timezone.utc).year


def normalize_session_doc(doc: dict) -> dict:
    """Ensure session doc has semester date fields (backward compat for old docs)."""
    if "semester1StartDate" not in doc and "startDate" in doc:
        start = doc["startDate"]
        end = doc.get("endDate", start)
        midpoint = start + (end - start) / 2
        doc["semester1StartDate"] = start
        doc["semester1EndDate"] = midpoint
        doc["semester2StartDate"] = midpoint
        doc["semester2EndDate"] = end
    return doc


def compute_current_semester(doc: dict) -> int:
    """Compute currentSemester from semester dates for a raw MongoDB doc."""
    sem2_start = doc.get("semester2StartDate")
    if sem2_start:
        now = datetime.now(timezone.utc)
        # MongoDB returns naive datetimes; treat them as UTC for comparison
        if sem2_start.tzinfo is None:
            sem2_start = sem2_start.replace(tzinfo=timezone.utc)
        return 1 if now < sem2_start else 2
    return doc.get("currentSemester", 1)


@router.post("/", response_model=Session, status_code=status.HTTP_201_CREATED)
async def create_session(
    session_data: SessionCreate,
    user_data: dict = Depends(require_permission("session:create"))
):
    """
    Create a new academic session.
    Requires session:create permission.
    
    If isActive=True, all other sessions will be set to inactive.
    """
    db = get_database()
    sessions = db["sessions"]
    
    # Check if session with this name already exists
    existing = await sessions.find_one({"name": session_data.name})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Session {session_data.name} already exists"
        )
    
    # Create session document first (inactive)
    session_dict = session_data.model_dump()
    session_dict["createdAt"] = datetime.now(timezone.utc)
    session_dict["updatedAt"] = datetime.now(timezone.utc)
    
    # Always create as inactive first to prevent race conditions
    original_active_state = session_dict.get("isActive", False)
    session_dict["isActive"] = False
    
    result = await sessions.insert_one(session_dict)
    created_session = await sessions.find_one({"_id": result.inserted_id})
    
    # If this session should be active, use atomic transaction
    if original_active_state:
        client = get_database_client()
        await activate_session_atomically(client, str(result.inserted_id))
        
        # Fetch updated session
        created_session = await sessions.find_one({"_id": result.inserted_id})
    
    # Convert ObjectId to string
    created_session["_id"] = str(created_session["_id"])
    normalize_session_doc(created_session)
    
    await AuditLogger.log(
        action=AuditLogger.SESSION_CREATED,
        actor_id=user_data.get("_id", ""),
        actor_email=user_data.get("email", ""),
        resource_type="session",
        resource_id=str(result.inserted_id),
        details={"name": session_data.name}
    )
    from app.core.cache import cache_delete, cache_delete_pattern
    await cache_delete("admin_stats")
    await cache_delete_pattern("student_dashboard:*")
    await cache_delete_pattern("academic_context:*")
    return Session(**created_session)


@router.get("/", response_model=List[SessionSummary])
async def list_sessions(
    active_only: bool = False,
    limit: int = None
):
    """
    List all academic sessions.
    Returns lightweight summaries for dropdowns.
    
    Public endpoint - no authentication required for read-only access.
    Query params:
    - active_only: Filter to only active sessions
    - limit: Limit number of results
    """
    db = get_database()
    sessions = db["sessions"]
    
    # Build query
    query = {}
    if active_only:
        query["isActive"] = True
    
    cursor = sessions.find(query).sort("semester1StartDate", -1)  # Most recent first
    
    if limit:
        cursor = cursor.limit(limit)
    
    session_list = await cursor.to_list(length=None)
    
    return [
        SessionSummary(
            id=str(s["_id"]),
            name=s["name"],
            isActive=s.get("isActive", False),
            currentSemester=compute_current_semester(normalize_session_doc(s)),
            startDate=s.get("semester1StartDate"),
            endDate=s.get("semester2EndDate"),
            semester1StartDate=s.get("semester1StartDate"),
            semester1EndDate=s.get("semester1EndDate"),
            semester2StartDate=s.get("semester2StartDate"),
            semester2EndDate=s.get("semester2EndDate"),
        )
        for s in session_list
    ]


@router.get("/active", response_model=Session)
async def get_active_session(user_data: dict = Depends(verify_token)):
    """
    Get the currently active academic session.
    This is the default session for all operations.
    """
    db = get_database()
    sessions = db["sessions"]
    
    active_session = await sessions.find_one({"isActive": True})
    
    if not active_session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active session found. Please contact an administrator."
        )
    
    active_session["_id"] = str(active_session["_id"])
    normalize_session_doc(active_session)
    return Session(**active_session)


@router.get("/{session_id}", response_model=Session)
async def get_session(
    session_id: str,
    user_data: dict = Depends(verify_token)
):
    """Get a specific session by ID"""
    db = get_database()
    sessions = db["sessions"]
    
    if not ObjectId.is_valid(session_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid session ID format"
        )
    
    session = await sessions.find_one({"_id": ObjectId(session_id)})
    
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session {session_id} not found"
        )
    
    session["_id"] = str(session["_id"])
    normalize_session_doc(session)
    return Session(**session)


@router.patch("/{session_id}", response_model=Session)
async def update_session(
    session_id: str,
    session_update: SessionUpdate,
    user_data: dict = Depends(require_permission("session:edit"))
):
    """
    Update session details.
    Requires session:edit permission.
    
    If setting isActive=True, all other sessions will be deactivated.
    """
    db = get_database()
    sessions = db["sessions"]
    
    if not ObjectId.is_valid(session_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid session ID format"
        )
    
    # Get existing session
    existing = await sessions.find_one({"_id": ObjectId(session_id)})
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session {session_id} not found"
        )
    
    # If activating this session, deactivate others atomically
    # Note: For true atomicity, run create_indexes.py to add unique constraint
    raw_update = session_update.model_dump(exclude_unset=True)
    auto_enroll_undergrads = bool(raw_update.pop("autoEnrollUndergrads", False))
    exit_holiday_mode = raw_update.pop("exitHolidayMode", True)
    update_data = raw_update
    enrolled_on_activate = 0
    if update_data.get("isActive") is True:
        # First deactivate all sessions
        await sessions.update_many(
            {},
            {"$set": {"isActive": False}}
        )
        
        # Then activate only this one
        update_data["isActive"] = True

        # Bust cached active session so permission checks pick up the change
        from app.core.permissions import invalidate_session_cache
        invalidate_session_cache()

        # Deferred migration: optionally exit Holiday Mode when resuming a new session
        if exit_holiday_mode is not False:
            await db["platformSettings"].update_one(
                {"_id": "academicMode"},
                {
                    "$set": {
                        "holidayMode": False,
                        "reason": "manual",
                        "updatedAt": datetime.now(timezone.utc),
                        "updatedBy": user_data.get("_id"),
                    }
                },
                upsert=True,
            )

        # Deferred migration: optionally auto-enroll active IPE 100L-500L students
        if auto_enroll_undergrads:
            now_act = datetime.now(timezone.utc)
            undergrad_docs = await db["users"].find(
                {
                    "isActive": {"$ne": False},
                    "currentLevel": {"$in": ["100L", "200L", "300L", "400L", "500L"]},
                    "department": {"$in": IPE_DEPARTMENTS},
                },
                {"_id": 1, "currentLevel": 1},
            ).to_list(length=5000)
            existing_enroll = await db["enrollments"].find(
                {"sessionId": session_id}, {"studentId": 1}
            ).to_list(length=10000)
            existing_ids = {str(e.get("studentId")) for e in existing_enroll}
            to_insert = [
                {
                    "studentId": str(stu["_id"]),
                    "sessionId": session_id,
                    "level": stu.get("currentLevel"),
                    "enrollmentDate": now_act,
                    "createdAt": now_act,
                    "updatedAt": now_act,
                    "isActive": True,
                }
                for stu in undergrad_docs
                if str(stu["_id"]) not in existing_ids
            ]
            if to_insert:
                await db["enrollments"].insert_many(to_insert)
                enrolled_on_activate = len(to_insert)
    
    # Update session
    update_data["updatedAt"] = datetime.now(timezone.utc)
    await sessions.update_one(
        {"_id": ObjectId(session_id)},
        {"$set": update_data}
    )
    
    # Return updated session
    updated_session = await sessions.find_one({"_id": ObjectId(session_id)})
    updated_session["_id"] = str(updated_session["_id"])
    normalize_session_doc(updated_session)
    
    action = AuditLogger.SESSION_ACTIVATED if update_data.get("isActive") else AuditLogger.SESSION_UPDATED
    await AuditLogger.log(
        action=action,
        actor_id=user_data.get("_id", ""),
        actor_email=user_data.get("email", ""),
        resource_type="session",
        resource_id=session_id,
        resource_label=updated_session.get("name"),
        session_id=session_id,
        details={
            "name": updated_session.get("name"),
            "updated_fields": [k for k in update_data.keys() if k != "updatedAt"],
            "autoEnrolledCount": enrolled_on_activate,
            "exitedHolidayMode": bool(update_data.get("isActive") is True and exit_holiday_mode is not False),
        },
    )
    from app.core.cache import cache_delete, cache_delete_pattern
    await cache_delete("admin_stats")
    await cache_delete("platform_settings:academic_mode")
    await cache_delete_pattern("student_dashboard:*")
    await cache_delete_pattern("academic_context:*")
    return Session(**updated_session)


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(
    session_id: str,
    user_data: dict = Depends(require_permission("session:delete"))
):
    """
    Delete a session.
    Requires session:delete permission.
    
    WARNING: This will also delete all session-scoped data
    (payments, events, announcements, roles).
    """
    db = get_database()
    sessions = db["sessions"]
    
    if not ObjectId.is_valid(session_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid session ID format"
        )
    
    # Check if session exists
    session = await sessions.find_one({"_id": ObjectId(session_id)})
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session {session_id} not found"
        )
    
    # Don't allow deleting the active session
    if session.get("isActive"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete the active session. Please activate another session first."
        )
    
    # Delete the session and all its data atomically using transaction
    client = get_database_client()
    await delete_session_with_data(client, session_id)
    
    await AuditLogger.log(
        action=AuditLogger.SESSION_DELETED,
        actor_id=user_data.get("_id", ""),
        actor_email=user_data.get("email", ""),
        resource_type="session",
        resource_id=session_id,
        details={"name": session.get("name", "")}
    )
    from app.core.cache import cache_delete, cache_delete_pattern
    await cache_delete("admin_stats")
    await cache_delete_pattern("student_dashboard:*")
    await cache_delete_pattern("academic_context:*")
    return None


@router.get("/{session_id}/rollover-preview")
async def preview_session_rollover(
    session_id: str,
    ipe_only: bool = Query(True),
    user_data: dict = Depends(require_permission("session:edit")),
):
    """
    Preview exact student cohort counts before concluding a session and
    graduating 500L students to Alumni / promoting 100L-400L cohorts.
    """
    if not ObjectId.is_valid(session_id):
        raise HTTPException(status_code=400, detail="Invalid session ID format")

    db = get_database()
    session_doc = await db.sessions.find_one({"_id": ObjectId(session_id)})
    if not session_doc:
        raise HTTPException(status_code=404, detail="Session not found")

    eligible_base = {
        "isActive": {"$ne": False},
        "lastPromotedFromSessionId": {"$ne": session_id},
        "graduatedFromSessionId": {"$ne": session_id},
    }

    transitions = []
    total_graduating = 0
    total_promoting = 0

    for from_lvl, to_lvl in ROLLOVER_ORDER:
        lvl_query = {**eligible_base, "currentLevel": from_lvl}
        ipe_count = await db.users.count_documents(
            {**lvl_query, "department": {"$in": IPE_DEPARTMENTS}}
        )
        total_lvl_count = await db.users.count_documents(lvl_query)
        ext_count = max(0, total_lvl_count - ipe_count)
        selected_count = ipe_count if ipe_only else total_lvl_count

        if from_lvl == "500L":
            total_graduating += selected_count
        else:
            total_promoting += selected_count

        transitions.append(
            {
                "fromLevel": from_lvl,
                "toLevel": to_lvl,
                "ipeCount": ipe_count,
                "externalCount": ext_count,
                "selectedCount": selected_count,
            }
        )

    already_processed = await db.users.count_documents(
        {
            "$or": [
                {"lastPromotedFromSessionId": session_id},
                {"graduatedFromSessionId": session_id},
            ]
        }
    )

    # Preview 500L students (for carryover/spillover exclusion) & roles to revoke on graduation
    grad_user_query = {
        **eligible_base,
        "currentLevel": "500L",
        **({"department": {"$in": IPE_DEPARTMENTS}} if ipe_only else {}),
    }
    grad_students_docs = await db.users.find(
        grad_user_query,
        {"_id": 1, "firstName": 1, "lastName": 1, "matricNumber": 1, "email": 1},
    ).sort("firstName", 1).to_list(length=300)
    grad_id_strs = {str(u["_id"]) for u in grad_students_docs}
    grad_id_candidates: list = list(grad_id_strs) + [ObjectId(uid) for uid in grad_id_strs if ObjectId.is_valid(uid)]

    user_lookup = {
        str(u["_id"]): {
            "userId": str(u["_id"]),
            "name": f"{u.get('firstName', '')} {u.get('lastName', '')}".strip() or u.get("email", "Student"),
            "email": u.get("email", ""),
        }
        for u in grad_students_docs
    }

    roles_to_revoke_map: dict[str, set[str]] = {}
    grad_super_admin_ids: set[str] = set()
    if grad_id_candidates:
        active_grad_roles = await db.roles.find(
            {"userId": {"$in": grad_id_candidates}, "isActive": True},
            {"userId": 1, "position": 1},
        ).to_list(length=1000)
        for r in active_grad_roles:
            uid = str(r.get("userId"))
            pos = str(r.get("position") or "")
            if pos == "super_admin":
                grad_super_admin_ids.add(uid)
            elif pos:
                roles_to_revoke_map.setdefault(uid, set()).add(pos)

    all_super_admin_roles = await db.roles.find(
        {"position": "super_admin", "isActive": True},
        {"userId": 1},
    ).to_list(length=200)
    all_super_admin_ids = {str(r.get("userId")) for r in all_super_admin_roles}
    remaining_undergrad_super_admins = len(all_super_admin_ids - grad_super_admin_ids)

    graduating_roles_to_revoke = [
        {**user_lookup.get(uid, {"userId": uid, "name": uid, "email": ""}), "positions": sorted(positions)}
        for uid, positions in roles_to_revoke_map.items()
    ]
    graduating_super_admins = [
        user_lookup.get(uid, {"userId": uid, "name": uid, "email": ""})
        for uid in sorted(grad_super_admin_ids)
    ]

    # Pre-wrap-up readiness check (open/pending items to review before concluding)
    pending_bt_500l = (
        await db.bankTransfers.count_documents(
            {"status": "pending", "studentId": {"$in": grad_id_candidates}}
        )
        if grad_id_candidates
        else 0
    )
    pending_bt_total = await db.bankTransfers.count_documents(
        {"status": "pending", "sessionId": session_id}
    )
    pending_press_reviews = await db.press_articles.count_documents(
        {"status": {"$in": ["submitted", "in_review", "revision_requested"]}}
    )
    pending_team_apps_500l = (
        await db.unit_applications.count_documents(
            {"status": "pending", "userId": {"$in": grad_id_candidates}}
        )
        if grad_id_candidates
        else 0
    )
    active_timp_pairs = await db.timpPairs.count_documents(
        {"sessionId": session_id, "status": "active"}
    )
    old_class_rep_roles = await db.roles.count_documents(
        {
            "sessionId": session_id,
            "isActive": True,
            "position": {"$regex": r"^(class_rep_|asst_class_rep_)"},
        }
    )

    return {
        "sessionId": session_id,
        "sessionName": session_doc.get("name"),
        "isConcluded": bool(session_doc.get("concludedAt")),
        "concludedAt": session_doc.get("concludedAt").isoformat() if session_doc.get("concludedAt") else None,
        "suggestedGraduationYear": _infer_graduation_year(session_doc),
        "ipeOnly": ipe_only,
        "transitions": transitions,
        "totalWillGraduate": total_graduating,
        "totalWillPromote": total_promoting,
        "alreadyProcessedCount": already_processed,
        "graduatingRolesToRevoke": graduating_roles_to_revoke,
        "graduatingSuperAdmins": graduating_super_admins,
        "remainingUndergraduateSuperAdmins": remaining_undergrad_super_admins,
        "superAdminLockoutWarning": len(grad_super_admin_ids) > 0 and remaining_undergrad_super_admins == 0,
        "readiness": {
            "pendingBankTransfers500L": pending_bt_500l,
            "pendingBankTransfersTotal": pending_bt_total,
            "pendingPressReviews": pending_press_reviews,
            "pendingTeamApplications500L": pending_team_apps_500l,
            "activeTimpPairs": active_timp_pairs,
            "oldSessionClassRepRoles": old_class_rep_roles,
        },
        "graduatingStudents": [
            {
                "id": str(u["_id"]),
                "name": f"{u.get('firstName', '')} {u.get('lastName', '')}".strip() or u.get("email", "Student"),
                "matricNumber": u.get("matricNumber") or "",
                "email": u.get("email") or "",
            }
            for u in grad_students_docs
        ],
    }


async def execute_session_rollover(
    *,
    db,
    session_id: str,
    session_doc: dict,
    payload: SessionRolloverRequest,
    actor_id: str = "system",
    actor_email: str = "system@iesaui.org",
) -> dict:
    """
    Reusable idempotent end-of-session rollover engine used by both the Admin UI
    endpoint and the optional scheduled rollover check.
    1. Graduate 500L -> Alumni (with graduationYear + graduatedFromSessionId)
    2. Promote 400L->500L, 300L->400L, 200L->300L, 100L->200L top-down
    3. Auto-enroll promoted undergraduate students into targetSessionId (when supplied)
    4. Optionally activate targetSessionId atomically and clear all caches
    """
    now = datetime.now(timezone.utc)
    dept_filter = {"department": {"$in": IPE_DEPARTMENTS}} if payload.ipeOnly else {}
    excluded_oids = [
        ObjectId(uid.strip())
        for uid in (payload.excludeUserIds or [])
        if isinstance(uid, str) and ObjectId.is_valid(uid.strip())
    ]
    exclude_guard = {"_id": {"$nin": excluded_oids}} if excluded_oids else {}
    eligible_guard = {
        "isActive": {"$ne": False},
        "lastPromotedFromSessionId": {"$ne": session_id},
        "graduatedFromSessionId": {"$ne": session_id},
        **dept_filter,
        **exclude_guard,
    }

    summary: dict[str, int] = {}
    graduated_user_ids: list[str] = []
    revoked_roles_count = 0
    revoked_class_rep_roles_count = 0
    completed_timp_pairs_count = 0
    closed_team_apps_count = 0
    super_admin_preserved_for_safety = False

    if payload.graduateFinalYear:
        grad_query = {**eligible_guard, "currentLevel": "500L"}
        grad_docs = await db.users.find(grad_query, {"_id": 1}).to_list(length=5000)
        graduated_user_ids = [str(d["_id"]) for d in grad_docs]
        if graduated_user_ids:
            grad_oids = [ObjectId(uid) for uid in graduated_user_ids]
            grad_id_candidates: list = list(graduated_user_ids) + grad_oids

            # Check super_admin Zero-Lockout invariant before modifying roles
            active_super_roles = await db.roles.find(
                {"position": "super_admin", "isActive": True},
                {"userId": 1},
            ).to_list(length=200)
            all_super_ids = {str(r.get("userId")) for r in active_super_roles}
            grad_super_ids = all_super_ids.intersection(set(graduated_user_ids))
            remaining_super_ids = all_super_ids - set(graduated_user_ids)

            can_revoke_super = bool(
                payload.revokeSuperAdminOnGraduation and len(remaining_super_ids) >= 1
            )
            if payload.revokeSuperAdminOnGraduation and grad_super_ids and len(remaining_super_ids) == 0:
                super_admin_preserved_for_safety = True

            # Revoke ALL non-super_admin roles (President, VP, FinSec, Admin, Auditor, Class Rep, Unit Head, etc.)
            revoke_filter: dict = {
                "userId": {"$in": grad_id_candidates},
                "isActive": True,
            }
            if not can_revoke_super:
                revoke_filter["position"] = {"$ne": "super_admin"}
            revoke_res = await db.roles.update_many(
                revoke_filter,
                {
                    "$set": {
                        "isActive": False,
                        "revokedAt": now,
                        "revokedReason": "graduated_to_alumni",
                        "updatedAt": now,
                    }
                },
            )
            revoked_roles_count = revoke_res.modified_count

            # Graduate user docs -> Alumni
            res = await db.users.update_many(
                {"_id": {"$in": grad_oids}},
                {
                    "$set": {
                        "currentLevel": "Alumni",
                        "graduationYear": payload.graduationYear,
                        "graduatedFromSessionId": session_id,
                        "lastPromotedFromSessionId": session_id,
                        "updatedAt": now,
                    }
                },
            )
            summary["500L->Alumni"] = res.modified_count

            # Reset stale user-level role='admin'|'exco' to 'student' for everyone without preserved super_admin
            preserved_super_oids = (
                [] if can_revoke_super else [ObjectId(uid) for uid in grad_super_ids if ObjectId.is_valid(uid)]
            )
            reset_role_query: dict = {
                "_id": {"$in": grad_oids},
                "role": {"$in": ["admin", "exco"]},
            }
            if preserved_super_oids:
                reset_role_query["_id"] = {"$in": grad_oids, "$nin": preserved_super_oids}
            await db.users.update_many(reset_role_query, {"$set": {"role": "student", "updatedAt": now}})

            from app.core.permissions import invalidate_permissions_cache
            invalidate_permissions_cache()

            # Auto-close pending team/unit and TIMP applications from graduated 500L
            if payload.closeGraduatedTeamApplications:
                unit_app_res = await db.unit_applications.update_many(
                    {"userId": {"$in": grad_id_candidates}, "status": "pending"},
                    {
                        "$set": {
                            "status": "closed",
                            "reviewNote": "Auto-closed upon graduation to Alumni",
                            "reviewedAt": now,
                            "updatedAt": now,
                        }
                    },
                )
                closed_team_apps_count = unit_app_res.modified_count
                await db.timpApplications.update_many(
                    {"userId": {"$in": grad_id_candidates}, "status": "pending"},
                    {
                        "$set": {
                            "status": "closed",
                            "reviewNote": "Auto-closed upon graduation to Alumni",
                            "updatedAt": now,
                        }
                    },
                )
        else:
            summary["500L->Alumni"] = 0

    if payload.promoteUndergraduates:
        for from_lvl, to_lvl in ROLLOVER_ORDER[1:]:
            q = {**eligible_guard, "currentLevel": from_lvl}
            res = await db.users.update_many(
                q,
                {
                    "$set": {
                        "currentLevel": to_lvl,
                        "lastPromotedFromSessionId": session_id,
                        "updatedAt": now,
                    }
                },
            )
            summary[f"{from_lvl}->{to_lvl}"] = res.modified_count

        # Archive old-session Class Rep roles so promoted cohorts don't hold off-by-1 titles
        if payload.revokeOldClassRepsOnPromote:
            cr_res = await db.roles.update_many(
                {
                    "sessionId": session_id,
                    "isActive": True,
                    "position": {"$regex": r"^(class_rep_|asst_class_rep_)"},
                },
                {
                    "$set": {
                        "isActive": False,
                        "revokedAt": now,
                        "revokedReason": "session_promoted",
                        "updatedAt": now,
                    }
                },
            )
            revoked_class_rep_roles_count = cr_res.modified_count
            if revoked_class_rep_roles_count:
                from app.core.permissions import invalidate_permissions_cache
                invalidate_permissions_cache()

    # Gracefully conclude active TIMP mentorship pairs tied to this session
    if payload.closeConcludedTimpPairs:
        timp_res = await db.timpPairs.update_many(
            {"sessionId": session_id, "status": "active"},
            {
                "$set": {
                    "status": "completed",
                    "completedAt": now,
                    "completedReason": "session_concluded",
                    "updatedAt": now,
                }
            },
        )
        completed_timp_pairs_count = timp_res.modified_count

    # Step 3: Auto-enroll active undergraduate students into the target next session
    enrolled_count = 0
    target_session_doc = None
    target_sid = (payload.targetSessionId or "").strip()
    if target_sid and target_sid != session_id and ObjectId.is_valid(target_sid):
        target_session_doc = await db.sessions.find_one({"_id": ObjectId(target_sid)})
        if target_session_doc and payload.autoEnrollInTargetSession:
            undergrad_query = {
                "isActive": {"$ne": False},
                "currentLevel": {"$in": ["100L", "200L", "300L", "400L", "500L"]},
                **dept_filter,
            }
            students = await db.users.find(undergrad_query, {"_id": 1, "currentLevel": 1}).to_list(length=5000)
            existing_enrollments = await db.enrollments.find(
                {"sessionId": target_sid}, {"studentId": 1}
            ).to_list(length=10000)
            existing_ids = {str(e.get("studentId")) for e in existing_enrollments}
            to_insert = []
            for stu in students:
                uid = str(stu["_id"])
                if uid in existing_ids:
                    continue
                to_insert.append({
                    "studentId": uid,
                    "sessionId": target_sid,
                    "level": stu.get("currentLevel"),
                    "enrollmentDate": now,
                    "createdAt": now,
                    "updatedAt": now,
                    "isActive": True,
                })
            if to_insert:
                await db.enrollments.insert_many(to_insert)
                enrolled_count = len(to_insert)

    # Step 4: Optionally activate the target session atomically
    activated_target = False
    if target_session_doc and payload.activateTargetSession:
        client = get_database_client()
        await activate_session_atomically(client, target_sid)
        from app.core.permissions import invalidate_session_cache
        invalidate_session_cache()
        activated_target = True

    # Step 5: Coordinate Holiday / Session Break Mode
    holiday_mode_activated = False
    if activated_target:
        await db.platformSettings.update_one(
            {"_id": "academicMode"},
            {
                "$set": {
                    "holidayMode": False,
                    "reason": "manual",
                    "updatedAt": now,
                    "updatedBy": actor_id,
                }
            },
            upsert=True,
        )
    elif payload.enterHolidayMode:
        sess_label = (payload.holidayLabel or "").strip() or (
            f"Session Break · {session_doc.get('name')} Concluded"
        )
        sess_msg = (payload.holidayMessage or "").strip() or (
            "The academic session has concluded. Regular lectures and timetable alerts are paused until the next session begins."
        )
        await db.platformSettings.update_one(
            {"_id": "academicMode"},
            {
                "$set": {
                    "holidayMode": True,
                    "holidayLabel": sess_label,
                    "holidayMessage": sess_msg,
                    "expectedResumptionDate": (payload.expectedResumptionDate or "").strip() or None,
                    "reason": "post_session",
                    "updatedAt": now,
                    "updatedBy": actor_id,
                }
            },
            upsert=True,
        )
        holiday_mode_activated = True

    await db.sessions.update_one(
        {"_id": ObjectId(session_id)},
        {
            "$set": {
                "concludedAt": now,
                "graduationYear": payload.graduationYear,
                "rolloverEnrolledCount": enrolled_count,
                "rolloverTargetSessionId": target_sid if target_session_doc else None,
                "updatedAt": now,
            }
        },
    )

    if payload.sendAlumniWelcomeNotification and graduated_user_ids:
        try:
            await create_bulk_notifications(
                user_ids=graduated_user_ids,
                type="system",
                title=f"Welcome to UI IPE Alumni (Class of {payload.graduationYear})",
                message="Your account has transitioned to the Alumni Network. Review your dues clearance status, complete your career spotlight, and connect with undergraduates.",
                link="/alumni/dues",
                related_id=session_id,
            )
        except Exception:
            pass

    await AuditLogger.log(
        action="session.concluded_and_promoted",
        actor_id=actor_id,
        actor_email=actor_email,
        resource_type="session",
        resource_id=session_id,
        details={
            "sessionName": session_doc.get("name"),
            "graduationYear": payload.graduationYear,
            "ipeOnly": payload.ipeOnly,
            "excludedCount": len(excluded_oids),
            "revokedRolesCount": revoked_roles_count,
            "revokedClassRepRolesCount": revoked_class_rep_roles_count,
            "completedTimpPairsCount": completed_timp_pairs_count,
            "closedTeamAppsCount": closed_team_apps_count,
            "superAdminPreservedForSafety": super_admin_preserved_for_safety,
            "holidayModeActivated": holiday_mode_activated,
            "summary": summary,
            "targetSessionId": target_sid if target_session_doc else None,
            "enrolledInTargetSession": enrolled_count,
            "activatedTargetSession": activated_target,
        },
    )

    from app.core.cache import cache_delete, cache_delete_pattern
    await cache_delete("admin_stats")
    await cache_delete("platform_settings:academic_mode")
    await cache_delete_pattern("student_dashboard:*")
    await cache_delete_pattern("academic_context:*")

    return {
        "ok": True,
        "sessionId": session_id,
        "sessionName": session_doc.get("name"),
        "graduationYear": payload.graduationYear,
        "summary": summary,
        "graduatedCount": summary.get("500L->Alumni", 0),
        "revokedRolesCount": revoked_roles_count,
        "revokedClassRepRolesCount": revoked_class_rep_roles_count,
        "completedTimpPairsCount": completed_timp_pairs_count,
        "closedTeamAppsCount": closed_team_apps_count,
        "superAdminPreservedForSafety": super_admin_preserved_for_safety,
        "excludedCount": len(excluded_oids),
        "holidayModeActivated": holiday_mode_activated,
        "enrolledInTargetSession": enrolled_count,
        "targetSessionName": target_session_doc.get("name") if target_session_doc else None,
        "activatedTargetSession": activated_target,
    }


@router.post("/{session_id}/conclude-and-promote")
async def conclude_session_and_promote(
    session_id: str,
    payload: SessionRolloverRequest,
    user_data: dict = Depends(require_permission("session:edit")),
):
    """
    Safely execute end-of-session transition:
    1. Graduate 500L -> Alumni
    2. Promote 400L->500L, 300L->400L, 200L->300L, 100L->200L top-down
    3. Optionally auto-enroll promoted students into targetSessionId
    4. Optionally activate targetSessionId atomically
    """
    if not ObjectId.is_valid(session_id):
        raise HTTPException(status_code=400, detail="Invalid session ID format")

    db = get_database()
    session_doc = await db.sessions.find_one({"_id": ObjectId(session_id)})
    if not session_doc:
        raise HTTPException(status_code=404, detail="Session not found")

    if not (payload.graduateFinalYear or payload.promoteUndergraduates):
        raise HTTPException(status_code=400, detail="Select at least one promotion or graduation action")

    return await execute_session_rollover(
        db=db,
        session_id=session_id,
        session_doc=session_doc,
        payload=payload,
        actor_id=user_data.get("_id", ""),
        actor_email=user_data.get("email", ""),
    )
