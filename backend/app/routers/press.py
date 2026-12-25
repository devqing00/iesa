"""
Press Router — Association Blog / Press Team

Public endpoints (no auth):
  GET  /api/v1/press/published          — published articles list
  GET  /api/v1/press/published/{slug}   — single published article (deduped views, optional auth for like state)

Author endpoints (press team member):
  GET  /api/v1/press/my-articles        — author's own articles
  POST /api/v1/press/                   — create article (draft)
  PUT  /api/v1/press/{id}               — update draft/revision article
  POST /api/v1/press/{id}/submit        — submit for review
  DEL  /api/v1/press/{id}               — delete own draft

Reviewer / Press-Head endpoints:
  GET  /api/v1/press/review-queue       — articles awaiting review
  GET  /api/v1/press/all                — all articles (any status)
  POST /api/v1/press/{id}/start-review  — mark as in_review
  POST /api/v1/press/{id}/approve       — approve article
  POST /api/v1/press/{id}/reject        — reject article
  POST /api/v1/press/{id}/request-revision — request changes + feedback
  POST /api/v1/press/{id}/feedback      — add feedback comment
  POST /api/v1/press/{id}/publish       — flip approved → published
  POST /api/v1/press/{id}/unpublish     — unpublish (back to approved)
  POST /api/v1/press/{id}/archive       — archive an article

Like (any authenticated user):
  POST /api/v1/press/{id}/like          — toggle like on published article
"""

from fastapi import APIRouter, HTTPException, Depends, status, Query, UploadFile, File, Request
from typing import List, Optional
from datetime import datetime, timedelta, timezone
from bson import ObjectId
import hashlib
import re

from app.models.press import (
    Article, ArticleCreate, ArticleUpdate,
    ArticlePublic, Feedback, FeedbackCreate,
)
from app.db import get_database
from app.core.security import get_current_user, verify_token, verify_firebase_id_token_raw
from app.core.sanitization import sanitize_html, validate_no_scripts
from app.core.audit import AuditLogger
from app.routers.notifications import create_notification

router = APIRouter(prefix="/api/v1/press", tags=["Press"])


def _validate_oid(value: str, label: str = "article ID"):
    """Raise 400 if value is not a valid MongoDB ObjectId."""
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")


# ─── Helpers ────────────────────────────────────────────

def _slugify(text: str) -> str:
    """Generate URL-friendly slug from title."""
    slug = text.lower().strip()
    slug = re.sub(r"[^\w\s-]", "", slug)
    slug = re.sub(r"[\s_]+", "-", slug)
    slug = re.sub(r"-+", "-", slug)
    return slug[:120]


async def _is_strict_super_admin(user: dict, db) -> bool:
    """Strictly True ONLY for super_admin — excludes regular admin, president, and all other roles."""
    if not isinstance(user, dict):
        return False
    if str(user.get("role") or "").lower() in ("super_admin", "superadmin"):
        return True
    user_id = str(user.get("_id") or user.get("id") or "")
    if not user_id:
        return False
    id_variants: list = [user_id]
    if ObjectId.is_valid(user_id):
        id_variants.append(ObjectId(user_id))
    role_doc = await db["roles"].find_one({
        "userId": {"$in": id_variants},
        "position": "super_admin",
        "isActive": True,
    })
    return bool(role_doc)


async def _check_press_member(user: dict, db) -> bool:
    """Check if user is a press team member in the active session."""
    return await _has_press_capability(
        user,
        db,
        ["press:create", "press:edit", "press:review", "press:publish", "press:manage"],
        allow_press_position_fallback=True,
    )


async def _has_press_capability(
    user: dict,
    db,
    required_permissions: list[str],
    allow_press_position_fallback: bool = False,
) -> bool:
    """Check whether user has any required press capability across all active-session roles."""
    # Top-level platform admins / super admins always have full press access
    if user.get("role") in ("admin", "super_admin"):
        return True

    roles = db["roles"]
    sessions = db["sessions"]

    active_session = await sessions.find_one({"isActive": True})
    if not active_session:
        return False
    session_id = str(active_session.get("_id"))

    user_id_variants: list = [user["_id"]]
    if isinstance(user["_id"], str) and ObjectId.is_valid(user["_id"]):
        user_id_variants.append(ObjectId(user["_id"]))

    cursor = roles.find({
        "userId": {"$in": user_id_variants},
        "sessionId": session_id,
        "isActive": True,
    })
    user_roles = await cursor.to_list(length=50)
    if not user_roles:
        return False

    for role_doc in user_roles:
        position = str(role_doc.get("position", "")).lower()
        if position in ("super_admin", "admin"):
            return True

        permissions = role_doc.get("permissions") or []
        if any(permission in permissions for permission in required_permissions):
            return True

        if allow_press_position_fallback and "press" in position:
            return True

    return False


async def _check_press_head(user: dict, db) -> bool:
    """Check if user has press-admin access in active session."""
    return await _has_press_capability(user, db, ["press:review", "press:publish", "press:manage"])


async def _check_press_reviewer(user: dict, db) -> bool:
    """Check if user can execute review workflow actions."""
    return await _has_press_capability(user, db, ["press:review", "press:manage"])


async def _check_press_publisher(user: dict, db) -> bool:
    """Check if user can publish/unpublish content."""
    return await _has_press_capability(user, db, ["press:publish", "press:manage"])


async def _check_press_manager(user: dict, db) -> bool:
    """Check if user can perform management actions like archive."""
    return await _has_press_capability(user, db, ["press:manage"])


def _article_dict(doc: dict) -> dict:
    """Convert MongoDB document to serialisable dict."""
    doc["_id"] = str(doc["_id"])
    # Ensure authorId is a string (may be ObjectId from older documents)
    if "authorId" in doc and not isinstance(doc["authorId"], str):
        doc["authorId"] = str(doc["authorId"])
    return doc


async def _audit_press_access_denied(
    request: Request,
    user: dict,
    endpoint: str,
    required_permissions: list[str],
):
    await AuditLogger.log(
        action="press.access_denied",
        actor_id=user.get("_id", ""),
        actor_email=user.get("email", "unknown"),
        resource_type="press",
        details={
            "endpoint": endpoint,
            "requiredPermissions": required_permissions,
        },
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )


# ══════════════════════════════════════════════════════════
# PUBLIC ENDPOINTS (no auth required)
# ══════════════════════════════════════════════════════════

@router.get("/published", response_model=List[ArticlePublic])
async def list_published_articles(
    category: Optional[str] = None,
    tag: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=50),
):
    """List all published articles (public, no auth)."""
    db = get_database()
    articles = db["press_articles"]

    query: dict = {"status": "published"}
    if category:
        query["category"] = category
    if tag:
        query["tags"] = tag
    if search:
        escaped = re.escape(search)
        query["$or"] = [
            {"title": {"$regex": escaped, "$options": "i"}},
            {"excerpt": {"$regex": escaped, "$options": "i"}},
            {"tags": {"$regex": escaped, "$options": "i"}},
        ]

    cursor = articles.find(query).sort("publishedAt", -1).skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    return [_article_dict(d) for d in docs]


@router.get("/published/{slug}")
async def get_published_article(slug: str, request: Request):
    """Get a single published article by slug (public, no auth). Increments view count once per visitor per hour."""
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"slug": slug, "status": "published"})
    if not doc:
        raise HTTPException(status_code=404, detail="Article not found")

    # ── View-count dedup: one view per IP+UA per article per hour ──
    client_ip = request.client.host if request.client else "unknown"
    user_agent = request.headers.get("user-agent", "")
    fingerprint = hashlib.sha256(f"{client_ip}:{user_agent}".encode()).hexdigest()[:16]

    article_views = db["article_views"]
    one_hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = await article_views.find_one({
        "articleId": doc["_id"],
        "fingerprint": fingerprint,
        "viewedAt": {"$gte": one_hour_ago},
    })

    if not recent:
        await articles.update_one({"_id": doc["_id"]}, {"$inc": {"viewCount": 1}})
        doc["viewCount"] = doc.get("viewCount", 0) + 1
        await article_views.insert_one({
            "articleId": doc["_id"],
            "fingerprint": fingerprint,
            "viewedAt": datetime.now(timezone.utc),
        })

    # ── Build response ──
    result = _article_dict(doc)
    liked_by = result.pop("likedBy", []) or []

    # If caller is authenticated, include their like state
    # liked_by stores string IDs (get_current_user stringifies _id before saving)
    # so compare user_id as string, not ObjectId
    auth_header = request.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        try:
            token_data = await verify_firebase_id_token_raw(auth_header.split(" ", 1)[1])
            user_id = token_data.get("sub")  # always a string (str(ObjectId))
            if user_id:
                liked_by_strs = [str(x) for x in liked_by]
                result["userHasLiked"] = user_id in liked_by_strs
        except Exception:
            pass  # Invalid token — serve as unauthenticated

    return result


# ══════════════════════════════════════════════════════════
# AUTHOR ENDPOINTS (press team members)
# ══════════════════════════════════════════════════════════

# ══════════════════════════════════════════════════════════
# ACCESS / CAPABILITY CHECK (avoids 403 polling noise)
# ══════════════════════════════════════════════════════════

@router.get("/me/access")
async def get_my_press_access(user: dict = Depends(get_current_user)):
    """Return the current user's press capabilities cleanly without triggering 403s."""
    db = get_database()
    is_super_admin = await _is_strict_super_admin(user, db)
    is_member = await _check_press_member(user, db)
    can_review = await _check_press_reviewer(user, db)
    can_publish = await _check_press_publisher(user, db)
    can_manage = await _check_press_manager(user, db)
    is_head = can_review or can_publish or can_manage
    return {
        "isMember": is_member or is_head or is_super_admin,
        "isHead": is_head or is_super_admin,
        "canReview": can_review or is_super_admin,
        "canPublish": can_publish or is_super_admin,
        "canManage": can_manage or is_super_admin,
        "isSuperAdmin": is_super_admin,
    }


@router.get("/my-articles", response_model=List[Article])
async def list_my_articles(
    request: Request,
    article_status: Optional[str] = Query(None, alias="status"),
    user: dict = Depends(get_current_user),
):
    """List articles authored by the current user."""
    db = get_database()
    articles = db["press_articles"]

    is_member = await _check_press_member(user, db)
    if not is_member:
        await _audit_press_access_denied(request, user, "/my-articles", ["press:create", "press:edit", "press:review", "press:publish", "press:manage"])
        raise HTTPException(status_code=403, detail="You are not a press team member")

    query: dict = {"authorId": user["_id"]}
    if article_status:
        query["status"] = article_status

    cursor = articles.find(query).sort("updatedAt", -1)
    docs = await cursor.to_list(length=100)
    return [_article_dict(d) for d in docs]


@router.post("/", response_model=Article, status_code=201)
async def create_article(
    payload: ArticleCreate,
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Create a new draft article."""
    db = get_database()
    articles = db["press_articles"]

    is_member = await _check_press_member(user, db)
    if not is_member:
        await _audit_press_access_denied(request, user, "/", ["press:create", "press:edit", "press:review", "press:publish", "press:manage"])
        raise HTTPException(status_code=403, detail="You are not a press team member")

    # Sanitize
    if not validate_no_scripts(payload.title):
        raise HTTPException(400, "Invalid characters in title")
    clean_content = sanitize_html(payload.content)

    # Generate unique slug
    base_slug = _slugify(payload.title)
    slug = base_slug
    counter = 1
    while await articles.find_one({"slug": slug}):
        slug = f"{base_slug}-{counter}"
        counter += 1

    now = datetime.now(timezone.utc)
    author_name = f"{user.get('firstName', '')} {user.get('lastName', '')}".strip() or user.get("email", "Author")

    doc = {
        "title": payload.title,
        "content": clean_content,
        "excerpt": payload.excerpt or "",
        "category": payload.category,
        "tags": payload.tags or [],
        "coverImageUrl": payload.coverImageUrl,
        "slug": slug,
        "authorId": user["_id"],
        "authorName": author_name,
        "authorProfilePicture": user.get("profilePictureUrl"),
        "status": "draft",
        "feedback": [],
        "viewCount": 0,
        "likeCount": 0,
        "likedBy": [],
        "publishedAt": None,
        "submittedAt": None,
        "reviewedAt": None,
        "createdAt": now,
        "updatedAt": now,
    }
    result = await articles.insert_one(doc)
    doc["_id"] = str(result.inserted_id)

    await AuditLogger.log(
        action="press.created",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=doc["_id"],
        details={"title": doc.get("title"), "status": "draft"},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return doc


@router.put("/{article_id}", response_model=Article)
async def update_article(
    article_id: str,
    payload: ArticleUpdate,
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Update own article (only while draft or revision_requested)."""
    _validate_oid(article_id)
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["authorId"] != user["_id"]:
        raise HTTPException(403, "Not your article")
    if doc["status"] not in ("draft", "revision_requested"):
        raise HTTPException(400, f"Cannot edit article in '{doc['status']}' status")

    updates: dict = {"updatedAt": datetime.now(timezone.utc)}
    for field in ("title", "content", "excerpt", "category", "tags", "coverImageUrl"):
        val = getattr(payload, field, None)
        if val is not None:
            if field == "content":
                val = sanitize_html(val)
            if field == "title":
                if not validate_no_scripts(val):
                    raise HTTPException(400, "Invalid characters in title")
            updates[field] = val

    # Re-generate slug if title changed
    if "title" in updates:
        base_slug = _slugify(updates["title"])
        slug = base_slug
        counter = 1
        while True:
            existing = await articles.find_one({"slug": slug, "_id": {"$ne": ObjectId(article_id)}})
            if not existing:
                break
            slug = f"{base_slug}-{counter}"
            counter += 1
        updates["slug"] = slug

    await articles.update_one({"_id": ObjectId(article_id)}, {"$set": updates})
    updated = await articles.find_one({"_id": ObjectId(article_id)})
    if not updated:
        raise HTTPException(404, "Article not found")

    await AuditLogger.log(
        action="press.updated",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": updated.get("title"), "status": updated.get("status")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return _article_dict(updated)


@router.post("/upload-cover")
async def upload_cover_image(
    request: Request,
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    """Upload a cover image for a press article. Returns the Cloudinary URL."""
    from app.utils.cloudinary_config import upload_press_cover
    import uuid

    # Validate file type
    allowed_types = {"image/jpeg", "image/png", "image/webp", "image/gif"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, WebP, and GIF images are allowed")

    # Validate file size (5MB)
    contents = await file.read()
    if len(contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File must be under 5MB")

    # Check press membership
    db = get_database()
    if not await _check_press_member(user, db):
        await _audit_press_access_denied(request, user, "/upload-cover", ["press:create", "press:edit", "press:review", "press:publish", "press:manage"])
        raise HTTPException(status_code=403, detail="Only press team members can upload cover images")

    ext = file.filename.rsplit(".", 1)[-1] if file.filename and "." in file.filename else "jpg"
    temp_id = str(uuid.uuid4())[:12]
    image_url = await upload_press_cover(contents, temp_id, ext)
    if not image_url:
        raise HTTPException(status_code=500, detail="Failed to upload image")

    await AuditLogger.log(
        action="press.cover_uploaded",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_asset",
        details={"filename": file.filename, "contentType": file.content_type},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {"url": image_url}


@router.post("/{article_id}/submit")
async def submit_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Submit article for review (draft or revision_requested → submitted)."""
    _validate_oid(article_id)
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["authorId"] != user["_id"]:
        raise HTTPException(403, "Not your article")
    if doc["status"] not in ("draft", "revision_requested"):
        raise HTTPException(400, f"Cannot submit from '{doc['status']}' status")

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "submitted", "submittedAt": datetime.now(timezone.utc), "updatedAt": datetime.now(timezone.utc)}},
    )

    await AuditLogger.log(
        action="press.submitted",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title"), "fromStatus": doc.get("status"), "toStatus": "submitted"},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {"message": "Article submitted for review", "status": "submitted"}


@router.post("/{article_id}/withdraw")
async def withdraw_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Withdraw a submitted article back to draft before editorial review begins."""
    _validate_oid(article_id)
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["authorId"] != user["_id"]:
        raise HTTPException(403, "Not your article")
    if doc["status"] != "submitted":
        raise HTTPException(400, f"Can only withdraw submitted articles (current: '{doc['status']}')")

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "draft", "updatedAt": datetime.now(timezone.utc)}},
    )

    await AuditLogger.log(
        action="press.withdrawn",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title"), "fromStatus": "submitted", "toStatus": "draft"},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {"message": "Submission withdrawn back to draft", "status": "draft"}


@router.delete("/{article_id}")
async def delete_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Delete own draft article."""
    _validate_oid(article_id)
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["authorId"] != user["_id"]:
        raise HTTPException(403, "Not your article")
    if doc["status"] not in ("draft", "rejected"):
        raise HTTPException(400, "Can only delete drafts or rejected articles")

    await articles.delete_one({"_id": ObjectId(article_id)})

    await AuditLogger.log(
        action="press.deleted",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title"), "status": doc.get("status")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {"message": "Article deleted"}


# ══════════════════════════════════════════════════════════
# REVIEWER / PRESS HEAD ENDPOINTS
# ══════════════════════════════════════════════════════════

@router.get("/review-queue", response_model=List[Article])
async def get_review_queue(request: Request, user: dict = Depends(get_current_user)):
    """Get all articles awaiting review (submitted + in_review)."""
    db = get_database()
    is_head = await _check_press_head(user, db)
    if not is_head:
        await _audit_press_access_denied(request, user, "/review-queue", ["press:review", "press:publish", "press:manage"])
        raise HTTPException(403, "Press head permissions required")

    articles = db["press_articles"]
    cursor = articles.find({"status": {"$in": ["submitted", "in_review"]}}).sort("submittedAt", 1)
    docs = await cursor.to_list(length=100)
    return [_article_dict(d) for d in docs]


@router.get("/all", response_model=List[Article])
async def get_all_articles(
    request: Request,
    article_status: Optional[str] = Query(None, alias="status"),
    user: dict = Depends(get_current_user),
):
    """Get all articles (any status). Press head / admin only."""
    db = get_database()
    is_head = await _check_press_head(user, db)
    if not is_head:
        await _audit_press_access_denied(request, user, "/all", ["press:review", "press:publish", "press:manage"])
        raise HTTPException(403, "Press head permissions required")

    articles = db["press_articles"]
    query: dict = {}
    if article_status:
        query["status"] = article_status

    cursor = articles.find(query).sort("updatedAt", -1)
    docs = await cursor.to_list(length=200)
    return [_article_dict(d) for d in docs]


# ══════════════════════════════════════════════════════════
# STATS (press head) — MUST be before /{article_id} to avoid route shadowing
# ══════════════════════════════════════════════════════════

@router.get("/stats/overview")
async def press_stats(request: Request, user: dict = Depends(get_current_user)):
    """Get press dashboard stats."""
    db = get_database()
    is_head = await _check_press_head(user, db)
    if not is_head:
        await _audit_press_access_denied(request, user, "/stats/overview", ["press:review", "press:publish", "press:manage"])
        raise HTTPException(403, "Press head permissions required")

    articles = db["press_articles"]

    pipeline = [
        {"$group": {"_id": "$status", "count": {"$sum": 1}}},
    ]
    status_counts = {}
    async for doc in articles.aggregate(pipeline):
        status_counts[doc["_id"]] = doc["count"]

    total_views = 0
    total_likes = 0
    async for doc in articles.find({"status": "published"}, {"viewCount": 1, "likeCount": 1}):
        total_views += doc.get("viewCount", 0)
        total_likes += doc.get("likeCount", 0)

    return {
        "statusCounts": status_counts,
        "totalPublished": status_counts.get("published", 0),
        "totalDrafts": status_counts.get("draft", 0),
        "pendingReview": status_counts.get("submitted", 0) + status_counts.get("in_review", 0),
        "totalViews": total_views,
        "totalLikes": total_likes,
    }


@router.get("/{article_id}", response_model=Article)
async def get_article_detail(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Get single article detail — author can see own, head can see any."""
    _validate_oid(article_id)
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")

    is_head = await _check_press_head(user, db)
    if doc["authorId"] != user["_id"] and not is_head:
        await _audit_press_access_denied(request, user, f"/{article_id}", ["author:self", "press:review", "press:publish", "press:manage"])
        raise HTTPException(403, "Access denied")

    return _article_dict(doc)


@router.post("/{article_id}/start-review")
async def start_review(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Mark submitted article as in_review."""
    _validate_oid(article_id)
    db = get_database()
    is_reviewer = await _check_press_reviewer(user, db)
    if not is_reviewer:
        await _audit_press_access_denied(request, user, f"/{article_id}/start-review", ["press:review", "press:manage"])
        raise HTTPException(403, "Press review permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] != "submitted":
        raise HTTPException(400, f"Article is '{doc['status']}', expected 'submitted'")

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "in_review", "updatedAt": datetime.now(timezone.utc)}},
    )

    await AuditLogger.log(
        action="press.review_started",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        resource_label=doc.get("title"),
        details={"title": doc.get("title"), "fromStatus": "submitted", "toStatus": "in_review"},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {"message": "Article is now in review", "status": "in_review"}


@router.post("/{article_id}/approve")
async def approve_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Approve article (submitted/in_review → approved)."""
    _validate_oid(article_id)
    db = get_database()
    is_reviewer = await _check_press_reviewer(user, db)
    if not is_reviewer:
        await _audit_press_access_denied(request, user, f"/{article_id}/approve", ["press:review", "press:manage"])
        raise HTTPException(403, "Press review permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] not in ("submitted", "in_review"):
        raise HTTPException(400, f"Cannot approve from '{doc['status']}' status")

    reviewer_name = f"{user.get('firstName', '')} {user.get('lastName', '')}".strip() or "Reviewer"
    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "approved", "reviewedAt": datetime.now(timezone.utc), "updatedAt": datetime.now(timezone.utc)}},
    )
    
    await AuditLogger.log(
        action="press.approved",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    # Notify the author
    author_id = str(doc.get("authorId", ""))
    if author_id:
        await create_notification(
            user_id=author_id,
            type="press",
            title="Article Approved",
            message=f'Your article "{doc.get("title", "Untitled")}" has been approved.',
            link="/dashboard/press",
            related_id=article_id,
            category="press",
        )

    return {"message": "Article approved", "status": "approved"}


@router.post("/{article_id}/reject")
async def reject_article(
    article_id: str,
    payload: FeedbackCreate,
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Reject article with reason."""
    _validate_oid(article_id)
    db = get_database()
    is_reviewer = await _check_press_reviewer(user, db)
    if not is_reviewer:
        await _audit_press_access_denied(request, user, f"/{article_id}/reject", ["press:review", "press:manage"])
        raise HTTPException(403, "Press review permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] not in ("submitted", "in_review"):
        raise HTTPException(400, f"Cannot reject from '{doc['status']}' status")

    reviewer_name = f"{user.get('firstName', '')} {user.get('lastName', '')}".strip() or "Reviewer"
    fb = Feedback(
        reviewerId=user["_id"],
        reviewerName=reviewer_name,
        message=payload.message,
    )

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {
            "$set": {"status": "rejected", "reviewedAt": datetime.now(timezone.utc), "updatedAt": datetime.now(timezone.utc)},
            "$push": {"feedback": fb.model_dump()},
        },
    )
    
    await AuditLogger.log(
        action="press.rejected",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title"), "reason": payload.message},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    # Notify the author
    author_id = str(doc.get("authorId", ""))
    if author_id:
        await create_notification(
            user_id=author_id,
            type="press",
            title="Article Rejected",
            message=f'Your article "{doc.get("title", "Untitled")}" was rejected. Check feedback for details.',
            link="/dashboard/press",
            related_id=article_id,
            category="press",
        )

    return {"message": "Article rejected", "status": "rejected"}


@router.post("/{article_id}/request-revision")
async def request_revision(
    article_id: str,
    payload: FeedbackCreate,
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Request revisions with feedback (submitted/in_review → revision_requested)."""
    _validate_oid(article_id)
    db = get_database()
    is_reviewer = await _check_press_reviewer(user, db)
    if not is_reviewer:
        await _audit_press_access_denied(request, user, f"/{article_id}/request-revision", ["press:review", "press:manage"])
        raise HTTPException(403, "Press review permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] not in ("submitted", "in_review"):
        raise HTTPException(400, f"Cannot request revision from '{doc['status']}' status")

    reviewer_name = f"{user.get('firstName', '')} {user.get('lastName', '')}".strip() or "Reviewer"
    fb = Feedback(
        reviewerId=user["_id"],
        reviewerName=reviewer_name,
        message=payload.message,
    )

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {
            "$set": {"status": "revision_requested", "updatedAt": datetime.now(timezone.utc)},
            "$push": {"feedback": fb.model_dump()},
        },
    )

    await AuditLogger.log(
        action="press.revision_requested",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title"), "message": payload.message},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    # Notify the author
    author_id = str(doc.get("authorId", ""))
    if author_id:
        await create_notification(
            user_id=author_id,
            type="press",
            title="Revision Requested",
            message=f'Your article "{doc.get("title", "Untitled")}" needs revisions. Check feedback for details.',
            link="/dashboard/press",
            related_id=article_id,
            category="press",
        )

    return {"message": "Revision requested — author has been notified", "status": "revision_requested"}


@router.post("/{article_id}/feedback")
async def add_feedback(
    article_id: str,
    payload: FeedbackCreate,
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Add a feedback comment (head can post on any status)."""
    _validate_oid(article_id)
    db = get_database()
    is_reviewer = await _check_press_reviewer(user, db)
    if not is_reviewer:
        await _audit_press_access_denied(request, user, f"/{article_id}/feedback", ["press:review", "press:manage"])
        raise HTTPException(403, "Press review permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")

    reviewer_name = f"{user.get('firstName', '')} {user.get('lastName', '')}".strip() or "Reviewer"
    fb = Feedback(
        reviewerId=user["_id"],
        reviewerName=reviewer_name,
        message=payload.message,
    )

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {
            "$push": {"feedback": fb.model_dump()},
            "$set": {"updatedAt": datetime.now(timezone.utc)},
        },
    )

    await AuditLogger.log(
        action="press.feedback_added",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title"), "message": payload.message},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    return {"message": "Feedback added"}


@router.post("/{article_id}/publish")
async def publish_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Publish an approved article to the public blog."""
    _validate_oid(article_id)
    db = get_database()
    is_publisher = await _check_press_publisher(user, db)
    if not is_publisher:
        await _audit_press_access_denied(request, user, f"/{article_id}/publish", ["press:publish", "press:manage"])
        raise HTTPException(403, "Press publish permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] != "approved":
        raise HTTPException(400, f"Can only publish approved articles (current: '{doc['status']}')")

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "published", "publishedAt": datetime.now(timezone.utc), "updatedAt": datetime.now(timezone.utc)}},
    )
    
    await AuditLogger.log(
        action="press.published",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    # Notify the author that their article is now live
    author_id = str(doc.get("authorId", ""))
    if author_id:
        slug = doc.get("slug")
        await create_notification(
            user_id=author_id,
            type="press",
            title="Article Published!",
            message=f'Your article "{doc.get("title", "Untitled")}" is now live on IESA Press.',
            link=f"/blog/{slug}" if slug else "/dashboard/press",
            related_id=article_id,
            category="press",
        )

    return {"message": "Article is now live!", "status": "published"}


@router.post("/{article_id}/unpublish")
async def unpublish_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Take article off public blog (back to approved)."""
    _validate_oid(article_id)
    db = get_database()
    is_publisher = await _check_press_publisher(user, db)
    if not is_publisher:
        await _audit_press_access_denied(request, user, f"/{article_id}/unpublish", ["press:publish", "press:manage"])
        raise HTTPException(403, "Press publish permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] != "published":
        raise HTTPException(400, "Article is not published")

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "approved", "updatedAt": datetime.now(timezone.utc)}},
    )

    await AuditLogger.log(
        action="press.unpublished",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    return {"message": "Article unpublished", "status": "approved"}


@router.post("/{article_id}/archive")
async def archive_article(article_id: str, request: Request, user: dict = Depends(get_current_user)):
    """Archive an article."""
    _validate_oid(article_id)
    db = get_database()
    is_manager = await _check_press_manager(user, db)
    if not is_manager:
        await _audit_press_access_denied(request, user, f"/{article_id}/archive", ["press:manage"])
        raise HTTPException(403, "Press manage permissions required")

    articles = db["press_articles"]
    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")

    await articles.update_one(
        {"_id": ObjectId(article_id)},
        {"$set": {"status": "archived", "updatedAt": datetime.now(timezone.utc)}},
    )
    
    await AuditLogger.log(
        action="press.archived",
        actor_id=user["_id"],
        actor_email=user.get("email", "unknown"),
        resource_type="press_article",
        resource_id=article_id,
        details={"title": doc.get("title")},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    return {"message": "Article archived", "status": "archived"}


# ══════════════════════════════════════════════════════════
# LIKE / ENGAGEMENT (any authenticated user)
# ══════════════════════════════════════════════════════════

@router.post("/{article_id}/like")
async def toggle_like(article_id: str, user: dict = Depends(get_current_user)):
    """Toggle like on a published article."""
    _validate_oid(article_id)
    db = get_database()
    articles = db["press_articles"]

    doc = await articles.find_one({"_id": ObjectId(article_id)})
    if not doc:
        raise HTTPException(404, "Article not found")
    if doc["status"] != "published":
        raise HTTPException(400, "Can only like published articles")

    liked_by = doc.get("likedBy", [])
    if user["_id"] in liked_by:
        # Unlike — prevent negative likeCount
        new_count = max(0, doc.get("likeCount", 1) - 1)
        await articles.update_one(
            {"_id": ObjectId(article_id)},
            {"$pull": {"likedBy": user["_id"]}, "$set": {"likeCount": new_count}},
        )
        return {"liked": False, "likeCount": new_count}
    else:
        # Like
        await articles.update_one(
            {"_id": ObjectId(article_id)},
            {"$push": {"likedBy": user["_id"]}, "$inc": {"likeCount": 1}},
        )
        return {"liked": True, "likeCount": doc.get("likeCount", 0) + 1}
