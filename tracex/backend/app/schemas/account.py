from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional
import uuid

from pydantic import BaseModel, ConfigDict

from app.models.account import RiskLevel


class AccountSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    account_number: str
    account_holder_name: str
    account_type: str
    bank_name: str
    country: str
    risk_level: RiskLevel
    risk_score: Decimal
    is_synthetic: bool
    created_at: datetime


class AccountDetail(AccountSummary):
    incoming_count: int = 0
    outgoing_count: int = 0
    total_incoming_amount: Decimal = Decimal("0.00")
    total_outgoing_amount: Decimal = Decimal("0.00")
    connected_accounts_count: int = 0
    alerts: List[dict[str, Any]] = []
    recent_transactions: List[dict[str, Any]] = []
    timeline: List[dict[str, Any]] = []
