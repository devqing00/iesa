from fastapi import FastAPI, Depends, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from contextlib import asynccontextmanager
from collections import deque
from datetime import datetime, timedelta, timezone
from pymongo.errors import OperationFailure
import asyncio
import os
import shutil
import time
from app.core.security import verify_token
from app.core.permissions import require_permission as _require_permission
from app.core.rate_limiting import setup_rate_limiting
from app.core.error_handling import setup_exception_handlers, setup_logging
from app.core.monitoring import init_sentry
from app.core.scheduler import start_scheduler, stop_scheduler, get_scheduler_health
from app.routers import sessions, users, payments, events, announcements, enrollments, roles, students, iesa_ai, resources, timetable, paystack, bachs, audit_logs, auth, study_groups, press, team_applications, teams, academic_calendar, timp, bank_transfers, settings, contact_messages, iepod, admin_stats, student_dashboard, sse, notifications, search, messages, class_rep, team_head, push_notifications, drive, alumni, analytics, campaigns, treasury, growth, placements, resend_inbox
from app.db import connect_to_mongo, close_mongo_connection, get_database

# Setup logging first
setup_logging()

APP_STARTED_AT = datetime.now(timezone.utc)
APP_STARTED_MONO = time.monotonic()

_telemetry_state: dict = {
    "total_requests": 0,
    "status_2xx": 0,
    "status_4xx": 0,
    "status_5xx": 0,
    "latencies_ms": deque(maxlen=500),
    "recent_5xx": deque(maxlen=25),
    "route_stats": {},
}


def _get_memory_rss_mb() -> float | None:
    """Best-effort process RSS memory in MB using stdlib only (no psutil required)."""
    try:
        # Linux / containers
        if os.path.exists("/proc/self/status"):
            with open("/proc/self/status", "r", encoding="utf-8") as fh:
                for line in fh:
                    if line.startswith("VmRSS:"):
                        kb = float(line.split()[1])
                        return round(kb / 1024, 1)
    except Exception:
        pass
    try:
        import resource  # Unix fallback
        rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return round(rss / (1024 * 1024) if os.uname().sysname == "Darwin" else rss / 1024, 1)
    except Exception:
        return None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Handle startup and shutdown events"""
    # Startup
    await connect_to_mongo()

    # Initialise Firebase Admin SDK
    from app.core.auth import init_firebase
    init_firebase()

    # Ensure TTL index on article_views for automatic cleanup (24h)
    from app.db import get_database
    db = get_database()
    await db["article_views"].create_index(
        "viewedAt", expireAfterSeconds=86400, background=True
    )
    # Compound index for deduplication check (articleId + fingerprint + viewedAt)
    await db["article_views"].create_index(
        [("articleId", 1), ("fingerprint", 1), ("viewedAt", -1)], background=True
    )

    # Press articles — indexes for common query patterns
    await db["press_articles"].create_index("status", background=True)
    await db["press_articles"].create_index("authorId", background=True)
    try:
        await db["press_articles"].create_index("slug", unique=True, sparse=True, background=True)
    except Exception:
        pass  # Ignore if duplicate key issue on existing data
    await db["press_articles"].create_index(
        [("status", 1), ("publishedAt", -1)], background=True  # public blog listing
    )

    # AI rate limits — unique userId index for fast upserts
    await db["ai_rate_limits"].create_index("userId", unique=True, background=True)

    # Engagement rewards — indexes for snapshot/action upserts and leaderboard queries
    await db["engagement_rewards"].create_index("userId", unique=True, background=True)
    await db["engagement_rewards"].create_index(
        [("weekKey", 1), ("privacyOptIn", 1), ("weeklyUsefulActions", -1), ("visitStreak", -1)],
        background=True,
    )

    # Users — unique index on firebaseUid for fast token→user lookups
    try:
        await db["users"].create_index("firebaseUid", unique=True, sparse=True, background=True)
    except Exception as e:
        # IndexKeySpecsConflict (code 86): stale index exists without unique=True — drop and recreate
        if getattr(e, "code", None) == 86:
            await db["users"].drop_index("firebaseUid_1")
            await db["users"].create_index("firebaseUid", unique=True, sparse=True, background=True)

    # DM rate limits — TTL auto-cleanup after 2 hours
    await db["dm_rate_limits"].create_index("createdAt", expireAfterSeconds=7200, background=True)

    # DM connections — compound index for fast pair lookups
    await db["dm_connections"].create_index(
        [("fromUserId", 1), ("toUserId", 1)], unique=True, background=True
    )
    await db["dm_connections"].create_index(
        [("toUserId", 1), ("status", 1)], background=True
    )

    # DM blocks — compound index for blocker/blocked lookups
    await db["dm_blocks"].create_index(
        [("blockerId", 1), ("blockedId", 1)], unique=True, background=True
    )

    # DM message requests — sender+recipient+status
    await db["dm_message_requests"].create_index(
        [("recipientId", 1), ("status", 1)], background=True
    )

    # DM reports — pending status for admin queue
    await db["dm_reports"].create_index("status", background=True)

    # DM mutes — userId + active mute lookup
    await db["dm_mutes"].create_index("userId", unique=True, background=True)

    # DM conversation mutes — per-user per-conversation mute state
    await db["dm_conversation_mutes"].create_index(
        [("userId", 1), ("otherUserId", 1)], unique=True, background=True
    )
    await db["dm_conversation_mutes"].create_index(
        [("userId", 1), ("mutedUntil", -1)], background=True
    )

    # Direct messages — conversationKey for fast conversation fetches
    await db["direct_messages"].create_index(
        [("conversationKey", 1), ("createdAt", -1)], background=True
    )
    await db["direct_messages"].create_index(
        [("senderId", 1), ("createdAt", -1)], background=True
    )
    await db["direct_messages"].create_index(
        [("recipientId", 1), ("createdAt", -1)], background=True
    )

    # Transaction records — unique reference for idempotent webhook/verify upserts.
    # If the index exists without sparse=True (code 86 = IndexKeySpecsConflict),
    # drop it and recreate with the correct spec.
    try:
        await db["transactions"].create_index("reference", unique=True, sparse=True, background=True)
    except OperationFailure as e:
        if e.code == 86:  # IndexKeySpecsConflict — drop stale index and recreate
            import logging as _log
            _log.getLogger("iesa_backend").info(
                "transactions.reference index spec mismatch — dropping and recreating with sparse=True."
            )
            await db["transactions"].drop_index("reference_1")
            await db["transactions"].create_index("reference", unique=True, sparse=True, background=True)
        else:
            raise

    # Push notification subscriptions — compound index for user+endpoint dedup
    await db["push_subscriptions"].create_index(
        [("userId", 1), ("endpoint", 1)], unique=True, background=True
    )

    # Drive progress — compound index for fast user+file lookups
    await db["drive_progress"].create_index(
        [("userId", 1), ("fileId", 1)], unique=True, background=True
    )
    await db["drive_progress"].create_index(
        [("userId", 1), ("lastOpenedAt", -1)], background=True
    )
    # Drive bookmarks — compound index for user+file
    await db["drive_bookmarks"].create_index(
        [("userId", 1), ("fileId", 1)], background=True
    )
    # Drive cache — TTL auto-cleanup (10 min default, configurable via DRIVE_CACHE_TTL)
    await db["drive_cache"].create_index(
        "expiresAt", expireAfterSeconds=0, background=True
    )

    # Resend inbound emails, webhook dedup, event stream & suppressions
    await db["inbound_emails"].create_index("emailId", unique=True, sparse=True, background=True)
    await db["inbound_emails"].create_index([("receivedAt", -1)], background=True)
    await db["inbound_emails"].create_index([("status", 1), ("receivedAt", -1)], background=True)
    await db["inbound_emails"].create_index([("to", 1), ("receivedAt", -1)], background=True)
    await db["inbound_emails"].create_index([("threadId", 1)], background=True)
    await db["resend_webhook_events"].create_index("svixId", unique=True, sparse=True, background=True)
    await db["resend_webhook_events"].create_index(
        "createdAt", expireAfterSeconds=90 * 86400, background=True
    )
    await db["email_events"].create_index(
        "createdAt", expireAfterSeconds=180 * 86400, background=True
    )
    await db["email_events"].create_index([("type", 1), ("createdAt", -1)], background=True)
    await db["email_suppressions"].create_index("email", unique=True, background=True)
    await db["drive_cache"].create_index("folderId", background=True)
    await db["drive_cache"].create_index("coverFolderId", background=True)

    # Audit log indexes for fast compliance queries and summaries
    await db["audit_logs"].create_index([("timestamp", -1)], background=True)
    await db["audit_logs"].create_index("action", background=True)
    await db["audit_logs"].create_index("resource.type", background=True)
    await db["audit_logs"].create_index("actor.email", background=True)
    await db["audit_logs"].create_index("sessionId", background=True)

    # Non-destructive performance indexes for high-volume collections
    await db["notifications"].create_index(
        [("userId", 1), ("createdAt", -1)], background=True
    )
    await db["notifications"].create_index(
        [("userId", 1), ("isRead", 1), ("createdAt", -1)], background=True
    )
    await db["notifications"].create_index(
        [("userId", 1), ("scope", 1), ("isRead", 1), ("createdAt", -1)], background=True
    )
    await db["classSessions"].create_index(
        [("sessionId", 1), ("day", 1), ("level", 1)], background=True
    )
    await db["timetableReminderLogs"].create_index(
        [("date", 1), ("classSessionId", 1), ("kind", 1)], background=True
    )
    await db["drive_viewer_telemetry"].create_index(
        [("userId", 1), ("createdAt", -1)], background=True
    )
    await db["drive_viewer_telemetry"].create_index(
        [("fileId", 1), ("createdAt", -1)], background=True
    )
    await db["payments"].create_index(
        [("sessionId", 1), ("category", 1)], background=True
    )
    await db["transactions"].create_index(
        [("studentId", 1), ("sessionId", 1)], background=True
    )
    await db["bankTransfers"].create_index(
        [("studentId", 1), ("paymentId", 1), ("status", 1)], background=True
    )
    await db["it_placements"].create_index(
        [("status", 1), ("companyNormalized", 1)], background=True
    )
    await db["it_placements"].create_index(
        [("status", 1), ("state", 1), ("specialization", 1), ("programType", 1)], background=True
    )
    await db["it_placements"].create_index(
        [("submittedById", 1), ("createdAt", -1)], background=True
    )

    # Automatic TTL expiry indexes (user-approved retention: 30d reminder logs, 60d drive telemetry)
    for coll_name, ttl_seconds in (
        ("timetableReminderLogs", 30 * 86400),
        ("drive_viewer_telemetry", 60 * 86400),
    ):
        try:
            await db[coll_name].create_index(
                "createdAt", expireAfterSeconds=ttl_seconds, background=True
            )
        except OperationFailure as _ttl_err:
            if getattr(_ttl_err, "code", None) in (85, 86):
                await db[coll_name].drop_index("createdAt_1")
                await db[coll_name].create_index(
                    "createdAt", expireAfterSeconds=ttl_seconds, background=True
                )
            else:
                raise

    # ── Startup migration: backfill null-level enrollments ──────────────────
    # Enrollments created during Google sign-up have level=null because the
    # user's level is unknown at that point. Once they complete onboarding their
    # currentLevel is set on the user doc; this migration propagates it to the
    # enrollment record so the admin panel and profile page show the correct level.
    import logging as _mig_log
    _mig_logger = _mig_log.getLogger("iesa_backend")
    try:
        null_enrollments = await db["enrollments"].find(
            {"level": None}, {"_id": 1, "studentId": 1}
        ).to_list(length=1000)
        if null_enrollments:
            fixed = 0
            for enr in null_enrollments:
                sid = enr.get("studentId")
                if not sid:
                    continue
                from bson import ObjectId as _ObjId
                user_doc = await db["users"].find_one(
                    {"_id": _ObjId(sid)}, {"currentLevel": 1}
                )
                if user_doc and user_doc.get("currentLevel"):
                    await db["enrollments"].update_one(
                        {"_id": enr["_id"]},
                        {"$set": {"level": user_doc["currentLevel"]}}
                    )
                    fixed += 1
            if fixed:
                _mig_logger.info("Startup migration: backfilled level on %d enrollment(s)", fixed)
    except Exception as _mig_e:
        _mig_logger.warning("Startup migration (enrollment level backfill) failed: %s", _mig_e)

    # Start background scheduler (birthday wishes, event/payment reminders, planner alerts)
    start_scheduler()

    yield
    # Shutdown
    stop_scheduler()
    await close_mongo_connection()


app = FastAPI(
    title="IESA ERP Backend",
    description="Session-Aware Enterprise Resource Planning System for Industrial Engineering Department",
    version="2.0.0",  # Phase 1 with Permission-based RBAC
    lifespan=lifespan,
)

# API Version prefix
API_V1_PREFIX = "/api/v1"

def _get_origins():
    """Get allowed origins from environment variable with production-safe defaults."""
    env = os.getenv("ENVIRONMENT", "development")

    raw = os.getenv("ALLOWED_ORIGINS", "")
    configured = [o.strip() for o in raw.split(",") if o.strip()]

    if env == "production":
        defaults = [
            "https://www.iesaui.org",
            "https://iesaui.org",
            "https://iesa-seven.vercel.app",
            "https://iesa-ui-zzyme.ondigitalocean.app",
        ]
    else:
        defaults = [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]

    # Preserve order while de-duplicating
    merged = []
    for origin in [*configured, *defaults]:
        if origin not in merged:
            merged.append(origin)
    return merged


def _get_origin_regex() -> str | None:
    """Allow trusted wildcard subdomains in production."""
    env = os.getenv("ENVIRONMENT", "development")
    if env != "production":
        return None
    return r"^https://([a-z0-9-]+\.)*iesaui\.org$|^https://[a-z0-9-]+\.ondigitalocean\.app$"

origins = _get_origins()
origin_regex = _get_origin_regex()

# ── Request body size limit middleware ──────────────────────
MAX_BODY_SIZE = 10 * 1024 * 1024  # 10 MB — covers image uploads; rejects mega payloads


class LimitRequestBodyMiddleware(BaseHTTPMiddleware):
    """Reject requests whose Content-Length exceeds MAX_BODY_SIZE."""

    async def dispatch(self, request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length and int(content_length) > MAX_BODY_SIZE:
            return JSONResponse(
                status_code=413,
                content={"detail": f"Request body too large (max {MAX_BODY_SIZE // (1024 * 1024)} MB)"},
            )
        return await call_next(request)


SENSITIVE_NO_STORE_PREFIXES = (
    f"{API_V1_PREFIX}/auth",
    f"{API_V1_PREFIX}/messages",
    f"{API_V1_PREFIX}/payments",
    f"{API_V1_PREFIX}/paystack",
    f"{API_V1_PREFIX}/bachs",
    f"{API_V1_PREFIX}/bank-transfers",
    f"{API_V1_PREFIX}/users",
    f"{API_V1_PREFIX}/students",
    f"{API_V1_PREFIX}/notifications",
)


class SensitiveNoStoreMiddleware(BaseHTTPMiddleware):
    """Prevent caching of sensitive/authenticated API responses."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)

        path = request.url.path
        is_api = path.startswith(API_V1_PREFIX)
        has_auth_header = bool(request.headers.get("authorization"))
        is_sensitive_prefix = any(path.startswith(prefix) for prefix in SENSITIVE_NO_STORE_PREFIXES)

        if is_api and (has_auth_header or is_sensitive_prefix):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
            existing_vary = response.headers.get("Vary", "")
            vary_set = {v.strip() for v in existing_vary.split(",") if v.strip()}
            vary_set.update({"Authorization", "Cookie"})
            response.headers["Vary"] = ", ".join(sorted(vary_set))

        return response


class TelemetryMiddleware(BaseHTTPMiddleware):
    """Lightweight in-process HTTP latency and error-rate telemetry."""

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path in ("/health", "/health/ready", "/health/detailed"):
            return await call_next(request)
        t0 = time.monotonic()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        finally:
            dur_ms = round((time.monotonic() - t0) * 1000, 1)
            _telemetry_state["total_requests"] += 1
            _telemetry_state["latencies_ms"].append(dur_ms)
            route = request.scope.get("route")
            route_path = getattr(route, "path", path)
            route_key = f"{request.method} {route_path}"
            route_stats: dict = _telemetry_state["route_stats"]
            if route_key in route_stats or len(route_stats) < 120:
                stat = route_stats.setdefault(
                    route_key,
                    {"count": 0, "total_ms": 0.0, "max_ms": 0.0, "errors_5xx": 0},
                )
                stat["count"] += 1
                stat["total_ms"] += dur_ms
                if dur_ms > stat["max_ms"]:
                    stat["max_ms"] = dur_ms
                if status_code >= 500:
                    stat["errors_5xx"] += 1
            if 200 <= status_code < 400:
                _telemetry_state["status_2xx"] += 1
            elif 400 <= status_code < 500:
                _telemetry_state["status_4xx"] += 1
            elif status_code >= 500:
                _telemetry_state["status_5xx"] += 1
                _telemetry_state["recent_5xx"].appendleft({
                    "method": request.method,
                    "path": path,
                    "status": status_code,
                    "duration_ms": dur_ms,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                })


class TrailingSlashNormalizeMiddleware:
    """
    Pure-ASGI trailing-slash path normalizer.

    Prevents FastAPI from emitting 307 Temporary Redirects when a client omits or
    adds a trailing slash on a root router path (e.g. PATCH /api/v1/settings ->
    /api/v1/settings/). Cross-origin 307 redirects strip the Authorization header
    in browsers (causing spurious 401 Not authenticated) and can downgrade HTTPS
    to HTTP behind reverse proxies like Heroku.
    """

    def __init__(self, asgi_app):
        self.app = asgi_app
        self._exact_paths: set[str] | None = None

    def _get_exact_paths(self) -> set[str]:
        if self._exact_paths is None:
            self._exact_paths = {
                r.path for r in app.routes if hasattr(r, "path") and isinstance(r.path, str)
            }
        return self._exact_paths

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http":
            path = scope.get("path", "")
            if path and path != "/":
                exact = self._get_exact_paths()
                if path not in exact:
                    alt = path.rstrip("/") if path.endswith("/") else f"{path}/"
                    if alt in exact:
                        scope = dict(scope)
                        scope["path"] = alt
                        if "raw_path" in scope and isinstance(scope["raw_path"], (bytes, bytearray)):
                            scope["raw_path"] = alt.encode("latin-1")
        await self.app(scope, receive, send)


app.add_middleware(LimitRequestBodyMiddleware)
app.add_middleware(SensitiveNoStoreMiddleware)
app.add_middleware(TelemetryMiddleware)
app.add_middleware(TrailingSlashNormalizeMiddleware)

# Setup Sentry (if SENTRY_DSN configured)
if os.getenv("SENTRY_DSN"):
    init_sentry(app)

# Setup rate limiting
limiter = setup_rate_limiting(app)

# Setup centralized error handling
setup_exception_handlers(app)

# CORS middleware MUST be outermost (added last) so every response
# — including errors from inner middleware — gets CORS headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=origin_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Request-Id", "X-Total-Count"],
    max_age=86400,  # 24h — browsers cache preflight so OPTIONS doesn't fly every request
)

@app.get("/")
async def root():
    return {"message": "Welcome to IESA Backend"}


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/health/ready")
async def health_ready():
    """Readiness probe verifying MongoDB reachability."""
    try:
        db = get_database()
        await db.command("ping")
        return {"status": "ready"}
    except Exception as exc:
        return JSONResponse(status_code=503, content={"status": "not_ready", "error": str(exc)[:120]})


@app.get("/health/detailed")
async def health_detailed(user: dict = Depends(_require_permission("system:health"))):
    """Comprehensive system health, telemetry, queues, and diagnostics — super admin only."""
    import sys

    now = datetime.now(timezone.utc)
    day_24h = now - timedelta(hours=24)
    day_7d = now - timedelta(days=7)

    checks: dict = {"timestamp": now.isoformat(), "services": {}}
    db = None
    all_collection_names: list[str] = []

    # 1. MongoDB deep check
    try:
        db = get_database()
        t0 = time.monotonic()
        await db.command("ping")
        latency = round((time.monotonic() - t0) * 1000, 1)
        all_collection_names = await db.list_collection_names()

        db_stats: dict = {}
        try:
            raw_stats = await db.command("dbStats")
            db_stats = {
                "data_size_mb": round(float(raw_stats.get("dataSize", 0)) / (1024 * 1024), 2),
                "storage_size_mb": round(float(raw_stats.get("storageSize", 0)) / (1024 * 1024), 2),
                "index_size_mb": round(float(raw_stats.get("indexSize", 0)) / (1024 * 1024), 2),
                "objects": int(raw_stats.get("objects", 0)),
                "indexes": int(raw_stats.get("indexes", 0)),
            }
        except Exception:
            pass

        server_version = None
        try:
            info = await db.command("buildInfo")
            server_version = info.get("version")
        except Exception:
            pass

        checks["services"]["mongodb"] = {
            "status": "healthy" if latency < 500 else "degraded",
            "latency_ms": latency,
            "collections": len(all_collection_names),
            "version": server_version,
            **db_stats,
        }
    except Exception as e:
        checks["services"]["mongodb"] = {"status": "unhealthy", "error": str(e)[:120]}

    # 2–8. Run independent service checks concurrently (huge latency win)
    async def _check_email():
        try:
            from app.core.email import check_email_health
            email_status = await check_email_health()
            quota = (email_status or {}).get("quota") or {}
            failed_t = int(quota.get("failedToday") or 0)
            blocked_t = int(quota.get("blockedToday") or 0)
            quota_disabled = bool(quota.get("disabled"))

            if not email_status.get("healthy"):
                svc_status = "degraded" if email_status.get("provider") == "console" else "unhealthy"
            elif quota_disabled or failed_t >= 10:
                svc_status = "degraded"
            else:
                svc_status = "healthy"

            return (
                {
                    "status": svc_status,
                    "provider": email_status.get("provider"),
                    "details": email_status,
                },
                failed_t,
                blocked_t,
            )
        except Exception as e:
            return ({"status": "unhealthy", "error": str(e)[:120]}, 0, 0)

    async def _check_cache():
        try:
            from app.core.cache import get_cache_health
            cache_health = await get_cache_health()
            return {
                **cache_health,
                "rate_limiter_backend": "redis" if os.getenv("REDIS_URL") else "memory",
            }
        except Exception as e:
            return {"status": "degraded", "error": str(e)[:120]}

    async def _check_firebase():
        try:
            import firebase_admin
            apps = firebase_admin._apps
            fb_initialized = bool(apps)
            project_id = None
            if fb_initialized:
                default_app = firebase_admin.get_app()
                project_id = default_app.project_id
            return {
                "status": "healthy" if fb_initialized else "unhealthy",
                "initialized": fb_initialized,
                "project_id": project_id,
            }
        except Exception as e:
            return {"status": "degraded", "error": str(e)[:120]}

    async def _check_cloudinary():
        try:
            cld_ok = bool(
                os.getenv("CLOUDINARY_CLOUD_NAME")
                and os.getenv("CLOUDINARY_API_KEY")
                and os.getenv("CLOUDINARY_API_SECRET")
            )
            issues_24h = 0
            issues_7d = 0
            if db is not None and "receiptUploadIssues" in all_collection_names:
                issues_24h, issues_7d = await asyncio.gather(
                    db["receiptUploadIssues"].count_documents({"createdAt": {"$gte": day_24h}}),
                    db["receiptUploadIssues"].count_documents({"createdAt": {"$gte": day_7d}}),
                )
            return {
                "status": "unhealthy" if not cld_ok else ("degraded" if issues_24h >= 5 else "healthy"),
                "configured": cld_ok,
                "receipt_issues_24h": int(issues_24h),
                "receipt_issues_7d": int(issues_7d),
            }
        except Exception as e:
            return {"status": "degraded", "error": str(e)[:120]}

    async def _check_push():
        try:
            from app.routers.push_notifications import is_push_enabled, _VAPID_PRIVATE_SOURCE
            push_enabled = is_push_enabled()
            push_subs_total = 0
            push_users_total = 0
            if db is not None and "push_subscriptions" in all_collection_names:
                push_subs_total = await db["push_subscriptions"].estimated_document_count()
                distinct_uids = await db["push_subscriptions"].distinct("userId")
                push_users_total = len([u for u in distinct_uids if u])
            return {
                "status": "healthy" if push_enabled else "unconfigured",
                "enabled": push_enabled,
                "key_source": _VAPID_PRIVATE_SOURCE,
                "subscriptions": int(push_subs_total),
                "unique_users": int(push_users_total),
            }
        except Exception as e:
            return {"status": "degraded", "error": str(e)[:120]}

    async def _check_drive():
        try:
            drive_configured = bool(os.getenv("DRIVE_ROOT_FOLDER_ID"))
            drive_cache_docs = 0
            if db is not None and "drive_cache" in all_collection_names:
                drive_cache_docs = await db["drive_cache"].estimated_document_count()
            return {
                "status": "healthy" if drive_configured else "unconfigured",
                "configured": drive_configured,
                "cache_entries": int(drive_cache_docs),
            }
        except Exception as e:
            return {"status": "degraded", "error": str(e)[:120]}

    async def _check_payments():
        try:
            p_settings = (await db["platformSettings"].find_one({"_id": "global"})) if db is not None else {}
            p_settings = p_settings or {}
            active_gw = p_settings.get("activePaymentGateway", "bachs")
            online_enabled = p_settings.get("onlinePaymentEnabled", True)
            bachs_ready = bool(os.getenv("BACHS_API_KEY"))
            paystack_ready = bool(os.getenv("PAYSTACK_SECRET_KEY"))
            active_ready = bachs_ready if active_gw == "bachs" else paystack_ready
            tx_failed_24h = 0
            if db is not None and "transactions" in all_collection_names:
                tx_failed_24h = await db["transactions"].count_documents({
                    "status": "failed",
                    "createdAt": {"$gte": day_24h},
                })
            return {
                "status": "healthy" if (active_ready or not online_enabled) else "degraded",
                "online_enabled": bool(online_enabled),
                "active_gateway": active_gw,
                "bachs_configured": bachs_ready,
                "paystack_configured": paystack_ready,
                "failed_tx_24h": int(tx_failed_24h),
            }
        except Exception as e:
            return {"status": "degraded", "error": str(e)[:120]}

    (
        (email_check, email_failed_today, email_blocked_today),
        cache_check,
        firebase_check,
        cloudinary_check,
        push_check,
        drive_check,
        payments_check,
    ) = await asyncio.gather(
        _check_email(),
        _check_cache(),
        _check_firebase(),
        _check_cloudinary(),
        _check_push(),
        _check_drive(),
        _check_payments(),
    )
    checks["services"]["email"] = email_check
    checks["services"]["cache"] = cache_check
    checks["services"]["firebase"] = firebase_check
    checks["services"]["cloudinary"] = cloudinary_check
    checks["services"]["push"] = push_check
    checks["services"]["drive"] = drive_check
    checks["services"]["payments"] = payments_check

    # 9. Background scheduler
    try:
        sched = get_scheduler_health()
        checks["services"]["scheduler"] = sched
    except Exception as e:
        checks["services"]["scheduler"] = {"status": "degraded", "error": str(e)[:120]}

    # Realtime WebSocket counts across all managers
    def _safe_len(fn) -> int:
        try:
            return int(fn())
        except Exception:
            return 0

    ws_notif = _safe_len(lambda: sse.get_ws_stats().get("connections", 0))
    ws_dm = _safe_len(lambda: len(getattr(messages.dm_manager, "active", getattr(messages.dm_manager, "connections", {}))))
    ws_sg = _safe_len(lambda: len(getattr(study_groups.chat_manager, "rooms", getattr(study_groups.chat_manager, "connections", {}))))
    ws_live = _safe_len(lambda: len(getattr(iepod.live_ws_manager, "rooms", getattr(iepod.live_ws_manager, "connections", {}))))
    checks["realtime"] = {
        "notifications_ws": ws_notif,
        "dm_ws": ws_dm,
        "study_group_rooms": ws_sg,
        "iepod_live_rooms": ws_live,
        "total_active": ws_notif + ws_dm + ws_sg + ws_live,
    }

    # HTTP traffic & latency metrics
    lat_list = sorted(_telemetry_state["latencies_ms"])
    total_req = int(_telemetry_state["total_requests"])
    s5 = int(_telemetry_state["status_5xx"])
    avg_ms = round(sum(lat_list) / len(lat_list), 1) if lat_list else 0.0
    p95_idx = int(len(lat_list) * 0.95) - 1 if lat_list else 0
    p95_ms = lat_list[max(0, p95_idx)] if lat_list else 0.0
    slowest_routes = sorted(
        [
            {
                "route": r_key,
                "count": int(s["count"]),
                "avg_ms": round(s["total_ms"] / s["count"], 1) if s["count"] else 0.0,
                "max_ms": round(s["max_ms"], 1),
                "errors_5xx": int(s["errors_5xx"]),
            }
            for r_key, s in _telemetry_state["route_stats"].items()
            if s["count"] > 0
        ],
        key=lambda item: item["avg_ms"],
        reverse=True,
    )[:8]

    checks["traffic"] = {
        "uptime_seconds": int(time.monotonic() - APP_STARTED_MONO),
        "started_at": APP_STARTED_AT.isoformat(),
        "total_requests": total_req,
        "status_2xx": int(_telemetry_state["status_2xx"]),
        "status_4xx": int(_telemetry_state["status_4xx"]),
        "status_5xx": s5,
        "error_rate_5xx_pct": round((s5 / total_req) * 100, 2) if total_req > 0 else 0.0,
        "avg_latency_ms": avg_ms,
        "p95_latency_ms": p95_ms,
        "recent_5xx_errors": list(_telemetry_state["recent_5xx"]),
        "slowest_routes": slowest_routes,
    }

    # Operational queue backlogs (actionable!)
    if db is not None:
        async def _safe_count(coll_name: str, query: dict) -> int:
            if coll_name not in all_collection_names:
                return 0
            try:
                return int(await db[coll_name].count_documents(query))
            except Exception:
                return 0

        (
            pending_transfers,
            open_reports,
            unread_contacts,
            pending_alumni,
            pending_resources,
            pending_team_apps,
            receipt_issues_24h,
        ) = await asyncio.gather(
            _safe_count("bankTransfers", {"status": "pending"}),
            _safe_count("dm_reports", {"status": {"$ne": "reviewed"}}),
            _safe_count("contact_messages", {"status": {"$in": ["unread", "new", None]}}),
            _safe_count("users", {"currentLevel": {"$regex": "^alumni$", "$options": "i"}, "alumniVerificationStatus": "pending"}),
            _safe_count("resources", {"isApproved": False}),
            _safe_count("unit_applications", {"status": "pending"}),
            _safe_count("receiptUploadIssues", {"createdAt": {"$gte": day_24h}}),
        )
        checks["queues"] = {
            "pending_bank_transfers": pending_transfers,
            "open_moderation_reports": open_reports,
            "unread_contact_messages": unread_contacts,
            "pending_alumni_verifications": pending_alumni,
            "pending_resources": pending_resources,
            "pending_team_applications": pending_team_apps,
            "receipt_issues_24h": receipt_issues_24h,
            "email_failed_today": email_failed_today,
            "email_blocked_today": email_blocked_today,
        }

        # Cached, bounded-concurrency collection counts across all real collections
        from app.core.cache import cache_get as _cache_get, cache_set as _cache_set
        cached_collections = await _cache_get("health:collections")
        if isinstance(cached_collections, dict):
            checks["collections"] = cached_collections
        else:
            sem = asyncio.Semaphore(20)

            async def _count_coll(coll_name: str) -> tuple[str, int]:
                async with sem:
                    try:
                        return coll_name, int(await db[coll_name].estimated_document_count())
                    except Exception:
                        return coll_name, -1

            pairs = await asyncio.gather(*(_count_coll(n) for n in sorted(all_collection_names)))
            collection_stats = {k: v for k, v in pairs}
            await _cache_set("health:collections", collection_stats, ttl=30)
            checks["collections"] = collection_stats

    # Host / runtime system info
    disk_free_gb = None
    disk_used_pct = None
    try:
        usage = shutil.disk_usage(os.getcwd())
        disk_free_gb = round(usage.free / (1024 ** 3), 2)
        disk_used_pct = round((usage.used / usage.total) * 100, 1) if usage.total else None
    except Exception:
        pass

    checks["system"] = {
        "python_version": sys.version.split()[0],
        "environment": os.getenv("ENVIRONMENT", "development"),
        "cpu_count": os.cpu_count(),
        "memory_rss_mb": _get_memory_rss_mb(),
        "disk_free_gb": disk_free_gb,
        "disk_used_pct": disk_used_pct,
        "sentry_enabled": bool(os.getenv("SENTRY_DSN")),
    }

    # Overall status (critical services failing = unhealthy; optional services degraded = degraded)
    critical = ["mongodb", "firebase"]
    if any(checks["services"].get(k, {}).get("status") == "unhealthy" for k in critical):
        checks["overall"] = "unhealthy"
    elif any(s.get("status") in ("unhealthy", "degraded") for s in checks["services"].values()):
        checks["overall"] = "degraded"
    else:
        checks["overall"] = "healthy"

    return checks


@app.get("/health/email")
async def email_health(user: dict = Depends(_require_permission("system:health"))):
    """Email service diagnostic — super admin only."""
    from app.core.email import check_email_health
    return await check_email_health()

# Register routers with versioned API prefix
app.include_router(auth.router)  # Auth: register, login, refresh, logout
app.include_router(users.router)
app.include_router(students.router)  # Already has /api/v1/students prefix
app.include_router(sessions.router)
app.include_router(enrollments.router)
app.include_router(roles.router)
app.include_router(payments.router)
app.include_router(events.router)
app.include_router(announcements.router)
app.include_router(iesa_ai.router)  # IESA AI Assistant
app.include_router(resources.router)  # Resource Library
app.include_router(timetable.router)  # Timetable System
app.include_router(paystack.router)  # Paystack Payment Integration
app.include_router(bachs.router)     # Bachs Payment Integration
app.include_router(audit_logs.router)  # Audit Logs (Admin Only)
app.include_router(study_groups.router)  # Study Group Finder
app.include_router(press.router)  # Association Press / Blog
app.include_router(team_applications.router)  # Team Applications
app.include_router(teams.router)              # Teams Management
app.include_router(academic_calendar.router)  # Academic Calendar Events
app.include_router(timp.router)  # TIMP Mentoring Project
app.include_router(bank_transfers.router)  # Bank Transfer Payments
app.include_router(settings.router)        # Platform Settings (admin toggles)
app.include_router(contact_messages.router) # Public Contact Form Messages
app.include_router(iepod.router)            # IEPOD Professional Development Hub
app.include_router(admin_stats.router)       # Admin Dashboard Stats (aggregated)
app.include_router(analytics.router)         # Early Warning Analytics
app.include_router(campaigns.router)         # Automated Drip Campaigns
app.include_router(treasury.router)          # Treasury Management
app.include_router(student_dashboard.router) # Student Dashboard Stats (aggregated)
app.include_router(sse.router)               # Real-time SSE notifications
app.include_router(notifications.router)     # In-app Notification System
app.include_router(search.router)              # Global Search
app.include_router(growth.router)              # Growth Hub Tools (personal data)

app.include_router(messages.router)            # Student Direct Messages
app.include_router(messages._admin_router)     # Admin Message Reports & Mutes
app.include_router(messages._ws_router)        # Messages WebSocket (no HTTTPBearer dep)
app.include_router(study_groups._ws_router)    # Study Groups WebSocket (no HTTPBearer dep)
app.include_router(iepod._ws_router)           # IEPOD Live Quiz WebSocket (no HTTPBearer dep)
app.include_router(class_rep.router)             # Class Rep Portal
app.include_router(team_head.router)               # Team Head Portal
app.include_router(push_notifications.router)        # Web Push Notifications
app.include_router(drive.router)                       # Google Drive Resource Browser
app.include_router(alumni.router, prefix="/api/v1/alumni", tags=["alumni"])
app.include_router(placements.router)                # IT & SIWES Placement Directory
app.include_router(resend_inbox.webhook_router)      # Resend Inbound & All-Events Webhook
app.include_router(resend_inbox.admin_router)        # Admin Domain Inbox & Events API

@app.get("/api/protected")
async def protected_route(user_data: dict = Depends(verify_token)):
    return {
        "message": "You are authenticated!",
        "user_id": user_data.get("sub"),
        "email": user_data.get("email")
    }

