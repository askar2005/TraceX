"""Unified AML Detection & Evidence Persistence Engine."""
from decimal import Decimal
import time
from typing import Any, Dict, List, Optional, Set
import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.detection.anomaly import detect_anomalies
from app.detection.base import DetectionFinding
from app.detection.circular import detect_circular_transactions
from app.detection.fan_in_out import detect_fan_in_out
from app.detection.layering import detect_layering
from app.detection.rapid_movement import detect_rapid_movement
from app.graph.builder import build_transaction_graph
from app.models.account import Account, RiskLevel
from app.models.alert import Alert, AlertStatus
from app.risk.scoring import AccountRiskResult, ENGINE_VERSION, compute_account_risk_scores, score_to_severity
from app.services.audit_service import record_audit_log


def execute_detection_pipeline(
    db: Session,
    *,
    time_window_hours: int = 72,
    min_amount: float = 10000.0,
    layering_min_hops: int = 3,
    rapid_window_minutes: int = 60,
    rapid_min_forwarding_ratio: float = 0.75,
    fan_threshold: int = 4,
    excluded_tx_ids: Optional[Set[str]] = None,
) -> tuple[List[DetectionFinding], Dict[str, AccountRiskResult], float]:
    """Run graph construction, all 5 detectors, and risk scoring in-memory."""
    t0 = time.perf_counter()
    graph = build_transaction_graph(db, excluded_tx_ids=excluded_tx_ids)

    findings: List[DetectionFinding] = []
    findings.extend(
        detect_layering(
            graph,
            min_hops=layering_min_hops,
            time_window_hours=time_window_hours,
            min_amount=min_amount,
        )
    )
    findings.extend(
        detect_circular_transactions(
            graph,
            min_amount=min_amount,
        )
    )
    findings.extend(
        detect_rapid_movement(
            graph,
            max_window_minutes=rapid_window_minutes,
            min_forwarding_ratio=rapid_min_forwarding_ratio,
            min_amount=min_amount,
        )
    )
    findings.extend(
        detect_fan_in_out(
            graph,
            counterparty_threshold=fan_threshold,
            time_window_hours=time_window_hours,
            min_amount=min(min_amount, 5000.0),
        )
    )
    findings.extend(detect_anomalies(graph))

    risk_results = compute_account_risk_scores(findings)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return findings, risk_results, elapsed_ms


def run_and_persist_detection(
    db: Session,
    *,
    user_id: Optional[uuid.UUID],
    time_window_hours: int = 72,
    min_amount: float = 10000.0,
    layering_min_hops: int = 3,
    rapid_window_minutes: int = 60,
    rapid_min_forwarding_ratio: float = 0.75,
    fan_threshold: int = 4,
    clear_existing_open_alerts: bool = False,
) -> Dict[str, Any]:
    """Execute full detection pipeline, persist structured Alerts, and update Account risk scores."""
    if clear_existing_open_alerts:
        db.execute(delete(Alert).where(Alert.status == AlertStatus.OPEN))

    findings, risk_results, elapsed_ms = execute_detection_pipeline(
        db,
        time_window_hours=time_window_hours,
        min_amount=min_amount,
        layering_min_hops=layering_min_hops,
        rapid_window_minutes=rapid_window_minutes,
        rapid_min_forwarding_ratio=rapid_min_forwarding_ratio,
        fan_threshold=fan_threshold,
    )

    accounts_by_num = {a.account_number: a for a in db.scalars(select(Account)).all()}

    # Reset scores before applying fresh results
    for acc in accounts_by_num.values():
        if acc.account_number in risk_results:
            res = risk_results[acc.account_number]
            acc.risk_score = Decimal(f"{res.risk_score:.2f}")
            acc.risk_level = res.severity
        else:
            acc.risk_score = Decimal("0.00")
            acc.risk_level = RiskLevel.LOW

    summary_by_pattern: Dict[str, int] = {}
    alerts_created = 0
    active_nodes = len(risk_results)

    # Check if Isolation Forest was skipped due to small dataset
    from app.graph.builder import build_transaction_graph
    g = build_transaction_graph(db)
    ml_warning = None
    if g.number_of_nodes() < 6:
        ml_warning = (
            f"Isolation Forest ML skipped (dataset has {g.number_of_nodes()} accounts; minimum 6 required). "
            "Graph-based pattern detection completed."
        )

    for f in findings:
        primary_acc = accounts_by_num.get(f.primary_account)
        acc_risk = risk_results.get(f.primary_account)
        score = acc_risk.risk_score if acc_risk else f.raw_score
        severity = score_to_severity(f.raw_score)

        evidence_payload = {
            "pattern": f.pattern_type,
            "accounts": f.accounts,
            "transaction_ids": f.transaction_ids,
            "evidence": f.evidence,
            "explanation": f.description,
            "missing_information": f.missing_information,
            "legitimate_explanations": f.legitimate_explanations,
            "algorithm_version": f.algorithm_version,
            "risk_engine_version": ENGINE_VERSION,
        }

        alert = Alert(
            pattern_type=f.pattern_type,
            severity=severity,
            risk_score=Decimal(f"{score:.2f}"),
            primary_account_id=primary_acc.id if primary_acc else None,
            description=f.description,
            evidence=evidence_payload,
            algorithm_version=f.algorithm_version,
            status=AlertStatus.OPEN,
        )
        db.add(alert)
        alerts_created += 1
        summary_by_pattern[f.pattern_type] = summary_by_pattern.get(f.pattern_type, 0) + 1

    record_audit_log(
        db,
        user_id=user_id,
        action="AML_DETECTION_RUN",
        entity_type="DetectionEngine",
        entity_id=ENGINE_VERSION,
        details={
            "alerts_created": alerts_created,
            "accounts_scored": len(risk_results),
            "summary_by_pattern": summary_by_pattern,
            "execution_ms": elapsed_ms,
        },
    )
    db.commit()

    return {
        "alerts_created": alerts_created,
        "accounts_scored": len(risk_results),
        "graph_nodes": g.number_of_nodes(),
        "graph_edges": g.number_of_edges(),
        "ml_warning": ml_warning,
        "algorithm_version": ENGINE_VERSION,
        "summary_by_pattern": summary_by_pattern,
        "execution_ms": elapsed_ms,
    }
