"""
Enrollment Management Router

Handles student enrollment in academic sessions with their level (100L-500L).
Admins can view, create, update, and delete enrollments.
"""

import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from typing import List, Optional
from bson import ObjectId
from datetime import datetime, timezone

from pydantic import BaseModel, Field

from app.core.security import get_current_user
from app.core.permissions import require_permission
from app.models.enrollment import Enrollment, EnrollmentCreate, EnrollmentUpdate
from app.models.user import User
from app.db import get_database
from app.core.audit import AuditLogger
from app.routers.notifications import create_bulk_notifications

router = APIRouter(prefix="/api/v1/enrollments", tags=["enrollments"])


class NotifyUnenrolledRequest(BaseModel):
    sessionId: Optional[str] = None
    studentIds: Optional[List[str]] = None
    title: str = Field(default="Complete Your Session Enrollment", max_length=120)
    message: str = Field(
        default="Please sign in and confirm your current level and profile details so you are included on the active session roster.",
        max_length=600,
    )
    sendEmail: bool = False


@router.post("/", response_model=Enrollment, dependencies=[Depends(require_permission("enrollment:create"))])
async def create_enrollment(
    enrollment: EnrollmentCreate,
    current_user: User = Depends(get_current_user)
):
    """
    Create a new enrollment (assign student to session with level).
    Requires enrollment:create permission.
    """
    db = get_database()
    enrollments = db["enrollments"]
    users = db["users"]
    sessions = db["sessions"]
    
    # Verify student exists
    if not ObjectId.is_valid(enrollment.studentId):
        raise HTTPException(status_code=400, detail="Invalid student ID")
    student = await users.find_one({"_id": ObjectId(enrollment.studentId)})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    
    # Verify session exists
    if not ObjectId.is_valid(enrollment.sessionId):
        raise HTTPException(status_code=400, detail="Invalid session ID")
    session = await sessions.find_one({"_id": ObjectId(enrollment.sessionId)})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    # Check if enrollment already exists
    existing = await enrollments.find_one({
        "studentId": enrollment.studentId,
        "sessionId": enrollment.sessionId
    })
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Student already enrolled in session {session['name']}"
        )
    
    # Create enrollment
    enrollment_data = enrollment.model_dump()
    enrollment_data["enrollmentDate"] = datetime.now(timezone.utc)
    enrollment_data["isActive"] = True
    enrollment_data["createdAt"] = datetime.now(timezone.utc)
    enrollment_data["updatedAt"] = datetime.now(timezone.utc)
    
    result = await enrollments.insert_one(enrollment_data)
    created_enrollment = await enrollments.find_one({"_id": result.inserted_id})
    
    # Convert ObjectId to string
    created_enrollment["id"] = str(created_enrollment.pop("_id"))
    
    await AuditLogger.log(
        action=AuditLogger.ENROLLMENT_CREATED,
        actor_id=str(current_user.get("_id", "") if isinstance(current_user, dict) else getattr(current_user, "_id", "")),
        actor_email=str(current_user.get("email", "") if isinstance(current_user, dict) else getattr(current_user, "email", "")),
        resource_type="enrollment",
        resource_id=str(result.inserted_id),
        session_id=enrollment.sessionId,
        details={"student_id": enrollment.studentId, "level": enrollment.level}
    )
    from app.routers.sse import publish
    from app.core.cache import cache_delete
    publish("enrollment_created", {"id": str(result.inserted_id), "level": enrollment.level})
    await cache_delete("admin_stats")
    return Enrollment(**created_enrollment)


@router.get("/", dependencies=[Depends(require_permission("enrollment:view"))])
async def list_enrollments(
    session_id: Optional[str] = Query(None, description="Filter by session ID"),
    student_id: Optional[str] = Query(None, description="Filter by student ID"),
    level: Optional[str] = Query(None, description="Filter by level (100L-500L)"),
    search: Optional[str] = Query(None, description="Search by student name, email or matric"),
    sort_by: str = Query("time", description="Sort by: time | name | level"),
    sort_order: str = Query("desc", description="Sort order: asc | desc"),
    limit: int = Query(20, ge=1, le=100),
    skip: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user)
):
    """
    List enrollments with optional filters.
    Only admins and excos can view all enrollments.
    Returns enrollments with populated student and session details.
    """
    db = get_database()
    enrollments = db["enrollments"]
    users = db["users"]
    sessions = db["sessions"]
    
    # Build query
    query = {}
    if session_id:
        query["sessionId"] = session_id
    if student_id:
        query["studentId"] = student_id
    if level:
        query["level"] = level
    
    # If search is provided, we need to match against student names/email —
    # first find matching user IDs, then filter enrollments.
    matching_student_ids = None
    if search:
        search_regex = {"$regex": re.escape(search), "$options": "i"}
        user_query = {"$or": [
            {"firstName": search_regex},
            {"lastName": search_regex},
            {"email": search_regex},
            {"matricNumber": search_regex},
        ]}
        matching_users = await users.find(user_query, {"_id": 1}).to_list(length=5000)
        matching_student_ids = [str(u["_id"]) for u in matching_users]
        query["studentId"] = {"$in": matching_student_ids}

    sort_key = (sort_by or "time").strip().lower()
    direction = -1 if (sort_order or "desc").strip().lower() == "desc" else 1

    if sort_key == "name":
        sort_stage = {
            "student.firstName": direction,
            "student.lastName": direction,
            "createdAt": -1,
        }
    elif sort_key == "level":
        sort_stage = {
            "level": direction,
            "createdAt": -1,
        }
    else:
        sort_stage = {
            "createdAt": direction,
            "_id": direction,
        }

    pipeline = [
        {"$match": query},
        {
            "$lookup": {
                "from": "users",
                "let": {"sid": "$studentId"},
                "pipeline": [
                    {
                        "$match": {
                            "$expr": {
                                "$eq": [{"$toString": "$_id"}, "$$sid"]
                            }
                        }
                    },
                    {"$project": {"firstName": 1, "lastName": 1, "email": 1, "matricNumber": 1, "gender": 1, "sex": 1}},
                ],
                "as": "student_docs",
            }
        },
        {
            "$lookup": {
                "from": "sessions",
                "let": {"sessid": "$sessionId"},
                "pipeline": [
                    {
                        "$match": {
                            "$expr": {
                                "$eq": [{"$toString": "$_id"}, "$$sessid"]
                            }
                        }
                    },
                    {"$project": {"name": 1, "isActive": 1}},
                ],
                "as": "session_docs",
            }
        },
        {
            "$addFields": {
                "student": {"$arrayElemAt": ["$student_docs", 0]},
                "session": {"$arrayElemAt": ["$session_docs", 0]},
            }
        },
        {"$sort": sort_stage},
        {
            "$facet": {
                "items": [
                    {"$skip": skip},
                    {"$limit": limit},
                    {
                        "$project": {
                            "student_docs": 0,
                            "session_docs": 0,
                        }
                    },
                ],
                "meta": [{"$count": "total"}],
            }
        },
    ]

    agg_result = await enrollments.aggregate(pipeline).to_list(length=1)
    root = agg_result[0] if agg_result else {"items": [], "meta": []}
    items = root.get("items", [])
    meta = root.get("meta", [])
    total = meta[0].get("total", 0) if meta else 0

    result = []
    for enrollment in items:
        enrollment_id = enrollment.get("_id")
        student_id_val = enrollment.get("studentId")
        session_id_val = enrollment.get("sessionId")
        student = enrollment.get("student")
        session = enrollment.get("session")

        student_info = {
            "id": str(student.get("_id")),
            "firstName": student.get("firstName", ""),
            "lastName": student.get("lastName", ""),
            "email": student.get("email", ""),
            "matricNumber": student.get("matricNumber", ""),
            "gender": student.get("gender") or student.get("sex"),
        } if student else None

        session_info = {
            "id": str(session.get("_id")),
            "name": session.get("name", ""),
            "isActive": session.get("isActive", False),
        } if session else None

        result.append({
            **enrollment,
            "id": str(enrollment_id),
            "studentId": str(student_id_val) if student_id_val is not None else "",
            "sessionId": str(session_id_val) if session_id_val is not None else "",
            "student": student_info,
            "session": session_info,
            "_id": str(enrollment_id),
        })

    return {"items": result, "total": total}


@router.get("/my-enrollments")
async def get_my_enrollments(current_user: User = Depends(get_current_user)):
    """
    Get enrollments for the current user.
    Students can view their own enrollments.
    """
    db = get_database()
    enrollments = db["enrollments"]
    sessions = db["sessions"]
    
    # Fetch user's enrollments
    cursor = enrollments.find({"studentId": current_user.get("_id", "")}).sort("createdAt", -1)
    enrollments_list = await cursor.to_list(length=None)
    
    # Populate session details (batch)
    session_ids = list({e["sessionId"] for e in enrollments_list if e.get("sessionId")})
    session_oids = [ObjectId(s) for s in session_ids if ObjectId.is_valid(s)]
    session_map = {}
    if session_oids:
        async for s in sessions.find({"_id": {"$in": session_oids}}, {"name": 1, "isActive": 1, "startDate": 1, "endDate": 1, "currentSemester": 1}):
            session_map[str(s["_id"])] = s

    result = []
    for enrollment in enrollments_list:
        session = session_map.get(enrollment.get("sessionId", ""))
        session_info = {
            "id": str(session["_id"]),
            "name": session.get("name", ""),
            "isActive": session.get("isActive", False),
            "startDate": session.get("startDate"),
            "endDate": session.get("endDate"),
            "currentSemester": session.get("currentSemester")
        } if session else None

        enrollment["id"] = str(enrollment.pop("_id"))
        enrollment["session"] = session_info
        result.append(enrollment)
    
    return result


@router.get("/unenrolled", dependencies=[Depends(require_permission("enrollment:view"))])
async def list_unenrolled_students(
    session_id: Optional[str] = Query(None, description="Session ID to check (defaults to active session)"),
    search: Optional[str] = Query(None, description="Search by name, email, or matric"),
    level: Optional[str] = Query(None, description="Filter by currentLevel (or 'missing')"),
    limit: int = Query(20, ge=1, le=200),
    skip: int = Query(0, ge=0),
):
    """
    List active non-alumni students who do NOT have an enrollment record for the
    specified (or active) academic session.
    """
    db = get_database()
    users = db["users"]
    enrollments = db["enrollments"]
    sessions = db["sessions"]

    target_session = None
    if session_id and session_id != "all" and ObjectId.is_valid(session_id):
        target_session = await sessions.find_one({"_id": ObjectId(session_id)})
    if not target_session:
        target_session = await sessions.find_one({"isActive": True})
    if not target_session:
        return {"items": [], "total": 0, "session": None}

    target_sid = str(target_session["_id"])
    enrolled_docs = await enrollments.find(
        {"$or": [{"sessionId": target_sid}, {"sessionId": target_session["_id"]}]},
        {"studentId": 1, "userId": 1},
    ).to_list(length=20000)

    enrolled_oids = []
    for doc in enrolled_docs:
        raw_id = doc.get("studentId") or doc.get("userId")
        if raw_id and ObjectId.is_valid(str(raw_id)):
            enrolled_oids.append(ObjectId(str(raw_id)))

    query: dict = {
        "role": "student",
        "isActive": {"$ne": False},
        "currentLevel": {"$ne": "Alumni"},
    }
    if enrolled_oids:
        query["_id"] = {"$nin": enrolled_oids}

    if level and level != "all":
        if level == "missing":
            query["$or"] = [
                {"currentLevel": {"$exists": False}},
                {"currentLevel": None},
                {"currentLevel": ""},
            ]
        else:
            query["currentLevel"] = level

    if search and search.strip():
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        search_or = [
            {"firstName": rx},
            {"lastName": rx},
            {"email": rx},
            {"matricNumber": rx},
        ]
        if "$or" in query:
            query["$and"] = [{"$or": query.pop("$or")}, {"$or": search_or}]
        else:
            query["$or"] = search_or

    total = await users.count_documents(query)
    docs = (
        await users.find(
            query,
            {
                "firstName": 1,
                "lastName": 1,
                "email": 1,
                "matricNumber": 1,
                "currentLevel": 1,
                "department": 1,
                "hasCompletedOnboarding": 1,
                "createdAt": 1,
            },
        )
        .sort("createdAt", -1)
        .skip(skip)
        .limit(limit)
        .to_list(length=limit)
    )

    items = [
        {
            "id": str(u["_id"]),
            "firstName": u.get("firstName", ""),
            "lastName": u.get("lastName", ""),
            "email": u.get("email", ""),
            "matricNumber": u.get("matricNumber") or "",
            "currentLevel": u.get("currentLevel") or "",
            "department": u.get("department") or "",
            "hasCompletedOnboarding": bool(u.get("hasCompletedOnboarding")),
            "createdAt": u.get("createdAt"),
        }
        for u in docs
    ]

    return {
        "items": items,
        "total": total,
        "session": {
            "id": target_sid,
            "name": target_session.get("name", ""),
            "isActive": bool(target_session.get("isActive", False)),
        },
    }


@router.post("/notify-unenrolled", dependencies=[Depends(require_permission("enrollment:create"))])
async def notify_unenrolled_students(
    payload: NotifyUnenrolledRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """Send in-app reminder (and optional email) to selected or all unenrolled students."""
    db = get_database()
    users = db["users"]
    enrollments = db["enrollments"]
    sessions = db["sessions"]

    target_session = None
    if payload.sessionId and payload.sessionId != "all" and ObjectId.is_valid(payload.sessionId):
        target_session = await sessions.find_one({"_id": ObjectId(payload.sessionId)})
    if not target_session:
        target_session = await sessions.find_one({"isActive": True})
    if not target_session:
        raise HTTPException(status_code=404, detail="No target session found")

    target_sid = str(target_session["_id"])
    enrolled_docs = await enrollments.find(
        {"$or": [{"sessionId": target_sid}, {"sessionId": target_session["_id"]}]},
        {"studentId": 1, "userId": 1},
    ).to_list(length=20000)
    enrolled_oids = {
        ObjectId(str(d.get("studentId") or d.get("userId")))
        for d in enrolled_docs
        if (d.get("studentId") or d.get("userId")) and ObjectId.is_valid(str(d.get("studentId") or d.get("userId")))
    }

    query: dict = {
        "role": "student",
        "isActive": {"$ne": False},
        "currentLevel": {"$ne": "Alumni"},
    }
    if payload.studentIds:
        selected_oids = [ObjectId(i) for i in payload.studentIds if ObjectId.is_valid(i)]
        if not selected_oids:
            raise HTTPException(status_code=400, detail="No valid student IDs selected")
        query["_id"] = {"$in": [oid for oid in selected_oids if oid not in enrolled_oids]}
    elif enrolled_oids:
        query["_id"] = {"$nin": list(enrolled_oids)}

    targets = await users.find(query, {"_id": 1, "firstName": 1, "email": 1}).to_list(length=2000)
    if not targets:
        return {"notified": 0, "emailed": 0, "message": "No unenrolled students matched."}

    user_ids = [str(u["_id"]) for u in targets]
    await create_bulk_notifications(
        user_ids=user_ids,
        type="system",
        title=payload.title.strip() or "Complete Your Session Enrollment",
        message=payload.message.strip(),
        link="/dashboard/profile",
        related_id=target_sid,
    )

    emailed = 0
    if payload.sendEmail:
        from app.core.email import EmailService
        svc = EmailService()
        for u in targets:
            email = u.get("email")
            if not email:
                continue
            try:
                html = svc.render_custom_email(
                    kicker=f"ROSTER REMINDER · {target_session.get('name', '')}",
                    headline=payload.title.strip() or "Complete Your Session Enrollment",
                    body_html=f"<p>Hi {u.get('firstName') or 'Student'},</p><p>{payload.message.strip()}</p>",
                    ecosystem="student",
                    cta_label="Update My Profile",
                    cta_href=f"{svc._frontend_url('/dashboard/profile') if hasattr(svc, '_frontend_url') else 'https://iesaui.org/dashboard/profile'}",
                )
                ok = await svc.send_email(email, payload.title.strip(), html, template_key="enrollment_reminder")
                if ok:
                    emailed += 1
            except Exception:
                pass

    actor_dict = current_user if isinstance(current_user, dict) else {"_id": getattr(current_user, "_id", ""), "email": getattr(current_user, "email", "")}
    await AuditLogger.log_from_request(
        request=request,
        current_user=actor_dict,
        action="enrollment.unenrolled_notified",
        resource_type="enrollment",
        session_id=target_sid,
        details={"notified": len(user_ids), "emailed": emailed, "selectedOnly": bool(payload.studentIds)},
    )
    return {
        "notified": len(user_ids),
        "emailed": emailed,
        "message": f"Reminder sent to {len(user_ids)} student(s){f' ({emailed} emailed)' if payload.sendEmail else ''}.",
    }


@router.get("/{enrollment_id}", dependencies=[Depends(require_permission("enrollment:view"))])
async def get_enrollment(
    enrollment_id: str,
    current_user: User = Depends(get_current_user)
):
    """Get a specific enrollment by ID"""
    db = get_database()
    enrollments = db["enrollments"]
    users = db["users"]
    sessions = db["sessions"]
    
    try:
        enrollment = await enrollments.find_one({"_id": ObjectId(enrollment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid enrollment ID")
    
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    
    # Populate student and session
    student = await users.find_one({"_id": ObjectId(enrollment["studentId"])})
    session = await sessions.find_one({"_id": ObjectId(enrollment["sessionId"])})
    
    enrollment["id"] = str(enrollment.pop("_id"))
    enrollment["student"] = {
        "id": str(student["_id"]),
        "firstName": student.get("firstName", ""),
        "lastName": student.get("lastName", ""),
        "email": student.get("email", ""),
        "matricNumber": student.get("matricNumber", "")
    } if student else None
    
    enrollment["session"] = {
        "id": str(session["_id"]),
        "name": session.get("name", ""),
        "isActive": session.get("isActive", False)
    } if session else None
    
    return enrollment


@router.patch("/{enrollment_id}", dependencies=[Depends(require_permission("enrollment:edit"))])
async def update_enrollment(
    enrollment_id: str,
    enrollment_update: EnrollmentUpdate,
    current_user: User = Depends(get_current_user)
):
    """
    Update an enrollment (mainly to change level).
    Only admins and excos can update enrollments.
    """
    db = get_database()
    enrollments = db["enrollments"]
    
    try:
        existing = await enrollments.find_one({"_id": ObjectId(enrollment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid enrollment ID")
    
    if not existing:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    
    # Update only provided fields
    update_data = enrollment_update.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    update_data["updatedAt"] = datetime.now(timezone.utc)
    
    await enrollments.update_one(
        {"_id": ObjectId(enrollment_id)},
        {"$set": update_data}
    )
    
    updated_enrollment = await enrollments.find_one({"_id": ObjectId(enrollment_id)})
    updated_enrollment["id"] = str(updated_enrollment.pop("_id"))
    
    await AuditLogger.log(
        action=AuditLogger.ENROLLMENT_UPDATED,
        actor_id=str(current_user.get("_id", "") if isinstance(current_user, dict) else getattr(current_user, "_id", "")),
        actor_email=str(current_user.get("email", "") if isinstance(current_user, dict) else getattr(current_user, "email", "")),
        resource_type="enrollment",
        resource_id=enrollment_id,
        session_id=updated_enrollment.get("sessionId"),
        details={
            "studentId": updated_enrollment.get("studentId"),
            "changes": AuditLogger.compute_diff(existing, updated_enrollment, [k for k in update_data.keys() if k != "updatedAt"]),
        },
    )
    return Enrollment(**updated_enrollment)


@router.delete("/{enrollment_id}", dependencies=[Depends(require_permission("enrollment:delete"))])
async def delete_enrollment(
    request: Request,
    enrollment_id: str,
    current_user: User = Depends(get_current_user)
):
    """
    Delete an enrollment.
    Only admins can delete enrollments.
    """
    db = get_database()
    enrollments = db["enrollments"]
    
    try:
        existing = await enrollments.find_one({"_id": ObjectId(enrollment_id)})
        result = await enrollments.delete_one({"_id": ObjectId(enrollment_id)})
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid enrollment ID")
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    
    actor_dict = current_user if isinstance(current_user, dict) else {"_id": getattr(current_user, "_id", ""), "email": getattr(current_user, "email", "")}
    await AuditLogger.log_from_request(
        request=request,
        current_user=actor_dict,
        action=AuditLogger.ENROLLMENT_DELETED,
        resource_type="enrollment",
        resource_id=enrollment_id,
        session_id=(existing or {}).get("sessionId"),
        details={
            "studentId": (existing or {}).get("studentId"),
            "level": (existing or {}).get("level"),
        },
    )
    from app.routers.sse import publish
    from app.core.cache import cache_delete
    publish("enrollment_deleted", {"id": enrollment_id})
    await cache_delete("admin_stats")
    return {"message": "Enrollment deleted successfully"}


@router.post("/bulk", dependencies=[Depends(require_permission("enrollment:create"))])
async def bulk_enroll_students(
    request: Request,
    enrollments: List[EnrollmentCreate],
    current_user: User = Depends(get_current_user)
):
    """
    Bulk enroll students in a session.
    Useful for importing students from CSV.
    """
    db = get_database()
    enrollments_collection = db["enrollments"]
    users = db["users"]
    sessions = db["sessions"]
    
    created = []
    errors = []
    
    for idx, enrollment in enumerate(enrollments):
        try:
            # Verify student exists
            student = await users.find_one({"_id": ObjectId(enrollment.studentId)})
            if not student:
                errors.append({"index": idx, "error": "Student not found"})
                continue
            
            # Verify session exists
            session = await sessions.find_one({"_id": ObjectId(enrollment.sessionId)})
            if not session:
                errors.append({"index": idx, "error": "Session not found"})
                continue
            
            # Check if already enrolled
            existing = await enrollments_collection.find_one({
                "studentId": enrollment.studentId,
                "sessionId": enrollment.sessionId
            })
            if existing:
                errors.append({"index": idx, "error": "Already enrolled"})
                continue
            
            # Create enrollment
            enrollment_data = enrollment.model_dump()
            enrollment_data["createdAt"] = datetime.now(timezone.utc)
            enrollment_data["updatedAt"] = datetime.now(timezone.utc)
            
            result = await enrollments_collection.insert_one(enrollment_data)
            created.append(str(result.inserted_id))
            
        except Exception as e:
            errors.append({"index": idx, "error": str(e)})
    
    actor_dict = current_user if isinstance(current_user, dict) else {"_id": getattr(current_user, "_id", ""), "email": getattr(current_user, "email", "")}
    await AuditLogger.log_from_request(
        request=request,
        current_user=actor_dict,
        action=AuditLogger.ENROLLMENT_BULK_CREATED,
        resource_type="enrollment",
        details={"createdCount": len(created), "errorCount": len(errors), "submittedCount": len(enrollments)},
    )
    return {
        "created": len(created),
        "errors": len(errors),
        "createdIds": created,
        "errorDetails": errors
    }
