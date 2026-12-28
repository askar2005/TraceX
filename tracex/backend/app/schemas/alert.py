from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.account import RiskLevel
from app.models.alert import AlertStatus


class AlertResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    pattern_type: str
    severity: RiskLevel
    risk_score: Decimal
    primary_account_id: Optional[uuid.UUID] = None
    primary_account_number: Optional[str] = None
    description: str
    evidence: Dict[str, Any]
    algorithm_version: str
    status: AlertStatus
    created_at: datetime


class AlertStatusUpdate(BaseModel):
    status: AlertStatus


class DetectionRunRequest(BaseModel):
    time_window_hours: int = Field(default=72, ge=1, le=720)
    min_amount: float = Field(default=10000.0, ge=0)
    layering_min_hops: int = Field(default=3, ge=2, le=8)
    rapid_window_minutes: int = Field(default=60, ge=1, le=1440)
    rapid_min_forwarding_ratio: float = Field(default=0.75, ge=0.1, le=1.0)
    fan_threshold: int = Field(default=4, ge=2, le=50)
    clear_existing_open_alerts: bool = False


class DetectionRunResponse(BaseModel):
    alerts_created: int
    accounts_scored: int
    graph_nodes: int = 0
    graph_edges: int = 0
    ml_warning: Optional[str] = None
    algorithm_version: str
    summary_by_pattern: Dict[str, int]
    execution_ms: float


class WhatIfRequest(BaseModel):
    excluded_transaction_ids: List[str] = Field(default_factory=list)
    account_id: Optional[uuid.UUID] = None
    time_window_hours: int = Field(default=72, ge=1, le=720)
