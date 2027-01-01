"""
Payments Router - Session-Aware Financial Tracking

CRITICAL: All payments are session-scoped.
The session_id filter is automatically applied based on user's current session.
"""

from fastapi import APIRouter, HTTPException, Depends, status, Query, Request, BackgroundTasks, UploadFile, File
from fastapi.responses import StreamingResponse, Response
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from bson import ObjectId
from slowapi import Limiter
from slowapi.util import get_remote_address
from html import escape

from app.models.payment import (
    Payment, PaymentCreate, PaymentUpdate, PaymentWithStatus,
    Transaction, TransactionCreate, TicketConfig
)
from app.db import get_database
from app.core.security import get_current_user
from app.core.permissions import require_permission
from app.core.audit import AuditLogger

router = APIRouter(prefix="/api/v1/payments", tags=["Payments"])
limiter = Limiter(key_func=get_remote_address)


async def _resolve_session_for_payments(db, session_ref: str) -> dict | None:
    """Resolve a session document from either ObjectId string or session name label."""
    sessions = db["sessions"]
    ref = (session_ref or "").strip()
    if not ref:
        return None

    if ObjectId.is_valid(ref):
        return await sessions.find_one({"_id": ObjectId(ref)})

    # Fallback for clients accidentally sending display labels like "2025/2026 (Active)"
    normalized_name = ref.replace("(Active)", "").strip()
    return await sessions.find_one({"name": normalized_name})


@router.post("/", response_model=Payment, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def create_payment(
    request: Request,
    payment_data: PaymentCreate,
    user: dict = Depends(require_permission("payment:create"))
):
    """
    Create a new payment/due.
    Requires payment:create permission.
    
    Rate limited to prevent spam payment creation.
    The payment MUST include a session_id.
    """
    db = get_database()
    payments = db["payments"]
    
    # Verify session exists
    session = await _resolve_session_for_payments(db, payment_data.sessionId)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid session reference: {payment_data.sessionId}"
        )

    # Guard against stale admin tabs accidentally creating new non-Basic-Dues payments on a concluded session
    payment_dict = payment_data.model_dump()
    if session.get("concludedAt") and not _is_basic_dues_doc(payment_dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Session {session.get('name', '')} has concluded. Activate the next session before creating new dues or event payments.",
        )
    
    # Create payment document
    payment_dict["sessionId"] = str(session["_id"])
    payment_dict["paidBy"] = []
    payment_dict["createdAt"] = datetime.now(timezone.utc)
    payment_dict["updatedAt"] = datetime.now(timezone.utc)
    
    result = await payments.insert_one(payment_dict)
    created_payment = await payments.find_one({"_id": result.inserted_id})
    created_payment["_id"] = str(created_payment["_id"])
    
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_CREATED,
        resource_type="payment",
        resource_id=str(result.inserted_id),
        resource_label=payment_data.title,
        session_id=str(session["_id"]),
        details={
            "title": payment_data.title,
            "amount": payment_data.amount,
            "category": payment_data.category,
            "mandatory": getattr(payment_data, "mandatory", True),
        },
    )
    from app.routers.sse import publish
    from app.core.cache import cache_delete, cache_delete_pattern
    publish("payment_created", {"id": str(result.inserted_id), "category": payment_data.category}, ipe_only=True)
    await cache_delete("admin_stats")
    await cache_delete_pattern("admin_stats:payment_analytics*")
    await cache_delete_pattern("student_dashboard:*")
    return Payment(**created_payment)


def _is_basic_dues_doc(doc: dict) -> bool:
    """Return True if a payment document represents annual Basic Departmental Dues."""
    if doc.get("isBasicDues"):
        return True
    cat = str(doc.get("category") or "").strip().lower()
    if cat == "dues":
        return True
    title = str(doc.get("title") or "").strip().lower()
    return "basic dues" in title


async def _is_payment_admin(db, user: dict) -> bool:
    """Check whether the user has permission to inspect all session payments."""
    role = str(user.get("role") or "").lower()
    if role in ("admin", "superadmin"):
        return True
    try:
        from app.core.permissions import get_user_permissions
        uid = str(user.get("_id") or user.get("id") or "")
        if not uid:
            return False
        active_session = await db["sessions"].find_one({"isActive": True}, {"_id": 1})
        perms = await get_user_permissions(uid, str(active_session["_id"]) if active_session else None)
        return "payment:view_all" in perms or "payment:create" in perms
    except Exception:
        return False


def _parse_session_start_year(session_doc: dict) -> Optional[int]:
    name = str(session_doc.get("name") or "")
    parts = name.split("/")
    if len(parts) == 2 and parts[0].isdigit():
        return int(parts[0])
    start = session_doc.get("semester1StartDate") or session_doc.get("startDate")
    if isinstance(start, datetime):
        return start.year
    return None


async def _get_alumni_applicable_session_ids(db, user: dict, all_sessions: list[dict]) -> set[str]:
    """
    Determine which academic sessions apply to a graduated Alumni for Basic Dues clearance.
    Strictly excludes sessions after graduation or before admission.
    """
    user_id = str(user.get("_id") or user.get("id") or "")
    applicable: set[str] = set()

    grad_sid = str(user.get("graduatedFromSessionId") or "").strip()
    if grad_sid:
        applicable.add(grad_sid)

    # Sessions where the user has an enrollment record
    enroll_docs = await db["enrollments"].find(
        {"studentId": user_id}, {"sessionId": 1}
    ).to_list(length=50)
    for e in enroll_docs:
        sid = str(e.get("sessionId") or "")
        if sid:
            applicable.add(sid)

    # Sessions where the user already paid or submitted a transfer
    tx_docs = await db["transactions"].find(
        {"studentId": user_id}, {"sessionId": 1, "academicSessionId": 1, "paymentId": 1}
    ).to_list(length=200)
    tx_payment_ids = []
    for t in tx_docs:
        for k in ("academicSessionId", "sessionId"):
            sid = str(t.get(k) or "")
            if sid:
                applicable.add(sid)
        if t.get("paymentId") and ObjectId.is_valid(str(t["paymentId"])):
            tx_payment_ids.append(ObjectId(str(t["paymentId"])))
    if tx_payment_ids:
        linked_payments = await db["payments"].find(
            {"_id": {"$in": tx_payment_ids}}, {"sessionId": 1}
        ).to_list(length=200)
        for lp in linked_payments:
            sid = str(lp.get("sessionId") or "")
            if sid:
                applicable.add(sid)

    bt_docs = await db["bankTransfers"].find(
        {"studentId": user_id}, {"sessionId": 1}
    ).to_list(length=100)
    for bt in bt_docs:
        sid = str(bt.get("sessionId") or "")
        if sid:
            applicable.add(sid)

    # Year-range check: [admissionYear, graduationYear - 1]
    adm_raw = user.get("admissionYear")
    grad_raw = user.get("graduationYear")
    adm_year = int(adm_raw) if str(adm_raw or "").isdigit() else None
    grad_year = int(grad_raw) if str(grad_raw or "").isdigit() else None

    # Infer graduation cutoff from graduatedFromSessionId when explicit graduationYear missing
    if grad_year is None and grad_sid:
        g_doc = next((s for s in all_sessions if str(s["_id"]) == grad_sid), None)
        if g_doc:
            parts = str(g_doc.get("name") or "").split("/")
            if len(parts) == 2 and parts[1].isdigit():
                grad_year = int(parts[1])

    for s in all_sessions:
        sid = str(s["_id"])
        if sid in applicable:
            continue
        sy = _parse_session_start_year(s)
        if sy is None:
            continue
        if grad_year is not None and sy >= grad_year:
            continue
        if adm_year is not None and sy < adm_year:
            continue
        # Only include year-matched sessions when at least one bound is known
        if adm_year is not None or grad_year is not None:
            applicable.add(sid)

    return applicable


@router.get("/alumni/clearance")
async def get_alumni_dues_clearance(user: dict = Depends(get_current_user)):
    """
    Consolidated Basic Dues clearance & historical receipts endpoint for Alumni.
    Only includes sessions applicable to the alumnus (never post-graduation sessions).
    """
    db = get_database()
    from app.core.permissions import is_alumni_level

    user_id = str(user.get("_id") or user.get("id") or "")
    user_is_alumni = is_alumni_level(user.get("currentLevel"))

    all_sessions = await db["sessions"].find({}).sort("name", -1).to_list(length=50)
    session_name_map = {str(s["_id"]): s.get("name", "") for s in all_sessions}

    if user_is_alumni:
        applicable_sids = await _get_alumni_applicable_session_ids(db, user, all_sessions)
        scoped_sessions = [s for s in all_sessions if str(s["_id"]) in applicable_sids]
    else:
        scoped_sessions = all_sessions

    scoped_ids = [str(s["_id"]) for s in scoped_sessions]
    all_payments = (
        await db["payments"].find({"sessionId": {"$in": scoped_ids}}).to_list(length=500)
        if scoped_ids
        else []
    )
    basic_payments = [p for p in all_payments if _is_basic_dues_doc(p)]

    pending_transfers = await db["bankTransfers"].find(
        {"studentId": user_id, "status": "pending"},
        {"_id": 1, "paymentId": 1, "transactionReference": 1},
    ).to_list(length=200)
    pending_by_payment = {str(t.get("paymentId")): t for t in pending_transfers if t.get("paymentId")}

    tx_docs = await db["transactions"].find(
        {"studentId": user_id, "status": {"$in": ["success", "successful", "completed", "verified"]}},
    ).sort("paidAt", -1).to_list(length=200)
    tx_by_payment: dict[str, dict] = {}
    for t in tx_docs:
        pid = str(t.get("paymentId") or "")
        if pid and pid not in tx_by_payment:
            tx_by_payment[pid] = t

    dues = []
    outstanding_count = 0
    outstanding_total = 0.0
    paid_count = 0
    pending_count = 0

    for p in basic_payments:
        pid = str(p["_id"])
        sid = str(p.get("sessionId") or "")
        paid_by_clean = {str(uid) for uid in (p.get("paidBy") or []) if uid is not None}
        tx = tx_by_payment.get(pid)
        pt = pending_by_payment.get(pid)
        amt = float(p.get("amount", 0))

        if user_id in paid_by_clean or tx:
            st = "paid"
            paid_count += 1
        elif pt:
            st = "pending"
            pending_count += 1
            outstanding_count += 1
            outstanding_total += amt
        else:
            st = "unpaid"
            outstanding_count += 1
            outstanding_total += amt

        paid_at_val = tx.get("paidAt") if tx else None
        dl = p.get("deadline")
        dues.append({
            "paymentId": pid,
            "sessionId": sid,
            "sessionName": session_name_map.get(sid, ""),
            "title": p.get("title", "Basic Dues"),
            "amount": amt,
            "deadline": dl.isoformat() if hasattr(dl, "isoformat") else str(dl) if dl else None,
            "status": st,
            "transactionReference": tx.get("reference") if tx else None,
            "paidAt": paid_at_val.isoformat() if hasattr(paid_at_val, "isoformat") else str(paid_at_val) if paid_at_val else None,
            "pendingTransferId": str(pt["_id"]) if pt else None,
        })

    # Sort newest session first
    dues.sort(key=lambda d: d.get("sessionName") or "", reverse=True)

    receipts = []
    for t in tx_docs:
        if t.get("type") == "alumni_donation":
            continue
        p_id = str(t.get("paymentId") or "")
        sid = str(t.get("academicSessionId") or t.get("sessionId") or "")
        paid_at_val = t.get("paidAt") or t.get("createdAt")
        receipts.append({
            "transactionId": str(t["_id"]),
            "reference": t.get("reference", ""),
            "paymentId": p_id,
            "paymentTitle": t.get("paymentTitle") or t.get("description") or "Departmental Payment",
            "sessionName": t.get("sessionName") or session_name_map.get(sid, ""),
            "amount": float(t.get("amount", 0)),
            "channel": t.get("channel") or t.get("paymentMethod") or "Online Payment",
            "category": t.get("paymentCategory") or "Departmental Dues",
            "paidAt": paid_at_val.isoformat() if hasattr(paid_at_val, "isoformat") else str(paid_at_val) if paid_at_val else None,
        })

    return {
        "isAlumni": user_is_alumni,
        "outstandingCount": outstanding_count,
        "outstandingTotal": outstanding_total,
        "paidCount": paid_count,
        "pendingCount": pending_count,
        "dues": dues,
        "receipts": receipts,
    }


@router.get("/sessions")
async def list_payment_sessions(user: dict = Depends(get_current_user)):
    """
    List academic sessions available for dues payment.
    - Default/first: active session (all dues counted for students; Basic Dues only for Alumni).
    - Past sessions: included if they have a Basic Dues item, showing paid/pending/unpaid status.
    """
    db = get_database()
    from app.core.permissions import is_alumni_level
    user_is_alumni = is_alumni_level(user.get("currentLevel"))

    if (
        not user_is_alumni
        and user.get("role") == "student"
        and user.get("department", "Industrial Engineering") != "Industrial Engineering"
    ):
        return {"activeSessionId": None, "sessions": [], "isAlumni": False}

    user_id = str(user.get("_id") or user.get("id") or "")
    all_sessions = await db["sessions"].find({}).sort("name", -1).to_list(length=50)
    if not all_sessions:
        return {"activeSessionId": None, "sessions": [], "isAlumni": user_is_alumni}

    # For Alumni: strictly restrict to sessions during their studentship
    applicable_sids = (
        await _get_alumni_applicable_session_ids(db, user, all_sessions)
        if user_is_alumni
        else None
    )

    # Sort active session first, then newest name descending
    all_sessions.sort(key=lambda s: (0 if s.get("isActive") else 1, ""), reverse=False)
    active_sess = next((s for s in all_sessions if s.get("isActive")), all_sessions[0])
    active_id = str(active_sess["_id"])

    session_ids = [str(s["_id"]) for s in all_sessions]
    all_payments = await db["payments"].find({"sessionId": {"$in": session_ids}}).to_list(length=500)
    pending_transfers = await db["bankTransfers"].find(
        {"studentId": user_id, "status": "pending"},
        {"paymentId": 1},
    ).to_list(length=200)
    pending_payment_ids = {str(t.get("paymentId")) for t in pending_transfers if t.get("paymentId")}

    payments_by_session: dict[str, list[dict]] = {}
    for p in all_payments:
        sid = str(p.get("sessionId") or "")
        payments_by_session.setdefault(sid, []).append(p)

    result_sessions = []
    outstanding_basic_count = 0
    outstanding_basic_total = 0.0
    for s in all_sessions:
        sid = str(s["_id"])
        if applicable_sids is not None and sid not in applicable_sids:
            continue
        is_active = bool(s.get("isActive"))
        sess_payments = payments_by_session.get(sid, [])
        basic_doc = next((p for p in sess_payments if _is_basic_dues_doc(p)), None)

        if (user_is_alumni or not is_active) and not basic_doc:
            continue

        relevant = (sess_payments if (is_active and not user_is_alumni) else ([basic_doc] if basic_doc else []))
        total_count = len(relevant)
        unpaid_count = 0
        for p in relevant:
            paid_by_clean = {str(uid) for uid in (p.get("paidBy") or []) if uid is not None}
            if user_id not in paid_by_clean:
                unpaid_count += 1

        basic_info = None
        if basic_doc:
            bid = str(basic_doc["_id"])
            paid_by_clean = {str(uid) for uid in (basic_doc.get("paidBy") or []) if uid is not None}
            has_paid_basic = user_id in paid_by_clean
            dl = basic_doc.get("deadline")
            amt = float(basic_doc.get("amount", 0))
            if not has_paid_basic:
                outstanding_basic_count += 1
                outstanding_basic_total += amt
            basic_info = {
                "id": bid,
                "title": basic_doc.get("title", "Basic Dues"),
                "amount": amt,
                "hasPaid": has_paid_basic,
                "pendingTransfer": bid in pending_payment_ids,
                "deadline": dl.isoformat() if hasattr(dl, "isoformat") else str(dl) if dl else None,
            }

        result_sessions.append({
            "id": sid,
            "name": s.get("name", ""),
            "isActive": is_active,
            "isHistorical": bool(s.get("isHistorical", False)),
            "totalCount": total_count,
            "unpaidCount": unpaid_count,
            "basicDues": basic_info,
        })

    return {
        "activeSessionId": active_id,
        "sessions": result_sessions,
        "isAlumni": user_is_alumni,
        "outstandingBasicDuesCount": outstanding_basic_count,
        "outstandingBasicDuesTotal": outstanding_basic_total,
    }


@router.get("/")
async def list_payments(
    session_id: Optional[str] = Query(None, description="Filter by session ID. Defaults to active session."),
    basic_dues_only: bool = Query(False, description="If true, only return Basic Dues items."),
    include_all_sessions: bool = Query(False, description="Admin only: list payments across all sessions."),
    limit: int = Query(100, ge=1, le=500, description="Maximum number of payments to return"),
    skip: int = Query(0, ge=0, description="Number of payments to skip"),
    user: dict = Depends(get_current_user)
):
    """
    List payments for a specific session (defaults to active session).
    For past (inactive) sessions, non-admin students only see Basic Dues items
    so they can clear outstanding annual dues without seeing expired events/merch.
    """
    db = get_database()
    payments = db["payments"]
    transactions = db["transactions"]
    sessions = db["sessions"]

    # External students don't have payment dues
    if (
        user.get("role") == "student"
        and user.get("department", "Industrial Engineering") != "Industrial Engineering"
    ):
        return {"items": [], "total": 0}

    is_admin = await _is_payment_admin(db, user)

    # Pre-fetch sessions name map
    all_sess_docs = await sessions.find({}, {"_id": 1, "name": 1, "isActive": 1}).to_list(length=100)
    session_name_map = {str(s["_id"]): s.get("name", "") for s in all_sess_docs}

    if include_all_sessions and is_admin:
        query: dict = {}
        total = await payments.count_documents(query)
        payment_list = await payments.find(query).sort("deadline", -1).skip(skip).limit(limit).to_list(length=limit)
    else:
        # Resolve session_id
        if not session_id:
            active_session = await sessions.find_one({"isActive": True})
            if not active_session:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="No active session found"
                )
            session = active_session
        else:
            session = await _resolve_session_for_payments(db, session_id)
            if not session:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid session reference: {session_id}"
                )

        resolved_sid = str(session["_id"])
        is_active_session = bool(session.get("isActive", False))
        session_name_map[resolved_sid] = session.get("name", "")

        from app.core.permissions import is_alumni_level
        user_is_alumni = is_alumni_level(user.get("currentLevel"))

        payment_list = await payments.find({"sessionId": resolved_sid}).sort("deadline", 1).skip(skip).limit(limit).to_list(length=limit)
        if basic_dues_only or (not is_admin and (not is_active_session or user_is_alumni)):
            payment_list = [p for p in payment_list if _is_basic_dues_doc(p)]
        total = len(payment_list) if (basic_dues_only or (not is_admin and (not is_active_session or user_is_alumni))) else await payments.count_documents({"sessionId": resolved_sid})

    # Batch-fetch user's transactions for paid items (eliminates N+1)
    user_id = str(user.get("_id", ""))
    paid_payment_ids = []
    for payment in payment_list:
        raw_paid_by = payment.get("paidBy") or []
        paid_by_clean = [str(uid) for uid in raw_paid_by if uid is not None]
        payment["paidBy"] = paid_by_clean
        if user_id in paid_by_clean:
            paid_payment_ids.append(str(payment["_id"]))

    tx_by_payment: dict[str, str] = {}
    if paid_payment_ids:
        tx_cursor = transactions.find(
            {"studentId": user_id, "paymentId": {"$in": paid_payment_ids}},
            {"_id": 1, "paymentId": 1},
        )
        async for tx in tx_cursor:
            pid = str(tx.get("paymentId") or "")
            if pid and pid not in tx_by_payment:
                tx_by_payment[pid] = str(tx["_id"])

    result = []
    for payment in payment_list:
        pid_str = str(payment["_id"])
        payment["_id"] = pid_str
        has_paid = user_id in payment["paidBy"]
        transaction_id = tx_by_payment.get(pid_str) if has_paid else None
        payment_data = {k: v for k, v in payment.items() if k not in ["hasPaid", "transactionId", "sessionName"]}
        result.append(PaymentWithStatus(
            **payment_data,
            hasPaid=has_paid,
            transactionId=transaction_id,
            sessionName=session_name_map.get(str(payment.get("sessionId") or "")),
        ))

    return {"items": result, "total": total}


@router.get("/export/pdf")
async def export_payments_pdf(
    session_id: Optional[str] = Query(None, description="Filter by session ID. Defaults to active session."),
    category: Optional[str] = Query("all", description="Category filter"),
    status_filter: Optional[str] = Query("all", description="Status filter: all|pending|paid|overdue"),
    limit: int = Query(2000, ge=1, le=5000),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Export payments list as PDF (admin)."""
    from app.utils.tabular_pdf import generate_tabular_pdf

    db = get_database()
    payments = db["payments"]
    sessions = db["sessions"]

    if not session_id:
        active_session = await sessions.find_one({"isActive": True})
        if not active_session:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active session found")
        session_id = str(active_session["_id"])

    session = await _resolve_session_for_payments(db, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid session reference: {session_id}")
    resolved_session_id = str(session["_id"])

    query = {"sessionId": resolved_session_id}
    if category and category != "all":
        query["category"] = category

    payment_list = await payments.find(query).sort("deadline", 1).limit(limit).to_list(length=limit)

    now = datetime.now(timezone.utc)
    rows = []
    for payment in payment_list:
        paid_count = len(payment.get("paidBy") or [])
        deadline = payment.get("deadline")
        is_overdue = bool(deadline and isinstance(deadline, datetime) and deadline < now and paid_count == 0)
        derived_status = "overdue" if is_overdue else ("paid" if paid_count > 0 else "pending")
        if status_filter and status_filter != "all" and derived_status != status_filter:
            continue

        rows.append([
            payment.get("title", ""),
            payment.get("category", ""),
            f"{payment.get('amount', 0)}",
            deadline.strftime("%Y-%m-%d") if isinstance(deadline, datetime) else "—",
            "Yes" if payment.get("mandatory") else "No",
            str(paid_count),
            derived_status.capitalize(),
        ])

    pdf_buffer = generate_tabular_pdf(
        title="IESA Payments Export",
        subtitle=f"Session: {session.get('name', 'Unknown')} · Generated {now.strftime('%Y-%m-%d %H:%M UTC')} · Rows: {len(rows)}",
        headers=["Title", "Category", "Amount", "Deadline", "Mandatory", "Paid By", "Status"],
        rows=rows,
    )

    return Response(
        content=pdf_buffer.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=iesa-payments-{now.strftime('%Y%m%d')}.pdf"},
    )


@router.get("/{payment_id}", response_model=PaymentWithStatus)
async def get_payment(
    payment_id: str,
    user: dict = Depends(get_current_user)
):
    """Get a specific payment by ID"""
    db = get_database()
    payments = db["payments"]
    transactions = db["transactions"]
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment ID format"
        )
    
    payment = await payments.find_one({"_id": ObjectId(payment_id)})
    
    if not payment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Payment {payment_id} not found"
        )
    
    payment["_id"] = str(payment["_id"])
    
    # Check payment status
    user_id = str(user.get("_id", ""))
    raw_paid_by = payment.get("paidBy") or []
    paid_by_clean = [str(uid) for uid in raw_paid_by if uid is not None]
    payment["paidBy"] = paid_by_clean
    has_paid = user_id in paid_by_clean
    transaction_id = None
    
    if has_paid:
        transaction = await transactions.find_one({
            "studentId": user_id,
            "paymentId": payment_id
        })
        if transaction:
            transaction_id = str(transaction["_id"])
    
    payment_data = {k: v for k, v in payment.items() if k not in ["hasPaid", "transactionId"]}
    return PaymentWithStatus(
        **payment_data,
        hasPaid=has_paid,
        transactionId=transaction_id
    )


def _normalize_level_token(raw) -> str:
    s = str(raw or "").strip().upper()
    if s in {"100", "200", "300", "400", "500"}:
        return f"{s}L"
    return s or "N/A"


def _matches_level(raw_level, level_filter: Optional[str]) -> bool:
    if not level_filter or level_filter.strip().lower() in {"all", ""}:
        return True
    return _normalize_level_token(raw_level) == _normalize_level_token(level_filter)


def _safe_filename(raw: str, max_len: int = 32) -> str:
    cleaned = "".join(c for c in str(raw or "Payment") if c.isalnum() or c in " _-").strip()
    return cleaned.replace(" ", "_")[:max_len] or "Payment"


async def _collect_paid_rows(db, payment: dict, payment_id: str, level: Optional[str] = None, search: Optional[str] = None) -> list[dict]:
    paid_uids: list = payment.get("paidBy", [])
    if not paid_uids:
        return []

    oid_list = [ObjectId(uid) for uid in paid_uids if ObjectId.is_valid(uid)]
    user_map: dict = {}
    async for u in db.users.find(
        {"_id": {"$in": oid_list}},
        {"firstName": 1, "lastName": 1, "email": 1, "phone": 1, "matricNumber": 1, "currentLevel": 1, "admissionYear": 1},
    ):
        user_map[str(u["_id"])] = u

    paystack_map: dict = {}
    async for t in db.paystackTransactions.find(
        {"paymentId": payment_id, "status": "success"},
        {"studentId": 1, "reference": 1, "paidAt": 1, "channel": 1, "amount": 1, "createdAt": 1},
    ):
        paystack_map[t["studentId"]] = t

    bt_map: dict = {}
    async for t in db.bankTransfers.find(
        {"paymentId": payment_id, "status": "approved"},
        {"studentId": 1, "transactionReference": 1, "reviewedAt": 1, "senderBank": 1, "amount": 1, "createdAt": 1},
    ):
        bt_map[t["studentId"]] = t

    q = (search or "").strip().lower()
    results = []
    for uid in paid_uids:
        u = user_map.get(uid, {})
        first = u.get("firstName", "")
        last = u.get("lastName", "")
        lvl = _normalize_level_token(u.get("currentLevel"))
        if not _matches_level(lvl, level):
            continue

        full_name = f"{first} {last}".strip()
        email = u.get("email", "")
        matric = u.get("matricNumber", "")
        if q and not any(q in str(v or "").lower() for v in (full_name, email, matric)):
            continue

        ps = paystack_map.get(uid)
        bt = bt_map.get(uid)
        if ps:
            paid_at = ps.get("paidAt") or ps.get("createdAt")
            method = "Paystack"
            method_key = "paystack"
            reference = ps.get("reference", "")
        elif bt:
            paid_at = bt.get("reviewedAt") or bt.get("createdAt")
            method = "Bank Transfer"
            method_key = "bank_transfer"
            reference = bt.get("transactionReference", "")
        else:
            paid_at = None
            method = "Manual"
            method_key = "manual"
            reference = ""

        results.append({
            "uid": uid,
            "firstName": first,
            "lastName": last,
            "name": full_name or "N/A",
            "email": email,
            "phone": u.get("phone") or "",
            "matricNumber": matric,
            "level": lvl,
            "paidAt": paid_at.isoformat() if hasattr(paid_at, "isoformat") else str(paid_at) if paid_at else None,
            "paidAtRaw": paid_at,
            "method": method_key,
            "methodLabel": method,
            "reference": reference,
        })

    results.sort(key=lambda r: (r["level"], r["name"].lower()))
    return results


async def _collect_unpaid_rows(db, payment: dict, payment_id: str, level: Optional[str] = None, search: Optional[str] = None) -> list[dict]:
    paid_set = {str(uid) for uid in (payment.get("paidBy", []) or [])}
    pay_sid = str(payment.get("sessionId") or "")
    amount_due = float(payment.get("amount", 0) or 0)

    # Identify students who already submitted a pending bank transfer proof
    pending_uids: set[str] = set()
    async for bt in db.bankTransfers.find(
        {"paymentId": payment_id, "status": "pending"},
        {"studentId": 1},
    ):
        if bt.get("studentId"):
            pending_uids.add(str(bt["studentId"]))

    # Resolve eligible roster from active session enrollments first
    enrollment_levels: dict[str, str] = {}
    if pay_sid:
        async for enr in db.enrollments.find(
            {"sessionId": pay_sid, "isActive": True},
            {"studentId": 1, "level": 1},
        ):
            sid = str(enr.get("studentId") or "")
            if sid and sid not in paid_set:
                enrollment_levels[sid] = str(enr.get("level") or "")

    user_docs: list[dict] = []
    if enrollment_levels:
        oids = [ObjectId(uid) for uid in enrollment_levels.keys() if ObjectId.is_valid(uid)]
        if oids:
            user_docs = await db.users.find(
                {"_id": {"$in": oids}, "isActive": {"$ne": False}},
                {"firstName": 1, "lastName": 1, "email": 1, "phone": 1, "matricNumber": 1, "currentLevel": 1, "role": 1},
            ).to_list(length=2000)
    else:
        # Fallback if session has no enrollments yet: active non-alumni students
        paid_oids = [ObjectId(uid) for uid in paid_set if ObjectId.is_valid(uid)]
        user_docs = await db.users.find(
            {
                "_id": {"$nin": paid_oids},
                "isActive": {"$ne": False},
                "role": {"$nin": ["alumni"]},
                "currentLevel": {"$in": ["100L", "200L", "300L", "400L", "500L", "100", "200", "300", "400", "500", 100, 200, 300, 400, 500]},
            },
            {"firstName": 1, "lastName": 1, "email": 1, "phone": 1, "matricNumber": 1, "currentLevel": 1, "role": 1},
        ).to_list(length=2000)

    q = (search or "").strip().lower()
    rows = []
    for u in user_docs:
        uid = str(u["_id"])
        if uid in paid_set:
            continue
        lvl = _normalize_level_token(enrollment_levels.get(uid) or u.get("currentLevel"))
        if not _matches_level(lvl, level):
            continue
        first = u.get("firstName", "")
        last = u.get("lastName", "")
        full_name = f"{first} {last}".strip()
        email = u.get("email", "")
        matric = u.get("matricNumber", "")
        if q and not any(q in str(v or "").lower() for v in (full_name, email, matric)):
            continue
        rows.append({
            "uid": uid,
            "firstName": first,
            "lastName": last,
            "name": full_name or "N/A",
            "email": email,
            "phone": u.get("phone") or "",
            "matricNumber": matric,
            "level": lvl,
            "amountDue": amount_due,
            "hasPendingTransfer": uid in pending_uids,
        })

    rows.sort(key=lambda r: (r["level"], r["name"].lower()))
    return rows


async def _resolve_payment_session_name(db, payment: dict) -> Optional[str]:
    pay_sid = str(payment.get("sessionId") or "")
    if pay_sid and ObjectId.is_valid(pay_sid):
        s_doc = await db.sessions.find_one({"_id": ObjectId(pay_sid)}, {"name": 1})
        if s_doc:
            return s_doc.get("name")
    return None


@router.get("/{payment_id}/paid-students")
async def get_paid_students(
    payment_id: str,
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    search: Optional[str] = Query(None, max_length=100),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Return enriched list of students who paid a specific due, optionally filtered by level/search."""
    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")

    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    rows = await _collect_paid_rows(db, payment, payment_id, level=level, search=search)
    return [
        {k: v for k, v in r.items() if k not in {"paidAtRaw", "methodLabel"}}
        for r in rows
    ]


@router.get("/{payment_id}/unpaid-students")
async def get_unpaid_students(
    payment_id: str,
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    search: Optional[str] = Query(None, max_length=100),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Return enrolled/active students who have NOT yet paid a specific due, with pending-transfer flags."""
    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")

    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    return await _collect_unpaid_rows(db, payment, payment_id, level=level, search=search)


@router.get("/{payment_id}/paid-students/pdf")
async def download_paid_students_pdf(
    payment_id: str,
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Download a Swiss-Brutalist PDF report of students who paid a specific due (optionally by level)."""
    from ..utils.paid_students_report import generate_paid_students_pdf

    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")

    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    rows = await _collect_paid_rows(db, payment, payment_id, level=level)
    if not rows:
        raise HTTPException(status_code=404, detail="No paid students match the selected filter.")

    pdf_rows = [
        {
            "name": r["name"],
            "matricNumber": r["matricNumber"] or "N/A",
            "email": r["email"],
            "level": r["level"],
            "method": r["methodLabel"],
            "reference": r["reference"],
            "paidAt": r["paidAtRaw"],
        }
        for r in rows
    ]
    session_name = await _resolve_payment_session_name(db, payment)
    norm_level = _normalize_level_token(level) if level and level.lower() != "all" else None

    pdf_buffer = generate_paid_students_pdf(
        payment_title=payment.get("title", "Payment"),
        payment_amount=payment.get("amount", 0),
        payment_category=payment.get("category", ""),
        rows=pdf_rows,
        session_name=session_name,
        level_filter=norm_level,
    )

    safe_title = _safe_filename(payment.get("title", "Payment"))
    lvl_suffix = f"_{norm_level}" if norm_level else ""
    return Response(
        content=pdf_buffer.getvalue(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename=PaidStudents_{safe_title}{lvl_suffix}.pdf"
        },
    )


@router.get("/{payment_id}/paid-students/csv")
async def download_paid_students_csv(
    payment_id: str,
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Download an Excel-ready CSV roster of students who paid a specific due (optionally by level)."""
    import csv
    import io

    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")

    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    rows = await _collect_paid_rows(db, payment, payment_id, level=level)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["S/N", "Full Name", "Matric Number", "Level", "Email", "Phone", "Method", "Reference", "Paid At"])
    for idx, r in enumerate(rows, start=1):
        writer.writerow([
            idx,
            r["name"],
            r["matricNumber"] or "N/A",
            r["level"],
            r["email"],
            r["phone"],
            r["methodLabel"],
            r["reference"],
            r["paidAt"] or "",
        ])

    norm_level = _normalize_level_token(level) if level and level.lower() != "all" else None
    safe_title = _safe_filename(payment.get("title", "Payment"))
    lvl_suffix = f"_{norm_level}" if norm_level else ""
    return Response(
        content="\ufeff" + buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=PaidStudents_{safe_title}{lvl_suffix}.csv"
        },
    )


@router.get("/{payment_id}/unpaid-students/pdf")
async def download_unpaid_students_pdf(
    payment_id: str,
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Download a Swiss-Brutalist PDF report of students who have NOT paid a specific due."""
    from ..utils.paid_students_report import generate_unpaid_students_pdf

    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")

    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    rows = await _collect_unpaid_rows(db, payment, payment_id, level=level)
    if not rows:
        raise HTTPException(status_code=404, detail="No unpaid students match the selected filter.")

    session_name = await _resolve_payment_session_name(db, payment)
    norm_level = _normalize_level_token(level) if level and level.lower() != "all" else None

    pdf_buffer = generate_unpaid_students_pdf(
        payment_title=payment.get("title", "Payment"),
        payment_amount=payment.get("amount", 0),
        payment_category=payment.get("category", ""),
        rows=rows,
        session_name=session_name,
        level_filter=norm_level,
    )

    safe_title = _safe_filename(payment.get("title", "Payment"))
    lvl_suffix = f"_{norm_level}" if norm_level else ""
    return Response(
        content=pdf_buffer.getvalue(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename=UnpaidStudents_{safe_title}{lvl_suffix}.pdf"
        },
    )


@router.get("/{payment_id}/unpaid-students/csv")
async def download_unpaid_students_csv(
    payment_id: str,
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    user: dict = Depends(require_permission("payment:view_all")),
):
    """Download an Excel-ready CSV roster of unpaid students (optionally filtered by level)."""
    import csv
    import io

    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")

    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")

    rows = await _collect_unpaid_rows(db, payment, payment_id, level=level)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["S/N", "Full Name", "Matric Number", "Level", "Email", "Phone", "Amount Due (NGN)", "Pending Transfer"])
    for idx, r in enumerate(rows, start=1):
        writer.writerow([
            idx,
            r["name"],
            r["matricNumber"] or "N/A",
            r["level"],
            r["email"],
            r["phone"],
            r["amountDue"],
            "Yes" if r["hasPendingTransfer"] else "No",
        ])

    norm_level = _normalize_level_token(level) if level and level.lower() != "all" else None
    safe_title = _safe_filename(payment.get("title", "Payment"))
    lvl_suffix = f"_{norm_level}" if norm_level else ""
    return Response(
        content="\ufeff" + buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=UnpaidStudents_{safe_title}{lvl_suffix}.csv"
        },
    )


@router.post("/{payment_id}/pay", response_model=Transaction, dependencies=[Depends(require_permission("payment:edit"))])
async def record_payment(
    request: Request,
    payment_id: str,
    transaction_data: TransactionCreate,
    user: dict = Depends(get_current_user)
):
    """
    Record a payment transaction.
    Only admins with payment:edit permission can record manual payments.
    """
    db = get_database()
    payments = db["payments"]
    transactions = db["transactions"]
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment ID format"
        )
    
    # Get payment
    payment = await payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Payment {payment_id} not found"
        )
    
    # Check if already paid
    if transaction_data.studentId in payment.get("paidBy", []):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment already recorded for this student"
        )
    
    # Create transaction
    transaction_dict = transaction_data.model_dump()
    transaction_dict["createdAt"] = datetime.now(timezone.utc)
    
    result = await transactions.insert_one(transaction_dict)
    
    # Update payment's paidBy array — use $addToSet to prevent duplicates
    # (guards against race conditions even with the earlier in-memory check)
    await payments.update_one(
        {"_id": ObjectId(payment_id)},
        {
            "$addToSet": {"paidBy": transaction_data.studentId},
            "$set": {"updatedAt": datetime.now(timezone.utc)}
        }
    )
    
    created_transaction = await transactions.find_one({"_id": result.inserted_id})
    created_transaction["_id"] = str(created_transaction["_id"])
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_RECORDED_MANUAL,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=payment.get("title"),
        session_id=payment.get("sessionId"),
        details={
            "title": payment.get("title"),
            "transactionId": created_transaction["_id"],
            "studentId": transaction_data.studentId,
            "amount": transaction_data.amount,
            "paymentMethod": getattr(transaction_data, "paymentMethod", "manual"),
        },
    )
    return Transaction(**created_transaction)


@router.patch("/{payment_id}", response_model=Payment)
async def update_payment(
    request: Request,
    payment_id: str,
    payment_update: PaymentUpdate,
    user: dict = Depends(require_permission("payment:edit"))
):
    """
    Update payment details.
    Requires payment:edit permission.
    """
    db = get_database()
    payments = db["payments"]
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment ID format"
        )
    
    existing_payment = await payments.find_one({"_id": ObjectId(payment_id)})
    if not existing_payment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Payment {payment_id} not found"
        )
    
    update_data = payment_update.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields to update"
        )
    
    diff_keys = list(update_data.keys())
    update_data["updatedAt"] = datetime.now(timezone.utc)
    
    await payments.update_one(
        {"_id": ObjectId(payment_id)},
        {"$set": update_data}
    )
    
    updated_payment = await payments.find_one({"_id": ObjectId(payment_id)})
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_UPDATED,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=updated_payment.get("title"),
        session_id=updated_payment.get("sessionId"),
        details={"title": updated_payment.get("title")},
        before=existing_payment,
        after=updated_payment,
        diff_fields=diff_keys,
    )
    updated_payment["_id"] = str(updated_payment["_id"])
    return Payment(**updated_payment)


@router.delete("/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_payment(
    request: Request,
    payment_id: str,
    user: dict = Depends(require_permission("payment:delete"))
):
    """
    Delete a payment.
    Requires payment:delete permission.
    """
    db = get_database()
    payments = db["payments"]
    transactions = db["transactions"]
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment ID format"
        )
    
    existing_payment = await payments.find_one({"_id": ObjectId(payment_id)})
    if not existing_payment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Payment {payment_id} not found"
        )
    
    # Delete payment
    await payments.delete_one({"_id": ObjectId(payment_id)})
    
    # Also delete related transactions
    await transactions.delete_many({"paymentId": payment_id})
    
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_DELETED,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=existing_payment.get("title"),
        session_id=existing_payment.get("sessionId"),
        details={
            "title": existing_payment.get("title"),
            "amount": existing_payment.get("amount"),
            "category": existing_payment.get("category"),
            "paidCount": len(existing_payment.get("paidBy") or []),
        },
    )
    return None


# ── Payment Reminders ────────────────────────────────────────────

@router.post("/{payment_id}/remind")
@limiter.limit("5/minute")
async def send_payment_reminder(
    request: Request,
    payment_id: str,
    user: dict = Depends(require_permission("payment:create")),
):
    """
    Send in-app notifications to all enrolled students who haven't paid.

    Rate limited to 5/minute to prevent spam.
    """
    from app.routers.notifications import create_bulk_notifications

    db = get_database()

    if not ObjectId.is_valid(payment_id):
        raise HTTPException(400, "Invalid payment ID format")

    payment = await db["payments"].find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(404, "Payment not found")

    session_id = payment.get("sessionId")
    paid_set = set(payment.get("paidBy", []))

    # Get all enrolled students for this session
    enrollments = await db["enrollments"].find(
        {
            "sessionId": session_id,
            "$or": [
                {"isActive": True},
                {"status": "active"},
            ],
        },
        {"userId": 1, "studentId": 1},
    ).to_list(length=5000)

    unpaid_ids_set: set[str] = set()
    for enrollment in enrollments:
        student_id = enrollment.get("studentId") or enrollment.get("userId")
        if student_id and student_id not in paid_set:
            unpaid_ids_set.add(student_id)

    unpaid_ids = list(unpaid_ids_set)

    if not unpaid_ids:
        return {"sent": 0, "message": "All enrolled students have paid"}

    title_text = payment.get("title", "Payment")
    deadline = payment.get("deadline")
    deadline_str = (
        deadline.strftime("%d %b %Y") if hasattr(deadline, "strftime") else str(deadline)
    )

    count = await create_bulk_notifications(
        user_ids=unpaid_ids,
        type="payment_reminder",
        title=f"Payment Reminder: {title_text}",
        message=f"You have an unpaid due — {title_text} (₦{payment.get('amount', 0):,.0f}). Deadline: {deadline_str}.",
        link="/dashboard/payments",
        related_id=payment_id,
        category="payments",
    )

    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_REMINDER_SENT,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=title_text,
        session_id=session_id,
        details={"title": title_text, "unpaidCount": len(unpaid_ids), "notified": count},
    )

    return {"sent": count, "unpaid": len(unpaid_ids)}


# ── Ticket Generation ────────────────────────────────────────────

@router.post("/{payment_id}/ticket-template")
async def upload_ticket_template_endpoint(
    request: Request,
    payment_id: str,
    file: UploadFile = File(...),
    user: dict = Depends(require_permission("payment:edit"))
):
    """Upload a ticket template image to Cloudinary and return the URL."""
    from app.utils.cloudinary_config import upload_ticket_template
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(400, "Invalid payment ID")
        
    if not file.content_type.startswith("image/"):
        raise HTTPException(400, "File must be an image")
        
    file_data = await file.read()
    if len(file_data) > 5 * 1024 * 1024:
        raise HTTPException(400, "File size must be under 5MB")
        
    url = await upload_ticket_template(file_data, payment_id)
    if not url:
        raise HTTPException(500, "Failed to upload image")
        
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_TICKET_TEMPLATE_UPLOADED,
        resource_type="payment",
        resource_id=payment_id,
        details={"fileName": file.filename, "sizeBytes": len(file_data)},
    )
    return {"url": url}


@router.post("/{payment_id}/ticket-config", response_model=Payment)
async def update_ticket_config(
    request: Request,
    payment_id: str,
    config: TicketConfig,
    user: dict = Depends(require_permission("payment:edit"))
):
    """Save visual ticket configuration"""
    db = get_database()
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(400, "Invalid payment ID")
        
    result = await db.payments.update_one(
        {"_id": ObjectId(payment_id)},
        {"$set": {"ticketConfig": config.model_dump(), "updatedAt": datetime.now(timezone.utc)}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(404, "Payment not found")
        
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_TICKET_CONFIG_UPDATED,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=payment.get("title"),
        session_id=payment.get("sessionId"),
        details={"title": payment.get("title"), "fontFamily": config.fontFamily},
    )
    payment["_id"] = str(payment["_id"])
    return Payment(**payment)


class TicketDispatchPayload(BaseModel):
    subject: Optional[str] = None
    content: Optional[str] = None
    testEmail: Optional[str] = None


async def _process_ticket_dispatch(
    payment_id: str,
    admin_email: str,
    custom_subject: Optional[str] = None,
    custom_content: Optional[str] = None,
    test_email: Optional[str] = None,
):
    import asyncio
    import logging
    from app.utils.visual_ticket_generator import generate_visual_ticket
    from app.core.email import EmailService, EmailTemplate
    
    db = get_database()
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment or not payment.get("ticketConfig"):
        return
        
    config = payment["ticketConfig"]
    paid_uids = payment.get("paidBy", [])
    if not paid_uids:
        return
        
    oid_list = [ObjectId(uid) for uid in paid_uids if ObjectId.is_valid(uid)]
    users = await db.users.find(
        {"_id": {"$in": oid_list}},
        {"firstName": 1, "lastName": 1, "email": 1, "matricNumber": 1}
    ).to_list(length=None)

    if not users:
        return

    is_test = bool(test_email)
    if is_test:
        sample_user = next((u for u in users if "toriola" in f"{u.get('firstName', '')} {u.get('lastName', '')}".lower()), users[0])
        recipients = [(sample_user, test_email)]
    else:
        recipients = [(u, u.get("email")) for u in users if u.get("email")]

    email_service = EmailService()
    raw_subject = custom_subject or config.get("emailSubject") or f"Your Ticket: {payment.get('title', 'Event Ticket')}"
    raw_content = custom_content or config.get("emailContent")

    for u, target_email in recipients:
        student_name = f"{u.get('firstName', '')} {u.get('lastName', '')}".strip()
        first_name = u.get("firstName", "Attendee").strip()
        first_token = first_name.split()[0].title() if first_name else "Attendee"
        matric = u.get("matricNumber", "")
        
        qr_data = f"IESA_EVENT:{payment_id}|STUDENT:{u['_id']}"
        
        try:
            loop = asyncio.get_running_loop()
            ticket_bytes = await loop.run_in_executor(None, lambda: generate_visual_ticket(
                template_url=config.get("templateUrl"),
                qr_config=config.get("qrCode", {}),
                name_config=config.get("studentName", {}),
                matric_config=config.get("matricNumber", {}),
                font_family=config.get("fontFamily", "Helvetica"),
                student_name=student_name,
                matric_number=matric,
                qr_data=qr_data
            ))

            subject = raw_subject.replace("{{first_name}}", first_token)
            subject = subject.replace("{{student_name}}", student_name)
            subject = subject.replace("{{full_name}}", student_name)
            subject = subject.replace("{{matric_number}}", matric)

            if raw_content:
                content = raw_content.replace("{{first_name}}", first_token)
                content = content.replace("{{student_name}}", student_name)
                content = content.replace("{{full_name}}", student_name)
                content = content.replace("{{matric_number}}", matric)

                context = {
                    "title": subject,
                    "content": content,
                    "student_name": student_name,
                    "priority": "normal",
                    "target_label": "Paid Attendees",
                    "dashboard_url": "https://iesaui.org/dashboard/payments",
                }
                _, html_content = email_service._render_template(EmailTemplate.ANNOUNCEMENT, context)
            else:
                from ..core.email import EmailTemplate
                _, html_content = email_service._render_template(
                    EmailTemplate.TICKET_DISPATCH,
                    {
                        "name": student_name,
                        "event_title": payment.get("title", "Event"),
                        "subject": subject,
                    },
                )

            safe_title = payment.get('title', 'Ticket').replace(' ', '_')
            await email_service.send_email(
                to=target_email,
                subject=subject,
                html_content=html_content,
                attachments=[{
                    "filename": f"IESA_Ticket_{safe_title}.png",
                    "content": ticket_bytes
                }]
            )
            
            if not is_test:
                await asyncio.sleep(0.2)
            
        except Exception as e:
            logging.error(f"Error dispatching ticket for {target_email}: {str(e)}")


@router.post("/{payment_id}/send-tickets")
async def dispatch_tickets(
    request: Request,
    payment_id: str,
    background_tasks: BackgroundTasks,
    payload: Optional[TicketDispatchPayload] = None,
    user: dict = Depends(require_permission("payment:edit"))
):
    """Trigger background job or test email to send visual tickets to paid students"""
    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(400, "Invalid payment ID")
        
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(404, "Payment not found")
        
    if not payment.get("ticketConfig"):
        raise HTTPException(400, "Ticket configuration not set for this payment")
        
    if not payment.get("paidBy"):
        raise HTTPException(400, "No paid students to send tickets to")

    subject = payload.subject if payload else None
    content = payload.content if payload else None
    test_email = payload.testEmail.strip() if (payload and payload.testEmail) else None

    # Persist custom subject and content to ticketConfig if provided
    if subject or content:
        update_fields = {}
        if subject:
            update_fields["ticketConfig.emailSubject"] = subject
        if content:
            update_fields["ticketConfig.emailContent"] = content
        await db.payments.update_one(
            {"_id": ObjectId(payment_id)},
            {"$set": update_fields}
        )

    if test_email:
        await _process_ticket_dispatch(
            payment_id=payment_id,
            admin_email=user.get("email"),
            custom_subject=subject,
            custom_content=content,
            test_email=test_email,
        )
        return {"message": f"Test ticket email sent to {test_email}", "count": 1, "isTest": True}
        
    background_tasks.add_task(
        _process_ticket_dispatch,
        payment_id=payment_id,
        admin_email=user.get("email"),
        custom_subject=subject,
        custom_content=content,
    )
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_TICKETS_DISPATCHED,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=payment.get("title"),
        session_id=payment.get("sessionId"),
        details={"title": payment.get("title"), "recipientCount": len(payment.get("paidBy", [])), "isTest": False},
    )
    return {"message": "Ticket dispatch started", "count": len(payment.get("paidBy", []))}



@router.get("/{payment_id}/tickets/pdf")
async def download_printable_tickets_pdf(
    payment_id: str,
    student_id: Optional[str] = Query(None, description="Optional ID of a specific student to generate a ticket for"),
    user: dict = Depends(require_permission("payment:view_all"))
):
    """Generates a tiled A4 PDF of all tickets for paid students"""
    import asyncio
    import logging
    from app.utils.visual_ticket_generator import generate_visual_ticket, generate_printable_tickets_pdf
    
    db = get_database()
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(400, "Invalid payment ID")
        
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(404, "Payment not found")
        
    if not payment.get("ticketConfig"):
        raise HTTPException(400, "Ticket configuration not set for this payment")
        
    paid_uids = payment.get("paidBy", [])
    if not paid_uids:
        raise HTTPException(400, "No paid students to generate tickets for")
        
    config = payment["ticketConfig"]
    
    # Filter for single student if requested
    if student_id:
        if student_id not in paid_uids:
            raise HTTPException(400, "Requested student has not paid for this event")
        oid_list = [ObjectId(student_id)]
    else:
        oid_list = [ObjectId(uid) for uid in paid_uids if ObjectId.is_valid(uid)]
        
    users = await db.users.find(
        {"_id": {"$in": oid_list}},
        {"firstName": 1, "lastName": 1, "email": 1, "matricNumber": 1}
    ).to_list(length=None)
    
    loop = asyncio.get_running_loop()
    
    def generate_all_tickets(users_list, config, p_id):
        buffers = []
        for u in users_list:
            student_name = f"{u.get('firstName', '')} {u.get('lastName', '')}".strip()
            matric = u.get("matricNumber", "")
            qr_data = f"IESA_EVENT:{p_id}|STUDENT:{str(u['_id'])}"
            try:
                ticket_bytes = generate_visual_ticket(
                    template_url=config.get("templateUrl"),
                    qr_config=config.get("qrCode", {}),
                    name_config=config.get("studentName", {}),
                    matric_config=config.get("matricNumber", {}),
                    font_family=config.get("fontFamily", "Helvetica"),
                    student_name=student_name,
                    matric_number=matric,
                    qr_data=qr_data
                )
                buffers.append(ticket_bytes)
            except Exception as e:
                logging.error(f"Error generating ticket for {u.get('email')}: {str(e)}")
        return buffers

    ticket_buffers = await loop.run_in_executor(None, generate_all_tickets, users, config, payment_id)
    
    if not ticket_buffers:
        raise HTTPException(500, "Failed to generate any tickets")
        
    pdf_bytes = await loop.run_in_executor(None, generate_printable_tickets_pdf, ticket_buffers)
    
    if not pdf_bytes:
        raise HTTPException(500, "Failed to compile PDF")
        
    safe_title = "".join(c for c in payment.get("title", "Tickets") if c.isalnum() or c in (" ", "-", "_")).replace(" ", "_")
    filename = f"Ticket_{student_id}_{safe_title}.pdf" if student_id else f"PrintableTickets_{safe_title}.pdf"
    
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"'
        }
    )

class TicketCheckInRequest(BaseModel):
    qrData: str

@router.post("/{payment_id}/check-in")
async def check_in_ticket(
    request: Request,
    payment_id: str,
    payload: TicketCheckInRequest,
    user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("payment:edit"))
):
    """Scan a ticket QR code for a specific payment."""
    db = get_database()
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID")
        
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
        
    # parse qrData: IESA_EVENT:{payment_id}|STUDENT:{student_id}
    data = payload.qrData
    if not data.startswith("IESA_EVENT:"):
        raise HTTPException(status_code=400, detail="Invalid QR code format")
        
    parts = data.split("|")
    if len(parts) != 2:
        raise HTTPException(status_code=400, detail="Invalid QR code format")
        
    qr_payment_id = parts[0].replace("IESA_EVENT:", "")
    qr_student_id = parts[1].replace("STUDENT:", "")
    
    if qr_payment_id != payment_id:
        raise HTTPException(status_code=400, detail="Ticket is for a different event/payment")
        
    if qr_student_id not in payment.get("paidBy", []):
        raise HTTPException(status_code=400, detail="Student has not paid for this event")
        
    if qr_student_id in payment.get("checkIns", []):
        return {"message": "Already checked in", "success": True}
        
    await db.payments.update_one(
        {"_id": ObjectId(payment_id)},
        {"$push": {"checkIns": qr_student_id}}
    )
    
    student = await db.users.find_one({"_id": ObjectId(qr_student_id)})
    student_name = f"{student.get('firstName', '')} {student.get('lastName', '')}".strip() if student else "Student"
    
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_TICKET_CHECKED_IN,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=payment.get("title"),
        session_id=payment.get("sessionId"),
        details={"studentId": qr_student_id, "studentName": student_name, "title": payment.get("title")},
    )
    return {"message": f"Check-in successful for {student_name}", "success": True}

class SyncEventRequest(BaseModel):
    eventId: str

@router.post("/{payment_id}/sync-event")
async def sync_payment_to_event(
    request: Request,
    payment_id: str,
    payload: SyncEventRequest,
    user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("payment:edit"))
):
    """Auto-register all students who have paid this payment to the specified event."""
    db = get_database()
    
    if not ObjectId.is_valid(payment_id):
        raise HTTPException(status_code=400, detail="Invalid payment ID")
    if not ObjectId.is_valid(payload.eventId):
        raise HTTPException(status_code=400, detail="Invalid event ID")
        
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
        
    event = await db.events.find_one({"_id": ObjectId(payload.eventId)})
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")
        
    paid_students = payment.get("paidBy", [])
    if not paid_students:
        return {"message": "No paid students to sync", "synced": 0}
        
    # Get current registrations
    current_regs = event.get("registrations", [])
    
    # Calculate new ones
    new_regs = [sid for sid in paid_students if sid not in current_regs]
    
    if not new_regs:
        return {"message": "All paid students are already registered for this event.", "synced": 0}
        
    # Update event
    await db.events.update_one(
        {"_id": ObjectId(payload.eventId)},
        {"$push": {"registrations": {"$each": new_regs}}}
    )
    
    # Save the link on the payment so future payers get auto-registered
    await db.payments.update_one(
        {"_id": ObjectId(payment_id)},
        {"$set": {"linkedEventId": payload.eventId}}
    )
    
    await AuditLogger.log_from_request(
        request=request,
        current_user=user,
        action=AuditLogger.PAYMENT_SYNCED_TO_EVENT,
        resource_type="payment",
        resource_id=payment_id,
        resource_label=payment.get("title"),
        session_id=payment.get("sessionId"),
        details={"eventId": payload.eventId, "eventTitle": event.get("title"), "syncedCount": len(new_regs)},
    )
    return {"message": f"Successfully registered {len(new_regs)} paid students to {event.get('title')}", "synced": len(new_regs)}
