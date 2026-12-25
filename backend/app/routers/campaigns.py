from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from typing import List, Literal, Optional
from datetime import datetime, timezone
from bson import ObjectId
from app.core.security import get_current_user
from app.core.permissions import require_permission
from app.core.audit import AuditLogger
from app.db import get_database

router = APIRouter(prefix="/api/v1/campaigns", tags=["Automated Campaigns"])

TriggerType = Literal["unpaid_due", "inactive_student", "unenrolled_student", "custom"]
ActionType = Literal["email", "in_app", "both"]

class CampaignCreate(BaseModel):
    name: str = Field(..., max_length=100)
    triggerType: TriggerType = Field(..., description="e.g. unpaid_due, inactive_student")
    conditionValue: str = Field(..., description="e.g. paymentId or days inactive")
    actionType: ActionType = Field(..., description="e.g. email, in_app")
    messageTemplate: str = Field(...)
    intervalDays: int = Field(default=3, ge=1)
    isActive: bool = Field(default=True)

class CampaignUpdate(BaseModel):
    name: Optional[str] = None
    triggerType: Optional[TriggerType] = None
    conditionValue: Optional[str] = None
    actionType: Optional[ActionType] = None
    messageTemplate: Optional[str] = None
    intervalDays: Optional[int] = Field(default=None, ge=1)
    isActive: Optional[bool] = None

class CampaignResponse(BaseModel):
    id: str
    name: str
    triggerType: str
    conditionValue: str
    actionType: str
    messageTemplate: str
    intervalDays: int
    isActive: bool
    createdAt: datetime
    updatedAt: datetime
    lastRunAt: Optional[datetime] = None

@router.post("/", response_model=CampaignResponse, status_code=status.HTTP_201_CREATED)
async def create_campaign(
    request: Request,
    campaign: CampaignCreate,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("campaign:manage")),
):
    """Create a new automated drip campaign."""
    db = get_database()
    
    doc = campaign.model_dump()
    doc["createdAt"] = datetime.now(timezone.utc)
    doc["updatedAt"] = doc["createdAt"]
    doc["lastRunAt"] = None
    doc["createdBy"] = current_user["_id"]
    
    result = await db["campaigns"].insert_one(doc)
    doc["id"] = str(result.inserted_id)

    await AuditLogger.log(
        action="campaign.created",
        actor_id=str(current_user["_id"]),
        actor_email=current_user.get("email", ""),
        resource_type="campaign",
        resource_id=doc["id"],
        details={"name": doc["name"], "triggerType": doc["triggerType"], "actionType": doc["actionType"]},
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    return doc

@router.get("/", response_model=List[CampaignResponse])
async def get_campaigns(
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("admin:dashboard")),
):
    """List all campaigns."""
    db = get_database()
    campaigns = await db["campaigns"].find({}).sort("createdAt", -1).to_list(length=100)
    
    for c in campaigns:
        c["id"] = str(c["_id"])
        
    return campaigns

@router.put("/{campaign_id}", response_model=CampaignResponse)
async def update_campaign(
    request: Request,
    campaign_id: str,
    update_data: CampaignUpdate,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("campaign:manage")),
):
    """Update a campaign."""
    db = get_database()
    
    if not ObjectId.is_valid(campaign_id):
        raise HTTPException(status_code=400, detail="Invalid campaign ID")
        
    update_dict = {k: v for k, v in update_data.model_dump(exclude_unset=True).items() if v is not None}
    if not update_dict:
        raise HTTPException(status_code=400, detail="No fields to update")
        
    before_doc = await db["campaigns"].find_one({"_id": ObjectId(campaign_id)})
    if not before_doc:
        raise HTTPException(status_code=404, detail="Campaign not found")

    update_dict["updatedAt"] = datetime.now(timezone.utc)
    
    result = await db["campaigns"].find_one_and_update(
        {"_id": ObjectId(campaign_id)},
        {"$set": update_dict},
        return_document=True
    )
    
    if not result:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    result["id"] = str(result["_id"])

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.CAMPAIGN_UPDATED,
        resource_type="campaign",
        resource_id=result["id"],
        resource_label=result.get("name"),
        details={"name": result.get("name")},
        before=before_doc,
        after=result,
        diff_fields=[k for k in update_dict.keys() if k != "updatedAt"],
    )
    return result

@router.put("/{campaign_id}/toggle", response_model=CampaignResponse)
async def toggle_campaign(
    request: Request,
    campaign_id: str,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("campaign:manage")),
):
    """Toggle a campaign's active status."""
    db = get_database()
    
    if not ObjectId.is_valid(campaign_id):
        raise HTTPException(status_code=400, detail="Invalid campaign ID")
        
    campaign = await db["campaigns"].find_one({"_id": ObjectId(campaign_id)})
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
        
    new_status = not campaign.get("isActive", True)
    
    result = await db["campaigns"].find_one_and_update(
        {"_id": ObjectId(campaign_id)},
        {"$set": {"isActive": new_status, "updatedAt": datetime.now(timezone.utc)}},
        return_document=True
    )
    
    result["id"] = str(result["_id"])

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.CAMPAIGN_TOGGLED,
        resource_type="campaign",
        resource_id=result["id"],
        resource_label=result.get("name"),
        details={"name": result.get("name")},
        before={"isActive": campaign.get("isActive", True)},
        after={"isActive": new_status},
    )
    return result

@router.delete("/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_campaign(
    request: Request,
    campaign_id: str,
    current_user: dict = Depends(get_current_user),
    _perm: None = Depends(require_permission("campaign:manage")),
):
    """Delete a campaign."""
    db = get_database()
    
    if not ObjectId.is_valid(campaign_id):
        raise HTTPException(status_code=400, detail="Invalid campaign ID")
        
    existing = await db["campaigns"].find_one({"_id": ObjectId(campaign_id)})
    if not existing:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await db["campaigns"].delete_one({"_id": ObjectId(campaign_id)})

    await AuditLogger.log_from_request(
        request=request,
        current_user=current_user,
        action=AuditLogger.CAMPAIGN_DELETED,
        resource_type="campaign",
        resource_id=campaign_id,
        resource_label=existing.get("name"),
        details={"name": existing.get("name"), "triggerType": existing.get("triggerType")},
    )
