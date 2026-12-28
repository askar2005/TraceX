from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field

ResponseType = Literal[
    "text",
    "statistics",
    "table",
    "graph",
    "comparison",
    "transaction_timeline",
    "investigation_report",
    "clarification",
    "error",
]


class CopilotMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str


class CopilotChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: Optional[uuid.UUID] = None
    client_request_id: Optional[str] = Field(default=None, max_length=100)
    account_id: Optional[uuid.UUID] = None
    alert_id: Optional[uuid.UUID] = None
    investigation_id: Optional[uuid.UUID] = None
    history: List[CopilotMessage] = Field(default_factory=list)


class CopilotChatResponse(BaseModel):
    conversation_id: Optional[uuid.UUID] = None
    conversation_title: Optional[str] = None
    message_id: Optional[uuid.UUID] = None
    answer: str
    response_type: ResponseType = "text"
    detected_intent: str = "UNKNOWN_INTENT"
    resolved_entities: Dict[str, Any] = Field(default_factory=dict)
    evidence_references: List[Dict[str, Any]] = Field(default_factory=list)
    visualization_data: Optional[Dict[str, Any]] = None
    suggested_follow_up_questions: List[str] = Field(default_factory=list)
    referenced_transaction_ids: List[str] = Field(default_factory=list)
    referenced_account_ids: List[str] = Field(default_factory=list)
    referenced_alert_ids: List[str] = Field(default_factory=list)
    evidence_sufficient: bool = True
    model_used: str = "deterministic-fallback"
    provider_status: str = "fallback"  # "gemini" | "fallback" | "insufficient"
    fallback_reason: Optional[str] = None
    context_summary: Dict[str, Any] = Field(default_factory=dict)


class ConversationCreateRequest(BaseModel):
    title: Optional[str] = Field(default="New Investigation", min_length=1, max_length=200)
    context: Dict[str, Any] = Field(default_factory=dict)


class ConversationUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    context: Optional[Dict[str, Any]] = None


class ConversationMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    conversation_id: uuid.UUID
    client_request_id: Optional[str] = None
    role: str
    content: str
    response_type: str
    detected_intent: str
    visualization_data: Optional[Dict[str, Any]] = None
    evidence_references: List[Dict[str, Any]] = Field(default_factory=list)
    resolved_entities: Dict[str, Any] = Field(default_factory=dict)
    suggested_questions: List[str] = Field(default_factory=list)
    referenced_transaction_ids: List[str] = Field(default_factory=list)
    referenced_account_ids: List[str] = Field(default_factory=list)
    referenced_alert_ids: List[str] = Field(default_factory=list)
    provider: str
    model_used: str
    status: str
    fallback_reason: Optional[str] = None
    created_at: datetime


class ConversationSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    context: Dict[str, Any]
    created_at: datetime
    updated_at: datetime
    message_count: int = 0


class ConversationDetailResponse(ConversationSummaryResponse):
    messages: List[ConversationMessageResponse] = Field(default_factory=list)
