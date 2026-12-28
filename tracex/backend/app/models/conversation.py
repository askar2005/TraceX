import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, JSONBCompat


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), default="New Investigation", nullable=False)
    context: Mapped[dict] = mapped_column(JSONBCompat, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )

    messages = relationship(
        "ConversationMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ConversationMessage.created_at.asc()",
    )


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    client_request_id: Mapped[Optional[str]] = mapped_column(String(100), index=True, nullable=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # "user" | "assistant"
    content: Mapped[str] = mapped_column(Text, nullable=False)
    response_type: Mapped[str] = mapped_column(String(40), default="text", nullable=False)
    detected_intent: Mapped[str] = mapped_column(String(64), default="UNKNOWN_INTENT", nullable=False)
    visualization_data: Mapped[Optional[dict]] = mapped_column(JSONBCompat, nullable=True)
    evidence_references: Mapped[list] = mapped_column(JSONBCompat, default=list, nullable=False)
    resolved_entities: Mapped[dict] = mapped_column(JSONBCompat, default=dict, nullable=False)
    suggested_questions: Mapped[list] = mapped_column(JSONBCompat, default=list, nullable=False)
    referenced_transaction_ids: Mapped[list] = mapped_column(JSONBCompat, default=list, nullable=False)
    referenced_account_ids: Mapped[list] = mapped_column(JSONBCompat, default=list, nullable=False)
    referenced_alert_ids: Mapped[list] = mapped_column(JSONBCompat, default=list, nullable=False)
    provider: Mapped[str] = mapped_column(String(40), default="fallback", nullable=False)
    model_used: Mapped[str] = mapped_column(String(64), default="none", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)
    fallback_reason: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )

    conversation = relationship("Conversation", back_populates="messages")
