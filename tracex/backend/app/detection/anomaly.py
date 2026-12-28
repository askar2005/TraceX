"""E. Anomaly Detection using Scikit-learn Isolation Forest."""
from typing import Dict, List

import networkx as nx
import numpy as np
from sklearn.ensemble import IsolationForest

from app.detection.base import DetectionFinding

ALGORITHM_VERSION = "isolation-forest-v1.0"


def detect_anomalies(
    graph: nx.MultiDiGraph,
    *,
    contamination: float = 0.1,
    random_state: int = 42,
) -> List[DetectionFinding]:
    """Run Isolation Forest over account-level behavioural features.

    Note: Anomaly scores indicate statistical deviation from peer baselines,
    never proof of financial crime.
    """
    accounts = list(graph.nodes)
    if len(accounts) < 6:
        return []

    feature_rows: List[List[float]] = []
    account_meta: List[Dict] = []

    for acc in accounts:
        in_edges = list(graph.in_edges(acc, data=True))
        out_edges = list(graph.out_edges(acc, data=True))
        all_edges = in_edges + out_edges

        tx_count = len(all_edges)
        in_vol = sum(d.get("amount", 0.0) for _, _, d in in_edges)
        out_vol = sum(d.get("amount", 0.0) for _, _, d in out_edges)
        avg_amt = (in_vol + out_vol) / tx_count if tx_count > 0 else 0.0
        unique_cp = len({u for u, _, _ in in_edges} | {v for _, v, _ in out_edges})
        tx_ids = [d["transaction_id"] for _, _, d in all_edges]

        feature_rows.append(
            [
                float(tx_count),
                float(avg_amt),
                float(in_vol),
                float(out_vol),
                float(unique_cp),
                float(abs(in_vol - out_vol)),
            ]
        )
        account_meta.append(
            {
                "account": acc,
                "tx_count": tx_count,
                "avg_amount": round(avg_amt, 2),
                "total_incoming": round(in_vol, 2),
                "total_outgoing": round(out_vol, 2),
                "unique_counterparties": unique_cp,
                "tx_ids": tx_ids,
            }
        )

    X = np.array(feature_rows, dtype=float)
    model = IsolationForest(
        contamination=min(max(contamination, 0.02), 0.35),
        random_state=random_state,
        n_estimators=100,
    )
    preds = model.fit_predict(X)
    raw_scores = model.decision_function(X)  # lower = more anomalous

    min_s, max_s = float(np.min(raw_scores)), float(np.max(raw_scores))
    span = (max_s - min_s) if max_s > min_s else 1.0

    findings: List[DetectionFinding] = []
    for idx, pred in enumerate(preds):
        meta = account_meta[idx]
        if pred != -1 or meta["tx_count"] == 0:
            continue

        # Normalize anomaly score to 0..100 (higher = more anomalous)
        norm_score = ((max_s - float(raw_scores[idx])) / span) * 100.0
        norm_score = round(min(max(norm_score, 40.0), 95.0), 2)

        findings.append(
            DetectionFinding(
                pattern_type="ANOMALY",
                primary_account=meta["account"],
                accounts=[meta["account"]],
                transaction_ids=meta["tx_ids"][:20],
                raw_score=norm_score,
                description=(
                    f"Statistical behavioural outlier detected for {meta['account']} "
                    f"(tx_count={meta['tx_count']}, avg_amount={meta['avg_amount']:,.2f}, "
                    f"counterparties={meta['unique_counterparties']}). Requires human review."
                ),
                evidence={
                    "tx_count": meta["tx_count"],
                    "avg_amount": meta["avg_amount"],
                    "total_incoming_volume": meta["total_incoming"],
                    "total_outgoing_volume": meta["total_outgoing"],
                    "unique_counterparties": meta["unique_counterparties"],
                    "isolation_forest_decision": round(float(raw_scores[idx]), 4),
                    "baseline_note": "Anomaly score reflects statistical deviation from dataset peer baseline, not proof of wrongdoing.",
                },
                algorithm_version=ALGORITHM_VERSION,
                missing_information=[
                    "Historical multi-month baseline for this specific account",
                    "Customer occupation/industry turnover profile",
                ],
                legitimate_explanations=[
                    "Seasonal business peak, asset sale, or one-time capital injection",
                    "High-volume treasury or settlement account",
                ],
            )
        )

    return findings
