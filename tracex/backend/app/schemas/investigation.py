from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.investigation import InvestigationStatus, PriorityLevel


class CaseNoteCreate(BaseModel):
    note: str = Field(min_length=1, max_length=5000)


class CaseNoteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    investigation_id: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    author_name: Optional[str] = None
    note: str
    created_at: datetime


class InvestigationEvidenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    investigation_id: uuid.UUID
    alert_id: Optional[uuid.UUID] = None
    transaction_ids: List[str]
    account_ids: List[str]
    evidence_details: Dict[str, Any]
    created_at: datetime


class InvestigationCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(default="", max_length=5000)
    priority: PriorityLevel = PriorityLevel.MEDIUM
    assigned_to: Optional[uuid.UUID] = None
    alert_ids: List[uuid.UUID] = Field(default_factory=list)


class InvestigationUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=200)
    description: Optional[str] = Field(default=None, max_length=5000)
    priority: Optional[PriorityLevel] = None
    status: Optional[InvestigationStatus] = None
    assigned_to: Optional[uuid.UUID] = None
    link_alert_ids: Optional[List[uuid.UUID]] = None


class InvestigationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    case_number: str
    title: str
    description: str
    priority: PriorityLevel
    status: InvestigationStatus
    assigned_to: Optional[uuid.UUID] = None
    assignee_name: Optional[str] = None
    created_by: Optional[uuid.UUID] = None
    created_at: datetime
    updated_at: datetime
    evidence_items: List[InvestigationEvidenceResponse] = []
    notes: List[CaseNoteResponse] = []
