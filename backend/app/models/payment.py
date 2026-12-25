"""
Payment Models - Session-scoped financial tracking

CRITICAL: All payments MUST have session_id.
A payment due in 2024/2025 is separate from 2025/2026.
"""

from pydantic import BaseModel, Field, field_validator
from typing import List, Literal, Optional
from datetime import datetime
from bson import ObjectId


class TicketConfig(BaseModel):
    templateUrl: str = Field(..., description="Cloudinary URL of the ticket template")
    qrCode: dict = Field(default={"x": 50, "y": 50, "size": 100})
    studentName: dict = Field(default={"x": 50, "y": 180, "fontSize": 24, "color": "#000000"})
    matricNumber: dict = Field(default={"x": 50, "y": 220, "fontSize": 16, "color": "#000000"})
    fontFamily: Optional[str] = Field(default="Helvetica")
    emailSubject: Optional[str] = Field(default=None, description="Custom email subject line")
    emailContent: Optional[str] = Field(default=None, description="Custom HTML/rich-text email body with placeholder support")


class PaymentBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    amount: float = Field(..., gt=0, description="Amount in Naira")
    sessionId: str = Field(..., description="REQUIRED: Links payment to academic session")
    mandatory: bool = Field(default=True)
    deadline: datetime
    description: Optional[str] = Field(None, max_length=1000)
    category: Optional[str] = Field(None, description="e.g., 'Dues', 'Event', 'Merchandise'")
    isBasicDues: Optional[bool] = Field(default=False, description="True for annual Basic Departmental Dues")
    ticketConfig: Optional[TicketConfig] = Field(None, description="Configuration for batch generating event tickets")

    @field_validator("sessionId", mode="before")
    @classmethod
    def convert_session_id(cls, v):
        if isinstance(v, ObjectId):
            return str(v)
        return str(v) if v is not None else v


class PaymentCreate(PaymentBase):
    """Model for creating a new payment"""
    pass


class PaymentUpdate(BaseModel):
    """Model for updating payment details"""
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    amount: Optional[float] = Field(None, gt=0)
    deadline: Optional[datetime] = None
    description: Optional[str] = Field(None, max_length=1000)
    mandatory: Optional[bool] = None
    ticketConfig: Optional[TicketConfig] = None


class Payment(PaymentBase):
    """Payment response model"""
    id: str = Field(alias="_id")
    paidBy: List[str] = Field(default_factory=list, description="List of User IDs who have paid")
    createdAt: datetime
    updatedAt: datetime

    @field_validator("id", mode="before")
    @classmethod
    def convert_id(cls, v):
        if isinstance(v, ObjectId):
            return str(v)
        return str(v) if v is not None else v

    @field_validator("paidBy", mode="before")
    @classmethod
    def convert_paid_by(cls, v):
        if not v:
            return []
        if isinstance(v, list):
            return list(dict.fromkeys(str(item) for item in v if item is not None))
        return v

    class Config:
        populate_by_name = True
        json_encoders = {ObjectId: str}


class PaymentWithStatus(Payment):
    """Payment with user's payment status"""
    hasPaid: bool = Field(default=False)
    transactionId: Optional[str] = None
    sessionName: Optional[str] = None


# Transaction tracking
class TransactionBase(BaseModel):
    studentId: str = Field(..., description="Reference to User._id")
    paymentId: str = Field(..., description="Reference to Payment._id")
    sessionId: str = Field(..., description="REQUIRED: Links to academic session")
    amount: float = Field(..., gt=0)
    paymentMethod: Literal["cash", "transfer", "card", "other"] = Field(default="transfer")
    reference: Optional[str] = Field(None, description="Payment reference/receipt number")
    status: Literal["pending", "confirmed", "failed"] = Field(default="confirmed")
    notes: Optional[str] = None

    @field_validator("studentId", "paymentId", "sessionId", mode="before")
    @classmethod
    def convert_ids(cls, v):
        if isinstance(v, ObjectId):
            return str(v)
        return str(v) if v is not None else v


class TransactionCreate(TransactionBase):
    """Model for recording a payment transaction"""
    pass


class Transaction(TransactionBase):
    """Transaction response model"""
    id: str = Field(alias="_id")
    createdAt: datetime
    verifiedBy: Optional[str] = Field(None, description="Admin who verified payment")
    verifiedAt: Optional[datetime] = None

    @field_validator("id", mode="before")
    @classmethod
    def convert_id(cls, v):
        if isinstance(v, ObjectId):
            return str(v)
        return str(v) if v is not None else v

    class Config:
        populate_by_name = True
        json_encoders = {ObjectId: str}

