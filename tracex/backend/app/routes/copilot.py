from datetime import datetime, timezone
from typing import Annotated, List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.copilot_service import ask_copilot
from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.models.conversation import Conversation, ConversationMessage
from app.models.user import User
from app.schemas.copilot import (
    ConversationCreateRequest,
    ConversationDetailResponse,
    ConversationMessageResponse,
    ConversationSummaryResponse,
    ConversationUpdateRequest,
    CopilotChatRequest,
    CopilotChatResponse,
    CopilotMessage,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/copilot", tags=["AI Copilot"])


def _generate_conversation_title(question: str) -> str:
    cleaned = " ".join(question.strip().split())
    if not cleaned:
        return "New Investigation"
    if len(cleaned) <= 56:
        return cleaned
    return cleaned[:53].rstrip() + "..."


def _get_owned_conversation(
    db: Session,
    conversation_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Conversation:
    conv = db.get(Conversation, conversation_id)
    if conv is None or conv.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return conv


@router.post("/conversations", response_model=ConversationSummaryResponse, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreateRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> ConversationSummaryResponse:
    conv = Conversation(
        user_id=current_user.id,
        title=(payload.title or "New Investigation").strip()[:200],
        context=payload.context or {},
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ConversationSummaryResponse(
        id=conv.id,
        title=conv.title,
        context=conv.context,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        message_count=0,
    )


@router.get("/conversations", response_model=List[ConversationSummaryResponse])
def list_conversations(
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    search: Optional[str] = Query(default=None),
) -> List[ConversationSummaryResponse]:
    stmt = select(Conversation).where(Conversation.user_id == current_user.id)
    if search and search.strip():
        stmt = stmt.where(Conversation.title.ilike(f"%{search.strip()}%"))
    convs = db.scalars(stmt.order_by(Conversation.updated_at.desc()).limit(50)).all()

    results: List[ConversationSummaryResponse] = []
    for c in convs:
        msg_count = (
            db.scalar(
                select(func.count(ConversationMessage.id)).where(
                    ConversationMessage.conversation_id == c.id
                )
            )
            or 0
        )
        results.append(
            ConversationSummaryResponse(
                id=c.id,
                title=c.title,
                context=c.context,
                created_at=c.created_at,
                updated_at=c.updated_at,
                message_count=msg_count,
            )
        )
    return results


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation(
    conversation_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> ConversationDetailResponse:
    conv = _get_owned_conversation(db, conversation_id, current_user.id)
    msgs = db.scalars(
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == conv.id)
        .order_by(ConversationMessage.created_at.asc())
    ).all()
    return ConversationDetailResponse(
        id=conv.id,
        title=conv.title,
        context=conv.context,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        message_count=len(msgs),
        messages=[ConversationMessageResponse.model_validate(m) for m in msgs],
    )


@router.get("/conversations/{conversation_id}/messages", response_model=List[ConversationMessageResponse])
def get_conversation_messages(
    conversation_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> List[ConversationMessageResponse]:
    conv = _get_owned_conversation(db, conversation_id, current_user.id)
    msgs = db.scalars(
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == conv.id)
        .order_by(ConversationMessage.created_at.asc())
    ).all()
    return [ConversationMessageResponse.model_validate(m) for m in msgs]


@router.patch("/conversations/{conversation_id}", response_model=ConversationSummaryResponse)
def update_conversation(
    conversation_id: uuid.UUID,
    payload: ConversationUpdateRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> ConversationSummaryResponse:
    conv = _get_owned_conversation(db, conversation_id, current_user.id)
    if payload.title is not None:
        conv.title = payload.title.strip()[:200]
    if payload.context is not None:
        conv.context = payload.context
    conv.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(conv)
    msg_count = (
        db.scalar(
            select(func.count(ConversationMessage.id)).where(
                ConversationMessage.conversation_id == conv.id
            )
        )
        or 0
    )
    return ConversationSummaryResponse(
        id=conv.id,
        title=conv.title,
        context=conv.context,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        message_count=msg_count,
    )


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    conv = _get_owned_conversation(db, conversation_id, current_user.id)
    db.delete(conv)
    db.commit()
    return {"message": "Conversation deleted.", "id": str(conversation_id)}


@router.post("/chat", response_model=CopilotChatResponse)
def copilot_chat(
    payload: CopilotChatRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> CopilotChatResponse:
    conv: Optional[Conversation] = None
    persisted_history: List[CopilotMessage] = []

    if payload.conversation_id is not None:
        conv = _get_owned_conversation(db, payload.conversation_id, current_user.id)
        # Idempotency: if client_request_id already produced an assistant message, return it
        if payload.client_request_id:
            existing_assistant = db.scalar(
                select(ConversationMessage).where(
                    ConversationMessage.conversation_id == conv.id,
                    ConversationMessage.client_request_id == payload.client_request_id,
                    ConversationMessage.role == "assistant",
                )
            )
            if existing_assistant is not None:
                return CopilotChatResponse(
                    conversation_id=conv.id,
                    conversation_title=conv.title,
                    message_id=existing_assistant.id,
                    answer=existing_assistant.content,
                    response_type=existing_assistant.response_type,  # type: ignore[arg-type]
                    detected_intent=existing_assistant.detected_intent,
                    resolved_entities=existing_assistant.resolved_entities,
                    evidence_references=existing_assistant.evidence_references,
                    visualization_data=existing_assistant.visualization_data,
                    suggested_follow_up_questions=existing_assistant.suggested_questions,
                    referenced_transaction_ids=existing_assistant.referenced_transaction_ids,
                    referenced_account_ids=existing_assistant.referenced_account_ids,
                    referenced_alert_ids=existing_assistant.referenced_alert_ids,
                    evidence_sufficient=existing_assistant.provider != "insufficient",
                    model_used=existing_assistant.model_used,
                    provider_status=existing_assistant.provider,
                    fallback_reason=existing_assistant.fallback_reason,
                    context_summary={
                        "accounts": len(existing_assistant.referenced_account_ids),
                        "transactions": len(existing_assistant.referenced_transaction_ids),
                        "alerts": len(existing_assistant.referenced_alert_ids),
                    },
                )

        prior_msgs = db.scalars(
            select(ConversationMessage)
            .where(ConversationMessage.conversation_id == conv.id)
            .order_by(ConversationMessage.created_at.asc())
        ).all()
        persisted_history = [
            CopilotMessage(role=m.role, content=m.content)
            for m in prior_msgs[-12:]
            if m.role in ("user", "assistant")
        ]
    else:
        conv = Conversation(
            user_id=current_user.id,
            title=_generate_conversation_title(payload.question),
            context={
                "account_id": str(payload.account_id) if payload.account_id else None,
                "alert_id": str(payload.alert_id) if payload.alert_id else None,
                "investigation_id": str(payload.investigation_id) if payload.investigation_id else None,
            },
        )
        db.add(conv)
        db.flush()

    effective_history = persisted_history if persisted_history else payload.history

    # Auto-title if conversation still has default title
    if conv.title == "New Investigation":
        conv.title = _generate_conversation_title(payload.question)

    user_msg = ConversationMessage(
        conversation_id=conv.id,
        client_request_id=payload.client_request_id,
        role="user",
        content=payload.question,
        response_type="text",
        detected_intent="USER_QUERY",
        provider="user",
        model_used="user",
        status="completed",
    )
    db.add(user_msg)
    db.flush()

    response = ask_copilot(
        db,
        question=payload.question,
        account_id=payload.account_id,
        alert_id=payload.alert_id,
        investigation_id=payload.investigation_id,
        history=effective_history,
    )

    assistant_msg = ConversationMessage(
        conversation_id=conv.id,
        client_request_id=payload.client_request_id,
        role="assistant",
        content=response.answer,
        response_type=response.response_type,
        detected_intent=response.detected_intent,
        visualization_data=response.visualization_data,
        evidence_references=response.evidence_references,
        resolved_entities=response.resolved_entities,
        suggested_questions=response.suggested_follow_up_questions,
        referenced_transaction_ids=response.referenced_transaction_ids,
        referenced_account_ids=response.referenced_account_ids,
        referenced_alert_ids=response.referenced_alert_ids,
        provider=response.provider_status,
        model_used=response.model_used,
        status="completed",
        fallback_reason=response.fallback_reason,
    )
    db.add(assistant_msg)
    conv.context = {
        "account_id": str(payload.account_id) if payload.account_id else conv.context.get("account_id"),
        "alert_id": str(payload.alert_id) if payload.alert_id else conv.context.get("alert_id"),
        "investigation_id": str(payload.investigation_id) if payload.investigation_id else conv.context.get("investigation_id"),
        "resolved_entities": response.resolved_entities,
    }
    conv.updated_at = datetime.now(timezone.utc)

    record_audit_log(
        db,
        user_id=current_user.id,
        action="COPILOT_QUERY",
        entity_type="Copilot",
        entity_id=str(conv.id),
        details={
            "conversation_id": str(conv.id),
            "intent": response.detected_intent,
            "model_used": response.model_used,
            "provider_status": response.provider_status,
        },
    )
    db.commit()
    db.refresh(assistant_msg)

    response.conversation_id = conv.id
    response.conversation_title = conv.title
    response.message_id = assistant_msg.id
    return response
