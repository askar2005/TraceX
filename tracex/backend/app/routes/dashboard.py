from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.models.account import Account, RiskLevel
from app.models.alert import Alert, AlertStatus
from app.models.investigation import Investigation, InvestigationStatus
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.dashboard import DashboardSummaryResponse, RiskDistributionResponse

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> DashboardSummaryResponse:
    total_accounts = db.scalar(select(func.count(Account.id))) or 0
    total_transactions = (
        db.scalar(select(func.count(Transaction.id)).where(Transaction.deleted_at.is_(None))) or 0
    )
    total_volume = (
        db.scalar(
            select(func.coalesce(func.sum(Transaction.amount), 0)).where(
                Transaction.deleted_at.is_(None)
            )
        )
        or Decimal("0.00")
    )

    suspicious_alerts = (
        db.scalar(select(func.count(Alert.id)).where(Alert.status != AlertStatus.DISMISSED)) or 0
    )
    open_investigations = (
        db.scalar(
            select(func.count(Investigation.id)).where(
                Investigation.status != InvestigationStatus.CLOSED
            )
        )
        or 0
    )
    high_risk_accounts = (
        db.scalar(
            select(func.count(Account.id)).where(
                Account.risk_level.in_([RiskLevel.HIGH, RiskLevel.CRITICAL])
            )
        )
        or 0
    )

    # Group transaction volume by date (ISO date string) in Python for DB portability
    txs = db.scalars(
        select(Transaction)
        .where(Transaction.deleted_at.is_(None))
        .order_by(Transaction.transaction_time.asc())
    ).all()
    daily_map: dict[str, dict] = {}
    for tx in txs:
        day = tx.transaction_time.strftime("%Y-%m-%d")
        bucket = daily_map.setdefault(day, {"date": day, "volume": Decimal("0"), "count": 0})
        bucket["volume"] += tx.amount
        bucket["count"] += 1
    volume_series = [
        {"date": d["date"], "volume": float(d["volume"]), "count": d["count"]}
        for d in list(daily_map.values())[-30:]
    ]

    recent_alerts_rows = db.scalars(
        select(Alert).order_by(Alert.created_at.desc()).limit(6)
    ).all()
    recent_alerts = [
        {
            "id": str(a.id),
            "pattern_type": a.pattern_type,
            "severity": a.severity.value,
            "risk_score": float(a.risk_score),
            "status": a.status.value,
            "description": a.description,
            "created_at": a.created_at.isoformat(),
        }
        for a in recent_alerts_rows
    ]

    recent_inv_rows = db.scalars(
        select(Investigation).order_by(Investigation.updated_at.desc()).limit(5)
    ).all()
    recent_investigations = [
        {
            "id": str(i.id),
            "case_number": i.case_number,
            "title": i.title,
            "priority": i.priority.value,
            "status": i.status.value,
            "updated_at": i.updated_at.isoformat(),
        }
        for i in recent_inv_rows
    ]

    return DashboardSummaryResponse(
        total_accounts=total_accounts,
        total_transactions=total_transactions,
        total_volume=Decimal(str(total_volume)),
        suspicious_alerts=suspicious_alerts,
        open_investigations=open_investigations,
        high_risk_accounts=high_risk_accounts,
        volume_series=volume_series,
        recent_alerts=recent_alerts,
        recent_investigations=recent_investigations,
    )


@router.get("/risk-distribution", response_model=RiskDistributionResponse)
def get_risk_distribution(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> RiskDistributionResponse:
    alerts = db.scalars(select(Alert)).all()
    by_severity: dict[str, int] = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
    by_pattern: dict[str, int] = {}
    for a in alerts:
        by_severity[a.severity.value] = by_severity.get(a.severity.value, 0) + 1
        by_pattern[a.pattern_type] = by_pattern.get(a.pattern_type, 0) + 1

    accounts = db.scalars(select(Account)).all()
    account_tiers: dict[str, int] = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
    for acc in accounts:
        account_tiers[acc.risk_level.value] = account_tiers.get(acc.risk_level.value, 0) + 1

    return RiskDistributionResponse(
        by_severity=by_severity,
        by_pattern=by_pattern,
        account_risk_tiers=account_tiers,
    )
