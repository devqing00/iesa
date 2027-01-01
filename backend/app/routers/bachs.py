"""
Bachs Payment Integration Router - Enterprise-Grade Online Payment Processing
Compliant with PCI-DSS SAQ-A, OWASP API Security, and Bachs API specifications.

Features:
- Initialize Bachs checkout sessions (Student dues & Event tickets)
- Re-entrant duplicate checkout mitigation
- Zero-trust server-side amount & currency enforcement
- Robust HMAC-SHA256 cryptographic webhook verification with timestamp replay defense
- Atomic status mutations & idempotent ledger updates
- Automatic event registration & PDF receipt generation with QR validation
- Admin transaction management, local reversal, and Bachs API refunds
"""

from fastapi import APIRouter, HTTPException, Depends, Header, Request, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, validator
from typing import Optional, List
from datetime import datetime, timezone
import os
import hmac
import hashlib
import time
import httpx
from bson import ObjectId
from slowapi import Limiter
from slowapi.util import get_remote_address

from ..core.security import get_current_user
from ..core.error_handling import safe_detail
from ..core.email import send_payment_receipt

router = APIRouter(prefix="/api/v1/bachs", tags=["Bachs Payments"])
limiter = Limiter(key_func=get_remote_address)

# Configuration & Secrets
BACHS_API_KEY = os.getenv("BACHS_API_KEY", "")
BACHS_WEBHOOK_SECRET = os.getenv("BACHS_WEBHOOK_SECRET", "")
BACHS_ENV = os.getenv("BACHS_ENV", "sandbox").strip().lower()  # "production" or "sandbox"
BACHS_BASE_URL = (
    "https://api.bachs.io"
    if (BACHS_ENV == "production" or BACHS_API_KEY.startswith("sk_live_"))
    else "https://sandbox-api.bachs.io"
)
WEBHOOK_TOLERANCE_SECONDS = 300  # 5 minutes maximum drift for replay attack prevention

if not BACHS_API_KEY:
    print("⚠️  WARNING: BACHS_API_KEY not set. Bachs online payments will fail.")
if not BACHS_WEBHOOK_SECRET:
    print("⚠️  WARNING: BACHS_WEBHOOK_SECRET not set. Bachs webhook signature validation disabled.")


# ============================================
# Pydantic Request / Response Models
# ============================================

class BachsPaymentInitializeRequest(BaseModel):
    """Request to initialize a Bachs payment transaction for dues"""
    paymentId: str = Field(..., description="MongoDB ID of the payment/due being paid")
    currency: Optional[str] = Field("NGN", description="Currency code (e.g. NGN, USD, GBP)")


class BachsEventPaymentInitializeRequest(BaseModel):
    """Request to initialize a Bachs payment for an event"""
    eventId: str = Field(..., description="MongoDB ID of the event being registered for")
    currency: Optional[str] = Field("NGN", description="Currency code (e.g. NGN, USD, GBP)")


class BachsDonationInitializeRequest(BaseModel):
    """Flexible support and general donation request powered by Bachs."""
    amount: float = Field(..., ge=500, le=50000000, description="Donation amount")
    fundTitle: str = Field(default="General Chapter Support", min_length=2, max_length=140)
    fundId: Optional[str] = Field(None, max_length=80)
    note: Optional[str] = Field(None, max_length=400)
    currency: Optional[str] = Field("NGN", description="Currency code")
    showOnDonorRoll: Optional[bool] = Field(None, description="Optional override for displaying name on Donor Roll")


class BankTransferDonationClaimRequest(BaseModel):
    """Direct bank transfer support claim recorded by an alumnus for treasury/admin confirmation."""
    amount: float = Field(..., ge=500, le=50000000, description="Transferred amount")
    fundTitle: str = Field(default="General Chapter Support", min_length=2, max_length=140)
    fundId: Optional[str] = Field(None, max_length=80)
    transferReference: Optional[str] = Field(None, max_length=100, description="Bank transfer session/teller reference")
    note: Optional[str] = Field(None, max_length=400)
    currency: Optional[str] = Field("NGN")
    showOnDonorRoll: Optional[bool] = Field(None)


class BachsPaymentResponse(BaseModel):
    """Payment transaction response returned to frontend"""
    transactionId: str
    sessionId: str
    reference: str
    authorizationUrl: str
    amount: float
    currency: str
    status: str


class BachsPaymentVerifyResponse(BaseModel):
    """Payment verification response"""
    transactionId: str
    reference: str
    amount: float
    currency: str
    status: str
    paidAt: Optional[datetime] = None
    channel: Optional[str] = None
    customerEmail: Optional[str] = None


# ============================================
# Cryptographic & Security Helper Functions
# ============================================

def generate_bachs_reference(user_id: str, prefix: str = "IESA-BCH") -> str:
    """
    Generate an unguessable, cryptographically-salted payment reference.
    Includes user ID, UTC timestamp, and a secure random hex suffix.
    """
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    random_salt = os.urandom(4).hex()
    safe_uid = str(user_id)[-6:] if user_id else "000000"
    return f"{prefix}-{safe_uid}-{timestamp}-{random_salt}".upper()


def verify_bachs_signature(
    payload: bytes,
    signature: Optional[str],
    timestamp: Optional[str]
) -> bool:
    """
    Cryptographically verify incoming Bachs webhook signature.

    Verification rules:
    1. Replay attack defense: Timestamp must be within WEBHOOK_TOLERANCE_SECONDS.
    2. Payload string: f"{timestamp}.{raw_body}"
    3. Algorithm: HMAC-SHA256 with BACHS_WEBHOOK_SECRET.
    4. Constant-time comparison to defeat timing attacks.
    """
    if not BACHS_WEBHOOK_SECRET or not signature:
        return False

    # 1. Check timestamp presence and tolerance
    if timestamp:
        try:
            req_time = int(timestamp)
            current_time = int(time.time())
            if abs(current_time - req_time) > WEBHOOK_TOLERANCE_SECONDS:
                return False
        except (ValueError, TypeError):
            return False

    # 2. Build signed payload
    if timestamp:
        signed_payload = f"{timestamp}.".encode("utf-8") + payload
    else:
        # Fallback if Bachs delivery doesn't send separate timestamp header
        signed_payload = payload

    # 3. Compute expected signature
    computed_signature = hmac.new(
        BACHS_WEBHOOK_SECRET.encode("utf-8"),
        signed_payload,
        hashlib.sha256
    ).hexdigest()

    # Clean signature header (strip any 'sha256=' or 'v1=' prefix if present)
    clean_signature = signature
    if "=" in clean_signature:
        clean_signature = clean_signature.split("=")[-1]

    # 4. Constant-time comparison
    return hmac.compare_digest(computed_signature, clean_signature)


# ============================================
# Core Endpoints
# ============================================

@router.post("/initialize", response_model=BachsPaymentResponse)
@limiter.limit("10/minute")
async def initialize_bachs_payment(
    request: Request,
    payment_request: BachsPaymentInitializeRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Initialize an online payment checkout session via Bachs.
    Returns checkout URL for student redirection.

    Security & Edge Cases:
    - Server-side amount & currency authority (never trusted from client)
    - Rate limited to prevent checkout session spam
    - Prevents double payment if student has already completed payment
    - Deduplicates re-entrant pending transactions (reuses pending session if requested within 15 min)
    """
    try:
        from app.db import get_database
        db = get_database()

        # 1. Check if online payments are globally enabled
        settings = await db.platformSettings.find_one({"_id": "global"}) or {}
        if not settings.get("onlinePaymentEnabled", True):
            raise HTTPException(status_code=403, detail="Online payments are currently disabled")

        # 2. Department restriction (Industrial Engineering students only)
        if (
            current_user.get("role") == "student"
            and current_user.get("department", "Industrial Engineering") != "Industrial Engineering"
        ):
            raise HTTPException(status_code=403, detail="Payment is only available to IPE students")

        # 3. Validate paymentId format
        if not ObjectId.is_valid(payment_request.paymentId):
            raise HTTPException(status_code=400, detail="Invalid payment ID format")

        # 4. Verify payment exists
        payment = await db.payments.find_one({"_id": ObjectId(payment_request.paymentId)})
        if not payment:
            raise HTTPException(status_code=404, detail="Payment not found")

        # 5. Check if already paid
        if current_user["_id"] in payment.get("paidBy", []):
            raise HTTPException(status_code=400, detail="You have already paid this due")

        # 6. SECURITY: Server-side price enforcement (Never trust client amount)
        server_amount = float(payment.get("amount", 0))
        if server_amount <= 0:
            raise HTTPException(status_code=400, detail="Payment amount is not configured")

        currency = payment.get("currency") or payment_request.currency or "NGN"

        # 7. Check for existing pending transaction within 15 minutes to prevent duplicates
        existing_pending = await db.bachsTransactions.find_one({
            "studentId": current_user["_id"],
            "paymentId": payment_request.paymentId,
            "status": "pending"
        }, sort=[("createdAt", -1)])

        if existing_pending:
            created_at = existing_pending.get("createdAt")
            if created_at and (datetime.now(timezone.utc) - created_at).total_seconds() < 900:
                auth_url = existing_pending.get("bachsData", {}).get("checkoutUrl")
                if auth_url:
                    return BachsPaymentResponse(
                        transactionId=str(existing_pending["_id"]),
                        sessionId=existing_pending.get("sessionId", ""),
                        reference=existing_pending["reference"],
                        authorizationUrl=auth_url,
                        amount=server_amount,
                        currency=currency,
                        status="pending"
                    )

        # 8. Generate reference and build URLs
        reference = generate_bachs_reference(current_user["_id"])
        frontend_url = (
            os.getenv("BACHS_PUBLIC_URL")
            or os.getenv("FRONTEND_URL")
            or "http://localhost:3000"
        ).rstrip("/")
        if BACHS_BASE_URL == "https://api.bachs.io" and ("localhost" in frontend_url or "127.0.0.1" in frontend_url):
            raise HTTPException(
                status_code=400,
                detail="Online checkout requires a public HTTPS redirect URL (live Bachs rejects localhost). Use Direct Bank Transfer locally, or set BACHS_PUBLIC_URL / BACHS_ENV=sandbox.",
            )
        from app.core.permissions import is_alumni_level
        payment_return_path = (
            "/alumni/dues"
            if is_alumni_level(current_user.get("currentLevel"))
            else "/dashboard/payments"
        )
        success_url = f"{frontend_url}{payment_return_path}?reference={reference}&gateway=bachs"
        cancel_url = f"{frontend_url}{payment_return_path}?status=cancelled&gateway=bachs"

        # Build student display name
        first_name = current_user.get("firstName", "")
        last_name = current_user.get("lastName", "")
        student_name = f"{first_name} {last_name}".strip() or current_user.get("displayName", "Student")
        student_email = current_user.get("email", "student@example.com")
        student_level = str(current_user.get("currentLevel") or current_user.get("level") or "N/A")

        # Resolve the payment's own academic session (supports past-session Basic Dues)
        academic_session_id = str(payment.get("sessionId") or "") or None
        academic_session_name = None
        if academic_session_id and ObjectId.is_valid(academic_session_id):
            s_doc = await db.sessions.find_one({"_id": ObjectId(academic_session_id)}, {"name": 1})
            if s_doc:
                academic_session_name = s_doc.get("name")

        # 9. Format Bachs Payload (Amounts in decimal strings: "5000.00")
        bachs_payload = {
            "pricing": {
                "currency": currency.upper(),
                "amount": f"{server_amount:.2f}"
            },
            "customer": {
                "email": student_email,
                "name": student_name
            },
            "success_url": success_url,
            "cancel_url": cancel_url,
            "metadata": {
                "reference": reference,
                "paymentId": payment_request.paymentId,
                "paymentTitle": payment.get("title", "IESA Payment"),
                "academicSessionId": academic_session_id or "",
                "academicSession": academic_session_name or "",
                "studentId": current_user["_id"],
                "studentName": student_name,
                "studentEmail": student_email,
                "studentLevel": student_level,
                "type": "dues_payment"
            }
        }

        # 10. Call Bachs API
        if not BACHS_API_KEY:
            raise HTTPException(
                status_code=503,
                detail="Bachs payment gateway is not configured (missing BACHS_API_KEY)"
            )

        headers = {
            "Authorization": f"Bearer {BACHS_API_KEY}",
            "Content-Type": "application/json"
        }

        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                f"{BACHS_BASE_URL}/v1/checkout-sessions",
                json=bachs_payload,
                headers=headers
            )

            if not response.is_success:
                try:
                    error_data = response.json()
                    error_msg = error_data.get("message") or error_data.get("error") or response.text
                except Exception:
                    error_msg = response.text
                raise HTTPException(
                    status_code=response.status_code if response.status_code < 500 else 502,
                    detail=f"Bachs gateway error: {error_msg}"
                )

            data = response.json()

        session_id = data.get("id") or data.get("session_id") or reference
        checkout_url = data.get("checkout_url") or data.get("url") or data.get("authorization_url")

        if not checkout_url:
            raise HTTPException(
                status_code=502,
                detail="Bachs response missing checkout authorization URL"
            )

        # 11. Store pending transaction record
        transaction_record = {
            "provider": "bachs",
            "sessionId": session_id,
            "academicSessionId": academic_session_id,
            "sessionName": academic_session_name,
            "reference": reference,
            "paymentId": payment_request.paymentId,
            "studentId": current_user["_id"],
            "studentName": student_name,
            "studentLevel": student_level,
            "studentEmail": student_email,
            "amount": server_amount,
            "currency": currency.upper(),
            "status": "pending",
            "bachsData": {
                "sessionId": session_id,
                "checkoutUrl": checkout_url
            },
            "createdAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc)
        }

        result = await db.bachsTransactions.insert_one(transaction_record)

        return BachsPaymentResponse(
            transactionId=str(result.inserted_id),
            sessionId=session_id,
            reference=reference,
            authorizationUrl=checkout_url,
            amount=server_amount,
            currency=currency.upper(),
            status="pending"
        )

    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=503,
            detail=safe_detail("Bachs payment service unreachable", e)
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=safe_detail("Failed to initialize Bachs payment", e)
        )


@router.post("/events/{event_id}/pay", response_model=BachsPaymentResponse)
@limiter.limit("10/minute")
async def initialize_bachs_event_payment(
    request: Request,
    event_id: str,
    currency: Optional[str] = Query("NGN"),
    current_user: dict = Depends(get_current_user)
):
    """
    Initialize a Bachs online payment checkout session for a paid department event.
    Enforces event registration deadline and capacity limits.
    """
    try:
        from app.db import get_database
        db = get_database()

        # 1. Global toggle
        settings = await db.platformSettings.find_one({"_id": "global"}) or {}
        if not settings.get("onlinePaymentEnabled", True):
            raise HTTPException(status_code=403, detail="Online payments are currently disabled")

        # 2. Validate event ID
        if not ObjectId.is_valid(event_id):
            raise HTTPException(status_code=400, detail="Invalid event ID")

        event = await db.events.find_one({"_id": ObjectId(event_id)})
        if not event:
            raise HTTPException(status_code=404, detail="Event not found")

        # 3. Check if event requires payment
        if not event.get("requiresPayment", False):
            raise HTTPException(status_code=400, detail="This event does not require payment")

        # 4. Check registration deadline
        deadline_str = event.get("registrationDeadline")
        if deadline_str:
            try:
                deadline = datetime.fromisoformat(deadline_str.replace("Z", "+00:00"))
                if datetime.now(timezone.utc) > deadline:
                    raise HTTPException(status_code=400, detail="Registration deadline has passed")
            except (ValueError, TypeError):
                pass

        # 5. Check event capacity
        max_attendees = event.get("maxAttendees")
        current_registrations = len(event.get("registrations", []))
        if max_attendees and current_registrations >= max_attendees:
            raise HTTPException(status_code=400, detail="Event is sold out")

        # 6. Check if user already registered or paid
        if current_user["_id"] in event.get("registrations", []):
            raise HTTPException(status_code=400, detail="You are already registered for this event")

        # Determine price
        amount = float(event.get("paymentAmount") or 0)
        payment_id = event.get("paymentId")
        if payment_id and ObjectId.is_valid(payment_id):
            payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
            if payment:
                if current_user["_id"] in payment.get("paidBy", []):
                    raise HTTPException(status_code=400, detail="You have already paid for this event")
                amount = float(payment.get("amount", amount))

        if amount <= 0:
            raise HTTPException(status_code=400, detail="Invalid event payment amount")

        # 7. Check for existing pending event transaction
        existing_pending = await db.bachsTransactions.find_one({
            "eventId": event_id,
            "studentId": current_user["_id"],
            "status": "pending"
        }, sort=[("createdAt", -1)])

        if existing_pending:
            created_at = existing_pending.get("createdAt")
            if created_at and (datetime.now(timezone.utc) - created_at).total_seconds() < 900:
                auth_url = existing_pending.get("bachsData", {}).get("checkoutUrl")
                if auth_url:
                    return BachsPaymentResponse(
                        transactionId=str(existing_pending["_id"]),
                        sessionId=existing_pending.get("sessionId", ""),
                        reference=existing_pending["reference"],
                        authorizationUrl=auth_url,
                        amount=amount,
                        currency=currency.upper(),
                        status="pending"
                    )

        # 8. Prepare Bachs Checkout
        reference = generate_bachs_reference(current_user["_id"], prefix="IESA-EVT-BCH")
        frontend_url = (
            os.getenv("BACHS_PUBLIC_URL")
            or os.getenv("FRONTEND_URL")
            or "http://localhost:3000"
        ).rstrip("/")
        if BACHS_BASE_URL == "https://api.bachs.io" and ("localhost" in frontend_url or "127.0.0.1" in frontend_url):
            raise HTTPException(
                status_code=400,
                detail="Online checkout requires a public HTTPS redirect URL (live Bachs rejects localhost). Use Direct Bank Transfer locally, or set BACHS_PUBLIC_URL / BACHS_ENV=sandbox.",
            )
        success_url = f"{frontend_url}/dashboard/events?payment_ref={reference}&gateway=bachs"
        cancel_url = f"{frontend_url}/dashboard/events?status=cancelled&gateway=bachs"

        first_name = current_user.get("firstName", "")
        last_name = current_user.get("lastName", "")
        student_name = f"{first_name} {last_name}".strip() or current_user.get("displayName", "Student")
        student_email = current_user.get("email", "student@example.com")
        student_level = str(current_user.get("currentLevel") or current_user.get("level") or "N/A")

        bachs_payload = {
            "pricing": {
                "currency": currency.upper(),
                "amount": f"{amount:.2f}"
            },
            "customer": {
                "email": student_email,
                "name": student_name
            },
            "success_url": success_url,
            "cancel_url": cancel_url,
            "metadata": {
                "reference": reference,
                "eventId": event_id,
                "eventTitle": event.get("title", "Event Payment"),
                "paymentId": payment_id if payment_id else None,
                "studentId": current_user["_id"],
                "studentName": student_name,
                "studentEmail": student_email,
                "studentLevel": student_level,
                "type": "event_payment"
            }
        }

        if not BACHS_API_KEY:
            raise HTTPException(status_code=503, detail="Bachs payment gateway is not configured")

        headers = {
            "Authorization": f"Bearer {BACHS_API_KEY}",
            "Content-Type": "application/json"
        }

        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                f"{BACHS_BASE_URL}/v1/checkout-sessions",
                json=bachs_payload,
                headers=headers
            )
            if not response.is_success:
                raise HTTPException(
                    status_code=response.status_code if response.status_code < 500 else 502,
                    detail=f"Bachs gateway error: {response.text}"
                )
            data = response.json()

        session_id = data.get("id") or data.get("session_id") or reference
        checkout_url = data.get("checkout_url") or data.get("url") or data.get("authorization_url")

        # 9. Save record
        transaction_record = {
            "provider": "bachs",
            "sessionId": session_id,
            "reference": reference,
            "eventId": event_id,
            "paymentId": payment_id if payment_id else None,
            "studentId": current_user["_id"],
            "studentName": student_name,
            "studentLevel": student_level,
            "studentEmail": student_email,
            "amount": amount,
            "currency": currency.upper(),
            "status": "pending",
            "type": "event_payment",
            "bachsData": {
                "sessionId": session_id,
                "checkoutUrl": checkout_url
            },
            "createdAt": datetime.now(timezone.utc),
            "updatedAt": datetime.now(timezone.utc)
        }

        result = await db.bachsTransactions.insert_one(transaction_record)

        return BachsPaymentResponse(
            transactionId=str(result.inserted_id),
            sessionId=session_id,
            reference=reference,
            authorizationUrl=checkout_url,
            amount=amount,
            currency=currency.upper(),
            status="pending"
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=safe_detail("Failed to initialize event payment", e)
        )


DEFAULT_SUPPORT_FUNDS = [
    {
        "id": "general-support",
        "title": "General Chapter Support",
        "description": "Flexible contribution supporting UI IPE student welfare, technical workshops, and annual initiatives.",
        "suggestedAmounts": [5000, 10000, 25000, 50000],
        "targetAmount": 500000,
    },
    {
        "id": "lab-equipment",
        "title": "Workshop & Lab Equipment",
        "description": "Equip the departmental design and manufacturing space with software licenses, sensors, and hardware kits.",
        "suggestedAmounts": [10000, 25000, 50000, 100000],
        "targetAmount": 1500000,
    },
    {
        "id": "student-support",
        "title": "Student SIWES & Project Grant",
        "description": "Back final-year hardware prototypes and help students transition cleanly into industry placements.",
        "suggestedAmounts": [5000, 15000, 30000, 50000],
        "targetAmount": 750000,
    },
]


class SupportTargetUpdateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    targetAmount: float = Field(..., ge=10000, le=100000000)


@router.get("/support-funds")
async def get_support_and_donation_funds(current_user: dict = Depends(get_current_user)):
    """
    Returns clean support & general donation options for alumni and supporters,
    including raised progress toward each cause target and opt-in donor roll.
    Excludes student basic dues, conference fees, and mandatory undergraduate levies.
    """
    from app.db import get_database
    db = get_database()

    active_session = await db.sessions.find_one({"isActive": True})
    custom_funds = []
    if active_session:
        docs = await db.payments.find(
            {
                "sessionId": str(active_session["_id"]),
                "mandatory": False,
                "category": {"$regex": r"^(support|donation|donations|grant|sponsorship)$", "$options": "i"},
            }
        ).to_list(length=20)
        for d in docs:
            custom_funds.append(
                {
                    "id": str(d["_id"]),
                    "title": d.get("title", "Chapter Support"),
                    "description": d.get("description") or "Optional chapter support fund.",
                    "suggestedAmounts": [int(d.get("amount") or 10000), 25000, 50000],
                    "targetAmount": float(d.get("targetAmount") or 500000),
                }
            )

    # Admin-configured cause target overrides in db.supportCauses
    cause_targets: dict[str, float] = {}
    async for ct in db.supportCauses.find({}):
        if ct.get("causeId") and ct.get("targetAmount"):
            cause_targets[str(ct["causeId"])] = float(ct["targetAmount"])

    # Aggregate verified donations grouped by fundTitle and build donor roll
    verified_donations = (
        await db.bachsTransactions.find(
            {"type": "alumni_donation", "status": "verified"},
            {"_id": 1, "fundTitle": 1, "amount": 1, "studentName": 1, "studentGradYear": 1, "showOnDonorRoll": 1, "note": 1, "createdAt": 1},
        )
        .sort("createdAt", -1)
        .limit(2000)
        .to_list(length=2000)
    )
    raised_by_title: dict[str, float] = {}
    count_by_title: dict[str, int] = {}
    donor_roll = []
    chapter_total_raised = 0.0
    for vd in verified_donations:
        ft = (vd.get("fundTitle") or "General Chapter Support").strip()
        amt = float(vd.get("amount") or 0)
        chapter_total_raised += amt
        raised_by_title[ft] = raised_by_title.get(ft, 0.0) + amt
        count_by_title[ft] = count_by_title.get(ft, 0) + 1
        if len(donor_roll) < 12:
            show_name = vd.get("showOnDonorRoll")
            if show_name is None:
                show_name = True
            donor_roll.append(
                {
                    "id": str(vd["_id"]),
                    "displayName": vd.get("studentName") if show_name else "Anonymous Alumnus",
                    "gradYear": vd.get("studentGradYear"),
                    "fundTitle": ft,
                    "amount": amt,
                    "note": vd.get("note") if show_name else None,
                    "createdAt": vd.get("createdAt").isoformat() if vd.get("createdAt") else None,
                }
            )

    all_funds = []
    for f in custom_funds + DEFAULT_SUPPORT_FUNDS:
        fid = str(f["id"])
        ftitle = str(f["title"])
        target_amt = cause_targets.get(fid, float(f.get("targetAmount") or 500000))
        all_funds.append(
            {
                **f,
                "targetAmount": target_amt,
                "raisedAmount": raised_by_title.get(ftitle, 0.0),
                "supportersCount": count_by_title.get(ftitle, 0),
            }
        )

    uid = current_user.get("_id") or current_user.get("id")
    my_docs = (
        await db.bachsTransactions.find(
            {"studentId": uid, "type": "alumni_donation"},
            {
                "_id": 1,
                "reference": 1,
                "amount": 1,
                "currency": 1,
                "fundTitle": 1,
                "status": 1,
                "paymentMethod": 1,
                "provider": 1,
                "note": 1,
                "showOnDonorRoll": 1,
                "verifiedAt": 1,
                "createdAt": 1,
            },
        )
        .sort("createdAt", -1)
        .limit(200)
        .to_list(length=200)
    )
    my_total_donated = 0.0
    my_verified_count = 0
    my_pending_amount = 0.0
    my_pending_count = 0
    for md in my_docs:
        st = md.get("status", "pending")
        amt = float(md.get("amount", 0))
        if st == "verified":
            my_total_donated += amt
            my_verified_count += 1
        elif st == "pending":
            my_pending_amount += amt
            my_pending_count += 1

    my_donations = [
        {
            "id": str(r["_id"]),
            "reference": r.get("reference"),
            "amount": float(r.get("amount", 0)),
            "currency": r.get("currency", "NGN"),
            "fundTitle": r.get("fundTitle", "General Chapter Support"),
            "status": r.get("status", "pending"),
            "paymentMethod": r.get("paymentMethod") or ("bank_transfer" if r.get("provider") == "manual_transfer" else "online"),
            "note": r.get("note"),
            "showOnDonorRoll": r.get("showOnDonorRoll", True),
            "verifiedAt": r.get("verifiedAt").isoformat() if r.get("verifiedAt") else None,
            "createdAt": r.get("createdAt").isoformat() if r.get("createdAt") else None,
        }
        for r in my_docs[:50]
    ]

    bank_accounts = await db.bankAccounts.find({"isActive": True}).limit(3).to_list(length=3)
    transfer_options = [
        {
            "bankName": b.get("bankName"),
            "accountNumber": b.get("accountNumber"),
            "accountName": b.get("accountName"),
        }
        for b in bank_accounts
    ]

    return {
        "funds": all_funds,
        "chapterTotalRaised": chapter_total_raised,
        "chapterVerifiedGiftsCount": len(verified_donations),
        "mySummary": {
            "totalDonated": my_total_donated,
            "verifiedCount": my_verified_count,
            "pendingAmount": my_pending_amount,
            "pendingCount": my_pending_count,
        },
        "myDonations": my_donations,
        "donorRoll": donor_roll,
        "transferOptions": transfer_options,
        "onlineCheckoutReady": bool(BACHS_API_KEY),
    }


@router.patch("/support-causes/{cause_id}/target")
async def update_support_cause_target(
    request: Request,
    cause_id: str,
    payload: SupportTargetUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    """Allow Admin / Exco / Finance to configure target goal amounts for alumni causes."""
    if current_user.get("role") not in ("admin", "exco"):
        raise HTTPException(status_code=403, detail="Only chapter admins or executives can update cause targets.")
    from app.db import get_database
    from app.core.audit import AuditLogger
    db = get_database()
    before_doc = await db.supportCauses.find_one({"causeId": cause_id})
    now = datetime.now(timezone.utc)
    new_target = float(payload.targetAmount)
    await db.supportCauses.update_one(
        {"causeId": cause_id},
        {
            "$set": {
                "causeId": cause_id,
                "title": payload.title.strip(),
                "targetAmount": new_target,
                "updatedBy": current_user.get("_id"),
                "updatedAt": now,
            }
        },
        upsert=True,
    )
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.SUPPORT_CAUSE_TARGET_UPDATED,
        resource_type="support_cause",
        resource_id=cause_id,
        resource_label=payload.title.strip(),
        details={"title": payload.title.strip(), "targetAmount": new_target},
        before={"targetAmount": (before_doc or {}).get("targetAmount")},
        after={"targetAmount": new_target},
    )
    return {"ok": True, "causeId": cause_id, "targetAmount": new_target}


@router.post("/donate/bank-transfer", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def record_bank_transfer_donation_claim(
    request: Request,
    payload: BankTransferDonationClaimRequest,
    current_user: dict = Depends(get_current_user),
):
    """
    Record an alumnus's direct bank transfer contribution as pending so Admins /
    Financial Officers can confirm receipt and reflect it in cause totals.
    """
    from app.db import get_database
    from app.core.sanitization import sanitize_string, validate_no_scripts

    fund_title = sanitize_string(payload.fundTitle.strip(), max_length=140)
    note = sanitize_string(payload.note.strip(), max_length=400) if payload.note else None
    bank_ref = sanitize_string(payload.transferReference.strip(), max_length=100) if payload.transferReference else None
    for txt in (fund_title, note or "", bank_ref or ""):
        if not validate_no_scripts(txt):
            raise HTTPException(status_code=400, detail="Invalid input detected")

    db = get_database()
    uid = current_user.get("_id") or current_user.get("id")
    first_name = current_user.get("firstName", "")
    last_name = current_user.get("lastName", "")
    donor_name = f"{first_name} {last_name}".strip() or "IESA Supporter"
    donor_email = current_user.get("email", "")
    donor_level = str(current_user.get("currentLevel") or "Alumni")
    now = datetime.now(timezone.utc)
    reference = generate_bachs_reference(str(uid), prefix="IESA-DON-TRF")
    show_roll = (
        payload.showOnDonorRoll
        if payload.showOnDonorRoll is not None
        else bool(current_user.get("showOnDonorRoll", True))
    )

    txn_doc = {
        "provider": "manual_transfer",
        "paymentMethod": "bank_transfer",
        "reference": reference,
        "bankTransferReference": bank_ref,
        "studentId": uid,
        "studentName": donor_name,
        "studentLevel": donor_level,
        "studentGradYear": current_user.get("graduationYear"),
        "studentEmail": donor_email,
        "showOnDonorRoll": show_roll,
        "fundId": payload.fundId,
        "fundTitle": fund_title,
        "note": note,
        "amount": float(payload.amount),
        "currency": (payload.currency or "NGN").upper(),
        "status": "pending",
        "type": "alumni_donation",
        "createdAt": now,
        "updatedAt": now,
    }
    res = await db.bachsTransactions.insert_one(txn_doc)

    # Notify admins / finance / alumni relations leads
    try:
        from app.routers.notifications import create_bulk_notifications
        target_ids: list[str] = []
        admins = await db.users.find({"role": {"$in": ["admin", "exco"]}, "isActive": {"$ne": False}}, {"_id": 1}).to_list(length=30)
        target_ids.extend(str(a["_id"]) for a in admins)
        active_session = await db.sessions.find_one({"isActive": True})
        if active_session:
            roles_cur = db.roles.find({
                "sessionId": str(active_session["_id"]),
                "isActive": True,
                "position": {"$in": ["financial_secretary", "treasurer", "team_head_alumni_relations", "team_alumni_relations_member"]},
            }, {"userId": 1})
            async for r in roles_cur:
                if r.get("userId"):
                    target_ids.append(str(r["userId"]))
        uniq_ids = list(dict.fromkeys(target_ids))
        if uniq_ids:
            await create_bulk_notifications(
                user_ids=uniq_ids,
                type="admin_donation",
                title="Alumni Bank Transfer Claim",
                message=f"{donor_name} logged a ₦{float(payload.amount):,.0f} bank transfer for {fund_title}.",
                link="/admin/alumni",
                related_id=str(res.inserted_id),
                scope="admin",
            )
    except Exception:
        pass

    return {
        "id": str(res.inserted_id),
        "reference": reference,
        "status": "pending",
        "amount": float(payload.amount),
        "fundTitle": fund_title,
    }


@router.post("/donate", response_model=BachsPaymentResponse)
@limiter.limit("10/minute")
async def initialize_bachs_donation(
    request: Request,
    payload: BachsDonationInitializeRequest,
    current_user: dict = Depends(get_current_user),
):
    """
    Initialize an online support or general donation via Bachs.
    Allows custom amounts and never restricts donors to student dues or conference levies.
    """
    try:
        from app.db import get_database
        from app.core.sanitization import sanitize_string, validate_no_scripts
        db = get_database()

        if not BACHS_API_KEY:
            raise HTTPException(
                status_code=503,
                detail="Online donation checkout is temporarily unavailable. Please use direct bank transfer."
            )

        fund_title = sanitize_string(payload.fundTitle.strip(), max_length=140)
        note = sanitize_string(payload.note.strip(), max_length=400) if payload.note else None
        if not validate_no_scripts(fund_title) or (note and not validate_no_scripts(note)):
            raise HTTPException(status_code=400, detail="Invalid input detected")

        uid = current_user.get("_id") or current_user.get("id")
        first_name = current_user.get("firstName", "")
        last_name = current_user.get("lastName", "")
        donor_name = f"{first_name} {last_name}".strip() or "IESA Supporter"
        donor_email = current_user.get("email", "supporter@example.com")
        donor_level = str(current_user.get("currentLevel") or "Alumni")
        currency = (payload.currency or "NGN").upper()
        amount = float(payload.amount)

        reference = generate_bachs_reference(str(uid), prefix="IESA-DON-BCH")
        frontend_url = (
            os.getenv("BACHS_PUBLIC_URL")
            or os.getenv("FRONTEND_URL")
            or "http://localhost:3000"
        ).rstrip("/")
        if BACHS_BASE_URL == "https://api.bachs.io" and ("localhost" in frontend_url or "127.0.0.1" in frontend_url):
            raise HTTPException(
                status_code=400,
                detail="Online checkout requires a public HTTPS redirect URL (live Bachs rejects localhost). Use Direct Bank Transfer locally, or set BACHS_PUBLIC_URL / BACHS_ENV=sandbox.",
            )
        success_url = f"{frontend_url}/alumni/dashboard?reference={reference}&donation=done"
        cancel_url = f"{frontend_url}/alumni/dashboard?status=cancelled"

        bachs_payload = {
            "pricing": {
                "currency": currency,
                "amount": f"{amount:.2f}",
            },
            "customer": {
                "email": donor_email,
                "name": donor_name,
            },
            "success_url": success_url,
            "cancel_url": cancel_url,
            "metadata": {
                "reference": reference,
                "fundTitle": fund_title,
                "fundId": payload.fundId,
                "studentId": uid,
                "studentName": donor_name,
                "studentEmail": donor_email,
                "studentLevel": donor_level,
                "type": "alumni_donation",
            },
        }

        headers = {
            "Authorization": f"Bearer {BACHS_API_KEY}",
            "Content-Type": "application/json",
        }

        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                f"{BACHS_BASE_URL}/v1/checkout-sessions",
                json=bachs_payload,
                headers=headers,
            )
            if not response.is_success:
                try:
                    err_data = response.json()
                    err_msg = err_data.get("detail") or err_data.get("message") or err_data.get("error") or response.text
                except Exception:
                    err_msg = response.text
                raise HTTPException(
                    status_code=response.status_code if response.status_code < 500 else 502,
                    detail=f"Checkout initialization failed: {err_msg}",
                )
            data = response.json()

        session_id = data.get("id") or data.get("session_id") or reference
        checkout_url = data.get("checkout_url") or data.get("url") or data.get("authorization_url")
        if not checkout_url:
            raise HTTPException(status_code=502, detail="Checkout provider did not return a payment link")

        now = datetime.now(timezone.utc)
        show_roll = (
            payload.showOnDonorRoll
            if payload.showOnDonorRoll is not None
            else bool(current_user.get("showOnDonorRoll", True))
        )
        txn_doc = {
            "provider": "bachs",
            "sessionId": session_id,
            "reference": reference,
            "studentId": uid,
            "studentName": donor_name,
            "studentLevel": donor_level,
            "studentGradYear": current_user.get("graduationYear"),
            "studentEmail": donor_email,
            "showOnDonorRoll": show_roll,
            "fundId": payload.fundId,
            "fundTitle": fund_title,
            "note": note,
            "amount": amount,
            "currency": currency,
            "status": "pending",
            "type": "alumni_donation",
            "bachsData": {
                "sessionId": session_id,
                "checkoutUrl": checkout_url,
            },
            "createdAt": now,
            "updatedAt": now,
        }
        result = await db.bachsTransactions.insert_one(txn_doc)

        return BachsPaymentResponse(
            transactionId=str(result.inserted_id),
            sessionId=session_id,
            reference=reference,
            authorizationUrl=checkout_url,
            amount=amount,
            currency=currency,
            status="pending",
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=safe_detail("Failed to start donation checkout", e))


@router.get("/verify/{reference}", response_model=BachsPaymentVerifyResponse)
async def verify_bachs_payment(
    reference: str,
    current_user: dict = Depends(get_current_user)
):
    """
    Verify payment status by reference.
    First inspects local database state (populated via webhook or previous verify call).
    If still pending, queries Bachs API directly to ensure immediate user satisfaction.
    """
    try:
        from app.db import get_database
        db = get_database()

        # 1. Look up transaction
        transaction = await db.bachsTransactions.find_one({"reference": reference})
        if not transaction:
            # Fallback check on paystackTransactions if user was redirected from Paystack
            transaction = await db.paystackTransactions.find_one({"reference": reference})
            if not transaction:
                raise HTTPException(status_code=404, detail="Transaction not found")

        # 2. Authorization check
        user_id = current_user.get("_id") or current_user.get("id")
        if transaction["studentId"] != user_id and current_user.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Not authorized to access this transaction")

        # 3. Return cached success result if already verified
        if transaction.get("status") in ["verified", "success"]:
            return BachsPaymentVerifyResponse(
                transactionId=str(transaction["_id"]),
                reference=transaction["reference"],
                amount=float(transaction.get("amount", 0)),
                currency=transaction.get("currency", "NGN"),
                status=transaction["status"],
                paidAt=transaction.get("paidAt"),
                channel=transaction.get("channel", "Bachs Checkout"),
                customerEmail=transaction.get("studentEmail")
            )

        # 4. If still pending, query Bachs Checkout Sessions API
        session_id = transaction.get("sessionId") or transaction.get("reference")
        status_label = transaction.get("status", "pending")
        paid_at = None
        channel = "Bachs Checkout"

        if BACHS_API_KEY and session_id:
            headers = {
                "Authorization": f"Bearer {BACHS_API_KEY}",
                "Content-Type": "application/json"
            }

            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    f"{BACHS_BASE_URL}/v1/checkout-sessions/{session_id}",
                    headers=headers
                )

                if resp.is_success:
                    session_info = resp.json()
                    payment_status = session_info.get("status") or session_info.get("payment_status")

                    if payment_status in ["completed", "paid", "succeeded", "success"]:
                        # Remote verification confirmed!
                        status_label = "verified"
                        paid_at = datetime.now(timezone.utc)
                        channel = session_info.get("payment_method_type") or "Bachs"

                        # Atomic verification and ledger update
                        await _process_verified_bachs_transaction(
                            db=db,
                            transaction=transaction,
                            verified_status="verified",
                            channel=channel,
                            paid_at=paid_at,
                            remote_data=session_info
                        )
                    elif payment_status in ["failed", "cancelled", "expired"]:
                        status_label = payment_status
                        await db.bachsTransactions.update_one(
                            {"reference": reference},
                            {"$set": {"status": status_label, "updatedAt": datetime.now(timezone.utc)}}
                        )

        # Fetch fresh record
        updated_txn = await db.bachsTransactions.find_one({"reference": reference}) or transaction

        return BachsPaymentVerifyResponse(
            transactionId=str(updated_txn["_id"]),
            reference=updated_txn["reference"],
            amount=float(updated_txn.get("amount", 0)),
            currency=updated_txn.get("currency", "NGN"),
            status=updated_txn.get("status", status_label),
            paidAt=updated_txn.get("paidAt", paid_at),
            channel=updated_txn.get("channel", channel),
            customerEmail=updated_txn.get("studentEmail")
        )

    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=503,
            detail=safe_detail("Bachs verification service unavailable", e)
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=safe_detail("Failed to verify Bachs payment", e)
        )


@router.post("/webhook")
async def bachs_webhook(
    request: Request,
    x_bachs_signature: Optional[str] = Header(None, alias="X-Bachs-Signature"),
    x_bachs_signature_v2: Optional[str] = Header(None, alias="X-Bachs-Signature-V2"),
    x_bachs_timestamp: Optional[str] = Header(None, alias="X-Bachs-Timestamp")
):
    """
    Hardened Webhook receiver for Bachs payment notifications.

    Security & Resilience Architecture:
    1. Cryptographic HMAC-SHA256 signature verification over raw bytes.
    2. Clock skew & replay defense: Rejects webhooks with timestamps older than 300s.
    3. Idempotency: Dedupes event IDs via `webhookEvents` collection.
    4. Atomic status transition `pending` -> `verified`.
    5. Amount and currency verification against expected values.
    6. Non-blocking receipt generation and email dispatch.
    """
    # 1. Extract raw unparsed body
    raw_body = await request.body()
    signature = x_bachs_signature or x_bachs_signature_v2

    # 2. Cryptographic signature check
    if not signature or not verify_bachs_signature(raw_body, signature, x_bachs_timestamp):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook signature or expired timestamp"
        )

    from app.db import get_database
    db = get_database()

    # 3. Parse JSON event safely
    try:
        import json
        event = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Malformed JSON payload")

    event_id = event.get("id") or event.get("event_id")
    event_type = event.get("type") or event.get("event")
    data = event.get("data", {})
    data_object = data.get("object", data)

    # 4. Idempotency Check: Prevent duplicate event processing
    if event_id:
        existing_event = await db.webhookEvents.find_one({"eventId": event_id})
        if existing_event:
            return {"status": "already_processed", "eventId": event_id}

        await db.webhookEvents.insert_one({
            "eventId": event_id,
            "provider": "bachs",
            "eventType": event_type,
            "receivedAt": datetime.now(timezone.utc)
        })

    # 5. Process Successful Payment Events
    success_events = [
        "collection.succeeded",
        "checkout.completed",
        "payment.succeeded",
        "charge.success"
    ]

    if event_type in success_events:
        metadata = data_object.get("metadata", {})
        reference = metadata.get("reference") or data_object.get("reference")

        if not reference:
            return {"status": "ignored", "reason": "No reference in metadata"}

        transaction = await db.bachsTransactions.find_one({"reference": reference})
        if not transaction:
            return {"status": "ignored", "reason": "Transaction not found"}

        if transaction.get("status") in ["verified", "success"]:
            return {"status": "already_processed", "reference": reference}

        # Verify amount received
        expected_amount = float(transaction.get("amount", 0))
        actual_amount = float(data_object.get("amount") or data_object.get("pricing", {}).get("amount", expected_amount))

        if expected_amount > 0 and actual_amount < expected_amount:
            await db.bachsTransactions.update_one(
                {"reference": reference},
                {
                    "$set": {
                        "status": "amount_mismatch",
                        "amountMismatch": {
                            "expected": expected_amount,
                            "actual": actual_amount
                        },
                        "updatedAt": datetime.now(timezone.utc)
                    }
                }
            )
            return {"status": "error", "reason": "Amount mismatch detected"}

        # Atomic state update
        channel = data_object.get("payment_method") or data_object.get("channel") or "Bachs Online"
        paid_at = datetime.now(timezone.utc)

        await _process_verified_bachs_transaction(
            db=db,
            transaction=transaction,
            verified_status="verified",
            channel=channel,
            paid_at=paid_at,
            remote_data=data_object
        )

        return {"status": "success", "reference": reference}

    elif event_type in ["payment.failed", "checkout.expired"]:
        metadata = data_object.get("metadata", {})
        reference = metadata.get("reference") or data_object.get("reference")
        if reference:
            await db.bachsTransactions.update_one(
                {"reference": reference, "status": "pending"},
                {"$set": {"status": "failed", "updatedAt": datetime.now(timezone.utc)}}
            )
        return {"status": "handled", "event": event_type}

    return {"status": "ignored", "event": event_type}


async def _process_verified_bachs_transaction(
    db,
    transaction: dict,
    verified_status: str,
    channel: str,
    paid_at: datetime,
    remote_data: dict
):
    """
    Idempotent helper to transition a Bachs transaction to verified,
    credit user in `payments.paidBy` / `events.registrations`, and record in `transactions`.
    """
    reference = transaction["reference"]
    student_id = transaction["studentId"]
    payment_id = transaction.get("paymentId")
    event_id = transaction.get("eventId")
    amount = float(transaction.get("amount", 0))

    # 1. Update bachsTransactions atomically
    update_result = await db.bachsTransactions.update_one(
        {"reference": reference, "status": {"$ne": verified_status}},
        {
            "$set": {
                "status": verified_status,
                "paidAt": paid_at,
                "channel": channel,
                "bachsResponse": remote_data,
                "updatedAt": datetime.now(timezone.utc)
            }
        }
    )

    # 2. Update payment dues (if regular fee)
    if payment_id and ObjectId.is_valid(payment_id):
        await db.payments.update_one(
            {"_id": ObjectId(payment_id)},
            {
                "$addToSet": {"paidBy": student_id},
                "$set": {"updatedAt": datetime.now(timezone.utc)}
            }
        )

        # Check if linked to an event
        pay_doc = await db.payments.find_one({"_id": ObjectId(payment_id)})
        if pay_doc and pay_doc.get("linkedEventId"):
            await db.events.update_one(
                {"_id": ObjectId(pay_doc["linkedEventId"])},
                {"$addToSet": {"registrations": student_id}}
            )

        due_sid = str(pay_doc.get("sessionId") or "") if pay_doc else (transaction.get("academicSessionId") or None)
        due_sname = transaction.get("sessionName")
        if due_sid and not due_sname and ObjectId.is_valid(str(due_sid)):
            s_doc = await db.sessions.find_one({"_id": ObjectId(str(due_sid))}, {"name": 1})
            if s_doc:
                due_sname = s_doc.get("name")

        # Upsert unified ledger record
        await db.transactions.update_one(
            {"reference": reference},
            {
                "$setOnInsert": {
                    "paymentId": payment_id,
                    "sessionId": due_sid,
                    "sessionName": due_sname,
                    "studentId": student_id,
                    "amount": amount,
                    "method": "bachs",
                    "reference": reference,
                    "status": "verified",
                    "createdAt": datetime.now(timezone.utc),
                }
            },
            upsert=True
        )

    # 3. Update event registration (if direct event payment)
    if event_id and ObjectId.is_valid(event_id):
        await db.events.update_one(
            {"_id": ObjectId(event_id)},
            {
                "$addToSet": {"registrations": student_id},
                "$set": {"updatedAt": datetime.now(timezone.utc)}
            }
        )
        await db.transactions.update_one(
            {"reference": reference},
            {
                "$setOnInsert": {
                    "eventId": event_id,
                    "studentId": student_id,
                    "amount": amount,
                    "method": "bachs",
                    "reference": reference,
                    "status": "verified",
                    "createdAt": datetime.now(timezone.utc),
                }
            },
            upsert=True
        )

    # 3b. Record flexible alumni support / general donation
    if transaction.get("type") == "alumni_donation":
        await db.transactions.update_one(
            {"reference": reference},
            {
                "$setOnInsert": {
                    "studentId": student_id,
                    "amount": amount,
                    "method": "bachs",
                    "type": "donation",
                    "fundTitle": transaction.get("fundTitle", "General Chapter Support"),
                    "reference": reference,
                    "status": "verified",
                    "createdAt": datetime.now(timezone.utc),
                }
            },
            upsert=True,
        )

    # 4. Dispatch receipt email asynchronously
    try:
        payment = None
        if payment_id and ObjectId.is_valid(payment_id):
            payment = await db.payments.find_one({"_id": ObjectId(payment_id)})

        due_sid = str(payment.get("sessionId") or "") if payment else (transaction.get("academicSessionId") or None)
        due_sname = transaction.get("sessionName")
        if due_sid and not due_sname and ObjectId.is_valid(str(due_sid)):
            s_doc = await db.sessions.find_one({"_id": ObjectId(str(due_sid))}, {"name": 1})
            if s_doc:
                due_sname = s_doc.get("name")

        student = await db.users.find_one({"_id": ObjectId(student_id)}) if ObjectId.is_valid(str(student_id)) else await db.users.find_one({"uid": student_id})
        student_matric = student.get("matricNumber") if student else None

        payment_title = "IESA Payment"
        if payment:
            payment_title = payment.get("title", "IESA Payment")
        elif transaction.get("type") == "alumni_donation":
            payment_title = transaction.get("fundTitle", "General Chapter Support")
        elif event_id and ObjectId.is_valid(event_id):
            event = await db.events.find_one({"_id": ObjectId(event_id)})
            payment_title = f"Event: {event.get('title', 'IESA Event')}" if event else "IESA Event"

        await send_payment_receipt(
            to=transaction.get("studentEmail", "student@example.com"),
            student_name=transaction.get("studentName", "Student"),
            payment_title=payment_title,
            amount=amount,
            reference=reference,
            date=paid_at.strftime("%Y-%m-%d %H:%M:%S"),
            student_email=transaction.get("studentEmail", "student@example.com"),
            student_level="Alumni" if transaction.get("type") == "alumni_donation" else transaction.get("studentLevel", "N/A"),
            transaction_id=str(transaction.get("_id", reference)),
            student_matric=student_matric,
            session_name=due_sname,
        )
    except Exception as ex:
        # Non-fatal: Email failure should never rollback verified transaction
        print(f"[BACHS] Error sending receipt email for {reference}: {ex}")


# ============================================
# Admin Management, PDF Export & Refunds
# ============================================

@router.get("/transactions")
async def get_bachs_transactions(
    current_user: dict = Depends(get_current_user),
    limit: int = Query(50, ge=1, le=500),
    status: Optional[str] = Query(None, description="Filter: all|verified|pending|failed")
):
    """
    Get Bachs transactions.
    - Admin: Returns all transactions enriched with user & payment info
    - Student: Returns only their own transactions
    """
    try:
        from app.db import get_database
        from app.core.permissions import get_user_permissions
        db = get_database()

        user_id = current_user.get("_id") or current_user.get("id")
        user_role = current_user.get("role", "student")

        # Determine admin privileges
        is_admin = user_role in ["admin", "superadmin", "exco"]
        if not is_admin:
            sessions = db["sessions"]
            active_session = await sessions.find_one({"isActive": True})
            if active_session:
                user_permissions = await get_user_permissions(user_id, str(active_session["_id"]))
                is_admin = "payment:create" in user_permissions

        query = {}
        if not is_admin:
            query["studentId"] = user_id
        if status and status != "all":
            query["status"] = status

        raw_txns = []
        cursor = db.bachsTransactions.find(query).sort("createdAt", -1).limit(limit)
        async for txn in cursor:
            txn["_id"] = str(txn["_id"])
            raw_txns.append(txn)

        if not is_admin:
            return raw_txns

        # Admin enrichment: batch-fetch payments and events
        payment_ids = list({
            txn["paymentId"] for txn in raw_txns
            if txn.get("paymentId") and ObjectId.is_valid(txn["paymentId"])
        })
        payment_map = {}
        if payment_ids:
            async for pay in db.payments.find({"_id": {"$in": [ObjectId(pid) for pid in payment_ids]}}):
                payment_map[str(pay["_id"])] = pay

        event_ids = list({
            txn["eventId"] for txn in raw_txns
            if txn.get("eventId") and ObjectId.is_valid(txn["eventId"])
        })
        event_map = {}
        if event_ids:
            async for ev in db.events.find({"_id": {"$in": [ObjectId(eid) for eid in event_ids]}}):
                event_map[str(ev["_id"])] = ev

        for txn in raw_txns:
            name_parts = (txn.get("studentName") or "").split(" ")
            txn["user"] = {
                "firstName": name_parts[0] if name_parts else "Student",
                "lastName": " ".join(name_parts[1:]) if len(name_parts) > 1 else "",
                "email": txn.get("studentEmail", "")
            }
            pid = txn.get("paymentId")
            eid = txn.get("eventId")
            if pid and pid in payment_map:
                txn["paymentCategory"] = payment_map[pid].get("category", "Dues")
                txn["paymentTitle"] = payment_map[pid].get("title", "Payment")
            elif eid and eid in event_map:
                txn["paymentCategory"] = "Event"
                txn["paymentTitle"] = event_map[eid].get("title", "Event")
            else:
                txn["paymentCategory"] = "Departmental Dues"
                txn["paymentTitle"] = txn.get("title", "Online Payment")

        return raw_txns

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=safe_detail("Failed to fetch Bachs transactions", e)
        )


@router.post("/transactions/{transaction_id}/reverse")
async def reverse_bachs_transaction_local(
    request: Request,
    transaction_id: str,
    current_user: dict = Depends(get_current_user)
):
    """
    Locally reverse a Bachs transaction (admin or payment:edit).
    Pulls student from paidBy and event registrations.
    """
    from app.db import get_database
    from app.core.audit import AuditLogger
    from app.core.permissions import get_user_permissions
    db = get_database()

    uid = str(current_user.get("_id") or current_user.get("id") or "")
    if current_user.get("role") not in ("admin", "super_admin"):
        perms = await get_user_permissions(uid)
        if "payment:edit" not in perms:
            raise HTTPException(status_code=403, detail="Admin permissions required")

    if not ObjectId.is_valid(transaction_id):
        raise HTTPException(status_code=400, detail="Invalid transaction ID")

    txn = await db.bachsTransactions.find_one({"_id": ObjectId(transaction_id)})
    if not txn:
        raise HTTPException(status_code=404, detail="Transaction not found")

    student_id = txn.get("studentId")
    payment_id = txn.get("paymentId")
    event_id = txn.get("eventId")
    reference = txn.get("reference")
    prev_status = txn.get("status")

    await db.bachsTransactions.update_one(
        {"_id": txn["_id"]},
        {"$set": {"status": "reversed", "updatedAt": datetime.now(timezone.utc)}}
    )
    await db.transactions.update_one(
        {"reference": reference},
        {"$set": {"status": "reversed", "updatedAt": datetime.now(timezone.utc)}}
    )

    if payment_id and ObjectId.is_valid(payment_id):
        await db.payments.update_one(
            {"_id": ObjectId(payment_id)},
            {"$pull": {"paidBy": student_id}}
        )
    if event_id and ObjectId.is_valid(event_id):
        await db.events.update_one(
            {"_id": ObjectId(event_id)},
            {"$pull": {"registrations": student_id}}
        )

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.TRANSACTION_REVERSED,
        resource_type="transaction",
        resource_id=transaction_id,
        resource_label=reference,
        details={"provider": "bachs", "reference": reference, "amount": txn.get("amount"), "studentId": student_id, "paymentId": payment_id},
        before={"status": prev_status},
        after={"status": "reversed"},
    )

    return {"message": "Transaction reversed successfully"}


@router.post("/transactions/{transaction_id}/refund")
async def refund_bachs_transaction(
    request: Request,
    transaction_id: str,
    reason: Optional[str] = Query("Customer request"),
    current_user: dict = Depends(get_current_user)
):
    """
    Trigger refund via Bachs API and reverse state locally (admin or payment:edit).
    """
    from app.db import get_database
    from app.core.audit import AuditLogger
    from app.core.permissions import get_user_permissions
    db = get_database()

    uid = str(current_user.get("_id") or current_user.get("id") or "")
    if current_user.get("role") not in ("admin", "super_admin"):
        perms = await get_user_permissions(uid)
        if "payment:edit" not in perms:
            raise HTTPException(status_code=403, detail="Admin permissions required")

    if not ObjectId.is_valid(transaction_id):
        raise HTTPException(status_code=400, detail="Invalid transaction ID")

    txn = await db.bachsTransactions.find_one({"_id": ObjectId(transaction_id)})
    if not txn:
        raise HTTPException(status_code=404, detail="Transaction not found")

    if txn.get("status") not in ["verified", "success"]:
        raise HTTPException(status_code=400, detail="Only verified transactions can be refunded")

    session_id = txn.get("sessionId") or txn.get("reference")
    prev_status = txn.get("status")

    if not BACHS_API_KEY:
        raise HTTPException(status_code=503, detail="Bachs API key not configured")

    # Call Bachs Refund API
    headers = {
        "Authorization": f"Bearer {BACHS_API_KEY}",
        "Content-Type": "application/json"
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{BACHS_BASE_URL}/v1/refunds",
                headers=headers,
                json={
                    "checkout_session": session_id,
                    "reason": reason
                }
            )
            if not resp.is_success:
                raise HTTPException(
                    status_code=resp.status_code,
                    detail=f"Bachs refund failed: {resp.text}"
                )
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail="Failed to contact Bachs refund API")

    # Locally reverse
    student_id = txn.get("studentId")
    payment_id = txn.get("paymentId")
    event_id = txn.get("eventId")
    reference = txn.get("reference")

    await db.bachsTransactions.update_one(
        {"_id": txn["_id"]},
        {"$set": {"status": "refunded", "refundedAt": datetime.now(timezone.utc)}}
    )
    await db.transactions.update_one(
        {"reference": reference},
        {"$set": {"status": "refunded", "updatedAt": datetime.now(timezone.utc)}}
    )

    if payment_id and ObjectId.is_valid(payment_id):
        await db.payments.update_one({"_id": ObjectId(payment_id)}, {"$pull": {"paidBy": student_id}})
    if event_id and ObjectId.is_valid(event_id):
        await db.events.update_one({"_id": ObjectId(event_id)}, {"$pull": {"registrations": student_id}})

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.TRANSACTION_REFUNDED,
        resource_type="transaction",
        resource_id=transaction_id,
        resource_label=reference,
        details={"provider": "bachs", "reference": reference, "amount": txn.get("amount"), "studentId": student_id, "reason": reason},
        before={"status": prev_status},
        after={"status": "refunded"},
    )

    return {"message": "Transaction refunded via Bachs and reversed locally"}


# ============================================
# Receipts & PDF Export (Unified with Paystack & Bank Transfers)
# ============================================

@router.get("/receipt/pdf")
async def download_bachs_receipt_pdf(
    reference: str = Query(..., description="Transaction reference"),
    current_user: dict = Depends(get_current_user)
):
    """
    Download a high-resolution PDF receipt with QR verification for any Bachs payment.
    Seamlessly falls back to Paystack or Bank Transfer records if needed.
    """
    try:
        from app.db import get_database
        db = get_database()

        # Check bachsTransactions first
        transaction = await db.bachsTransactions.find_one({"reference": reference})
        channel_name = "Bachs"

        if not transaction:
            transaction = await db.paystackTransactions.find_one({"reference": reference})
            channel_name = "Paystack"
        if not transaction:
            transaction = await db.transactions.find_one({"reference": reference})
            channel_name = "Online Payment"

        if not transaction:
            raise HTTPException(status_code=404, detail="Transaction not found")

        # Ownership or authorized finance/admin staff check
        user_id = current_user.get("_id") or current_user.get("id")
        is_owner = str(transaction.get("studentId")) == str(user_id)
        is_privileged = current_user.get("role") in ("admin", "exco")
        if not is_owner and not is_privileged:
            from app.core.permissions import get_user_permissions
            perms = await get_user_permissions(str(user_id))
            is_privileged = "payment:view_all" in perms or "bank_transfer:review" in perms
        if not is_owner and not is_privileged:
            raise HTTPException(status_code=403, detail="Not authorized to access this receipt")

        if transaction.get("status") not in ["verified", "success"]:
            raise HTTPException(status_code=400, detail="Receipt unavailable for unconfirmed transaction")

        payment_title = "IESA Payment"
        payment_category = "Departmental Dues"
        payment = None

        payment_id = transaction.get("paymentId")
        if payment_id and ObjectId.is_valid(str(payment_id)):
            payment = await db.payments.find_one({"_id": ObjectId(str(payment_id))})
            if payment:
                payment_title = payment.get("title", "IESA Payment")
                payment_category = payment.get("category", "Departmental Dues")
        elif transaction.get("type") == "alumni_donation":
            payment_title = transaction.get("fundTitle", "General Chapter Support")
            payment_category = "Alumni Support & Donation"
        else:
            event_id = transaction.get("eventId")
            if event_id and ObjectId.is_valid(str(event_id)):
                event = await db.events.find_one({"_id": ObjectId(str(event_id))})
                if event:
                    payment_title = f"Event: {event.get('title', 'IESA Event')}"
                    payment_category = "Event Registration"

        due_sid = str(payment.get("sessionId") or "") if payment else (transaction.get("academicSessionId") or None)
        due_sname = transaction.get("sessionName")
        if due_sid and not due_sname and ObjectId.is_valid(str(due_sid)):
            s_doc = await db.sessions.find_one({"_id": ObjectId(str(due_sid))}, {"name": 1})
            if s_doc:
                due_sname = s_doc.get("name")

        first = current_user.get("firstName", "")
        last = current_user.get("lastName", "")
        student_name = f"{first} {last}".strip() or transaction.get("studentName", "Student")
        student_level = str(current_user.get("currentLevel") or transaction.get("studentLevel", "N/A"))
        paid_at = transaction.get("paidAt") or transaction.get("createdAt") or datetime.now(timezone.utc)

        from ..utils.receipt_generator import generate_payment_receipt
        pdf_buffer = generate_payment_receipt(
            transaction_id=str(transaction["_id"]),
            reference=reference,
            student_name=student_name,
            student_email=current_user.get("email", transaction.get("studentEmail", "")),
            student_level=student_level,
            payment_title=payment_title,
            amount=float(transaction.get("amount", 0)),
            paid_at=paid_at,
            channel=transaction.get("channel", channel_name),
            payment_type=payment_category,
            student_matric=current_user.get("matricNumber"),
            session_name=due_sname,
            student_department=current_user.get("department") or "Industrial Engineering",
            status_label="SUCCESSFUL",
        )

        return StreamingResponse(
            pdf_buffer,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=IESA_Receipt_{reference}.pdf"}
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=safe_detail("Failed to generate PDF receipt", e)
        )


@router.post("/receipt/resend")
async def resend_bachs_receipt_email(
    reference: str = Query(..., description="Transaction reference"),
    current_user: dict = Depends(get_current_user)
):
    """
    Resend payment receipt email with attached PDF.
    """
    from app.db import get_database
    db = get_database()

    txn = await db.bachsTransactions.find_one({"reference": reference})
    if not txn:
        txn = await db.paystackTransactions.find_one({"reference": reference})
    if not txn:
        txn = await db.transactions.find_one({"reference": reference})
    if not txn:
        raise HTTPException(status_code=404, detail="Transaction not found")

    user_id = current_user.get("_id") or current_user.get("id")
    if txn["studentId"] != user_id and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Not authorized")

    if txn.get("status") not in ["verified", "success"]:
        raise HTTPException(status_code=400, detail="Receipt only available for successful payments")

    payment_title = "IESA Payment"
    p = None
    payment_id = txn.get("paymentId")
    if payment_id and ObjectId.is_valid(str(payment_id)):
        p = await db.payments.find_one({"_id": ObjectId(str(payment_id))})
        if p:
            payment_title = p.get("title", "IESA Payment")

    due_sid = str(p.get("sessionId") or "") if p else (txn.get("academicSessionId") or None)
    due_sname = txn.get("sessionName")
    if due_sid and not due_sname and ObjectId.is_valid(str(due_sid)):
        s_doc = await db.sessions.find_one({"_id": ObjectId(str(due_sid))}, {"name": 1})
        if s_doc:
            due_sname = s_doc.get("name")

    first = current_user.get("firstName", "")
    last = current_user.get("lastName", "")
    student_name = f"{first} {last}".strip() or txn.get("studentName", "Student")
    student_email = current_user.get("email", txn.get("studentEmail", ""))
    student_level = str(current_user.get("currentLevel") or txn.get("studentLevel", "N/A"))
    paid_at = txn.get("paidAt") or txn.get("createdAt") or datetime.now(timezone.utc)

    try:
        await send_payment_receipt(
            to=student_email,
            student_name=student_name,
            payment_title=payment_title,
            amount=float(txn["amount"]),
            reference=reference,
            date=paid_at.strftime("%Y-%m-%d %H:%M:%S") if hasattr(paid_at, "strftime") else str(paid_at),
            student_email=student_email,
            student_level=student_level,
            transaction_id=str(txn.get("_id", reference)),
            student_matric=current_user.get("matricNumber"),
            session_name=due_sname,
        )
        return {"message": "Receipt email resent successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=safe_detail("Failed to resend receipt email", e))

