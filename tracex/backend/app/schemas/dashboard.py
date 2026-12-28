from decimal import Decimal
from typing import Any, Dict, List
from pydantic import BaseModel


class DashboardSummaryResponse(BaseModel):
    total_accounts: int
    total_transactions: int
    total_volume: Decimal
    suspicious_alerts: int
    open_investigations: int
    high_risk_accounts: int
    volume_series: List[Dict[str, Any]]
    recent_alerts: List[Dict[str, Any]]
    recent_investigations: List[Dict[str, Any]]


class RiskDistributionResponse(BaseModel):
    by_severity: Dict[str, int]
    by_pattern: Dict[str, int]
    account_risk_tiers: Dict[str, int]
