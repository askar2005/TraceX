from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel, Field


class CopilotMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str


class CopilotChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    account_id: Optional[uuid.UUID] = None
    alert_id: Optional[uuid.UUID] = None
    investigation_id: Optional[uuid.UUID] = None
    history: List[CopilotMessage] = Field(default_factory=list)


class CopilotChatResponse(BaseModel):
    answer: str
    referenced_transaction_ids: List[str]
    referenced_account_ids: List[str]
    referenced_alert_ids: List[str]
    evidence_sufficient: bool
    model_used: str
    provider_status: str = "fallback"  # "gemini" | "fallback" | "insufficient"
    fallback_reason: Optional[str] = None
    context_summary: Dict[str, Any]
