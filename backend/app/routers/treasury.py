from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone
from bson import ObjectId
from app.core.security import get_current_user
from app.core.permissions import require_any_permission, require_permission
from app.core.audit import AuditLogger
from app.db import get_database
import asyncio

router = APIRouter(prefix="/api/v1/treasury", tags=["Treasury Management"])


def _parse_iso_date(date_str: str) -> datetime:
    """Parse an ISO date string safely, raising 400 on malformed input."""
    try:
        return datetime.fromisoformat(date_str.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid ISO date format")


def _serialize_expense(e: dict) -> dict:
    return {
        "id": str(e["_id"]),
        "title": e["title"],
        "amount": e["amount"],
        "category": e["category"],
        "date": e["date"].isoformat() if isinstance(e["date"], datetime) else str(e["date"]),
        "createdAt": e["createdAt"].isoformat() if isinstance(e["createdAt"], datetime) else str(e["createdAt"]),
        "createdBy": e.get("createdBy", ""),
    }


class ExpenseCreate(BaseModel):
    title: str = Field(..., max_length=100)
    amount: float = Field(..., gt=0)
    category: str = Field(..., max_length=50)
    date: str = Field(..., description="ISO formatted date string")


class ExpenseUpdate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=100)
    amount: Optional[float] = Field(default=None, gt=0)
    category: Optional[str] = Field(default=None, max_length=50)
    date: Optional[str] = Field(default=None, description="ISO formatted date string")


class ExpenseResponse(BaseModel):
    id: str
    title: str
    amount: float
    category: str
    date: str
    createdAt: str
    createdBy: str


@router.post("/expenses", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
async def create_expense(
    request: Request,
    expense: ExpenseCreate,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_any_permission(["payment:create", "payment:edit", "payment:approve"])),
):
    """Log a new expense."""
    db = get_database()
    
    # Get active session
    active_session = await db["sessions"].find_one({"isActive": True})
    if not active_session:
        raise HTTPException(status_code=400, detail="No active session found")

    parsed_date = _parse_iso_date(expense.date)
    session_id = str(active_session["_id"])
        
    doc = {
        "title": expense.title,
        "amount": expense.amount,
        "category": expense.category,
        "date": parsed_date,
        "sessionId": session_id,
        "createdAt": datetime.now(timezone.utc),
        "createdBy": str(current_user["_id"])
    }
    
    result = await db["expenses"].insert_one(doc)
    doc["_id"] = result.inserted_id

    await AuditLogger.log(
        action="expense.created",
        actor_id=str(current_user["_id"]),
        actor_email=current_user.get("email", ""),
        resource_type="expense",
        resource_id=str(result.inserted_id),
        session_id=session_id,
        details={"title": doc["title"], "amount": doc["amount"], "category": doc["category"]},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    
    return _serialize_expense(doc)


@router.put("/expenses/{expense_id}", response_model=ExpenseResponse)
async def update_expense(
    request: Request,
    expense_id: str,
    expense: ExpenseUpdate,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_any_permission(["payment:create", "payment:edit", "payment:approve"])),
):
    """Update an existing expense."""
    db = get_database()

    if not ObjectId.is_valid(expense_id):
        raise HTTPException(status_code=400, detail="Invalid expense ID")

    update_dict = expense.model_dump(exclude_unset=True)
    if "date" in update_dict and update_dict["date"] is not None:
        update_dict["date"] = _parse_iso_date(update_dict["date"])
    update_dict = {k: v for k, v in update_dict.items() if v is not None}

    if not update_dict:
        raise HTTPException(status_code=400, detail="No fields to update")

    before_doc = await db["expenses"].find_one({"_id": ObjectId(expense_id)})
    if not before_doc:
        raise HTTPException(status_code=404, detail="Expense not found")

    update_dict["updatedAt"] = datetime.now(timezone.utc)

    updated = await db["expenses"].find_one_and_update(
        {"_id": ObjectId(expense_id)},
        {"$set": update_dict},
        return_document=True,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Expense not found")

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.EXPENSE_UPDATED,
        resource_type="expense",
        resource_id=expense_id,
        resource_label=updated.get("title"),
        session_id=updated.get("sessionId"),
        details={"title": updated.get("title")},
        before=before_doc,
        after=updated,
        diff_fields=[k for k in update_dict.keys() if k != "updatedAt"],
    )

    return _serialize_expense(updated)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(
    request: Request,
    expense_id: str,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_any_permission(["payment:create", "payment:edit", "payment:approve"])),
):
    """Delete an expense."""
    db = get_database()

    if not ObjectId.is_valid(expense_id):
        raise HTTPException(status_code=400, detail="Invalid expense ID")

    existing = await db["expenses"].find_one({"_id": ObjectId(expense_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Expense not found")

    await db["expenses"].delete_one({"_id": ObjectId(expense_id)})

    await AuditLogger.log(
        action="expense.deleted",
        actor_id=str(current_user["_id"]),
        actor_email=current_user.get("email", ""),
        resource_type="expense",
        resource_id=expense_id,
        session_id=existing.get("sessionId"),
        details={"title": existing.get("title"), "amount": existing.get("amount")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )


@router.get("/expenses", response_model=List[ExpenseResponse])
async def get_expenses(
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("payment:view_all")),
):
    """Get all expenses for current session."""
    db = get_database()
    
    active_session = await db["sessions"].find_one({"isActive": True})
    if not active_session:
        return []
        
    expenses = await db["expenses"].find({"sessionId": str(active_session["_id"])}).sort("date", -1).to_list(length=500)
    
    return [_serialize_expense(e) for e in expenses]


@router.get("/forecast")
async def get_forecast(
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("payment:view_all")),
):
    """
    Get financial forecast:
    - Expected Revenue (Total dues * Target students)
    - Collected Revenue (Paystack + Bachs + Bank Transfers)
    - Total Expenses
    - Net Balance (Collected - Expenses)
    """
    db = get_database()
    
    active_session = await db["sessions"].find_one({"isActive": True})
    if not active_session:
        return {"error": "No active session found"}
        
    session_id = str(active_session["_id"])
    
    # Run initial queries in parallel
    (
        payments,
        enrollment_count,
        bt_result,
        expenses_result
    ) = await asyncio.gather(
        db["payments"].find({"sessionId": session_id}).to_list(length=200),
        db["enrollments"].count_documents({"sessionId": session_id, "isActive": True}),
        db["bankTransfers"].aggregate([
            {"$match": {"status": "approved", "sessionId": session_id}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
        ]).to_list(length=1),
        db["expenses"].aggregate([
            {"$match": {"sessionId": session_id}},
            {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
        ]).to_list(length=1)
    )

    # Scope Paystack & Bachs transactions to payments belonging to the active session
    payment_ids = [str(p["_id"]) for p in payments]
    if payment_ids:
        paystack_result, bachs_result = await asyncio.gather(
            db["paystackTransactions"].aggregate([
                {"$match": {"status": "success", "paymentId": {"$in": payment_ids}}},
                {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
            ]).to_list(length=1),
            db["bachsTransactions"].aggregate([
                {"$match": {"status": {"$in": ["verified", "success"]}, "paymentId": {"$in": payment_ids}}},
                {"$group": {"_id": None, "total": {"$sum": "$amount"}}},
            ]).to_list(length=1),
        )
    else:
        paystack_result = []
        bachs_result = []
    
    # Calculate Expected
    total_expected = 0
    target_count = max(enrollment_count, 1)
    
    for p in payments:
        total_expected += p.get("amount", 0) * target_count
        
    total_collected_paystack = paystack_result[0]["total"] if paystack_result else 0
    total_collected_bachs = bachs_result[0]["total"] if bachs_result else 0
    total_collected_transfer = bt_result[0]["total"] if bt_result else 0
    total_collected = total_collected_paystack + total_collected_bachs + total_collected_transfer
    
    total_expenses = expenses_result[0]["total"] if expenses_result else 0
    
    return {
        "expectedRevenue": total_expected,
        "collectedRevenue": total_collected,
        "totalExpenses": total_expenses,
        "netBalance": total_collected - total_expenses
    }
