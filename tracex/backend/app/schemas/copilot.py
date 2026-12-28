from typing import Any, Dict, List, Literal, Optional
import uuid

from pydantic import BaseModel, Field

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
    account_id: Optional[uuid.UUID] = None
    alert_id: Optional[uuid.UUID] = None
    investigation_id: Optional[uuid.UUID] = None
    history: List[CopilotMessage] = Field(default_factory=list)


class CopilotChatResponse(BaseModel):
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
