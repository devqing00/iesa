"""
User Models - Persistent across all sessions

Users are the ONLY collection without session_id.
They represent the permanent identity of a person.
"""

from pydantic import BaseModel, EmailStr, Field
from typing import Optional, Literal
from datetime import datetime, date
from bson import ObjectId


class PyObjectId(ObjectId):
    """Custom ObjectId type for Pydantic"""
    @classmethod
    def __get_validators__(cls):
        yield cls.validate

    @classmethod
    def validate(cls, v):
        if not ObjectId.is_valid(v):
            raise ValueError("Invalid ObjectId")
        return ObjectId(v)

    @classmethod
    def __get_pydantic_json_schema__(cls, field_schema):
        field_schema.update(type="string")


class UserBase(BaseModel):
    email: EmailStr
    firstName: str = Field(..., min_length=1, max_length=100)
    lastName: str = Field(..., min_length=1, max_length=100)
    matricNumber: Optional[str] = Field(None, min_length=1, max_length=50)  # Flexible format
    department: str = Field(default="Industrial Engineering")
    isExternalStudent: bool = Field(default=False, description="True if student is from a department other than Industrial Engineering")
    phone: Optional[str] = Field(None, pattern=r"^\+?[0-9]{10,15}$")
    role: Literal["student", "admin", "exco"] = Field(default="student")
    bio: Optional[str] = Field(None, max_length=500)
    profilePictureUrl: Optional[str] = None
    
    # Phase 1 Enhancements
    admissionYear: Optional[int] = Field(None, ge=1975, le=2035, description="Year student was admitted")
    currentLevel: Optional[Literal["100L", "200L", "300L", "400L", "500L", "600L", "700L", "Alumni"]] = Field(None, description="Current academic level")
    skills: Optional[list[str]] = Field(default_factory=list, max_length=20, description="Student skills/interests")
    dateOfBirth: Optional[date] = Field(None, description="Student date of birth (YYYY-MM-DD)")
    gender: Optional[Literal["male", "female"]] = Field(None, description="Student gender")
    openToMentorship: Optional[bool] = Field(False, description="Whether the alumni is open to mentoring students")
    mentorshipBio: Optional[str] = Field(None, max_length=1000, description="Short bio about mentorship areas")

    # Alumni Career & External World Connection
    graduationYear: Optional[int] = Field(None, ge=1980, le=2035, description="Graduation year for alumni cohorts")
    currentCompany: Optional[str] = Field(None, max_length=120, description="Current company or organization")
    currentRole: Optional[str] = Field(None, max_length=120, description="Current job title or role")
    industry: Optional[str] = Field(None, max_length=100, description="Primary industry sector")
    location: Optional[str] = Field(None, max_length=120, description="City and country")
    linkedinUrl: Optional[str] = Field(None, max_length=300, description="LinkedIn profile URL")
    portfolioUrl: Optional[str] = Field(None, max_length=300, description="Portfolio or company website URL")
    openToReferrals: Optional[bool] = Field(False, description="Whether open to giving job/SIWES referrals")
    publicSpotlightOptIn: Optional[bool] = Field(False, description="Opt in to appear on the public Alumni showcase")
    showEmailInDirectory: Optional[bool] = Field(False, description="Show primary email to authenticated directory members")
    bookingUrl: Optional[str] = Field(None, max_length=300, description="Saved Cal.com / Calendar booking link")
    monthlyMentorshipCap: Optional[int] = Field(4, ge=1, le=30, description="Max accepted mentorship chats per month")
    showOnDonorRoll: Optional[bool] = Field(True, description="Display name on public/chapter donor acknowledgements")
    alumniVerificationStatus: Optional[Literal["verified", "pending", "rejected"]] = Field(
        None,
        description="Verification status for self-registered returning alumni",
    )
    alumniVerifiedAt: Optional[datetime] = Field(None, description="Timestamp when alumni status was verified")
    alumniVerificationNote: Optional[str] = Field(None, max_length=500, description="Optional reviewer verification note")
    graduatedFromSessionId: Optional[str] = Field(None, description="Session ID from which student graduated to Alumni")
    lastPromotedFromSessionId: Optional[str] = Field(None, description="Most recent session ID from which level rollover ran")

    # Dual Email System
    emailType: Optional[Literal["institutional", "personal"]] = Field(None, description="Type of primary email (auto-detected)")
    secondaryEmail: Optional[EmailStr] = Field(None, description="Secondary email (opposite type of primary)")
    secondaryEmailType: Optional[Literal["institutional", "personal"]] = Field(None, description="Type of secondary email")
    secondaryEmailVerified: bool = Field(default=False, description="Whether secondary email is verified")
    notificationEmailPreference: Literal["primary", "secondary", "both"] = Field(default="primary", description="Which email receives notifications")
    notificationChannelPreference: Literal["email", "in_app", "both"] = Field(default="both", description="Channel: email only, in-app only, or both")
    notificationCategories: Optional[dict] = Field(default=None, description="Per-category notification toggles (e.g. {'announcements': True, 'payments': False})")
    authProvider: Optional[str] = Field(None, description="Authentication provider (e.g., google.com, password)")
    hideLastSeen: Optional[bool] = Field(default=False, description="Whether to hide last seen status from others")
    seenGuides: list[str] = Field(default_factory=list, description="Guide toolIds already seen by this user")


class UserCreate(UserBase):
    """Model for creating a new user (via Firebase Auth — no password stored locally)"""
    firebaseUid: Optional[str] = Field(None, description="Firebase Auth UID")


class UserUpdate(BaseModel):
    """Model for updating user profile (students can only edit personal info).
    
    SECURITY: role, admissionYear, currentLevel are intentionally excluded
    to prevent privilege escalation. Admins must use dedicated endpoints
    (/api/users/{user_id}/role and /api/users/{user_id}/academic-info).
    """
    firstName: Optional[str] = Field(None, min_length=1, max_length=100)
    lastName: Optional[str] = Field(None, min_length=1, max_length=100)
    matricNumber: Optional[str] = Field(None, pattern=r"^(\d{6}|\d{2}/\d{2}[A-Z]{2}\d{3})$")
    phone: Optional[str] = Field(None, pattern=r"^\+?[0-9]{7,15}$")
    bio: Optional[str] = Field(None, max_length=500)
    # profilePictureUrl intentionally excluded - use /me/profile-picture endpoint
    skills: Optional[list[str]] = Field(None, max_length=20)
    dateOfBirth: Optional[date] = Field(None, description="Student date of birth (YYYY-MM-DD)")
    gender: Optional[Literal["male", "female"]] = None
    openToMentorship: Optional[bool] = None
    mentorshipBio: Optional[str] = Field(None, max_length=1000)
    graduationYear: Optional[int] = Field(None, ge=1980, le=2035)
    currentCompany: Optional[str] = Field(None, max_length=120)
    currentRole: Optional[str] = Field(None, max_length=120)
    industry: Optional[str] = Field(None, max_length=100)
    location: Optional[str] = Field(None, max_length=120)
    linkedinUrl: Optional[str] = Field(None, max_length=300)
    portfolioUrl: Optional[str] = Field(None, max_length=300)
    openToReferrals: Optional[bool] = None
    publicSpotlightOptIn: Optional[bool] = None
    showEmailInDirectory: Optional[bool] = None
    bookingUrl: Optional[str] = Field(None, max_length=300)
    monthlyMentorshipCap: Optional[int] = Field(None, ge=1, le=30)
    showOnDonorRoll: Optional[bool] = None
    hasCompletedOnboarding: Optional[bool] = None
    # Notification preference only — secondary email itself is managed via dedicated endpoints
    notificationEmailPreference: Optional[Literal["primary", "secondary", "both"]] = None
    notificationChannelPreference: Optional[Literal["email", "in_app", "both"]] = None
    hideLastSeen: Optional[bool] = None


class User(UserBase):
    """User response model"""
    id: str = Field(alias="_id")
    createdAt: datetime
    updatedAt: datetime
    emailVerified: bool = False
    hasCompletedOnboarding: bool = False

    class Config:
        populate_by_name = True
        json_encoders = {ObjectId: str}


class UserInDB(User):
    """Internal user model with additional metadata"""
    lastLogin: Optional[datetime] = None
    lastSeenAt: Optional[datetime] = None
    isActive: bool = True
    firebaseUid: Optional[str] = None
