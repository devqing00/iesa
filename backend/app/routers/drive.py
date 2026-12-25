"""
Google Drive Browser Router

Exposes the departmental Google Drive folder as a navigable resource tree.
Students can browse folders, view file metadata, stream files (PDF, video),
and track their reading progress — all without leaving the app.

Endpoints:
    GET  /api/v1/drive/browse          — List folder contents (cached)
    GET  /api/v1/drive/file/{id}/meta  — Detailed file metadata + embed URL
    GET  /api/v1/drive/file/{id}/stream — Proxy file bytes (PDF, video, image)
    GET  /api/v1/drive/search          — Search files by name
    GET  /api/v1/drive/progress        — Get user's reading progress (all files)
    POST /api/v1/drive/progress        — Upsert reading progress for a file
    GET  /api/v1/drive/recent          — Recently viewed resources
    POST /api/v1/drive/bookmark        — Bookmark a page in a file
    DELETE /api/v1/drive/bookmark      — Remove a bookmark
    POST /api/v1/drive/page-note       — Upsert or clear a note for a page
"""

import asyncio
import logging
import os
from datetime import datetime, timezone
from typing import Optional, List, Dict

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Security, status, Request
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from starlette.concurrency import iterate_in_threadpool

from app.db import get_database
from app.core.security import (
    get_current_user,
    require_ipe_student,
    verify_firebase_id_token_raw,
    verify_token,
)
from app.core.error_handling import safe_detail
from app.core.drive import (
    DRIVE_ROOT_FOLDER_ID,
    list_folder,
    get_file_metadata,
    open_drive_file_stream,
    open_drive_pdf_export_stream,
    search_files,
    get_folder_breadcrumbs,
    classify_mime,
    is_previewable,
    get_embed_url,
    get_thumbnail_url,
    get_cached_folder,
    set_folder_cache,
    get_cached_cover,
    set_cached_cover,
)

logger = logging.getLogger("iesa_backend")
DRIVE_ENABLE_COVER_PREWARM = os.getenv("DRIVE_ENABLE_COVER_PREWARM", "0").strip().lower() in {"1", "true", "yes", "on"}

router = APIRouter(
    prefix="/api/v1/drive",
    tags=["drive"],
)

optional_bearer = HTTPBearer(auto_error=False)


# ── Pydantic models ─────────────────────────────────────────

class ProgressUpdate(BaseModel):
    fileId: str
    fileName: str
    fileMimeType: str = ""
    currentPage: Optional[int] = None
    totalPages: Optional[int] = None
    currentTime: Optional[float] = None  # For videos — seconds
    totalDuration: Optional[float] = None  # For videos — seconds
    scrollPercent: Optional[float] = None  # For docs — 0-100


class BookmarkCreate(BaseModel):
    fileId: str
    fileName: str
    page: Optional[int] = None
    timestamp: Optional[float] = None  # For videos — seconds
    label: Optional[str] = None


class BookmarkDelete(BaseModel):
    fileId: str
    bookmarkId: str


class ViewerTelemetry(BaseModel):
    fileId: str
    fileName: str
    fileMimeType: str = ""
    eventType: str = Field(pattern="^(loaded|error|session_end)$")
    totalPages: Optional[int] = None
    currentPage: Optional[int] = None
    renderedPagesCount: Optional[int] = None
    peakRenderedPages: Optional[int] = None
    zoom: Optional[float] = None
    devicePixelRatio: Optional[float] = None
    lowMemoryMode: Optional[bool] = None
    cacheStatus: Optional[str] = Field(default=None, pattern="^(checking|cached|downloading|ready)$")
    loadDurationMs: Optional[int] = None
    errorMessage: Optional[str] = Field(default=None, max_length=300)


class PageNoteUpsert(BaseModel):
    fileId: str
    fileName: str
    page: int = Field(ge=1)
    note: str = Field(default="", max_length=4000)


# ── Helpers ──────────────────────────────────────────────────

def _serialize_item(item: dict) -> dict:
    """Transform a Drive API file dict into a clean frontend-ready dict."""
    item_id = str(item.get("id") or "")
    item_name = str(item.get("name") or item.get("title") or "Untitled resource")
    mime = item.get("mimeType", "")
    file_type = classify_mime(mime)
    is_folder = file_type == "folder"
    size = int(item.get("size", 0)) if item.get("size") else None

    result = {
        "id": item_id,
        "name": item_name,
        "mimeType": mime,
        "fileType": file_type,
        "isFolder": is_folder,
        "size": size,
        "modifiedTime": item.get("modifiedTime"),
        "thumbnailUrl": item.get("thumbnailLink") or (
            get_thumbnail_url(item_id) if (not is_folder and item_id) else None
        ),
        "previewable": is_previewable(mime),
    }

    # Video duration if available
    video_meta = item.get("videoMediaMetadata")
    if video_meta:
        result["durationMs"] = video_meta.get("durationMillis")

    # Image dimensions
    image_meta = item.get("imageMediaMetadata")
    if image_meta:
        result["width"] = image_meta.get("width")
        result["height"] = image_meta.get("height")

    return result


def _pick_cover_item(items: List[dict]) -> Optional[dict]:
    """Pick a representative cover item from serialized folder items."""
    files = [item for item in items if not item.get("isFolder")]
    if not files:
        return None

    return (
        next((item for item in files if item.get("fileType") == "image" and item.get("previewable")), None)
        or next((item for item in files if item.get("fileType") == "image"), None)
        or next((item for item in files if item.get("previewable")), None)
        or files[0]
    )


async def _prewarm_cover_cache(db, folder_ids: List[str]):
    """Warm cover cache for child folders in the background (non-blocking)."""
    if not folder_ids:
        return

    loop = asyncio.get_event_loop()

    async def warm_one(folder_id: str):
        try:
            cached_cover = await get_cached_cover(db, folder_id)
            if cached_cover is not None:
                return

            cached_folder = await get_cached_folder(db, folder_id)
            if cached_folder and isinstance(cached_folder.get("items"), list):
                await set_cached_cover(db, folder_id, _pick_cover_item(cached_folder["items"]))
                return

            items_raw, _ = await loop.run_in_executor(None, lambda: list_folder(folder_id, None, 20))
            items = [_serialize_item(item) for item in items_raw]
            await set_cached_cover(db, folder_id, _pick_cover_item(items))
        except Exception as e:
            logger.debug("Drive cover prewarm skipped for %s: %s", folder_id, e)

    await asyncio.gather(*(warm_one(folder_id) for folder_id in folder_ids[:12]))


async def _stream_auth_user(
    token: Optional[str] = Query(None, description="Firebase access token (query fallback for media tags)"),
    credentials: Optional[HTTPAuthorizationCredentials] = Security(optional_bearer),
):
    """Authenticate stream requests via Authorization header or query token."""
    if credentials:
        token_data = await verify_token(credentials)
    elif token:
        token_data = await verify_firebase_id_token_raw(token)
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await get_current_user(token_data)
    return await require_ipe_student(user)


# ── Endpoints ────────────────────────────────────────────────

@router.get("/browse")
async def browse_folder(
    folderId: Optional[str] = Query(None, description="Folder ID (omit for root)"),
    pageToken: Optional[str] = Query(None),
    pageSize: int = Query(100, ge=1, le=200),
    user: dict = Depends(require_ipe_student),
):
    """
    List the contents of a Drive folder.
    Results are cached in MongoDB for DRIVE_CACHE_TTL seconds.
    """
    root_id = DRIVE_ROOT_FOLDER_ID
    if not root_id:
        raise HTTPException(
            status_code=503,
            detail="Drive integration not configured. Set DRIVE_ROOT_FOLDER_ID.",
        )

    target_id = folderId or root_id
    db = get_database()
    stale_cached = await db["drive_cache"].find_one({"folderId": target_id}) if not pageToken else None

    # Check cache (only for first page)
    if not pageToken:
        cached = await get_cached_folder(db, target_id)
        if cached:
            return {
                "items": cached["items"],
                "breadcrumbs": cached["breadcrumbs"],
                "folderId": target_id,
                "rootId": root_id,
                "nextPageToken": None,
                "fromCache": True,
            }

    loop = asyncio.get_event_loop()
    try:
        items_raw, next_token = await loop.run_in_executor(
            None, lambda: list_folder(target_id, pageToken, pageSize)
        )
        if not pageToken and not items_raw:
            # Guard against transient empty responses from Drive API.
            retry_items_raw, retry_next_token = await loop.run_in_executor(
                None, lambda: list_folder(target_id, pageToken, pageSize)
            )
            if retry_items_raw:
                items_raw, next_token = retry_items_raw, retry_next_token
        breadcrumbs = await loop.run_in_executor(
            None, lambda: get_folder_breadcrumbs(target_id, root_id)
        )
    except Exception as e:
        logger.error("Drive browse error: %s", e)
        if stale_cached:
            logger.warning("Serving stale Drive cache for folder %s after browse failure", target_id)
            return {
                "items": stale_cached.get("items", []),
                "breadcrumbs": stale_cached.get("breadcrumbs", [{"id": root_id, "name": "Resources"}]),
                "folderId": target_id,
                "rootId": root_id,
                "nextPageToken": None,
                "fromCache": True,
                "stale": True,
            }
        raise HTTPException(status_code=502, detail=safe_detail("Failed to browse Drive folder", e))

    items = [_serialize_item(i) for i in items_raw]

    # Non-blocking: warm cover cache for child folders to speed gallery cards
    if not pageToken and DRIVE_ENABLE_COVER_PREWARM:
        child_folder_ids = [item["id"] for item in items if item.get("isFolder")]
        if child_folder_ids:
            asyncio.create_task(_prewarm_cover_cache(db, child_folder_ids[:4]))

    # Cache first-page results
    if not pageToken:
        try:
            await set_folder_cache(db, target_id, items, breadcrumbs)
        except Exception as cache_err:
            logger.warning("Failed to cache Drive folder %s: %s", target_id, cache_err)

    return {
        "items": items,
        "breadcrumbs": breadcrumbs,
        "folderId": target_id,
        "rootId": root_id,
        "nextPageToken": next_token,
        "fromCache": False,
    }


@router.get("/file/{file_id}/meta")
async def file_metadata(
    file_id: str,
    user: dict = Depends(require_ipe_student),
):
    """Get detailed metadata for a single file, including embed URL and progress."""
    loop = asyncio.get_event_loop()
    try:
        meta = await loop.run_in_executor(None, lambda: get_file_metadata(file_id))
    except Exception as e:
        logger.error("Drive file metadata error: %s", e)
        raise HTTPException(status_code=502, detail=safe_detail("Failed to fetch file metadata", e))

    mime = meta.get("mimeType", "")
    embed = get_embed_url(file_id, mime)

    # Get user's progress for this file
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    progress = await db["drive_progress"].find_one(
        {"userId": user_id, "fileId": file_id},
        {"_id": 0, "userId": 0},
    )
    bookmarks = await db["drive_bookmarks"].find(
        {"userId": user_id, "fileId": file_id}
    ).sort("createdAt", 1).to_list(length=50)
    page_notes = await db["drive_page_notes"].find(
        {"userId": user_id, "fileId": file_id}
    ).sort("page", 1).to_list(length=500)
    for b in bookmarks:
        b["_id"] = str(b["_id"])
        b.pop("userId", None)
    for note in page_notes:
        note["_id"] = str(note["_id"])
        note.pop("userId", None)

    return {
        "id": meta["id"],
        "name": meta["name"],
        "mimeType": mime,
        "fileType": classify_mime(mime),
        "size": int(meta.get("size", 0)) if meta.get("size") else None,
        "modifiedTime": meta.get("modifiedTime"),
        "createdTime": meta.get("createdTime"),
        "description": meta.get("description"),
        "previewable": is_previewable(mime),
        "embedUrl": embed,
        "thumbnailUrl": meta.get("thumbnailLink") or get_thumbnail_url(file_id),
        "webViewLink": meta.get("webViewLink"),
        "progress": progress,
        "bookmarks": bookmarks,
        "pageNotes": page_notes,
    }


@router.get("/file/{file_id}/stream")
async def stream_file(
    file_id: str,
    request: Request,
    download: bool = Query(False, description="Force download as attachment"),
    user: dict = Depends(_stream_auth_user),
):
    """
    Proxy-stream a Drive file's bytes to the browser.
    Used for PDFs (via react-pdf), videos (via <video>), and images.
    """
    loop = asyncio.get_event_loop()

    # Fetch metadata to get MIME type
    try:
        meta = await loop.run_in_executor(None, lambda: get_file_metadata(file_id))
    except Exception as e:
        raise HTTPException(status_code=502, detail=safe_detail("Failed to fetch file", e))

    mime = meta.get("mimeType", "application/octet-stream")

    # Google-native docs can't be streamed directly — redirect to export
    if mime.startswith("application/vnd.google-apps."):
        embed = get_embed_url(file_id, mime)
        if embed:
            from fastapi.responses import RedirectResponse
            return RedirectResponse(url=embed)
        raise HTTPException(status_code=400, detail="This file type cannot be streamed directly. Use the embed URL.")

    range_header = request.headers.get("range")
    try:
        drive_response = await loop.run_in_executor(
            None,
            lambda: open_drive_file_stream(file_id, range_header),
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=safe_detail("Failed to stream file", e))

    if drive_response.status_code >= 400:
        detail = "Failed to stream file from Drive"
        try:
            body_text = drive_response.text
            if body_text:
                detail = f"{detail}: {body_text[:200]}"
        except Exception:
            pass
        drive_response.close()
        raise HTTPException(status_code=502, detail=detail)

    file_name = meta.get("name", "download")

    disposition = "attachment" if download else "inline"

    headers = {
        "Content-Disposition": f'{disposition}; filename="{file_name}"',
        "Cache-Control": "private, max-age=3600",
    }

    passthrough_headers = [
        "content-length",
        "content-range",
        "accept-ranges",
        "etag",
        "last-modified",
    ]
    for key in passthrough_headers:
        value = drive_response.headers.get(key)
        if value:
            headers[key.title()] = value

    def stream_chunks():
        try:
            for chunk in drive_response.iter_content(chunk_size=64 * 1024):
                if chunk:
                    yield chunk
        finally:
            drive_response.close()

    return StreamingResponse(
        iterate_in_threadpool(stream_chunks()),
        status_code=drive_response.status_code,
        media_type=mime,
        headers=headers,
    )


@router.get("/file/{file_id}/export-pdf")
async def export_file_as_pdf(
    file_id: str,
    download: bool = Query(True, description="Download PDF as attachment"),
    user: dict = Depends(_stream_auth_user),
):
    """Convert supported Google-native files to PDF and stream the result."""
    loop = asyncio.get_event_loop()

    try:
        meta = await loop.run_in_executor(None, lambda: get_file_metadata(file_id))
    except Exception as e:
        raise HTTPException(status_code=502, detail=safe_detail("Failed to fetch file", e))

    mime = meta.get("mimeType", "")
    convertible_mimes = {
        "application/vnd.google-apps.document",
        "application/vnd.google-apps.spreadsheet",
        "application/vnd.google-apps.presentation",
    }
    if mime not in convertible_mimes:
        raise HTTPException(
            status_code=400,
            detail="PDF conversion is only available for Google Docs, Sheets, and Slides.",
        )

    try:
        drive_response = await loop.run_in_executor(
            None,
            lambda: open_drive_pdf_export_stream(file_id),
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=safe_detail("Failed to convert file to PDF", e))

    if drive_response.status_code >= 400:
        detail = "Drive PDF export failed"
        try:
            body_text = drive_response.text
            if body_text:
                detail = f"{detail}: {body_text[:200]}"
        except Exception:
            pass
        drive_response.close()
        raise HTTPException(status_code=502, detail=detail)

    base_name = meta.get("name", "resource")
    if "." in base_name:
        base_name = base_name.rsplit(".", 1)[0]
    file_name = f"{base_name}.pdf"
    disposition = "attachment" if download else "inline"

    headers = {
        "Content-Disposition": f'{disposition}; filename="{file_name}"',
        "Cache-Control": "private, max-age=3600",
    }

    content_length = drive_response.headers.get("content-length")
    if content_length:
        headers["Content-Length"] = content_length

    def stream_chunks():
        try:
            for chunk in drive_response.iter_content(chunk_size=64 * 1024):
                if chunk:
                    yield chunk
        finally:
            drive_response.close()

    return StreamingResponse(
        iterate_in_threadpool(stream_chunks()),
        status_code=drive_response.status_code,
        media_type="application/pdf",
        headers=headers,
    )


@router.get("/search")
async def search_drive(
    q: str = Query(..., min_length=2, max_length=100, description="Search query"),
    folderId: Optional[str] = Query(None, description="Restrict search to folder"),
    user: dict = Depends(require_ipe_student),
):
    """Search files by name within the departmental Drive."""
    loop = asyncio.get_event_loop()
    try:
        results = await loop.run_in_executor(
            None, lambda: search_files(q, folderId)
        )
    except Exception as e:
        logger.error("Drive search error: %s", e)
        raise HTTPException(status_code=502, detail=safe_detail("Drive search failed", e))

    safe_results: list[dict] = []
    for raw in results:
        try:
            serialized = _serialize_item(raw)
            if serialized.get("id"):
                safe_results.append(serialized)
            else:
                logger.warning("Drive search skipping item without id: keys=%s", list(raw.keys()))
        except Exception as e:
            logger.warning("Drive search skipping malformed item: %s", e)

    return {
        "results": safe_results,
        "query": q,
    }


@router.get("/covers")
async def get_folder_covers(
    folder_ids: str = Query(..., description="Comma-separated folder IDs"),
    user: dict = Depends(require_ipe_student),
):
    """Get representative cover items for many folders in one request (cached)."""
    db = get_database()
    loop = asyncio.get_event_loop()

    folder_list = [folder_id.strip() for folder_id in folder_ids.split(",") if folder_id.strip()]
    # preserve order while deduplicating
    seen = set()
    folder_list = [folder_id for folder_id in folder_list if not (folder_id in seen or seen.add(folder_id))]

    if not folder_list:
        return {"covers": {}, "count": 0}

    if len(folder_list) > 50:
        raise HTTPException(status_code=400, detail="Maximum 50 folder IDs per request")

    async def resolve_cover(folder_id: str):
        cached_cover = await get_cached_cover(db, folder_id)
        if cached_cover is not None:
            return folder_id, cached_cover

        cached_folder = await get_cached_folder(db, folder_id)
        if cached_folder and isinstance(cached_folder.get("items"), list):
            cover = _pick_cover_item(cached_folder["items"])
            await set_cached_cover(db, folder_id, cover)
            return folder_id, cover

        try:
            items_raw, _ = await loop.run_in_executor(
                None, lambda: list_folder(folder_id, None, 20)
            )
            items = [_serialize_item(item) for item in items_raw]
            cover = _pick_cover_item(items)
            await set_cached_cover(db, folder_id, cover)
            return folder_id, cover
        except Exception as e:
            logger.warning("Drive cover fetch failed for folder %s: %s", folder_id, e)
            return folder_id, None

    results = await asyncio.gather(*(resolve_cover(folder_id) for folder_id in folder_list))
    covers: Dict[str, Optional[dict]] = {folder_id: cover for folder_id, cover in results}

    return {
        "covers": covers,
        "count": len(covers),
    }


# ── Progress Tracking ────────────────────────────────────────

@router.get("/progress")
async def get_all_progress(
    user: dict = Depends(require_ipe_student),
):
    """Get reading/viewing progress for all files the user has opened."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    docs = await db["drive_progress"].find(
        {"userId": user_id},
        {"_id": 0, "userId": 0},
    ).sort("lastOpenedAt", -1).to_list(length=500)
    return {"progress": docs}


@router.post("/progress")
async def upsert_progress(
    body: ProgressUpdate,
    user: dict = Depends(require_ipe_student),
):
    """Create or update reading/viewing progress for a file."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    now = datetime.now(timezone.utc)

    # Calculate percent complete
    pct = None
    if body.currentPage and body.totalPages and body.totalPages > 0:
        pct = round((body.currentPage / body.totalPages) * 100, 1)
    elif body.currentTime and body.totalDuration and body.totalDuration > 0:
        pct = round((body.currentTime / body.totalDuration) * 100, 1)
    elif body.scrollPercent is not None:
        pct = round(body.scrollPercent, 1)

    update: dict = {
        "$set": {
            "fileName": body.fileName,
            "fileMimeType": body.fileMimeType,
            "lastOpenedAt": now,
            "percentComplete": pct,
        },
        "$setOnInsert": {
            "userId": user_id,
            "fileId": body.fileId,
            "firstOpenedAt": now,
        },
        "$inc": {"openCount": 1},
    }

    # Only set fields that are provided
    if body.currentPage is not None:
        update["$set"]["currentPage"] = body.currentPage
    if body.totalPages is not None:
        update["$set"]["totalPages"] = body.totalPages
    if body.currentTime is not None:
        update["$set"]["currentTime"] = body.currentTime
    if body.totalDuration is not None:
        update["$set"]["totalDuration"] = body.totalDuration

    await db["drive_progress"].update_one(
        {"userId": user_id, "fileId": body.fileId},
        update,
        upsert=True,
    )

    return {"ok": True}


@router.post("/viewer-telemetry")
async def upsert_viewer_telemetry(
    body: ViewerTelemetry,
    user: dict = Depends(require_ipe_student),
):
    """Store viewer telemetry snapshots for PDF stability diagnostics."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    now = datetime.now(timezone.utc)

    doc = {
        "userId": user_id,
        "fileId": body.fileId,
        "fileName": body.fileName,
        "fileMimeType": body.fileMimeType,
        "eventType": body.eventType,
        "totalPages": body.totalPages,
        "currentPage": body.currentPage,
        "renderedPagesCount": body.renderedPagesCount,
        "peakRenderedPages": body.peakRenderedPages,
        "zoom": body.zoom,
        "devicePixelRatio": body.devicePixelRatio,
        "lowMemoryMode": body.lowMemoryMode,
        "cacheStatus": body.cacheStatus,
        "loadDurationMs": body.loadDurationMs,
        "errorMessage": body.errorMessage,
        "userAgent": user.get("userAgent") if isinstance(user, dict) else None,
        "createdAt": now,
    }

    await db["drive_viewer_telemetry"].insert_one(doc)
    return {"ok": True}


@router.post("/page-note")
async def upsert_page_note(
    body: PageNoteUpsert,
    user: dict = Depends(require_ipe_student),
):
    """Create/update a note for a specific page, or clear it when note is empty."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    now = datetime.now(timezone.utc)
    clean_note = body.note.strip()

    query = {
        "userId": user_id,
        "fileId": body.fileId,
        "page": body.page,
    }

    if not clean_note:
        await db["drive_page_notes"].delete_one(query)
        return {"ok": True, "deleted": True}

    await db["drive_page_notes"].update_one(
        query,
        {
            "$set": {
                "fileName": body.fileName,
                "note": clean_note,
                "updatedAt": now,
            },
            "$setOnInsert": {
                "userId": user_id,
                "createdAt": now,
            },
        },
        upsert=True,
    )

    return {
        "ok": True,
        "deleted": False,
        "note": {
            "fileId": body.fileId,
            "fileName": body.fileName,
            "page": body.page,
            "note": clean_note,
            "updatedAt": now,
        },
    }


@router.get("/recent")
async def get_recent(
    limit: int = Query(10, ge=1, le=50),
    user: dict = Depends(require_ipe_student),
):
    """Get recently viewed files sorted by last opened."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    docs = await db["drive_progress"].find(
        {"userId": user_id},
        {"_id": 0, "userId": 0},
    ).sort("lastOpenedAt", -1).to_list(length=limit)
    return {"recent": docs}


# ── Bookmarks ────────────────────────────────────────────────

@router.post("/bookmark")
async def create_bookmark(
    body: BookmarkCreate,
    user: dict = Depends(require_ipe_student),
):
    """Bookmark a specific page/timestamp in a file."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    now = datetime.now(timezone.utc)

    doc = {
        "userId": user_id,
        "fileId": body.fileId,
        "fileName": body.fileName,
        "page": body.page,
        "timestamp": body.timestamp,
        "label": body.label or (f"Page {body.page}" if body.page else f"{body.timestamp:.0f}s"),
        "createdAt": now,
    }
    result = await db["drive_bookmarks"].insert_one(doc)
    return {"ok": True, "bookmarkId": str(result.inserted_id)}


@router.delete("/bookmark")
async def delete_bookmark(
    body: BookmarkDelete,
    user: dict = Depends(require_ipe_student),
):
    """Remove a bookmark."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    result = await db["drive_bookmarks"].delete_one(
        {"_id": ObjectId(body.bookmarkId), "userId": user_id, "fileId": body.fileId}
    )
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    return {"ok": True}


# ── Cross-Device Annotations Sync (Highlights, Shared OCR, Community Errata) ──

class HighlightStroke(BaseModel):
    id: str
    page: int = Field(ge=1)
    color: str = Field(default="#E0B434", max_length=20)
    points: List[Dict[str, float]] = Field(default_factory=list)
    strokeWidth: float = Field(default=0.022, ge=0.004, le=0.1)
    createdAt: Optional[str] = None


class HighlightsSyncPayload(BaseModel):
    highlights: List[HighlightStroke] = Field(default_factory=list, max_length=800)


class OcrPagePayload(BaseModel):
    page: int = Field(ge=1)
    text: str = Field(default="", max_length=40000)


class ErrataCreatePayload(BaseModel):
    page: int = Field(ge=1)
    text: str = Field(min_length=2, max_length=2000)
    kind: str = Field(default="errata", pattern="^(tip|errata|formula)$")


@router.get("/annotations/{file_id}")
async def get_file_annotations(
    file_id: str,
    user: dict = Depends(require_ipe_student),
):
    """Fetch user's highlights, shared department OCR text, and community errata/tips for a file."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))

    user_doc = await db["drive_user_annotations"].find_one(
        {"userId": user_id, "fileId": file_id},
        {"_id": 0, "highlights": 1},
    )
    highlights = (user_doc or {}).get("highlights", [])

    ocr_docs = await db["drive_file_ocr"].find(
        {"fileId": file_id},
        {"_id": 0, "page": 1, "text": 1},
    ).to_list(length=500)
    ocr_pages = {str(d["page"]): d.get("text", "") for d in ocr_docs if d.get("text")}

    errata_docs = await db["drive_errata"].find(
        {"fileId": file_id}
    ).sort("createdAt", -1).to_list(length=200)
    errata = [
        {
            "id": str(d["_id"]),
            "page": int(d.get("page", 1)),
            "authorName": d.get("authorName", "Student"),
            "text": d.get("text", ""),
            "kind": d.get("kind", "tip"),
            "createdAt": d["createdAt"].isoformat() if isinstance(d.get("createdAt"), datetime) else str(d.get("createdAt", "")),
            "upvotes": len(d.get("upvoterIds", [])),
            "hasUpvoted": user_id in d.get("upvoterIds", []),
        }
        for d in errata_docs
    ]

    return {
        "highlights": highlights,
        "ocrPages": ocr_pages,
        "errata": errata,
    }


@router.put("/annotations/{file_id}/highlights")
async def save_file_highlights(
    file_id: str,
    body: HighlightsSyncPayload,
    user: dict = Depends(require_ipe_student),
):
    """Persist user's freehand PDF highlights for cross-device sync."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    now = datetime.now(timezone.utc)
    await db["drive_user_annotations"].update_one(
        {"userId": user_id, "fileId": file_id},
        {
            "$set": {
                "userId": user_id,
                "fileId": file_id,
                "highlights": [h.model_dump() for h in body.highlights],
                "updatedAt": now,
            }
        },
        upsert=True,
    )
    return {"ok": True, "count": len(body.highlights)}


@router.put("/annotations/{file_id}/ocr")
async def save_shared_ocr_page(
    file_id: str,
    body: OcrPagePayload,
    user: dict = Depends(require_ipe_student),
):
    """Store extracted OCR text for a scanned PDF page (shared across classmates)."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    clean = body.text.strip()
    if not clean:
        return {"ok": False, "detail": "Empty OCR text"}
    now = datetime.now(timezone.utc)
    await db["drive_file_ocr"].update_one(
        {"fileId": file_id, "page": body.page},
        {
            "$set": {
                "fileId": file_id,
                "page": body.page,
                "text": clean,
                "contributedBy": user_id,
                "updatedAt": now,
            }
        },
        upsert=True,
    )
    return {"ok": True, "page": body.page}


@router.post("/annotations/{file_id}/errata")
async def create_errata_note(
    file_id: str,
    body: ErrataCreatePayload,
    user: dict = Depends(require_ipe_student),
):
    """Post a community tip, errata correction, or formula note pinned to a PDF page."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    first = str(user.get("firstName") or "").strip()
    last = str(user.get("lastName") or "").strip()
    author_name = f"{first} {last[0]}." if first and last else (first or "Student")
    now = datetime.now(timezone.utc)

    doc = {
        "fileId": file_id,
        "page": body.page,
        "userId": user_id,
        "authorName": author_name,
        "text": body.text.strip(),
        "kind": body.kind,
        "upvoterIds": [],
        "createdAt": now,
    }
    res = await db["drive_errata"].insert_one(doc)
    return {
        "ok": True,
        "item": {
            "id": str(res.inserted_id),
            "page": doc["page"],
            "authorName": author_name,
            "text": doc["text"],
            "kind": doc["kind"],
            "createdAt": now.isoformat(),
            "upvotes": 0,
            "hasUpvoted": False,
        },
    }


@router.post("/annotations/{file_id}/errata/{errata_id}/upvote")
async def toggle_errata_upvote(
    file_id: str,
    errata_id: str,
    user: dict = Depends(require_ipe_student),
):
    """Toggle upvote on a community tip/errata note."""
    db = get_database()
    user_id = user.get("_id") if isinstance(user.get("_id"), str) else str(user.get("_id", ""))
    try:
        oid = ObjectId(errata_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid errata id")

    existing = await db["drive_errata"].find_one({"_id": oid, "fileId": file_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Note not found")

    upvoters: list = existing.get("upvoterIds", [])
    if user_id in upvoters:
        await db["drive_errata"].update_one({"_id": oid}, {"$pull": {"upvoterIds": user_id}})
        has_upvoted = False
        new_count = max(0, len(upvoters) - 1)
    else:
        await db["drive_errata"].update_one({"_id": oid}, {"$addToSet": {"upvoterIds": user_id}})
        has_upvoted = True
        new_count = len(upvoters) + 1

    return {"ok": True, "upvotes": new_count, "hasUpvoted": has_upvoted}
