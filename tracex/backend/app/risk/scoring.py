"""Explainable Risk Scoring Engine (demonstration weights, not regulatory standards)."""
from dataclasses import dataclass
from typing import Dict, List

from app.detection.base import DetectionFinding
from app.models.account import RiskLevel

ENGINE_VERSION = "tracex-risk-v1.0"

DEFAULT_WEIGHTS: Dict[str, float] = {
    "LAYERING": 0.25,
    "CIRCULAR": 0.25,
    "RAPID_MOVEMENT": 0.20,
    "FAN_IN_OUT": 0.20,
    "ANOMALY": 0.10,
}


@dataclass
class AccountRiskResult:
    account_number: str
    risk_score: float
    severity: RiskLevel
    component_scores: Dict[str, float]
    contributing_patterns: List[str]
    explanation: str
    evidence_tx_ids: List[str]
    engine_version: str = ENGINE_VERSION


def score_to_severity(score: float) -> RiskLevel:
    if score >= 85.0:
        return RiskLevel.CRITICAL
    if score >= 65.0:
        return RiskLevel.HIGH
    if score >= 35.0:
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


def _map_pattern_bucket(pattern_type: str) -> str:
    if pattern_type in {"FAN_IN", "FAN_OUT"}:
        return "FAN_IN_OUT"
    return pattern_type


def compute_account_risk_scores(
    findings: List[DetectionFinding],
    weights: Dict[str, float] | None = None,
) -> Dict[str, AccountRiskResult]:
    """Aggregate findings per account without double-counting overlapping evidence."""
    active_weights = weights or DEFAULT_WEIGHTS
    per_account_buckets: Dict[str, Dict[str, float]] = {}
    per_account_patterns: Dict[str, set[str]] = {}
    per_account_txs: Dict[str, set[str]] = {}

    for f in findings:
        bucket = _map_pattern_bucket(f.pattern_type)
        # Attribute finding to primary account and involved accounts (primary gets full, others 0.7x)
        for acc in set(f.accounts):
            factor = 1.0 if acc == f.primary_account else 0.7
            weighted_raw = f.raw_score * factor
            acc_buckets = per_account_buckets.setdefault(acc, {})
            # Take max within same bucket to avoid double-counting overlapping alerts
            if weighted_raw > acc_buckets.get(bucket, 0.0):
                acc_buckets[bucket] = round(weighted_raw, 2)

            per_account_patterns.setdefault(acc, set()).add(f.pattern_type)
            per_account_txs.setdefault(acc, set()).update(f.transaction_ids)

    results: Dict[str, AccountRiskResult] = {}
    for acc, buckets in per_account_buckets.items():
        # Weighted sum + boost for multi-pattern convergence
        weighted_sum = sum(buckets.get(b, 0.0) * w for b, w in active_weights.items())
        active_count = len(buckets)
        convergence_boost = min(25.0, max(0, active_count - 1) * 10.0)
        # Also ensure a single very strong finding (e.g. 90+) surfaces as at least MEDIUM/HIGH
        max_single = max(buckets.values()) if buckets else 0.0
        final_score = min(100.0, round(max(weighted_sum + convergence_boost, max_single * 0.75), 2))
        severity = score_to_severity(final_score)
        patterns_sorted = sorted(per_account_patterns.get(acc, set()))

        explanation = (
            f"Account {acc} is flagged as an investigation candidate (score {final_score:.1f}/100, "
            f"severity {severity.value}) based on suspicious activity indicators: "
            f"{', '.join(patterns_sorted)}. These indicators do not constitute proof of wrongdoing."
        )
        results[acc] = AccountRiskResult(
            account_number=acc,
            risk_score=final_score,
            severity=severity,
            component_scores=buckets,
            contributing_patterns=patterns_sorted,
            explanation=explanation,
            evidence_tx_ids=sorted(per_account_txs.get(acc, set())),
        )

    return results
