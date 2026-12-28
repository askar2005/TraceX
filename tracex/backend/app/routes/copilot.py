from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.ai.copilot_service import ask_copilot
from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.models.user import User
from app.schemas.copilot import CopilotChatRequest, CopilotChatResponse
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/copilot", tags=["AI Copilot"])


@router.post("/chat", response_model=CopilotChatResponse)
def copilot_chat(
    payload: CopilotChatRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> CopilotChatResponse:
    response = ask_copilot(
        db,
        question=payload.question,
        account_id=payload.account_id,
        alert_id=payload.alert_id,
        investigation_id=payload.investigation_id,
        history=payload.history,
    )
    record_audit_log(
        db,
        user_id=current_user.id,
        action="COPILOT_QUERY",
        entity_type="Copilot",
        details={
            "account_id": str(payload.account_id) if payload.account_id else None,
            "alert_id": str(payload.alert_id) if payload.alert_id else None,
            "investigation_id": str(payload.investigation_id) if payload.investigation_id else None,
            "model_used": response.model_used,
            "evidence_sufficient": response.evidence_sufficient,
        },
    )
    db.commit()
    return response
