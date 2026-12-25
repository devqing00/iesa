"""
IT & SIWES Placement Directory Router

Reference directory built primarily for 300L and 400L UI IPE students
to look up where seniors completed Industrial Training (IT), SIWES, and SWEP.
Alumni can also optionally contribute past placement records, and verified
alumni working at listed companies are subtly cross-linked.

IMPORTANT:
- Reference guide only — does not guarantee openings or placements.
- Contact info (name/email/phone) is strictly OPT-IN and NEVER exposed
  to unauthenticated public visitors.
"""

from __future__ import annotations

import csv
import io
import re
import unicodedata
from datetime import datetime, timezone
from typing import Literal, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from app.core.audit import AuditLogger
from app.core.permissions import get_user_permissions, require_any_permission
from app.core.security import get_current_user
from app.db import get_database

_optional_bearer = HTTPBearer(auto_error=False)


async def _get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_optional_bearer),
) -> Optional[dict]:
    """Return authenticated user dict when a valid Bearer token is sent, otherwise None."""
    if not credentials or not credentials.credentials:
        return None
    try:
        return await get_current_user(credentials)
    except Exception:
        return None

router = APIRouter(prefix="/api/v1/placements", tags=["IT Placements"])

ProgramType = Literal["IT 400L", "SIWES 300L", "SWEP 200L"]
PlacementStatus = Literal["pending", "approved", "rejected"]

SPECIALIZATIONS = [
    "Manufacturing & Production",
    "FMCG & Consumer Goods",
    "Supply Chain & Logistics",
    "Oil, Gas & Petrochemicals",
    "Energy & Power",
    "Quality & Process Control",
    "Operations & Maintenance",
    "Construction & Engineering",
    "Tech, Data & Automation",
    "Consulting & Finance",
    "Telecoms & Infrastructure",
    "Automotive & Aerospace",
    "Other",
]

APPLICATION_METHODS = [
    "Company Portal",
    "Cold Email / Drop-off",
    "Departmental Letter",
    "Senior / Staff Referral",
    "Career Fair / Event",
    "LinkedIn / Job Board",
    "Other",
]

STIPEND_BANDS = [
    "Prefer not to say",
    "Unpaid",
    "₦10k – ₦30k / mo",
    "₦30k – ₦50k / mo",
    "₦50k – ₦100k / mo",
    "₦100k+ / mo",
]

_SUFFIX_RE = re.compile(
    r"\b(plc|ltd|limited|nigeria|nig|incorporated|inc|corp|corporation|company|co|group|holdings|international|int|llc|rc)\b",
    re.IGNORECASE,
)


def normalize_company_name(raw: str) -> str:
    """Normalize company names so 'Nestlé Nigeria PLC' and 'Nestle Nigeria' group together."""
    text = unicodedata.normalize("NFKD", str(raw or "")).encode("ascii", "ignore").decode("ascii")
    text = text.lower()
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    text = _SUFFIX_RE.sub(" ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text or re.sub(r"\s+", " ", str(raw or "").lower()).strip()


def _clean_text(val: Optional[str], max_len: int = 500) -> str:
    if not val:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip()[:max_len]


def _serialize_placement(doc: dict, *, include_contact: bool, is_admin: bool = False) -> dict:
    share_contact = bool(doc.get("shareContact", False))
    created = doc.get("createdAt")
    updated = doc.get("updatedAt")
    out = {
        "id": str(doc["_id"]),
        "companyName": doc.get("companyName", ""),
        "companyNormalized": doc.get("companyNormalized", ""),
        "state": doc.get("state", ""),
        "area": doc.get("area", ""),
        "specialization": doc.get("specialization", "Other"),
        "programType": doc.get("programType", "IT 400L"),
        "roleTitle": doc.get("roleTitle") or "",
        "sessionCompleted": doc.get("sessionCompleted") or "",
        "applicationMethod": doc.get("applicationMethod") or "",
        "applicationWindow": doc.get("applicationWindow") or "",
        "stipendBand": doc.get("stipendBand") or "",
        "tips": doc.get("tips") or "",
        "contributorLevel": doc.get("contributorLevel") or "",
        "shareContact": share_contact,
        "status": doc.get("status", "approved"),
        "createdAt": created.isoformat() if hasattr(created, "isoformat") else str(created or ""),
        "updatedAt": updated.isoformat() if hasattr(updated, "isoformat") else str(updated or ""),
    }
    # Strictly opt-in + authenticated only (or admin moderation view)
    if (include_contact and share_contact) or is_admin:
        out["contactName"] = doc.get("contactName") or ""
        out["contactInfo"] = doc.get("contactInfo") or ""
    else:
        out["contactName"] = ""
        out["contactInfo"] = ""
    if is_admin:
        out["submittedById"] = doc.get("submittedById") or ""
        out["submittedByName"] = doc.get("submittedByName") or ""
        out["submittedByEmail"] = doc.get("submittedByEmail") or ""
        out["adminNote"] = doc.get("adminNote") or ""
        out["source"] = doc.get("source") or "form"
    return out


async def _is_placement_admin(db, user: Optional[dict]) -> bool:
    if not user:
        return False
    role = str(user.get("role") or "").lower()
    if role in ("admin", "superadmin"):
        return True
    try:
        uid = str(user.get("_id") or user.get("id") or "")
        if not uid:
            return False
        active_sess = await db["sessions"].find_one({"isActive": True}, {"_id": 1})
        perms = await get_user_permissions(uid, str(active_sess["_id"]) if active_sess else None)
        return any(
            p in perms
            for p in ("resource:approve", "user:view_all", "team:manage", "admin:dashboard")
        )
    except Exception:
        return False


async def _get_alumni_company_counts(db, normalized_keys: set[str]) -> dict[str, int]:
    """Bonus cross-link: count verified alumni working at matching companies."""
    if not normalized_keys:
        return {}
    try:
        cursor = db["users"].find(
            {
                "currentLevel": {"$regex": "^alumni$", "$options": "i"},
                "alumniVerificationStatus": "verified",
                "currentCompany": {"$exists": True, "$ne": ""},
            },
            {"currentCompany": 1},
        )
        counts: dict[str, int] = {}
        async for u in cursor:
            key = normalize_company_name(u.get("currentCompany") or "")
            if key and key in normalized_keys:
                counts[key] = counts.get(key, 0) + 1
        return counts
    except Exception:
        return {}


# ── Pydantic Models ──────────────────────────────────────────────

class PlacementCreate(BaseModel):
    companyName: str = Field(..., min_length=2, max_length=140)
    state: str = Field(..., min_length=2, max_length=60)
    area: str = Field(default="", max_length=100)
    specialization: str = Field(..., min_length=2, max_length=80)
    programType: ProgramType = Field(default="IT 400L")
    roleTitle: Optional[str] = Field(default="", max_length=120)
    sessionCompleted: str = Field(..., min_length=4, max_length=30)
    applicationMethod: Optional[str] = Field(default="", max_length=60)
    applicationWindow: Optional[str] = Field(default="", max_length=80)
    stipendBand: Optional[str] = Field(default="", max_length=50)
    tips: Optional[str] = Field(default="", max_length=1200)
    shareContact: bool = Field(default=False)
    contactName: Optional[str] = Field(default="", max_length=120)
    contactInfo: Optional[str] = Field(default="", max_length=160)


class PlacementAdminUpdate(BaseModel):
    companyName: Optional[str] = Field(None, min_length=2, max_length=140)
    state: Optional[str] = Field(None, min_length=2, max_length=60)
    area: Optional[str] = Field(None, max_length=100)
    specialization: Optional[str] = Field(None, max_length=80)
    programType: Optional[ProgramType] = None
    roleTitle: Optional[str] = Field(None, max_length=120)
    sessionCompleted: Optional[str] = Field(None, max_length=30)
    applicationMethod: Optional[str] = Field(None, max_length=60)
    applicationWindow: Optional[str] = Field(None, max_length=80)
    stipendBand: Optional[str] = Field(None, max_length=50)
    tips: Optional[str] = Field(None, max_length=1200)
    shareContact: Optional[bool] = None
    contactName: Optional[str] = Field(None, max_length=120)
    contactInfo: Optional[str] = Field(None, max_length=160)
    status: Optional[PlacementStatus] = None
    adminNote: Optional[str] = Field(None, max_length=400)


# ── Public & Authenticated Browse Endpoints ──────────────────────

@router.get("/meta")
async def get_placements_meta():
    """Return summary counts and available filter facets for approved placements."""
    db = get_database()
    coll = db["it_placements"]
    approved = await coll.find(
        {"status": "approved"},
        {"companyNormalized": 1, "state": 1, "specialization": 1, "programType": 1, "sessionCompleted": 1},
    ).to_list(length=5000)

    companies = {d.get("companyNormalized") for d in approved if d.get("companyNormalized")}
    states = sorted({d.get("state") for d in approved if d.get("state")})
    specs = sorted({d.get("specialization") for d in approved if d.get("specialization")})
    sessions = sorted({d.get("sessionCompleted") for d in approved if d.get("sessionCompleted")}, reverse=True)
    it_400_count = sum(1 for d in approved if d.get("programType") == "IT 400L")
    siwes_300_count = sum(1 for d in approved if d.get("programType") == "SIWES 300L")

    return {
        "stats": {
            "totalRecords": len(approved),
            "totalCompanies": len(companies),
            "totalStates": len(states),
            "it400Count": it_400_count,
            "siwes300Count": siwes_300_count,
        },
        "filters": {
            "states": states,
            "specializations": specs if specs else SPECIALIZATIONS,
            "sessions": sessions,
            "programTypes": ["IT 400L", "SIWES 300L", "SWEP 200L"],
        },
        "options": {
            "specializations": SPECIALIZATIONS,
            "applicationMethods": APPLICATION_METHODS,
            "stipendBands": STIPEND_BANDS,
        },
    }


@router.get("/")
async def list_placements(
    q: Optional[str] = Query(None, max_length=120),
    state: Optional[str] = Query(None, max_length=60),
    specialization: Optional[str] = Query(None, max_length=80),
    program_type: Optional[str] = Query(None, max_length=30),
    session: Optional[str] = Query(None, max_length=30),
    current_user: Optional[dict] = Depends(_get_optional_user),
):
    """
    Search approved IT / SIWES / SWEP placement records.
    Returns both grouped company summaries and individual placement entries.
    Contact info is strictly opt-in and only visible to authenticated users.
    """
    db = get_database()
    coll = db["it_placements"]

    query: dict = {"status": "approved"}
    if state and state != "all":
        query["state"] = state
    if specialization and specialization != "all":
        query["specialization"] = specialization
    if program_type and program_type != "all":
        query["programType"] = program_type
    if session and session != "all":
        query["sessionCompleted"] = session

    if q and q.strip():
        escaped = re.escape(q.strip())
        query["$or"] = [
            {"companyName": {"$regex": escaped, "$options": "i"}},
            {"state": {"$regex": escaped, "$options": "i"}},
            {"area": {"$regex": escaped, "$options": "i"}},
            {"specialization": {"$regex": escaped, "$options": "i"}},
            {"roleTitle": {"$regex": escaped, "$options": "i"}},
            {"tips": {"$regex": escaped, "$options": "i"}},
        ]

    docs = await coll.find(query).sort("createdAt", -1).to_list(length=1000)
    is_authenticated = current_user is not None
    entries = [_serialize_placement(d, include_contact=is_authenticated) for d in docs]

    # Group by normalized company name
    company_keys = {e["companyNormalized"] for e in entries if e["companyNormalized"]}
    alumni_counts = await _get_alumni_company_counts(db, company_keys)

    grouped_map: dict[str, dict] = {}
    for e in entries:
        key = e["companyNormalized"] or normalize_company_name(e["companyName"])
        if key not in grouped_map:
            grouped_map[key] = {
                "companyNormalized": key,
                "companyName": e["companyName"],
                "placementCount": 0,
                "states": [],
                "areas": [],
                "specializations": [],
                "programTypes": [],
                "sessions": [],
                "verifiedAlumniCount": alumni_counts.get(key, 0),
                "hasOptInContact": False,
                "entries": [],
            }
        g = grouped_map[key]
        g["placementCount"] += 1
        if e["state"] and e["state"] not in g["states"]:
            g["states"].append(e["state"])
        loc_label = f"{e['area']}, {e['state']}" if e["area"] and e["state"] else (e["state"] or e["area"])
        if loc_label and loc_label not in g["areas"]:
            g["areas"].append(loc_label)
        if e["specialization"] and e["specialization"] not in g["specializations"]:
            g["specializations"].append(e["specialization"])
        if e["programType"] and e["programType"] not in g["programTypes"]:
            g["programTypes"].append(e["programType"])
        if e["sessionCompleted"] and e["sessionCompleted"] not in g["sessions"]:
            g["sessions"].append(e["sessionCompleted"])
        if e["shareContact"]:
            g["hasOptInContact"] = True
        g["entries"].append(e)

    companies = sorted(
        grouped_map.values(),
        key=lambda c: (-c["placementCount"], c["companyName"].lower()),
    )

    return {
        "isAuthenticated": is_authenticated,
        "totalEntries": len(entries),
        "totalCompanies": len(companies),
        "companies": companies,
        "entries": entries,
    }


@router.get("/my")
async def get_my_placements(current_user: dict = Depends(get_current_user)):
    """List placements submitted by the signed-in student or alumni."""
    db = get_database()
    uid = str(current_user.get("_id") or current_user.get("id") or "")
    docs = await db["it_placements"].find({"submittedById": uid}).sort("createdAt", -1).to_list(length=50)
    return [
        {
            **_serialize_placement(d, include_contact=True),
            "adminNote": d.get("adminNote") or "",
        }
        for d in docs
    ]


@router.post("/", status_code=status.HTTP_201_CREATED)
async def submit_placement(
    payload: PlacementCreate,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    """
    Submit a past IT / SIWES / SWEP placement experience.
    Primary contributors: 400L & 500L students (and 300L SIWES / optional alumni).
    Entries enter 'pending' moderation unless submitted by a placement admin.
    """
    db = get_database()
    uid = str(current_user.get("_id") or current_user.get("id") or "")
    first = (current_user.get("firstName") or "").strip()
    last = (current_user.get("lastName") or "").strip()
    full_name = f"{first} {last}".strip() or current_user.get("displayName") or current_user.get("email", "Member")
    level = str(current_user.get("currentLevel") or current_user.get("level") or "")

    company_name = _clean_text(payload.companyName, 140)
    company_norm = normalize_company_name(company_name)
    if not company_norm:
        raise HTTPException(status_code=400, detail="Please enter a valid company name.")

    is_admin = await _is_placement_admin(db, current_user)
    initial_status = "approved" if is_admin else "pending"
    now = datetime.now(timezone.utc)

    share_contact = bool(payload.shareContact)
    contact_name = _clean_text(payload.contactName or full_name, 120) if share_contact else ""
    contact_info = _clean_text(payload.contactInfo, 160) if share_contact else ""
    if share_contact and not contact_info:
        raise HTTPException(
            status_code=400,
            detail="Please provide an email, phone, or LinkedIn handle if you opt in to sharing contact info.",
        )

    doc = {
        "companyName": company_name,
        "companyNormalized": company_norm,
        "state": _clean_text(payload.state, 60),
        "area": _clean_text(payload.area, 100),
        "specialization": _clean_text(payload.specialization, 80),
        "programType": payload.programType,
        "roleTitle": _clean_text(payload.roleTitle, 120),
        "sessionCompleted": _clean_text(payload.sessionCompleted, 30),
        "applicationMethod": _clean_text(payload.applicationMethod, 60),
        "applicationWindow": _clean_text(payload.applicationWindow, 80),
        "stipendBand": _clean_text(payload.stipendBand, 50),
        "tips": _clean_text(payload.tips, 1200),
        "shareContact": share_contact,
        "contactName": contact_name,
        "contactInfo": contact_info,
        "contributorLevel": level,
        "submittedById": uid,
        "submittedByName": full_name,
        "submittedByEmail": current_user.get("email", ""),
        "status": initial_status,
        "adminNote": "",
        "source": "form",
        "createdAt": now,
        "updatedAt": now,
    }

    res = await db["it_placements"].insert_one(doc)
    doc["_id"] = res.inserted_id

    if initial_status == "pending":
        try:
            from app.core.error_handling import fire_and_forget
            from app.routers.notifications import notify_admins_with_permission

            fire_and_forget(
                notify_admins_with_permission(
                    permission="resource:approve",
                    type="admin_resource",
                    title="New IT Placement Submission",
                    message=f"{full_name} ({level or 'Member'}) added {company_name} ({payload.programType}) for review.",
                    link="/admin/placements",
                    related_id=str(res.inserted_id),
                    exclude_user_id=uid,
                )
            )
        except Exception:
            pass

    return {
        "message": (
            "Published directly to the directory."
            if initial_status == "approved"
            else "Submitted! Your placement entry will appear once reviewed by an admin."
        ),
        "placement": _serialize_placement(doc, include_contact=True),
    }


@router.delete("/{placement_id}")
async def delete_own_pending_placement(
    placement_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Allow a contributor to delete their own pending submission."""
    if not ObjectId.is_valid(placement_id):
        raise HTTPException(status_code=400, detail="Invalid placement ID")
    db = get_database()
    uid = str(current_user.get("_id") or current_user.get("id") or "")
    doc = await db["it_placements"].find_one({"_id": ObjectId(placement_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Placement not found")
    if doc.get("submittedById") != uid:
        raise HTTPException(status_code=403, detail="You can only delete your own submissions")
    if doc.get("status") != "pending":
        raise HTTPException(status_code=400, detail="Approved entries can only be edited or removed by an admin")
    await db["it_placements"].delete_one({"_id": ObjectId(placement_id)})
    return {"message": "Submission deleted"}


# ── Admin Moderation, CSV Bulk Import & Export ───────────────────

_ADMIN_DEPS = [Depends(require_any_permission(["resource:approve", "user:view_all", "team:manage", "admin:dashboard"]))]


@router.get("/admin/all", dependencies=_ADMIN_DEPS)
async def admin_list_placements(
    status_filter: Optional[str] = Query("all", alias="status"),
    q: Optional[str] = Query(None, max_length=120),
    limit: int = Query(500, ge=1, le=2000),
):
    db = get_database()
    query: dict = {}
    if status_filter and status_filter != "all":
        query["status"] = status_filter
    if q and q.strip():
        escaped = re.escape(q.strip())
        query["$or"] = [
            {"companyName": {"$regex": escaped, "$options": "i"}},
            {"state": {"$regex": escaped, "$options": "i"}},
            {"area": {"$regex": escaped, "$options": "i"}},
            {"specialization": {"$regex": escaped, "$options": "i"}},
            {"submittedByName": {"$regex": escaped, "$options": "i"}},
        ]
    docs = await db["it_placements"].find(query).sort("createdAt", -1).limit(limit).to_list(length=limit)
    items = [_serialize_placement(d, include_contact=True, is_admin=True) for d in docs]
    counts = {
        "pending": await db["it_placements"].count_documents({"status": "pending"}),
        "approved": await db["it_placements"].count_documents({"status": "approved"}),
        "rejected": await db["it_placements"].count_documents({"status": "rejected"}),
    }
    return {"items": items, "counts": counts}


@router.patch("/admin/{placement_id}", dependencies=_ADMIN_DEPS)
async def admin_update_placement(
    placement_id: str,
    payload: PlacementAdminUpdate,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    if not ObjectId.is_valid(placement_id):
        raise HTTPException(status_code=400, detail="Invalid placement ID")
    db = get_database()
    existing = await db["it_placements"].find_one({"_id": ObjectId(placement_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Placement not found")

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No updates provided")

    if "companyName" in updates and updates["companyName"]:
        updates["companyName"] = _clean_text(updates["companyName"], 140)
        updates["companyNormalized"] = normalize_company_name(updates["companyName"])
    for str_field in ("state", "area", "specialization", "roleTitle", "sessionCompleted", "applicationMethod", "applicationWindow", "stipendBand", "contactName", "contactInfo"):
        if str_field in updates and updates[str_field] is not None:
            updates[str_field] = _clean_text(updates[str_field], 160)
    if "tips" in updates and updates["tips"] is not None:
        updates["tips"] = _clean_text(updates["tips"], 1200)
    if "adminNote" in updates and updates["adminNote"] is not None:
        updates["adminNote"] = _clean_text(updates["adminNote"], 400)
    updates["updatedAt"] = datetime.now(timezone.utc)

    await db["it_placements"].update_one({"_id": ObjectId(placement_id)}, {"$set": updates})
    updated = await db["it_placements"].find_one({"_id": ObjectId(placement_id)})

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=f"placement.{updated.get('status', 'updated')}",
        resource_type="it_placement",
        resource_id=placement_id,
        resource_label=updated.get("companyName", ""),
        details={"status": updated.get("status"), "fields": [k for k in updates.keys() if k != "updatedAt"]},
    )
    return _serialize_placement(updated, include_contact=True, is_admin=True)


@router.delete("/admin/{placement_id}", dependencies=_ADMIN_DEPS)
async def admin_delete_placement(
    placement_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    if not ObjectId.is_valid(placement_id):
        raise HTTPException(status_code=400, detail="Invalid placement ID")
    db = get_database()
    existing = await db["it_placements"].find_one({"_id": ObjectId(placement_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Placement not found")
    await db["it_placements"].delete_one({"_id": ObjectId(placement_id)})
    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action="placement.deleted",
        resource_type="it_placement",
        resource_id=placement_id,
        resource_label=existing.get("companyName", ""),
        details={"state": existing.get("state"), "programType": existing.get("programType")},
    )
    return {"message": "Placement deleted"}


@router.post("/admin/import-csv", dependencies=_ADMIN_DEPS)
async def admin_import_placements_csv(
    request: Request,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """
    Bulk import IT/SIWES placement rows from a CSV spreadsheet.
    Expected columns (case-insensitive, flexible):
      companyName (or company), state, area (or city), specialization (or sector),
      programType (IT 400L | SIWES 300L | SWEP 200L), roleTitle, sessionCompleted (or session),
      applicationMethod, applicationWindow, stipendBand, tips, shareContact, contactName, contactInfo.
    """
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a .csv file")

    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="CSV file exceeds 5 MB limit")

    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1", errors="ignore")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file has no header row")

    db = get_database()
    now = datetime.now(timezone.utc)
    uid = str(current_user.get("_id") or current_user.get("id") or "")
    admin_name = f"{current_user.get('firstName', '')} {current_user.get('lastName', '')}".strip() or current_user.get("email", "Admin")

    imported = 0
    skipped = 0
    errors: list[str] = []

    def _pick(row: dict, *keys: str) -> str:
        lower_map = {str(k or "").strip().lower(): (v or "") for k, v in row.items()}
        for k in keys:
            if k.lower() in lower_map and str(lower_map[k.lower()]).strip():
                return str(lower_map[k.lower()]).strip()
        return ""

    for idx, row in enumerate(reader, start=2):
        company_name = _clean_text(_pick(row, "companyName", "company", "organization", "organisation"), 140)
        state = _clean_text(_pick(row, "state", "location"), 60)
        if not company_name or not state:
            errors.append(f"Row {idx}: missing company or state")
            skipped += 1
            continue

        company_norm = normalize_company_name(company_name)
        area = _clean_text(_pick(row, "area", "city", "town"), 100)
        specialization = _clean_text(_pick(row, "specialization", "sector", "industry", "field"), 80) or "Other"
        raw_prog = _pick(row, "programType", "program", "type", "level").lower()
        if "swep" in raw_prog or "200" in raw_prog:
            prog_type = "SWEP 200L"
        elif "siwes" in raw_prog or "300" in raw_prog:
            prog_type = "SIWES 300L"
        else:
            prog_type = "IT 400L"
        session_completed = _clean_text(_pick(row, "sessionCompleted", "session", "year"), 30) or "2024/2025"
        role_title = _clean_text(_pick(row, "roleTitle", "role", "department"), 120)
        tips = _clean_text(_pick(row, "tips", "review", "notes", "advice"), 1200)
        app_method = _clean_text(_pick(row, "applicationMethod", "howApplied", "method"), 60)
        app_window = _clean_text(_pick(row, "applicationWindow", "window", "when"), 80)
        stipend = _clean_text(_pick(row, "stipendBand", "stipend", "pay"), 50)
        share_raw = _pick(row, "shareContact", "consent", "share").lower()
        share_contact = share_raw in ("true", "yes", "1", "y")
        contact_name = _clean_text(_pick(row, "contactName", "name"), 120) if share_contact else ""
        contact_info = _clean_text(_pick(row, "contactInfo", "contact", "email", "phone"), 160) if share_contact else ""
        if share_contact and not contact_info:
            share_contact = False

        # Deduplicate exact match
        dup = await db["it_placements"].find_one({
            "companyNormalized": company_norm,
            "state": state,
            "area": area,
            "sessionCompleted": session_completed,
            "programType": prog_type,
            "tips": tips,
        })
        if dup:
            skipped += 1
            continue

        await db["it_placements"].insert_one({
            "companyName": company_name,
            "companyNormalized": company_norm,
            "state": state,
            "area": area,
            "specialization": specialization,
            "programType": prog_type,
            "roleTitle": role_title,
            "sessionCompleted": session_completed,
            "applicationMethod": app_method,
            "applicationWindow": app_window,
            "stipendBand": stipend,
            "tips": tips,
            "shareContact": share_contact,
            "contactName": contact_name,
            "contactInfo": contact_info,
            "contributorLevel": _clean_text(_pick(row, "contributorLevel", "seniorLevel"), 20),
            "submittedById": uid,
            "submittedByName": admin_name,
            "submittedByEmail": current_user.get("email", ""),
            "status": "approved",
            "adminNote": "Imported via CSV",
            "source": "csv",
            "createdAt": now,
            "updatedAt": now,
        })
        imported += 1

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action="placement.csv_imported",
        resource_type="it_placement",
        resource_id="bulk",
        resource_label=file.filename or "placements.csv",
        details={"imported": imported, "skipped": skipped, "errorCount": len(errors)},
    )
    return {"imported": imported, "skipped": skipped, "errors": errors[:20]}


@router.get("/admin/export-csv", dependencies=_ADMIN_DEPS)
async def admin_export_placements_csv(status_filter: Optional[str] = Query("all", alias="status")):
    db = get_database()
    query = {} if not status_filter or status_filter == "all" else {"status": status_filter}
    docs = await db["it_placements"].find(query).sort("companyName", 1).to_list(length=5000)

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow([
        "Company", "State", "Area", "Specialization", "Program", "Role",
        "Session", "Application Method", "Window", "Stipend", "Tips",
        "Share Contact", "Contact Name", "Contact Info", "Status",
    ])
    for d in docs:
        writer.writerow([
            d.get("companyName", ""), d.get("state", ""), d.get("area", ""),
            d.get("specialization", ""), d.get("programType", ""), d.get("roleTitle", ""),
            d.get("sessionCompleted", ""), d.get("applicationMethod", ""),
            d.get("applicationWindow", ""), d.get("stipendBand", ""), d.get("tips", ""),
            "yes" if d.get("shareContact") else "no", d.get("contactName", ""),
            d.get("contactInfo", ""), d.get("status", ""),
        ])
    out.seek(0)
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=iesaui-it-placements.csv"},
    )
