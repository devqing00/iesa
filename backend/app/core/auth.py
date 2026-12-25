"""
Authentication Utilities — Firebase Auth edition

Most auth logic now lives in Firebase (password hashing, access tokens,
refresh tokens, email verification, password reset, 2FA).

This file retains only:
- EMAIL_SECRET_KEY + JWT helpers for **secondary** email verification
  (our custom dual-email feature; Firebase doesn't know about these)
- RegisterProfileRequest model (used by POST /auth/register-profile)
- Firebase Admin SDK initialisation helper
"""

import os
import base64
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, Literal

from jose import jwt, JWTError, ExpiredSignatureError   # noqa: F401 — re-exported
from pydantic import BaseModel, EmailStr, Field

import firebase_admin
from firebase_admin import credentials as fb_credentials, auth as fb_auth  # noqa: F401

logger = logging.getLogger("iesa_backend")

# ──────────────────────────────────────────────
# Firebase Admin SDK Initialisation
# ──────────────────────────────────────────────

_firebase_initialised = False


def init_firebase() -> None:
    """Initialise Firebase Admin SDK (idempotent — safe to call multiple times)."""
    global _firebase_initialised
    if _firebase_initialised or firebase_admin._apps:
        return

    # Prefer base64-encoded JSON (works in Docker / Render / Vercel)
    b64 = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON_BASE64", "")
    cred_path = os.getenv("FIREBASE_CREDENTIALS_PATH", "")

    if b64:
        info = json.loads(base64.b64decode(b64))
        cred = fb_credentials.Certificate(info)
    elif cred_path and os.path.exists(cred_path):
        cred = fb_credentials.Certificate(cred_path)
    elif os.path.exists("serviceAccountKey.json"):
        cred = fb_credentials.Certificate("serviceAccountKey.json")
    else:
        raise RuntimeError(
            "Firebase credentials not found.  Set FIREBASE_SERVICE_ACCOUNT_JSON_BASE64 "
            "or FIREBASE_CREDENTIALS_PATH, or place serviceAccountKey.json in the backend dir."
        )

    firebase_admin.initialize_app(cred)
    _firebase_initialised = True
    logger.info("Firebase Admin SDK initialised.")


_TOKEN_CACHE_MAX = 512
_token_cache: dict[str, tuple[float, dict]] = {}


def _prune_token_cache(now_mono: float) -> None:
    expired = [k for k, (exp, _) in _token_cache.items() if now_mono >= exp]
    for k in expired:
        _token_cache.pop(k, None)
    if len(_token_cache) >= _TOKEN_CACHE_MAX:
        by_exp = sorted(_token_cache.items(), key=lambda kv: kv[1][0])
        for k, _ in by_exp[: max(1, len(_token_cache) - _TOKEN_CACHE_MAX + 1)]:
            _token_cache.pop(k, None)


async def verify_firebase_token(id_token: str) -> dict:
    """
    Verify a Firebase ID token (async-safe via run_in_executor) with a short
    bounded in-memory verified-token cache (max 30s) to avoid repeated crypto
    and thread-pool overhead across bursty parallel API calls.
    """
    import asyncio
    import hashlib
    import time

    cache_key = hashlib.sha256(id_token.encode("utf-8")).hexdigest()
    now_mono = time.monotonic()
    cached = _token_cache.get(cache_key)
    if cached is not None:
        exp_mono, decoded_cached = cached
        if now_mono < exp_mono:
            return dict(decoded_cached)
        _token_cache.pop(cache_key, None)

    def _verify_sync() -> dict:
        last_err: Exception | None = None
        for attempt in range(3):
            try:
                return fb_auth.verify_id_token(id_token, clock_skew_seconds=30)
            except (
                fb_auth.ExpiredIdTokenError,
                fb_auth.RevokedIdTokenError,
                fb_auth.InvalidIdTokenError,
                ValueError,
            ):
                raise
            except Exception as exc:
                last_err = exc
                msg = str(exc).lower()
                is_transient = any(
                    hint in msg
                    for hint in (
                        "ssl",
                        "eof",
                        "connection",
                        "max retries",
                        "timed out",
                        "timeout",
                        "certificate",
                        "temporarily",
                        "reset by peer",
                    )
                )
                if not is_transient or attempt == 2:
                    raise
                logger.warning(
                    "[AUTH] Transient Firebase cert/network error (attempt %d/3): %s",
                    attempt + 1,
                    exc,
                )
                time.sleep(0.18 * (attempt + 1))
        assert last_err is not None
        raise last_err

    loop = asyncio.get_running_loop()
    decoded = await loop.run_in_executor(None, _verify_sync)

    try:
        token_exp = float(decoded.get("exp", 0))
        ttl = min(30.0, max(0.0, token_exp - time.time() - 5.0))
        if ttl > 1.0:
            if len(_token_cache) >= _TOKEN_CACHE_MAX:
                _prune_token_cache(time.monotonic())
            _token_cache[cache_key] = (time.monotonic() + ttl, dict(decoded))
    except Exception:
        pass

    return decoded


# ──────────────────────────────────────────────
# Configuration — Email Verification Token
# ──────────────────────────────────────────────

_ENV = os.getenv("ENVIRONMENT", "development")
_DEV_EMAIL = "iesa-dev-email-secret-do-not-use-in-production"

EMAIL_SECRET_KEY = os.getenv("JWT_EMAIL_SECRET_KEY", "")
if not EMAIL_SECRET_KEY:
    if _ENV == "production":
        raise RuntimeError(
            "FATAL: JWT_EMAIL_SECRET_KEY must be set in production "
            "(used for secondary email verification tokens)."
        )
    EMAIL_SECRET_KEY = _DEV_EMAIL
    logger.warning("⚠️  Using dev JWT_EMAIL_SECRET_KEY — set it for production.")

ALGORITHM = "HS256"
VERIFICATION_TOKEN_EXPIRE_HOURS = int(os.getenv("VERIFICATION_TOKEN_EXPIRE_HOURS", "24"))


# ──────────────────────────────────────────────
# Secondary Email Verification Tokens
# ──────────────────────────────────────────────

def create_verification_token(
    user_id: str,
    email: str,
    token_type: str = "email_verification",
) -> tuple[str, datetime]:
    """
    Create a JWT for email verification (secondary email flow).

    Args:
        user_id: MongoDB _id (string)
        email: The email address to verify
        token_type: "email_verification" | "secondary_email_verification"

    Returns (jwt_token, expires_at)
    """
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(hours=VERIFICATION_TOKEN_EXPIRE_HOURS)
    payload = {
        "sub": user_id,
        "email": email,
        "type": token_type,
        "iat": now,
        "exp": expires_at,
    }
    token = jwt.encode(payload, EMAIL_SECRET_KEY, algorithm=ALGORITHM)
    return token, expires_at


def decode_verification_token(token: str, expected_type: str = "email_verification") -> dict:
    """
    Decode + validate an email verification JWT.

    Raises JWTError / ExpiredSignatureError on failure.
    """
    payload = jwt.decode(token, EMAIL_SECRET_KEY, algorithms=[ALGORITHM])
    if payload.get("type") != expected_type:
        raise JWTError("Invalid token type")
    return payload


# ──────────────────────────────────────────────
# Pydantic Models
# ──────────────────────────────────────────────

class RegisterProfileRequest(BaseModel):
    """
    Body for POST /auth/register-profile.
    Called *after* the frontend creates a Firebase user.
    """
    firebaseIdToken: str = Field(..., description="Firebase ID token proving the user just authenticated")
    firstName: str = Field(..., min_length=1, max_length=100)
    lastName: str = Field(..., min_length=1, max_length=100)
    matricNumber: Optional[str] = Field(None, max_length=50)
    phone: Optional[str] = Field(None, pattern=r"^\+?[0-9]{7,15}$")
    level: Optional[str] = Field(None, pattern=r"^(\d{3}L|Alumni)$")
    admissionYear: Optional[int] = Field(None, ge=1975, le=2040)
    graduationYear: Optional[int] = Field(None, ge=1980, le=2035)
    currentCompany: Optional[str] = Field(None, max_length=120)
    currentRole: Optional[str] = Field(None, max_length=120)
    industry: Optional[str] = Field(None, max_length=100)
    location: Optional[str] = Field(None, max_length=120)
    linkedinUrl: Optional[str] = Field(None, max_length=300)
    department: Optional[str] = Field(None, max_length=200)
    gender: Optional[Literal["male", "female"]] = Field(
        None,
        description="Student gender (male or female)",
    )
    # Optional at register-profile (Google OAuth users supply it later via onboarding modal)
    dateOfBirth: Optional[str] = Field(None, description="Date of birth in YYYY-MM-DD format")

