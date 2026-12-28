import math
from typing import Annotated, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.detection.engine import execute_detection_pipeline, run_and_persist_detection
from app.models.account import Account, RiskLevel
from app.models.alert import Alert, AlertStatus
from app.models.user import User
from app.schemas.alert import (
    AlertResponse,
    AlertStatusUpdate,
    DetectionRunRequest,
    DetectionRunResponse,
    WhatIfRequest,
)
from app.schemas.common import PaginatedResponse
from app.services.audit_service import record_audit_log

router = APIRouter(tags=["Detection & Alerts"])


def _to_alert_response(a: Alert) -> AlertResponse:
    return AlertResponse(
        id=a.id,
        pattern_type=a.pattern_type,
        severity=a.severity,
        risk_score=a.risk_score,
        primary_account_id=a.primary_account_id,
        primary_account_number=a.primary_account.account_number if a.primary_account else None,
        description=a.description,
        evidence=a.evidence,
        algorithm_version=a.algorithm_version,
        status=a.status,
        created_at=a.created_at,
    )


@router.post("/detection/run", response_model=DetectionRunResponse)
def run_detection(
    payload: DetectionRunRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> DetectionRunResponse:
    result = run_and_persist_detection(
        db,
        user_id=current_user.id,
        time_window_hours=payload.time_window_hours,
        min_amount=payload.min_amount,
        layering_min_hops=payload.layering_min_hops,
        rapid_window_minutes=payload.rapid_window_minutes,
        rapid_min_forwarding_ratio=payload.rapid_min_forwarding_ratio,
        fan_threshold=payload.fan_threshold,
        clear_existing_open_alerts=payload.clear_existing_open_alerts,
    )
    return DetectionRunResponse(**result)


@router.post("/detection/what-if")
def run_what_if_simulation(
    payload: WhatIfRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    """Analytical-only simulation: excludes specified transactions without mutating DB."""
    _, baseline_risks, _ = execute_detection_pipeline(db, time_window_hours=payload.time_window_hours)
    sim_findings, sim_risks, sim_ms = execute_detection_pipeline(
        db,
        time_window_hours=payload.time_window_hours,
        excluded_tx_ids=set(payload.excluded_transaction_ids),
    )

    target_acc_num: Optional[str] = None
    if payload.account_id:
        acc = db.get(Account, payload.account_id)
        if acc:
            target_acc_num = acc.account_number

    all_accounts = sorted(set(baseline_risks.keys()) | set(sim_risks.keys()))
    if target_acc_num:
        all_accounts = [target_acc_num]

    comparisons = []
    for acc_num in all_accounts:
        orig = baseline_risks.get(acc_num)
        sim = sim_risks.get(acc_num)
        orig_score = orig.risk_score if orig else 0.0
        sim_score = sim.risk_score if sim else 0.0
        comparisons.append(
            {
                "account_number": acc_num,
                "original_score": orig_score,
                "original_severity": orig.severity.value if orig else "LOW",
                "simulated_score": sim_score,
                "simulated_severity": sim.severity.value if sim else "LOW",
                "score_delta": round(sim_score - orig_score, 2),
                "original_patterns": orig.contributing_patterns if orig else [],
                "simulated_patterns": sim.contributing_patterns if sim else [],
            }
        )

    record_audit_log(
        db,
        user_id=current_user.id,
        action="WHAT_IF_SIMULATION_RUN",
        entity_type="Simulation",
        details={
            "excluded_transaction_ids": payload.excluded_transaction_ids,
            "simulated_findings": len(sim_findings),
        },
    )
    db.commit()

    return {
        "excluded_transaction_ids": payload.excluded_transaction_ids,
        "simulated_findings_count": len(sim_findings),
        "execution_ms": sim_ms,
        "comparisons": comparisons,
        "note": "Simulation ran on an isolated analytical graph copy; database records were not modified.",
    }


@router.get("/alerts", response_model=PaginatedResponse[AlertResponse])
def list_alerts(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    pattern_type: Optional[str] = Query(default=None),
    severity: Optional[RiskLevel] = Query(default=None),
    alert_status: Optional[AlertStatus] = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
) -> PaginatedResponse[AlertResponse]:
    stmt = select(Alert).options(joinedload(Alert.primary_account))
    if pattern_type:
        stmt = stmt.where(Alert.pattern_type == pattern_type.upper())
    if severity:
        stmt = stmt.where(Alert.severity == severity)
    if alert_status:
        stmt = stmt.where(Alert.status == alert_status)

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Alert.risk_score.desc(), Alert.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[AlertResponse](
        items=[_to_alert_response(a) for a in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/alerts/{alert_id}", response_model=AlertResponse)
def get_alert(
    alert_id: uuid.UUID,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> AlertResponse:
    alert = db.scalar(
        select(Alert).options(joinedload(Alert.primary_account)).where(Alert.id == alert_id)
    )
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    return _to_alert_response(alert)


@router.patch("/alerts/{alert_id}", response_model=AlertResponse)
def update_alert_status(
    alert_id: uuid.UUID,
    payload: AlertStatusUpdate,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> AlertResponse:
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    old_status = alert.status.value
    alert.status = payload.status
    record_audit_log(
        db,
        user_id=current_user.id,
        action="ALERT_STATUS_UPDATED",
        entity_type="Alert",
        entity_id=str(alert.id),
        details={"old_status": old_status, "new_status": payload.status.value},
    )
    db.commit()
    db.refresh(alert)
    return _to_alert_response(alert)
