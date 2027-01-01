"""
Platform Settings Router

Admin-controlled platform-wide toggles:
  - onlinePaymentEnabled: whether students can use Paystack online payments
"""

from fastapi import APIRouter, Depends, Request, HTTPException
from datetime import datetime, timezone
import re
from pydantic import BaseModel, Field
from app.db import get_database
from app.core.security import get_current_user
from app.core.permissions import require_permission
from app.core.audit import AuditLogger
from app.core.email import get_email_service
from app.core.cache import cache_get, cache_set, cache_delete
from app.core.festive import resolve_festive_season, set_cached_festive_override

router = APIRouter(prefix="/api/v1/settings", tags=["Settings"])

_FESTIVE_CACHE_KEY = "platform_settings:festive"
_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
_FESTIVE_DEFAULTS = {
    "mode": "auto",
    "presetId": None,
    "customLabel": "",
    "customGreeting": "",
    "customWish": "",
    "customAccent": "#E0B434",
    "customIcon": "spark",
    "confetti": False,
    "showInEmails": True,
}


class FestiveSettingsPayload(BaseModel):
    mode: str = Field("auto", pattern="^(auto|preset|custom|off)$")
    presetId: str | None = Field(default=None, max_length=40)
    customLabel: str | None = Field(default=None, max_length=24)
    customGreeting: str | None = Field(default=None, max_length=80)
    customWish: str | None = Field(default=None, max_length=140)
    customAccent: str | None = Field(default=None, max_length=16)
    customIcon: str | None = Field(default=None, max_length=24)
    confetti: bool = False
    showInEmails: bool = True

_ACADEMIC_MODE_CACHE_KEY = "platform_settings:academic_mode"
_ACADEMIC_MODE_DEFAULTS = {
    "holidayMode": False,
    "holidayLabel": "Session Break",
    "holidayMessage": "Academic session break is active. Regular lectures and timetable alerts are paused.",
    "expectedResumptionDate": None,
    "reason": "manual",
}


class AcademicModePayload(BaseModel):
    holidayMode: bool = False
    holidayLabel: str | None = Field(default="Session Break", max_length=60)
    holidayMessage: str | None = Field(default=None, max_length=240)
    expectedResumptionDate: str | None = Field(default=None, max_length=20)
    reason: str = Field(default="manual", pattern="^(manual|post_session|mid_semester)$")


_DEFAULTS = {
    "onlinePaymentEnabled": True,
    "activePaymentGateway": "bachs",  # "bachs" or "paystack"
}


class EmailLimitsUpdatePayload(BaseModel):
    enabled: bool | None = None
    dailyLimitTotal: int | None = Field(default=None, ge=0, le=100000)
    resendLimit: int | None = Field(default=None, ge=0, le=100000)
    smtpLimit: int | None = Field(default=None, ge=0, le=100000)
    sendgridLimit: int | None = Field(default=None, ge=0, le=100000)
    buffer: int | None = Field(default=None, ge=0, le=10000)
    resetToDefaults: bool = False


def _validate_email_limits(candidate: dict) -> None:
    enabled = bool(candidate.get("enabled", True))
    if not enabled:
        return

    total = int(candidate.get("dailyLimitTotal", 0))
    resend = int(candidate.get("resendLimit", 0))
    smtp = int(candidate.get("smtpLimit", 0))
    sendgrid = int(candidate.get("sendgridLimit", 0))
    buffer = int(candidate.get("buffer", 0))

    if total <= 0:
        raise HTTPException(status_code=400, detail="Daily total limit must be greater than 0 when limits are enabled")

    provider_limits = {
        "resend": resend,
        "smtp": smtp,
        "sendgrid": sendgrid,
    }

    for provider, value in provider_limits.items():
        if value > total:
            raise HTTPException(
                status_code=400,
                detail=f"{provider} limit ({value}) cannot be greater than daily total ({total})",
            )

    positive_limits = [value for value in provider_limits.values() if value > 0]
    if positive_limits and buffer >= min(positive_limits):
        raise HTTPException(
            status_code=400,
            detail=f"Buffer ({buffer}) must be smaller than the smallest enabled provider limit ({min(positive_limits)})",
        )


@router.get("/")
async def get_settings(_: dict = Depends(get_current_user)):
    """Return current platform settings. Any authenticated user can read."""
    db = get_database()
    doc = await db.platformSettings.find_one({"_id": "global"})
    if not doc:
        return _DEFAULTS.copy()
    return {k: doc.get(k, v) for k, v in _DEFAULTS.items()}


@router.patch(
    "/",
    dependencies=[Depends(require_permission("admin:manage_settings"))],
)
async def update_settings(
    request: Request,
    onlinePaymentEnabled: bool | None = None,
    activePaymentGateway: str | None = None,
    current_user: dict = Depends(get_current_user),
):
    """Update platform settings. Requires admin:manage_settings permission."""
    db = get_database()
    updates: dict = {"updatedAt": datetime.now(timezone.utc), "updatedBy": current_user.get("_id")}
    if onlinePaymentEnabled is not None:
        updates["onlinePaymentEnabled"] = onlinePaymentEnabled
    if activePaymentGateway is not None:
        if activePaymentGateway not in ("bachs", "paystack"):
            raise HTTPException(status_code=400, detail="Invalid payment gateway. Must be 'bachs' or 'paystack'")
        updates["activePaymentGateway"] = activePaymentGateway

    if len(updates) <= 2:  # only timestamps — nothing to change
        doc = await db.platformSettings.find_one({"_id": "global"})
        return {k: (doc or {}).get(k, v) for k, v in _DEFAULTS.items()}

    # Fetch old settings for audit diff
    old_doc = await db.platformSettings.find_one({"_id": "global"})
    old_values = {k: (old_doc or {}).get(k) for k in updates if k not in ("updatedAt", "updatedBy")}

    await db.platformSettings.update_one(
        {"_id": "global"},
        {"$set": updates},
        upsert=True,
    )

    await AuditLogger.log(
        action="settings.updated",
        actor_id=str(current_user.get("_id")),
        actor_email=current_user.get("email", "unknown"),
        resource_type="platform_settings",
        resource_id="global",
        details={"old": old_values, "new": {k: updates[k] for k in old_values}},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    doc = await db.platformSettings.find_one({"_id": "global"})
    return {k: (doc or {}).get(k, v) for k, v in _DEFAULTS.items()}


@router.get(
    "/email-limits",
    dependencies=[Depends(require_permission("system:health"))],
)
async def get_email_limit_settings(current_user: dict = Depends(get_current_user)):
    """Get current email limit config (defaults, overrides, effective)."""
    db = get_database()
    service = get_email_service()

    settings_doc = await db.platformSettings.find_one({"_id": "global"}, {"emailLimits": 1})
    overrides = (settings_doc or {}).get("emailLimits") or {}
    defaults = service.get_default_limit_config()
    effective = await service.get_effective_limit_config()
    quota = await service.get_daily_limit_report()

    return {
        "defaults": defaults,
        "overrides": overrides,
        "effective": effective,
        "quota": quota,
        "recommended": {
            "enabled": True,
            "dailyLimitTotal": 450,
            "resendLimit": 95,
            "smtpLimit": 450,
            "sendgridLimit": 450,
            "buffer": 5,
        },
        "updatedBy": current_user.get("_id"),
    }


@router.patch(
    "/email-limits",
    dependencies=[Depends(require_permission("system:health"))],
)
async def update_email_limit_settings(
    body: EmailLimitsUpdatePayload,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    """Update or reset email limit settings override used by email service."""
    db = get_database()
    service = get_email_service()

    old_doc = await db.platformSettings.find_one({"_id": "global"}, {"emailLimits": 1})
    old_overrides = (old_doc or {}).get("emailLimits") or {}

    if body.resetToDefaults:
        await db.platformSettings.update_one(
            {"_id": "global"},
            {
                "$unset": {"emailLimits": ""},
                "$set": {
                    "updatedAt": datetime.now(timezone.utc),
                    "updatedBy": current_user.get("_id"),
                },
            },
            upsert=True,
        )
        service.invalidate_limit_cache()

        await AuditLogger.log(
            action="settings.email_limits.reset",
            actor_id=str(current_user.get("_id")),
            actor_email=current_user.get("email", "unknown"),
            resource_type="platform_settings",
            resource_id="email_limits",
            details={"old": old_overrides, "new": {}},
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )

        return await get_email_limit_settings(current_user)

    payload = body.model_dump(exclude_none=True)
    payload.pop("resetToDefaults", None)
    if not payload:
        return await get_email_limit_settings(current_user)

    new_overrides = {
        **old_overrides,
        **payload,
    }

    defaults = service.get_default_limit_config()
    candidate = {
        "enabled": bool(new_overrides.get("enabled", defaults.get("enabled", True))),
        "dailyLimitTotal": int(new_overrides.get("dailyLimitTotal", defaults.get("dailyLimitTotal", 0))),
        "resendLimit": int(new_overrides.get("resendLimit", defaults.get("resendLimit", 0))),
        "smtpLimit": int(new_overrides.get("smtpLimit", defaults.get("smtpLimit", 0))),
        "sendgridLimit": int(new_overrides.get("sendgridLimit", defaults.get("sendgridLimit", 0))),
        "buffer": int(new_overrides.get("buffer", defaults.get("buffer", 0))),
    }
    _validate_email_limits(candidate)

    await db.platformSettings.update_one(
        {"_id": "global"},
        {
            "$set": {
                "emailLimits": new_overrides,
                "updatedAt": datetime.now(timezone.utc),
                "updatedBy": current_user.get("_id"),
            },
        },
        upsert=True,
    )

    service.invalidate_limit_cache()

    await AuditLogger.log(
        action="settings.email_limits.updated",
        actor_id=str(current_user.get("_id")),
        actor_email=current_user.get("email", "unknown"),
        resource_type="platform_settings",
        resource_id="email_limits",
        details={"old": old_overrides, "new": new_overrides},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return await get_email_limit_settings(current_user)


@router.get("/festive")
async def get_festive_settings():
    """Public endpoint returning active festive season and admin override config."""
    cached = await cache_get(_FESTIVE_CACHE_KEY)
    if cached is not None:
        set_cached_festive_override(cached.get("config"))
        return cached

    db = get_database()
    doc = await db.platformSettings.find_one({"_id": "global"}, {"festiveConfig": 1})
    raw_cfg = (doc or {}).get("festiveConfig") or {}
    cfg = {**_FESTIVE_DEFAULTS, **raw_cfg}
    set_cached_festive_override(cfg)
    result = {
        "config": cfg,
        "active": resolve_festive_season(cfg),
    }
    await cache_set(_FESTIVE_CACHE_KEY, result, ttl=60)
    return result


@router.patch(
    "/festive",
    dependencies=[Depends(require_permission("admin:manage_settings"))],
)
async def update_festive_settings(
    body: FestiveSettingsPayload,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    """Update festive/seasonal override mode, custom department season, or email stamp toggle."""
    db = get_database()
    old_doc = await db.platformSettings.find_one({"_id": "global"}, {"festiveConfig": 1})
    old_cfg = {**_FESTIVE_DEFAULTS, **((old_doc or {}).get("festiveConfig") or {})}

    accent = (body.customAccent or "#E0B434").strip()
    if not _HEX_RE.match(accent):
        raise HTTPException(status_code=400, detail="Accent color must be a valid hex code (e.g. #E0B434)")

    new_cfg = {
        "mode": body.mode,
        "presetId": (body.presetId or "").strip().lower() or None,
        "customLabel": (body.customLabel or "").strip()[:24],
        "customGreeting": (body.customGreeting or "").strip()[:80],
        "customWish": (body.customWish or "").strip()[:140],
        "customAccent": accent.upper(),
        "customIcon": (body.customIcon or "spark").strip().lower(),
        "confetti": bool(body.confetti),
        "showInEmails": bool(body.showInEmails),
    }

    await db.platformSettings.update_one(
        {"_id": "global"},
        {
            "$set": {
                "festiveConfig": new_cfg,
                "updatedAt": datetime.now(timezone.utc),
                "updatedBy": current_user.get("_id"),
            }
        },
        upsert=True,
    )

    set_cached_festive_override(new_cfg)
    await cache_delete(_FESTIVE_CACHE_KEY)

    await AuditLogger.log(
        action="settings.festive.updated",
        actor_id=str(current_user.get("_id")),
        actor_email=current_user.get("email", "unknown"),
        resource_type="platform_settings",
        resource_id="festive",
        details={"old": old_cfg, "new": new_cfg},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {
        "config": new_cfg,
        "active": resolve_festive_season(new_cfg),
    }


@router.get("/academic-mode")
async def get_academic_mode():
    """
    Public lightweight academic/holiday mode endpoint so Public, Student,
    Alumni, and Admin interfaces can all reflect session breaks accurately.
    """
    cached = await cache_get(_ACADEMIC_MODE_CACHE_KEY)
    if isinstance(cached, dict):
        return cached

    db = get_database()
    mode_doc = await db.platformSettings.find_one({"_id": "academicMode"})
    active_session = await db.sessions.find_one({"isActive": True})

    cfg = {
        **_ACADEMIC_MODE_DEFAULTS,
        **{k: (mode_doc or {}).get(k, v) for k, v in _ACADEMIC_MODE_DEFAULTS.items()},
    }

    now = datetime.now(timezone.utc)
    session_name = active_session.get("name") if active_session else None
    session_concluded = bool(active_session and active_session.get("concludedAt"))
    sem2_end = active_session.get("semester2EndDate") if active_session else None
    if sem2_end and getattr(sem2_end, "tzinfo", None) is None:
        sem2_end = sem2_end.replace(tzinfo=timezone.utc)
    past_sem2_end = bool(sem2_end and now > sem2_end)

    manual_holiday = bool(cfg.get("holidayMode"))
    is_holiday_mode = manual_holiday or session_concluded or past_sem2_end

    reason = cfg.get("reason") or "manual"
    if not manual_holiday:
        if session_concluded:
            reason = "post_session"
        elif past_sem2_end:
            reason = "post_session"

    label = (cfg.get("holidayLabel") or "").strip() or (
        f"Session Break · {session_name} Concluded"
        if session_concluded and session_name
        else "Session Break"
    )
    message = (cfg.get("holidayMessage") or "").strip() or _ACADEMIC_MODE_DEFAULTS["holidayMessage"]

    result = {
        "holidayMode": manual_holiday,
        "isHolidayMode": is_holiday_mode,
        "sessionName": session_name,
        "sessionConcluded": session_concluded,
        "holidayLabel": label,
        "holidayMessage": message,
        "expectedResumptionDate": cfg.get("expectedResumptionDate") or None,
        "reason": reason,
    }
    await cache_set(_ACADEMIC_MODE_CACHE_KEY, result, ttl=120)
    return result


@router.patch(
    "/academic-mode",
    dependencies=[Depends(require_permission("session:edit"))],
)
async def update_academic_mode(
    body: AcademicModePayload,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    """Toggle platform-wide Holiday / Session Break mode and bust academic caches."""
    db = get_database()
    old_doc = await db.platformSettings.find_one({"_id": "academicMode"})

    resumption = (body.expectedResumptionDate or "").strip() or None
    if resumption and not re.match(r"^\d{4}-\d{2}-\d{2}$", resumption):
        raise HTTPException(
            status_code=400,
            detail="expectedResumptionDate must be formatted as YYYY-MM-DD",
        )

    new_doc = {
        "holidayMode": bool(body.holidayMode),
        "holidayLabel": (body.holidayLabel or "").strip() or "Session Break",
        "holidayMessage": (body.holidayMessage or "").strip() or _ACADEMIC_MODE_DEFAULTS["holidayMessage"],
        "expectedResumptionDate": resumption,
        "reason": body.reason,
        "updatedAt": datetime.now(timezone.utc),
        "updatedBy": current_user.get("_id"),
    }

    await db.platformSettings.update_one(
        {"_id": "academicMode"},
        {"$set": new_doc},
        upsert=True,
    )

    from app.core.cache import cache_delete_pattern
    await cache_delete(_ACADEMIC_MODE_CACHE_KEY)
    await cache_delete("admin_stats")
    await cache_delete_pattern("academic_context:*")
    await cache_delete_pattern("student_dashboard:*")

    await AuditLogger.log(
        action="academic_mode.updated",
        actor_id=str(current_user.get("_id")),
        actor_email=current_user.get("email", "unknown"),
        resource_type="platform_settings",
        resource_id="academicMode",
        details={
            "old": {k: (old_doc or {}).get(k) for k in ("holidayMode", "holidayLabel", "expectedResumptionDate", "reason")},
            "new": {k: new_doc[k] for k in ("holidayMode", "holidayLabel", "expectedResumptionDate", "reason")},
        },
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return await get_academic_mode()
