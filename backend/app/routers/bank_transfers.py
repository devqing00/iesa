"""
Bank Transfer Router - Manual Payment via Bank Transfer

Students can submit proof of bank transfer (form-based, no file upload).
Admins can manage IESA bank accounts and review/approve/reject submissions.

Collections:
  - bankAccounts: IESA's bank account details (managed by admin)
  - bankTransfers: Student transfer proof submissions
"""

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Request
from pydantic import BaseModel, Field
from typing import Optional, List, Literal
from datetime import datetime, timezone
import logging
import os
from html import escape

from app.core.email import get_email_service, EmailTemplate
from app.core.notification_utils import get_notification_emails, should_send_email, should_send_in_app
from app.core.audit import AuditLogger
from bson import ObjectId

from app.core.security import get_current_user
from app.core.permissions import require_permission, require_any_permission
from app.db import get_database

router = APIRouter(prefix="/api/v1/bank-transfers", tags=["Bank Transfers"])


# ─── Pydantic Models ────────────────────────────────────────────

class BankAccountCreate(BaseModel):
    """Create an IESA bank account for students to transfer to."""
    bankName: str = Field(..., min_length=2, max_length=100)
    accountName: str = Field(..., min_length=2, max_length=200)
    accountNumber: str = Field(..., min_length=10, max_length=10, pattern=r"^\d{10}$")
    isActive: bool = Field(default=True)
    notes: Optional[str] = Field(None, max_length=500, description="e.g. 'For dues only'")


class BankAccountUpdate(BaseModel):
    bankName: Optional[str] = Field(None, min_length=2, max_length=100)
    accountName: Optional[str] = Field(None, min_length=2, max_length=200)
    accountNumber: Optional[str] = Field(None, min_length=10, max_length=10, pattern=r"^\d{10}$")
    isActive: Optional[bool] = None
    notes: Optional[str] = Field(None, max_length=500)


class TransferProofCreate(BaseModel):
    """
    Student submits transfer proof via form — no file upload.
    They provide details from their bank receipt/notification.
    """
    paymentId: str = Field(..., description="Which payment due this transfer is for")
    bankAccountId: str = Field(..., description="Which IESA bank account they transferred to")
    amount: float = Field(..., gt=0, description="Amount transferred in Naira")
    senderName: str = Field(..., min_length=2, max_length=200, description="Name on sender's account")
    senderBank: str = Field(..., min_length=2, max_length=100, description="Sender's bank name")
    transactionReference: Optional[str] = Field(None, max_length=100, description="Bank transaction/session ID from receipt (optional)")
    transferDate: str = Field(..., description="Date of transfer (YYYY-MM-DD)")
    narration: Optional[str] = Field(None, max_length=300, description="Transfer narration/description if any")


class TransferReviewData(BaseModel):
    """Admin reviews a transfer proof submission."""
    status: Literal["approved", "rejected"] = Field(...)
    adminNote: Optional[str] = Field(None, max_length=500, description="Optional note to student")


# ─── Bank Accounts (Admin) ──────────────────────────────────────

@router.get("/accounts")
async def list_bank_accounts(
    current_user: dict = Depends(get_current_user),
    active_only: bool = Query(False, description="Only return active accounts"),
):
    """List all IESA bank accounts. Any authenticated user can see active accounts."""
    db = get_database()
    query = {"isActive": True} if active_only else {}
    cursor = db.bankAccounts.find(query).sort("createdAt", -1)
    accounts = []
    async for acc in cursor:
        acc["_id"] = str(acc["_id"])
        accounts.append(acc)
    return accounts


@router.post("/accounts", dependencies=[Depends(require_permission("bank_transfer:manage_accounts"))])
async def create_bank_account(
    request: Request,
    data: BankAccountCreate,
    current_user: dict = Depends(get_current_user),
):
    """Add a new IESA bank account."""
    from app.core.audit import AuditLogger
    db = get_database()
    
    # Check for duplicate account number
    existing = await db.bankAccounts.find_one({"accountNumber": data.accountNumber})
    if existing:
        raise HTTPException(status_code=400, detail="An account with this number already exists")
    
    doc = {
        **data.model_dump(),
        "createdBy": current_user.get("uid") or current_user.get("_id"),
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
    }
    result = await db.bankAccounts.insert_one(doc)
    doc["_id"] = str(result.inserted_id)
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.BANK_ACCOUNT_CREATED,
        resource_type="bank_account",
        resource_id=doc["_id"],
        resource_label=f"{data.bankName} · {data.accountNumber}",
        details={"bankName": data.bankName, "accountName": data.accountName, "accountNumber": data.accountNumber},
    )
    return doc


@router.patch("/accounts/{account_id}", dependencies=[Depends(require_permission("bank_transfer:manage_accounts"))])
async def update_bank_account(
    request: Request,
    account_id: str,
    data: BankAccountUpdate,
    current_user: dict = Depends(get_current_user),
):
    """Update an IESA bank account."""
    from app.core.audit import AuditLogger
    if not ObjectId.is_valid(account_id):
        raise HTTPException(status_code=400, detail="Invalid account ID format")
    db = get_database()
    before_doc = await db.bankAccounts.find_one({"_id": ObjectId(account_id)})
    if not before_doc:
        raise HTTPException(status_code=404, detail="Account not found")
    updates = {k: v for k, v in data.model_dump(exclude_unset=True).items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No updates provided")
    
    updates["updatedAt"] = datetime.now(timezone.utc)
    await db.bankAccounts.update_one(
        {"_id": ObjectId(account_id)},
        {"$set": updates},
    )
    
    updated = await db.bankAccounts.find_one({"_id": ObjectId(account_id)})
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.BANK_ACCOUNT_UPDATED,
        resource_type="bank_account",
        resource_id=account_id,
        resource_label=f"{updated.get('bankName', '')} · {updated.get('accountNumber', '')}".strip(" ·"),
        before=before_doc,
        after=updated,
        diff_fields=[k for k in updates.keys() if k != "updatedAt"],
    )
    updated["_id"] = str(updated["_id"])
    return updated


@router.delete("/accounts/{account_id}", dependencies=[Depends(require_permission("bank_transfer:manage_accounts"))])
async def delete_bank_account(
    request: Request,
    account_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete an IESA bank account."""
    from app.core.audit import AuditLogger
    if not ObjectId.is_valid(account_id):
        raise HTTPException(status_code=400, detail="Invalid account ID format")
    db = get_database()
    existing = await db.bankAccounts.find_one({"_id": ObjectId(account_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Account not found")
    await db.bankAccounts.delete_one({"_id": ObjectId(account_id)})
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.BANK_ACCOUNT_DELETED,
        resource_type="bank_account",
        resource_id=account_id,
        resource_label=f"{existing.get('bankName', '')} · {existing.get('accountNumber', '')}".strip(" ·"),
        details={"bankName": existing.get("bankName"), "accountName": existing.get("accountName"), "accountNumber": existing.get("accountNumber")},
    )
    return {"message": "Account deleted"}


# ─── Transfer Proof Submissions (Student) ────────────────────────

@router.get("/check-reference")
async def check_transaction_reference(
    reference: str,
    current_user: dict = Depends(get_current_user),
):
    """
    Check whether a transaction reference has already been submitted.
    Returns {"exists": bool} — used for real-time frontend validation.
    """
    reference = (reference or "").strip()
    if not reference:
        return {"exists": False}

    db = get_database()
    in_transfers = await db.bankTransfers.find_one({
        "transactionReference": reference,
        "status": {"$in": ["pending", "approved"]},
    })
    in_transactions = await db.transactions.find_one({"reference": reference})
    return {"exists": bool(in_transfers or in_transactions)}


@router.post("/submit")
async def submit_transfer_proof(
    data: TransferProofCreate,
    current_user: dict = Depends(get_current_user),
):
    """
    Student submits bank transfer proof for a payment due.
    No file upload — form-based details from their receipt.
    """
    db = get_database()
    user_id = current_user.get("uid") or current_user.get("_id")

    # External students cannot make payments
    if (
        current_user.get("role") == "student"
        and current_user.get("department", "Industrial Engineering") != "Industrial Engineering"
    ):
        raise HTTPException(status_code=403, detail="Payment is only available to IPE students")

    # Validate payment exists
    if not ObjectId.is_valid(data.paymentId):
        raise HTTPException(status_code=400, detail="Invalid payment ID format")
    payment = await db.payments.find_one({"_id": ObjectId(data.paymentId)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    
    # Check if already paid via any method
    if user_id in payment.get("paidBy", []):
        raise HTTPException(status_code=400, detail="You have already paid this due")
    
    # Check for existing pending submission for this payment
    existing = await db.bankTransfers.find_one({
        "studentId": user_id,
        "paymentId": data.paymentId,
        "status": "pending",
    })
    if existing:
        raise HTTPException(
            status_code=400,
            detail="You already have a pending transfer submission for this payment. Please wait for admin review."
        )

    provided_reference = (data.transactionReference or "").strip()

    if provided_reference:
        # Check for duplicate transaction reference globally
        duplicate_ref = await db.bankTransfers.find_one({
            "transactionReference": provided_reference,
            "status": {"$in": ["pending", "approved"]},
        })
        if duplicate_ref:
            raise HTTPException(
                status_code=409,
                detail=f"A transfer submission with reference '{provided_reference}' already exists. "
                    "Each bank transaction can only be submitted once."
            )

        # Also check transactions collection (approved transfers)
        duplicate_txn = await db.transactions.find_one({"reference": provided_reference})
        if duplicate_txn:
            raise HTTPException(
                status_code=409,
                detail=f"Reference '{provided_reference}' has already been used for a verified payment."
            )

    transaction_reference = provided_reference or (
        f"BT-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}-{str(ObjectId())[-6:].upper()}"
    )
    
    # Validate bank account exists and is active
    if not ObjectId.is_valid(data.bankAccountId):
        raise HTTPException(status_code=400, detail="Invalid bank account ID. Please select a valid account from the list.")
    bank_account = await db.bankAccounts.find_one({"_id": ObjectId(data.bankAccountId), "isActive": True})
    if not bank_account:
        raise HTTPException(status_code=404, detail="Bank account not found or inactive")
    
    # Validate transfer amount matches payment amount
    # Coerce both to float to handle int vs float vs Decimal128 storage differences
    submitted_amount = float(data.amount)
    required_amount = float(payment["amount"])
    if abs(submitted_amount - required_amount) > 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"Transfer amount (₦{submitted_amount:,.2f}) does not match payment amount (₦{required_amount:,.2f})"
        )
    
    session_id_str = str(payment.get("sessionId") or "")
    session_name = None
    if session_id_str and ObjectId.is_valid(session_id_str):
        sess_doc = await db.sessions.find_one({"_id": ObjectId(session_id_str)}, {"name": 1})
        if sess_doc:
            session_name = sess_doc.get("name")

    doc = {
        "studentId": user_id,
        "studentName": f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip() or current_user.get("email", "Unknown"),
        "studentEmail": current_user.get("email", ""),
        "paymentId": data.paymentId,
        "paymentTitle": payment.get("title", "Unknown Payment"),
        "sessionId": session_id_str,
        "sessionName": session_name,
        "bankAccountId": data.bankAccountId,
        "bankAccountName": bank_account.get("accountName", ""),
        "bankAccountBank": bank_account.get("bankName", ""),
        "bankAccountNumber": bank_account.get("accountNumber", ""),
        "amount": data.amount,
        "senderName": data.senderName,
        "senderBank": data.senderBank,
        "transactionReference": transaction_reference,
        "transferDate": data.transferDate,
        "narration": data.narration,
        "status": "pending",  # pending | approved | rejected
        "adminNote": None,
        "reviewedBy": None,
        "reviewedAt": None,
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
    }
    result = await db.bankTransfers.insert_one(doc)
    doc["_id"] = str(result.inserted_id)

    try:
        from app.core.error_handling import fire_and_forget
        from app.routers.notifications import notify_admins_with_permission
        sess_label = f" ({session_name})" if session_name else ""
        fire_and_forget(notify_admins_with_permission(
            permission="bank_transfer:review",
            type="admin_transfer",
            title="New Bank Transfer Proof",
            message=f"{data.senderName} submitted a ₦{float(doc.get('amount') or 0):,.0f} transfer proof for {doc.get('paymentTitle') or 'a due'}{sess_label}.",
            link="/admin/payments",
            related_id=doc["_id"],
            exclude_user_id=str(doc.get("studentId") or ""),
        ))
    except Exception:
        pass

    return doc


@router.post("/{transfer_id}/upload-receipt")
async def upload_receipt_image(
    transfer_id: str,
    request: Request,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Upload a receipt image for a bank transfer submission."""
    db = get_database()
    user_id = current_user.get("uid") or current_user.get("_id")

    file_size = None
    transfer = None
    stage = "validate_transfer"
    user_email = current_user.get("email", "")
    user_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip() or user_email or "Unknown"
    file_name = file.filename
    content_type = file.content_type

    async def _log_receipt_upload_issue(status_code: int, detail: str) -> None:
        doc = {
            "transferId": transfer_id,
            "userId": str(user_id) if user_id else None,
            "userName": user_name,
            "userEmail": user_email,
            "fileName": file_name,
            "contentType": content_type,
            "fileSize": file_size,
            "stage": stage,
            "statusCode": status_code,
            "detail": detail,
            "createdAt": datetime.now(timezone.utc),
            "ipAddress": request.client.host if request.client else None,
            "userAgent": request.headers.get("user-agent"),
        }
        if transfer:
            doc.update({
                "paymentId": transfer.get("paymentId"),
                "paymentTitle": transfer.get("paymentTitle"),
                "eventId": transfer.get("eventId"),
                "eventTitle": transfer.get("eventTitle"),
                "transferStatus": transfer.get("status"),
            })
        try:
            await db.receiptUploadIssues.insert_one(doc)
        except Exception:
            pass

    try:
        if not ObjectId.is_valid(transfer_id):
            raise HTTPException(status_code=400, detail="Invalid transfer ID format")

        transfer = await db.bankTransfers.find_one({"_id": ObjectId(transfer_id)})
        if not transfer:
            raise HTTPException(status_code=404, detail="Transfer not found")

        if transfer["studentId"] != user_id:
            stage = "authorize"
            raise HTTPException(status_code=403, detail="Not authorized")

        stage = "validate_type"
        ext = file.filename.rsplit(".", 1)[-1].lower() if file.filename and "." in file.filename else ""
        allowed_types = {
            "image/jpeg", "image/png", "image/webp", "image/jpg",
            "image/heic", "image/heif", "application/pdf"
        }
        allowed_extensions = {"jpg", "jpeg", "png", "webp", "heic", "heif", "pdf"}
        if file.content_type not in allowed_types and ext not in allowed_extensions:
            raise HTTPException(
                status_code=400,
                detail="Only JPEG, PNG, WebP, HEIC images and PDF documents are allowed"
            )

        stage = "read_file"
        file_data = await file.read()
        file_size = len(file_data)

        stage = "validate_size"
        if file_size > 10 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File too large. Maximum size is 10MB.")

        stage = "upload"
        from app.utils.cloudinary_config import upload_transfer_receipt
        file_ext = ext if ext in allowed_extensions else ("pdf" if file.content_type == "application/pdf" else "jpg")
        image_url = await upload_transfer_receipt(file_data, transfer_id, file_ext)

        if not image_url:
            raise HTTPException(status_code=500, detail="Failed to upload image")

        stage = "update_transfer"
        await db.bankTransfers.update_one(
            {"_id": ObjectId(transfer_id)},
            {"$set": {"receiptImageUrl": image_url, "updatedAt": datetime.now(timezone.utc)}}
        )

        return {"receiptImageUrl": image_url, "message": "Receipt image uploaded successfully"}
    except HTTPException as exc:
        await _log_receipt_upload_issue(exc.status_code, str(exc.detail))
        raise
    except Exception as exc:
        await _log_receipt_upload_issue(500, str(exc))
        raise HTTPException(status_code=500, detail="Failed to upload image")


@router.delete("/{transfer_id}")
async def cancel_pending_transfer(
    transfer_id: str,
    current_user: dict = Depends(get_current_user),
):
    """
    Cancel or rollback a pending bank transfer proof submission.
    Allowed only if the transfer belongs to the current student and status is 'pending'.
    """
    db = get_database()
    user_id = current_user.get("uid") or current_user.get("_id")

    if not ObjectId.is_valid(transfer_id):
        raise HTTPException(status_code=400, detail="Invalid transfer ID format")

    transfer = await db.bankTransfers.find_one({"_id": ObjectId(transfer_id)})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfer not found")

    user_role = current_user.get("role", "")
    is_owner = transfer.get("studentId") == user_id
    if not is_owner and user_role not in ("admin", "superadmin"):
        raise HTTPException(status_code=403, detail="Not authorized to cancel this transfer")

    if transfer.get("status") != "pending":
        raise HTTPException(
            status_code=400,
            detail="Only pending transfers can be cancelled"
        )

    await db.bankTransfers.delete_one({"_id": ObjectId(transfer_id)})
    return {"message": "Transfer submission cancelled successfully"}



@router.get("/my")
async def get_my_transfers(
    current_user: dict = Depends(get_current_user),
):
    """Get current student's bank transfer submissions."""
    db = get_database()
    user_id = current_user.get("uid") or current_user.get("_id")
    cursor = db.bankTransfers.find({"studentId": user_id}).sort("createdAt", -1)
    transfers = []
    async for t in cursor:
        t["_id"] = str(t["_id"])
        transfers.append(t)

    # Batch-enrich sessionName if missing
    missing_sids = list({
        str(t.get("sessionId")) for t in transfers
        if not t.get("sessionName") and t.get("sessionId") and ObjectId.is_valid(str(t.get("sessionId")))
    })
    if missing_sids:
        sess_cursor = db.sessions.find({"_id": {"$in": [ObjectId(s) for s in missing_sids]}}, {"name": 1})
        sess_map = {str(s["_id"]): s.get("name") async for s in sess_cursor}
        for t in transfers:
            if not t.get("sessionName"):
                t["sessionName"] = sess_map.get(str(t.get("sessionId") or ""))
    return transfers


@router.get("/receipt-issues", dependencies=[Depends(require_permission("system:health"))])
async def list_receipt_upload_issues(
    limit: int = Query(100, ge=1, le=200),
    skip: int = Query(0, ge=0),
):
    """List recent receipt upload issues (super admin only)."""
    db = get_database()
    cursor = db.receiptUploadIssues.find({}).sort("createdAt", -1).skip(skip).limit(limit)
    issues = []
    async for doc in cursor:
        doc["_id"] = str(doc["_id"])
        issues.append(doc)
    return issues


# ─── Transfer Review (Admin) ────────────────────────────────────

@router.get(
    "/",
    dependencies=[Depends(require_any_permission(["bank_transfer:view_all", "bank_transfer:review"]))],
)
async def list_all_transfers(
    status: Optional[str] = Query(None, description="Filter by status: pending|approved|rejected"),
    session_id: Optional[str] = Query(None, description="Filter by session"),
    level: Optional[str] = Query(None, description="Optional level filter (e.g. 100L..500L)"),
    limit: int = Query(200, ge=1, le=500),
):
    """List all bank transfer submissions (admin) enriched with student level and matric."""
    db = get_database()
    query: dict = {}
    if status:
        query["status"] = status
    if session_id:
        query["sessionId"] = session_id
    
    cursor = db.bankTransfers.find(query).sort("createdAt", -1).limit(limit)
    transfers = []
    async for t in cursor:
        t["_id"] = str(t["_id"])
        transfers.append(t)

    # Batch-enrich studentLevel & studentMatric from users
    student_oids = list({
        ObjectId(str(t["studentId"]))
        for t in transfers
        if t.get("studentId") and ObjectId.is_valid(str(t["studentId"]))
    })
    if student_oids:
        u_map = {}
        async for u in db.users.find({"_id": {"$in": student_oids}}, {"currentLevel": 1, "matricNumber": 1}):
            u_map[str(u["_id"])] = u
        for t in transfers:
            u = u_map.get(str(t.get("studentId") or ""))
            if u:
                raw_lvl = u.get("currentLevel")
                if raw_lvl:
                    s_lvl = str(raw_lvl).strip().upper()
                    t["studentLevel"] = f"{s_lvl}L" if s_lvl in {"100", "200", "300", "400", "500"} else s_lvl
                if u.get("matricNumber"):
                    t["studentMatric"] = u["matricNumber"]

    if level and level.strip().lower() not in {"all", ""}:
        norm_target = level.strip().upper()
        if norm_target in {"100", "200", "300", "400", "500"}:
            norm_target = f"{norm_target}L"
        transfers = [t for t in transfers if str(t.get("studentLevel") or "").upper() == norm_target]

    missing_sids = list({
        str(t.get("sessionId")) for t in transfers
        if not t.get("sessionName") and t.get("sessionId") and ObjectId.is_valid(str(t.get("sessionId")))
    })
    if missing_sids:
        sess_cursor = db.sessions.find({"_id": {"$in": [ObjectId(s) for s in missing_sids]}}, {"name": 1})
        sess_map = {str(s["_id"]): s.get("name") async for s in sess_cursor}
        for t in transfers:
            if not t.get("sessionName"):
                t["sessionName"] = sess_map.get(str(t.get("sessionId") or ""))
    return transfers


@router.patch(
    "/{transfer_id}/review",
    dependencies=[Depends(require_permission("bank_transfer:review"))],
)
async def review_transfer(
    transfer_id: str,
    data: TransferReviewData,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    """
    Admin approves or rejects a bank transfer submission.
    On approval: marks the payment as paid for the student.
    """
    if not ObjectId.is_valid(transfer_id):
        raise HTTPException(status_code=400, detail="Invalid transfer ID format")
    db = get_database()
    admin_id = current_user.get("uid") or current_user.get("_id")
    
    transfer = await db.bankTransfers.find_one({"_id": ObjectId(transfer_id)})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfer not found")
    
    if transfer["status"] == data.status:
        raise HTTPException(status_code=400, detail=f"Transfer is already {data.status}")
    
    # Check if a receipt exists for approvals of dues/events
    if data.status == "approved" and (transfer.get("paymentId") or transfer.get("eventId")) and not transfer.get("receiptImageUrl"):
        raise HTTPException(
            status_code=400,
            detail="Cannot approve this transfer without a receipt screenshot."
        )
    
    # Update transfer status
    update = {
        "status": data.status,
        "adminNote": data.adminNote,
        "reviewedBy": admin_id,
        "reviewedAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
    }
    await db.bankTransfers.update_one(
        {"_id": ObjectId(transfer_id)},
        {"$set": update},
    )
    
    student_id = transfer["studentId"]
    session_id = transfer.get("sessionId")
    session_name = transfer.get("sessionName")
    event_id = transfer.get("eventId")
    payment_id = transfer.get("paymentId")
    pay_doc = None

    if payment_id and ObjectId.is_valid(str(payment_id)):
        pay_doc = await db.payments.find_one({"_id": ObjectId(str(payment_id))})
        if pay_doc and not session_id:
            session_id = str(pay_doc.get("sessionId") or "")
    if not session_name and session_id and ObjectId.is_valid(str(session_id)):
        sess_doc = await db.sessions.find_one({"_id": ObjectId(str(session_id))}, {"name": 1})
        if sess_doc:
            session_name = sess_doc.get("name")
    
    # If it was previously approved and is now being rejected/pending
    if transfer["status"] == "approved" and data.status != "approved":
        # Remove from paidBy / registrations
        if event_id:
            await db.events.update_one(
                {"_id": ObjectId(event_id)},
                {"$pull": {"registrations": student_id}}
            )
        elif payment_id:
            await db.payments.update_one(
                {"_id": ObjectId(payment_id)},
                {"$pull": {"paidBy": student_id}}
            )
        # Delete transaction record
        await db.transactions.delete_one({"bankTransferId": transfer_id})
    
    # If it is now being approved
    elif data.status == "approved":
        # Add to paidBy / registrations
        if event_id:
            await db.events.update_one(
                {"_id": ObjectId(event_id)},
                {
                    "$addToSet": {"registrations": student_id},
                    "$set": {"updatedAt": datetime.now(timezone.utc)},
                },
            )
        elif payment_id:
            await db.payments.update_one(
                {"_id": ObjectId(payment_id)},
                {
                    "$addToSet": {"paidBy": student_id},
                    "$set": {"updatedAt": datetime.now(timezone.utc)},
                },
            )
            
            # Auto-register if linked to an event
            if pay_doc and pay_doc.get("linkedEventId"):
                await db.events.update_one(
                    {"_id": ObjectId(pay_doc["linkedEventId"])},
                    {"$addToSet": {"registrations": student_id}}
                )
        
        # Create a transaction record
        await db.transactions.insert_one({
            "paymentId": payment_id,
            "eventId": event_id,
            "sessionId": session_id,
            "sessionName": session_name,
            "studentId": student_id,
            "amount": transfer["amount"],
            "method": "bank_transfer",
            "reference": transfer.get("transactionReference", ""),
            "status": "verified",
            "bankTransferId": transfer_id,
            "createdAt": datetime.now(timezone.utc),
            "paidAt": datetime.now(timezone.utc),
        })

    # Invalidate caches so dashboard & payment analytics refresh immediately
    try:
        from app.core.cache import cache_delete, cache_delete_pattern
        await cache_delete("admin_stats")
        await cache_delete_pattern("admin_stats:payment_analytics*")
        await cache_delete_pattern("student_dashboard:*")
    except Exception:
        pass
    
    # Fetch student for email + in-app notifications
    student = None
    try:
        student = await db.users.find_one({"_id": ObjectId(transfer["studentId"])})
    except Exception:
        pass

    # Send email notification to student about the review result (with PDF receipt on approval)
    try:
        if student and student.get("email") and should_send_email(student):
            student_name = f"{student.get('firstName', '')} {student.get('lastName', '')}".strip() or "Member"
            notification_emails = get_notification_emails(student)
            eco = "alumni" if str(student.get("currentLevel") or "").strip().lower() == "alumni" else "student"
            email_service = get_email_service()
            from app.core.email import EmailTemplate
            subject, html = email_service._render_template(
                EmailTemplate.BANK_TRANSFER_UPDATE,
                {
                    "approved": data.status == "approved",
                    "ecosystem": eco,
                    "name": student_name,
                    "payment_title": transfer.get("paymentTitle", "Payment"),
                    "amount": transfer.get("amount", 0),
                    "reference": transfer.get("transactionReference", "N/A"),
                    "session_name": session_name,
                    "note": data.adminNote,
                },
            )
            attachments = None
            if data.status == "approved":
                try:
                    from app.utils.receipt_generator import generate_payment_receipt
                    pdf_buffer = generate_payment_receipt(
                        transaction_id=transfer_id,
                        reference=transfer.get("transactionReference", transfer_id),
                        student_name=student_name,
                        student_email=student.get("email", ""),
                        student_level=str(student.get("currentLevel") or "N/A"),
                        payment_title=transfer.get("paymentTitle", "Payment"),
                        amount=float(transfer.get("amount", 0)),
                        paid_at=datetime.now(timezone.utc),
                        channel=f"Bank Transfer ({transfer.get('senderBank', 'Bank')})" if transfer.get("senderBank") else "Bank Transfer",
                        payment_type=pay_doc.get("category", "Departmental Dues") if pay_doc else "Departmental Dues",
                        student_matric=student.get("matricNumber"),
                        session_name=session_name,
                        student_department=student.get("department") or "Industrial Engineering",
                        destination_bank=transfer.get("bankAccountBank"),
                        destination_account=transfer.get("bankAccountNumber"),
                        destination_account_name=transfer.get("bankAccountName"),
                        status_label="SUCCESSFUL",
                    )
                    attachments = [{
                        "content": pdf_buffer.read(),
                        "filename": f"IESAUI_Receipt_{transfer.get('transactionReference', transfer_id)}.pdf",
                        "type": "application/pdf",
                        "subtype": "pdf",
                    }]
                except Exception as pe:
                    logging.warning(f"Failed to attach PDF receipt to transfer approval email: {pe}")
            for email_addr in notification_emails:
                await email_service.send_email(
                    to=email_addr,
                    subject=subject,
                    html_content=html,
                    attachments=attachments,
                )
    except Exception as e:
        logging.error(f"Failed to send transfer review email: {e}")

    # Create in-app notification for the student (respect channel preference)
    try:
        if should_send_in_app(student or {}):
            from app.routers.notifications import create_notification
            if data.status == "approved":
                notif_title = f"✅ Transfer Approved — {transfer.get('paymentTitle', 'Payment')}"
                notif_msg = f"Your bank transfer of ₦{transfer['amount']:,.0f} has been approved."
            else:
                notif_title = f"❌ Transfer Rejected — {transfer.get('paymentTitle', 'Payment')}"
                notif_msg = data.adminNote or "Your bank transfer was rejected. Please check and resubmit."
            await create_notification(
                user_id=transfer["studentId"],
                type=f"transfer_{data.status}",
                title=notif_title,
                message=notif_msg[:500],
                link="/dashboard/payments?tab=history",
                related_id=transfer_id,
                category="payments",
            )
    except Exception as e:
        logging.error(f"Failed to create transfer notification: {e}")

    updated = await db.bankTransfers.find_one({"_id": ObjectId(transfer_id)})
    updated["_id"] = str(updated["_id"])
    
    # Audit log
    await AuditLogger.log(
        action=f"bank_transfer.{data.status}",
        actor_id=admin_id,
        actor_email=current_user.get("email", "unknown"),
        resource_type="bank_transfer",
        resource_id=transfer_id,
        details={
            "student_id": transfer["studentId"],
            "amount": transfer["amount"],
            "status": data.status,
            "admin_note": data.adminNote,
        },
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    
    return updated


@router.get("/{transfer_id}")
async def get_transfer(
    transfer_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get a single transfer's details. Students can only see their own."""
    if not ObjectId.is_valid(transfer_id):
        raise HTTPException(status_code=400, detail="Invalid transfer ID format")
    db = get_database()
    user_id = current_user.get("uid") or current_user.get("_id")
    
    transfer = await db.bankTransfers.find_one({"_id": ObjectId(transfer_id)})
    if not transfer:
        raise HTTPException(status_code=404, detail="Transfer not found")
    
    # Students can only see their own
    if transfer["studentId"] != user_id:
        # Check if admin
        from app.core.permissions import get_user_permissions, get_current_session
        session = await db.sessions.find_one({"isActive": True})
        if session:
            perms = await get_user_permissions(user_id, str(session["_id"]))
            if "bank_transfer:view_all" not in perms and "bank_transfer:review" not in perms:
                raise HTTPException(status_code=403, detail="Not authorized")
        else:
            raise HTTPException(status_code=403, detail="Not authorized")
    
    transfer["_id"] = str(transfer["_id"])
    return transfer
