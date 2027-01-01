"""
Auth Router — Firebase Auth edition

Endpoints:
- POST /register-profile         — Create MongoDB profile after Firebase account creation
- GET  /check-similar-email      — Pre-registration fuzzy-match check to prevent duplicate accounts
- GET  /verify-secondary-email   — Verify secondary email (custom dual-email system)
- POST /resend-verification      — Resend secondary email verification

All primary auth (login, register, password reset, email verification) is
handled client-side via the Firebase SDK.
"""

from fastapi import APIRouter, HTTPException, Depends, status, Request, Query, Body
from datetime import datetime, timezone
from bson import ObjectId
import os
import logging
from typing import Optional, Literal
from slowapi import Limiter
from slowapi.util import get_remote_address
from jose import JWTError, ExpiredSignatureError

from app.core.auth import (
    verify_firebase_token,
    create_verification_token,
    decode_verification_token,
    RegisterProfileRequest,
    fb_auth,
)
from app.core.security import get_current_user
from app.core.email import send_verification_email, send_welcome_email
from app.core.error_handling import safe_detail
from app.core.error_handling import fire_and_forget
from app.db import get_database

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])
limiter = Limiter(key_func=get_remote_address)
logger = logging.getLogger("iesa_backend")


# ──────────────────────────────────────────────
# SIMILARITY HELPERS
# ──────────────────────────────────────────────

def _normalize_email_local(email: str) -> str:
    """Normalize email local-part: lowercase, strip dots, remove +alias."""
    local = email.split("@")[0].lower()
    local = local.split("+")[0]  # strip plus-alias
    local = local.replace(".", "")  # strip dots (gmail-style)
    return local


def _levenshtein_ratio(a: str, b: str) -> float:
    """Return similarity ratio between 0 and 1 using Levenshtein distance."""
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    la, lb = len(a), len(b)
    # dp table
    dp = list(range(lb + 1))
    for i in range(1, la + 1):
        prev = dp[:]
        dp[0] = i
        for j in range(1, lb + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev[j - 1] + cost)
    return 1.0 - dp[lb] / max(la, lb)


def _mask_email(email: str) -> str:
    """Mask email address for privacy: j***@gmail.com."""
    parts = email.split("@")
    if len(parts) != 2:
        return "***@***"
    local, domain = parts
    if len(local) <= 1:
        return f"{local}***@{domain}"
    return f"{local[0]}{'*' * min(len(local) - 1, 3)}@{domain}"


# ──────────────────────────────────────────────
# SIMILAR EMAIL CHECK (pre-registration)
# ──────────────────────────────────────────────

@router.get("/check-similar-email")
@limiter.limit("10/minute")
async def check_similar_email(
    request: Request,
    email: str = Query(..., description="Email address to check for similarity"),
    first_name: Optional[str] = Query(None, description="Optional first name for name-based matching"),
    last_name: Optional[str] = Query(None, description="Optional last name for name-based matching"),
):
    """
    Pre-registration similarity check.

    Returns existing accounts whose email is suspiciously close to the
    provided email (fuzzy match on local-part), or whose name matches.
    Results are privacy-masked (partial email + first name only).

    Used by the frontend to warn users who may be creating a duplicate account.
    Rate limited to 10 requests/minute per IP.
    """
    if not email or "@" not in email:
        return {"matches": []}

    db = get_database()
    incoming_local = _normalize_email_local(email)
    incoming_domain = email.split("@")[1].lower() if "@" in email else ""
    incoming_name = f"{(first_name or '').strip()} {(last_name or '').strip()}".strip().lower()

    # Only scan active accounts (limit to 500 for performance)
    cursor = db.users.find(
        {"isActive": {"$ne": False}},
        {"email": 1, "firstName": 1, "lastName": 1},
    ).limit(500)

    matches = []
    async for doc in cursor:
        stored_email = str(doc.get("email") or "")
        if not stored_email or "@" not in stored_email:
            continue

        # Skip exact match — they'd log in normally
        if stored_email.lower() == email.lower():
            continue

        stored_local = _normalize_email_local(stored_email)
        stored_domain = stored_email.split("@")[1].lower()
        stored_first = str(doc.get("firstName") or "").strip()
        stored_name = f"{stored_first} {doc.get('lastName', '').strip()}".strip().lower()

        # Strategy 1: normalised local-part similarity
        local_ratio = _levenshtein_ratio(incoming_local, stored_local)

        # Boost if domains also match
        domain_match = (incoming_domain == stored_domain)
        effective_ratio = local_ratio + (0.05 if domain_match else 0)

        # Strategy 2: name similarity (only if a name was provided)
        name_ratio = 0.0
        if incoming_name and stored_name:
            name_ratio = _levenshtein_ratio(incoming_name, stored_name)

        # Include if email is very similar OR name is very similar AND email moderately similar
        email_threshold = 0.82
        name_threshold = 0.80
        email_name_combo = 0.72  # lower email bar when name strongly matches

        is_similar = (
            effective_ratio >= email_threshold
            or (name_ratio >= name_threshold and local_ratio >= email_name_combo)
        )

        if is_similar:
            confidence = min(1.0, max(effective_ratio, name_ratio))
            matches.append({
                "maskedEmail": _mask_email(stored_email),
                "firstName": stored_first,
                "confidence": round(confidence, 2),
            })

        if len(matches) >= 3:
            break

    # Sort by confidence descending
    matches.sort(key=lambda x: x["confidence"], reverse=True)
    return {"matches": matches}


# ──────────────────────────────────────────────
# REGISTER PROFILE
# ──────────────────────────────────────────────

@router.post("/register-profile")
@limiter.limit("5/minute")
async def register_profile(request: Request, data: RegisterProfileRequest):
    """
    Create a MongoDB user profile for a freshly-created Firebase account.

    Called by the frontend immediately after signInWithEmailAndPassword /
    createUserWithEmailAndPassword / signInWithPopup completes.

    Flow:
    1. Verify the Firebase ID token to extract uid + email
    2. If a user doc with this firebaseUid already exists → return it (idempotent)
    3. Create user doc, auto-enroll in active session, return profile
    """
    db = get_database()
    users = db["users"]

    # 1. Verify token
    try:
        decoded = await verify_firebase_token(data.firebaseIdToken)
    except Exception as exc:
        logger.warning(f"[AUTH] register-profile token verification failed: {exc}")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Firebase ID token")

    firebase_uid = decoded.get("uid") or decoded.get("user_id")
    email = decoded.get("email", "")

    if not firebase_uid or not email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Token missing uid or email")

    # 2. Idempotent — if profile already exists, just return it
    existing = await users.find_one({"firebaseUid": firebase_uid})
    if existing:
        existing["_id"] = str(existing["_id"])
        return {"message": "Profile already exists", "user": existing}

    email_existing = await users.find_one({"email": email})
    if email_existing:
        # Link the existing account to the new Firebase UID
        auth_provider = decoded.get("firebase", {}).get("sign_in_provider")
        email_verified = decoded.get("email_verified", False)
        await users.update_one(
            {"_id": email_existing["_id"]},
            {"$set": {
                "firebaseUid": firebase_uid,
                "authProvider": auth_provider,
                "emailVerified": email_verified,
                "updatedAt": datetime.now(timezone.utc)
            }},
        )
        email_existing["_id"] = str(email_existing["_id"])
        return {"message": "Profile linked to Firebase", "user": email_existing}

    # Prevent registration if email is already a verified secondary email for another account
    secondary_existing = await users.find_one({"secondaryEmail": email, "secondaryEmailVerified": True})
    if secondary_existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This email is registered as a secondary email for another account. Please log in using your primary email."
        )

    # 3. Create new profile
    now = datetime.now(timezone.utc)

    INSTITUTIONAL_DOMAIN = "@stu.ui.edu.ng"
    email_type = "institutional" if email.lower().endswith(INSTITUTIONAL_DOMAIN) else "personal"

    # Parse dateOfBirth string to datetime (MongoDB/BSON requires datetime, not date)
    from datetime import date as date_type
    parsed_dob = None
    if data.dateOfBirth:
        try:
            dob_date = date_type.fromisoformat(data.dateOfBirth)
            parsed_dob = datetime(dob_date.year, dob_date.month, dob_date.day, tzinfo=timezone.utc)
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="Invalid date of birth format. Use YYYY-MM-DD.")

    auth_provider = decoded.get("firebase", {}).get("sign_in_provider")
    is_alumni_track = str(data.level or "").strip().lower() == "alumni"

    if is_alumni_track and not data.graduationYear:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Graduation year is required for UI IPE Alumni accounts.",
        )

    def _clean_url(val: Optional[str]) -> Optional[str]:
        if not val or not val.strip():
            return None
        cleaned = val.strip()
        if not cleaned.startswith(("https://", "http://")):
            cleaned = f"https://{cleaned}"
        return cleaned

    user_doc = {
        "firebaseUid": firebase_uid,
        "email": email,
        "firstName": data.firstName,
        "lastName": data.lastName,
        "matricNumber": data.matricNumber,
        "phone": data.phone,
        "currentLevel": "Alumni" if is_alumni_track else data.level,
        "admissionYear": data.admissionYear,
        "graduationYear": data.graduationYear if is_alumni_track else None,
        "currentCompany": data.currentCompany.strip() if data.currentCompany else None,
        "currentRole": data.currentRole.strip() if data.currentRole else None,
        "industry": data.industry.strip() if data.industry else None,
        "location": data.location.strip() if data.location else None,
        "linkedinUrl": _clean_url(data.linkedinUrl),
        "alumniVerificationStatus": "pending" if is_alumni_track else None,
        "showEmailInDirectory": False,
        "monthlyMentorshipCap": 4,
        "showOnDonorRoll": True,
        "department": data.department or "Industrial Engineering",
        "gender": data.gender,
        "isExternalStudent": (data.department or "Industrial Engineering") != "Industrial Engineering",
        "dateOfBirth": parsed_dob,
        "role": "student",
        "bio": None,
        "profilePictureUrl": None,
        "skills": [],
        "emailType": email_type,
        "secondaryEmail": None,
        "secondaryEmailType": None,
        "secondaryEmailVerified": False,
        "notificationEmailPreference": "primary",
        "notificationChannelPreference": "both",
        "emailVerified": decoded.get("email_verified", False),
        "authProvider": auth_provider,
        "hasCompletedOnboarding": bool(data.currentRole and data.currentCompany) if is_alumni_track else False,
        "primaryVerificationLastSentAt": now if auth_provider == "password" else None,
        "primaryVerificationWindowStartAt": now if auth_provider == "password" else None,
        "primaryVerificationWindowCount": 1 if auth_provider == "password" else 0,
        "isActive": True,
        "createdAt": now,
        "updatedAt": now,
    }

    result = await users.insert_one(user_doc)
    user_id = str(result.inserted_id)

    # Auto-enroll undergraduates in active session (skip for returning Alumni)
    if not is_alumni_track:
        await _auto_enroll(db, user_id, data.level)
    else:
        # Notify Alumni Relations / Admin leads of new graduate awaiting verification
        try:
            from app.routers.notifications import create_bulk_notifications
            active_session = await db.sessions.find_one({"isActive": True})
            reviewer_ids: list[str] = []
            admins = await users.find(
                {"role": "admin", "isActive": {"$ne": False}}, {"_id": 1}
            ).to_list(length=50)
            reviewer_ids.extend(str(a["_id"]) for a in admins)
            if active_session:
                roles_cursor = db.roles.find({
                    "sessionId": str(active_session["_id"]),
                    "position": {"$in": ["team_head_alumni_relations", "team_alumni_relations_member"]},
                    "isActive": True,
                }, {"userId": 1})
                async for r in roles_cursor:
                    if r.get("userId"):
                        reviewer_ids.append(str(r["userId"]))
            unique_reviewers = list(dict.fromkeys(reviewer_ids))
            if unique_reviewers:
                await create_bulk_notifications(
                    user_ids=unique_reviewers,
                    type="admin_alumni",
                    title=f"New Alumni Verification Request · Class of {data.graduationYear}",
                    message=f"{data.firstName} {data.lastName} registered as UI IPE Alumni and is awaiting verification.",
                    link="/admin/alumni",
                    related_id=user_id,
                    scope="admin",
                )
        except Exception:
            logger.warning("Failed to notify Alumni Relations of pending signup", exc_info=True)

    # Send ecosystem-aware welcome email asynchronously (non-blocking)
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
    dashboard_url = f"{frontend_url}/alumni/dashboard" if is_alumni_track else f"{frontend_url}/dashboard"
    member_name = f"{data.firstName} {data.lastName}".strip() or ("Graduate" if is_alumni_track else "Student")
    fire_and_forget(
        send_welcome_email(
            to=email,
            name=member_name,
            dashboard_url=dashboard_url,
            student_level=str(data.level) if data.level is not None else None,
            matric_number=data.matricNumber,
            department=data.department or "Industrial Engineering",
            ecosystem="alumni" if is_alumni_track else "student",
            graduation_year=data.graduationYear if is_alumni_track else None,
            current_role=data.currentRole.strip() if data.currentRole else None,
            current_company=data.currentCompany.strip() if data.currentCompany else None,
        )
    )

    user_doc["_id"] = user_id
    return {"message": "Profile created", "user": user_doc}


# ──────────────────────────────────────────────
# SECONDARY EMAIL VERIFICATION
# ──────────────────────────────────────────────

@router.get("/verify-secondary-email")
async def verify_secondary_email(token: str):
    """
    Verify user's secondary email address using token from verification email.
    """
    db = get_database()
    users = db["users"]

    try:
        payload = decode_verification_token(token, expected_type="secondary_email_verification")
        user_id = payload.get("sub")
        email = payload.get("email")

        if not user_id or not email:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification token")

        if not ObjectId.is_valid(user_id):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification token")

        user = await users.find_one({"_id": ObjectId(user_id)})
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        if user.get("secondaryEmail") != email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Secondary email has changed since this link was generated.",
            )

        if user.get("secondaryEmailVerified"):
            return {"message": "Secondary email already verified", "alreadyVerified": True}

        await users.update_one(
            {"_id": ObjectId(user_id)},
            {"$set": {"secondaryEmailVerified": True, "updatedAt": datetime.now(timezone.utc)}},
        )

        return {"message": "Secondary email verified successfully", "alreadyVerified": False}

    except ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification link expired.")
    except JWTError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=safe_detail("Invalid token", e))
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Secondary email verification error: {e}")
        raise HTTPException(status_code=500, detail="Verification error. Please try again.")


# ──────────────────────────────────────────────
# EMAIL VERIFICATION (PRIMARY & SECONDARY)
# ──────────────────────────────────────────────

@router.get("/verify-email")
async def verify_primary_email(token: str):
    """
    Verify user's primary email address via signed token and sync both
    MongoDB (`emailVerified=True`) and Firebase Auth (`email_verified=True`).
    """
    db = get_database()
    users = db["users"]

    try:
        payload = decode_verification_token(token, expected_type="primary_email_verification")
        user_id = payload.get("sub")
        email = payload.get("email")

        if not user_id or not email or not ObjectId.is_valid(user_id):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification token")

        user_doc = await users.find_one({"_id": ObjectId(user_id)})
        if not user_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        if str(user_doc.get("email") or "").lower() != str(email).lower():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Primary email has changed since this link was generated.",
            )

        already = bool(user_doc.get("emailVerified"))
        if not already:
            await users.update_one(
                {"_id": ObjectId(user_id)},
                {"$set": {"emailVerified": True, "updatedAt": datetime.now(timezone.utc)}},
            )

        if user_doc.get("firebaseUid"):
            try:
                import asyncio
                loop = asyncio.get_running_loop()
                await loop.run_in_executor(
                    None,
                    lambda: fb_auth.update_user(user_doc["firebaseUid"], email_verified=True),
                )
            except Exception as fb_err:
                logger.warning(f"Non-fatal Firebase email_verified sync failed: {fb_err}")

        is_alumni_user = str(user_doc.get("currentLevel") or "").strip().lower() == "alumni"
        return {
            "message": "Primary email verified successfully" if not already else "Primary email is already verified",
            "alreadyVerified": already,
            "ecosystem": "alumni" if is_alumni_user else "student",
        }
    except ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification link expired.")
    except JWTError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=safe_detail("Invalid token", e))


@router.post("/sync-email-verified")
async def sync_email_verified_status(user: dict = Depends(get_current_user)):
    """Check Firebase Auth live status and sync `emailVerified` into MongoDB."""
    db = get_database()
    users = db["users"]
    user_doc = await users.find_one({"_id": ObjectId(user["_id"])})
    if not user_doc:
        raise HTTPException(status_code=404, detail="User not found")

    verified = bool(user_doc.get("emailVerified"))
    fb_uid = user_doc.get("firebaseUid")
    if fb_uid and not verified:
        try:
            import asyncio
            loop = asyncio.get_running_loop()
            fb_record = await loop.run_in_executor(None, lambda: fb_auth.get_user(fb_uid))
            if getattr(fb_record, "email_verified", False):
                verified = True
                await users.update_one(
                    {"_id": user_doc["_id"]},
                    {"$set": {"emailVerified": True, "updatedAt": datetime.now(timezone.utc)}},
                )
        except Exception as err:
            logger.warning(f"Failed live Firebase verification check: {err}")

    return {"emailVerified": verified}


RESEND_DAILY_CAP = 6


def _as_utc_dt(value: object) -> Optional[datetime]:
    if not isinstance(value, datetime):
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _cooldown_for_attempt(attempt_count: int) -> int:
    """Progressive resend cooldown in seconds: 60s -> 120s -> 300s."""
    if attempt_count <= 1:
        return 60
    if attempt_count == 2:
        return 120
    return 300


def check_verification_resend_allowed(user_doc: dict, target: Literal["primary", "secondary"]) -> int:
    """
    Validate per-user minimum resend interval & 24-hour cap for primary or secondary
    email verification dispatches. Returns the cooldown seconds to apply after this send.
    """
    prefix = "primaryVerification" if target == "primary" else "secondaryVerification"
    now = datetime.now(timezone.utc)

    window_start = _as_utc_dt(user_doc.get(f"{prefix}WindowStartAt"))
    window_count = int(user_doc.get(f"{prefix}WindowCount") or 0)
    if not window_start or (now - window_start).total_seconds() >= 86400:
        window_count = 0

    if window_count >= RESEND_DAILY_CAP:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily verification email limit reached (6 per 24 hours). Please try again tomorrow.",
            headers={"Retry-After": "3600"},
        )

    last_sent = _as_utc_dt(user_doc.get(f"{prefix}LastSentAt"))
    if last_sent:
        required_wait = _cooldown_for_attempt(max(1, window_count))
        elapsed = (now - last_sent).total_seconds()
        if elapsed < required_wait:
            remaining = max(1, int(round(required_wait - elapsed)))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {remaining}s before requesting another verification email.",
                headers={"Retry-After": str(remaining)},
            )

    return _cooldown_for_attempt(window_count + 1)


async def record_verification_resend(users_col, user_id: str, user_doc: dict, target: Literal["primary", "secondary"]) -> int:
    """Persist resend timestamp + rolling 24-hour count and return next cooldown in seconds."""
    prefix = "primaryVerification" if target == "primary" else "secondaryVerification"
    now = datetime.now(timezone.utc)
    window_start = _as_utc_dt(user_doc.get(f"{prefix}WindowStartAt"))
    if not window_start or (now - window_start).total_seconds() >= 86400:
        new_start = now
        new_count = 1
    else:
        new_start = window_start
        new_count = int(user_doc.get(f"{prefix}WindowCount") or 0) + 1

    await users_col.update_one(
        {"_id": ObjectId(user_id)},
        {
            "$set": {
                f"{prefix}LastSentAt": now,
                f"{prefix}WindowStartAt": new_start,
                f"{prefix}WindowCount": new_count,
                "updatedAt": now,
            }
        },
    )
    return _cooldown_for_attempt(new_count)


@router.post("/resend-verification")
@limiter.limit("3/minute")
async def resend_verification(
    request: Request,
    target: Optional[Literal["primary", "secondary"]] = Body(None, embed=True),
    user: dict = Depends(get_current_user),
):
    """
    Resend primary (default when unverified or requested) or secondary email
    verification dispatch with per-user interval cooldowns and daily anti-abuse caps.
    """
    db = get_database()
    users = db["users"]

    user_doc = await users.find_one({"_id": ObjectId(user["_id"])})
    if not user_doc:
        raise HTTPException(status_code=404, detail="User not found")

    user_id = str(user_doc["_id"])
    eco = "alumni" if str(user_doc.get("currentLevel") or "").strip().lower() == "alumni" else "student"
    name = f"{user_doc.get('firstName', '')} {user_doc.get('lastName', '')}".strip() or ("Graduate" if eco == "alumni" else "Student")
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")

    # Decide primary vs secondary cleanly
    resolved_target = target
    if not resolved_target:
        resolved_target = "primary" if not user_doc.get("emailVerified") else "secondary"

    if resolved_target == "primary":
        primary_email = user_doc.get("email")
        if not primary_email:
            raise HTTPException(status_code=400, detail="No primary email set")
        if user_doc.get("emailVerified"):
            return {"message": "Primary email is already verified.", "emailVerified": True}
        check_verification_resend_allowed(user_doc, "primary")
        token, _ = create_verification_token(user_id, primary_email, "primary_email_verification")
        url = f"{frontend_url}/verify-email?token={token}"
        email_sent = await send_verification_email(
            to=primary_email,
            name=name,
            verification_url=url,
            ecosystem=eco,
            is_secondary=False,
        )
        cooldown = await record_verification_resend(users, user_id, user_doc, "primary")
        if not email_sent:
            logger.warning(f"Primary email delivery failed for {primary_email}. URL: {url}")
            return {
                "message": "Verification email queued.",
                "cooldownSeconds": cooldown,
                "retryAfterSeconds": cooldown,
            }
        return {
            "message": f"Verification email sent to {primary_email}. Check your inbox.",
            "cooldownSeconds": cooldown,
            "retryAfterSeconds": cooldown,
        }

    secondary = user_doc.get("secondaryEmail")
    if not secondary:
        raise HTTPException(status_code=400, detail="No secondary email set")
    if user_doc.get("secondaryEmailVerified"):
        return {"message": "Secondary email is already verified"}

    check_verification_resend_allowed(user_doc, "secondary")
    try:
        token, _ = create_verification_token(user_id, secondary, "secondary_email_verification")
        url = f"{frontend_url}/verify-secondary-email?token={token}"
        email_sent = await send_verification_email(
            to=secondary,
            name=name,
            verification_url=url,
            ecosystem=eco,
            is_secondary=True,
        )
        cooldown = await record_verification_resend(users, user_id, user_doc, "secondary")
        if not email_sent:
            logger.warning(f"Email delivery failed for {secondary}. URL: {url}")
            return {
                "message": "Verification email queued.",
                "cooldownSeconds": cooldown,
                "retryAfterSeconds": cooldown,
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to resend verification: {e}")
        raise HTTPException(status_code=500, detail="Failed to send verification email.")

    return {
        "message": "Verification email sent. Check your inbox.",
        "cooldownSeconds": cooldown,
        "retryAfterSeconds": cooldown,
    }


# ──────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────

async def _auto_enroll(db, user_id: str, level: str | None = "100L") -> None:
    """Auto-enroll new student in active session."""
    sessions = db["sessions"]
    enrollments = db["enrollments"]

    active = await sessions.find_one({"isActive": True})
    if not active:
        return

    # During Holiday / Session Break after concluding a session, do NOT enroll
    # newly registered incoming students into the concluded session (avoids
    # billing them for last session's Basic Dues).
    if active.get("concludedAt"):
        return

    session_id = str(active["_id"])

    # If level is unknown (e.g. Google sign-up before onboarding), defer enrollment
    # creation to initialize_student_data which runs after onboarding with the real level.
    if not level:
        return

    if isinstance(level, int) or (isinstance(level, str) and level.isdigit()):
        level = f"{level}L"

    existing = await enrollments.find_one({
        "$or": [
            {"studentId": user_id, "sessionId": session_id},
            {"userId": user_id, "sessionId": session_id},
        ]
    })
    if existing:
        return

    now = datetime.now(timezone.utc)
    await enrollments.insert_one({
        "studentId": user_id,
        "sessionId": session_id,
        "level": level,
        "enrollmentDate": now,
        "createdAt": now,
        "isActive": True,
    })

