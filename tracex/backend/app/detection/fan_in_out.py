"""D. Fan-In and Fan-Out Detection: Concentration and dispersion hubs."""
from datetime import timedelta
from typing import List

import networkx as nx

from app.detection.base import DetectionFinding

ALGORITHM_VERSION = "fan-in-out-v1.0"


def detect_fan_in_out(
    graph: nx.MultiDiGraph,
    *,
    counterparty_threshold: int = 4,
    time_window_hours: int = 72,
    min_amount: float = 5000.0,
) -> List[DetectionFinding]:
    """Detect Fan-In (many -> one) and Fan-Out (one -> many) patterns within time window."""
    findings: List[DetectionFinding] = []
    window = timedelta(hours=time_window_hours)

    for account in graph.nodes:
        # Fan-In analysis
        in_edges = [
            (u, data)
            for u, _, data in graph.in_edges(account, data=True)
            if data.get("amount", 0.0) >= min_amount
        ]
        if len(in_edges) >= counterparty_threshold:
            in_edges.sort(key=lambda x: x[1]["transaction_time"])
            latest_time = in_edges[-1][1]["transaction_time"]
            window_edges = [e for e in in_edges if (latest_time - e[1]["transaction_time"]) <= window]
            unique_senders = {u for u, _ in window_edges}
            if len(unique_senders) >= counterparty_threshold:
                total_amt = round(sum(d["amount"] for _, d in window_edges), 2)
                score = min(100.0, 50.0 + (len(unique_senders) - counterparty_threshold) * 8.0 + 15.0)
                findings.append(
                    DetectionFinding(
                        pattern_type="FAN_IN",
                        primary_account=account,
                        accounts=[account] + sorted(unique_senders),
                        transaction_ids=[d["transaction_id"] for _, d in window_edges],
                        raw_score=round(score, 2),
                        description=(
                            f"Fan-In concentration: {len(unique_senders)} unique accounts transferred "
                            f"{total_amt:,.2f} into {account} within {time_window_hours}h."
                        ),
                        evidence={
                            "unique_counterparties": len(unique_senders),
                            "transaction_count": len(window_edges),
                            "total_amount": total_amt,
                            "time_window_hours": time_window_hours,
                            "counterparty_accounts": sorted(unique_senders),
                        },
                        algorithm_version=ALGORITHM_VERSION,
                        missing_information=[
                            "Relationship between sender accounts and beneficiary",
                            "Whether account is a registered merchant/collection agent",
                        ],
                        legitimate_explanations=[
                            "Merchant marketplace settlement or payroll/crowdfunding collection",
                            "Utility or subscription fee aggregation",
                        ],
                    )
                )

        # Fan-Out analysis
        out_edges = [
            (v, data)
            for _, v, data in graph.out_edges(account, data=True)
            if data.get("amount", 0.0) >= min_amount
        ]
        if len(out_edges) >= counterparty_threshold:
            out_edges.sort(key=lambda x: x[1]["transaction_time"])
            latest_time = out_edges[-1][1]["transaction_time"]
            window_edges = [e for e in out_edges if (latest_time - e[1]["transaction_time"]) <= window]
            unique_receivers = {v for v, _ in window_edges}
            if len(unique_receivers) >= counterparty_threshold:
                total_amt = round(sum(d["amount"] for _, d in window_edges), 2)
                score = min(100.0, 50.0 + (len(unique_receivers) - counterparty_threshold) * 8.0 + 15.0)
                findings.append(
                    DetectionFinding(
                        pattern_type="FAN_OUT",
                        primary_account=account,
                        accounts=[account] + sorted(unique_receivers),
                        transaction_ids=[d["transaction_id"] for _, d in window_edges],
                        raw_score=round(score, 2),
                        description=(
                            f"Fan-Out dispersion: {account} distributed {total_amt:,.2f} across "
                            f"{len(unique_receivers)} unique accounts within {time_window_hours}h."
                        ),
                        evidence={
                            "unique_counterparties": len(unique_receivers),
                            "transaction_count": len(window_edges),
                            "total_amount": total_amt,
                            "time_window_hours": time_window_hours,
                            "counterparty_accounts": sorted(unique_receivers),
                        },
                        algorithm_version=ALGORITHM_VERSION,
                        missing_information=[
                            "Payroll/vendor disbursement authorization records",
                        ],
                        legitimate_explanations=[
                            "Corporate payroll, vendor payouts, or dividend distribution",
                        ],
                    )
                )

    return findings
