"""C. Rapid Fund Movement Detection: Quick pass-through with high forwarding ratio."""
from datetime import timedelta
from typing import List, Set

import networkx as nx

from app.detection.base import DetectionFinding

ALGORITHM_VERSION = "rapid-movement-v1.0"


def detect_rapid_movement(
    graph: nx.MultiDiGraph,
    *,
    max_window_minutes: int = 60,
    min_forwarding_ratio: float = 0.75,
    min_amount: float = 10000.0,
) -> List[DetectionFinding]:
    """Identify accounts that receive funds and rapidly transfer a high proportion onward."""
    findings: List[DetectionFinding] = []
    seen_pairs: Set[tuple[str, str]] = set()
    max_delta = timedelta(minutes=max_window_minutes)

    for account in graph.nodes:
        in_edges = [
            (u, data)
            for u, _, data in graph.in_edges(account, data=True)
            if data.get("amount", 0.0) >= min_amount
        ]
        out_edges = [
            (v, data)
            for _, v, data in graph.out_edges(account, data=True)
            if data.get("amount", 0.0) >= min_amount
        ]
        if not in_edges or not out_edges:
            continue

        in_edges.sort(key=lambda item: item[1]["transaction_time"])
        out_edges.sort(key=lambda item: item[1]["transaction_time"])

        for sender, in_data in in_edges:
            in_time = in_data["transaction_time"]
            in_amt = in_data["amount"]
            for receiver, out_data in out_edges:
                if receiver == sender:
                    continue
                out_time = out_data["transaction_time"]
                if out_time < in_time:
                    continue
                gap = out_time - in_time
                if gap > max_delta:
                    break  # out_edges is sorted by time

                out_amt = out_data["amount"]
                forwarding_ratio = out_amt / in_amt if in_amt > 0 else 0.0
                if min_forwarding_ratio <= forwarding_ratio <= 1.05:
                    pair_key = (in_data["transaction_id"], out_data["transaction_id"])
                    if pair_key in seen_pairs:
                        continue
                    seen_pairs.add(pair_key)

                    gap_minutes = round(gap.total_seconds() / 60.0, 2)
                    speed_bonus = max(0.0, (max_window_minutes - gap_minutes) / max_window_minutes) * 20.0
                    score = min(100.0, 60.0 + forwarding_ratio * 20.0 + speed_bonus)

                    findings.append(
                        DetectionFinding(
                            pattern_type="RAPID_MOVEMENT",
                            primary_account=account,
                            accounts=[sender, account, receiver],
                            transaction_ids=[in_data["transaction_id"], out_data["transaction_id"]],
                            raw_score=round(score, 2),
                            description=(
                                f"Account {account} received {in_amt:,.2f} {in_data['currency']} from {sender} "
                                f"and forwarded {out_amt:,.2f} {out_data['currency']} to {receiver} within "
                                f"{gap_minutes:.1f} minutes ({forwarding_ratio * 100:.1f}% forwarding ratio)."
                            ),
                            evidence={
                                "incoming_amount": in_amt,
                                "outgoing_amount": out_amt,
                                "time_gap_minutes": gap_minutes,
                                "forwarding_ratio": round(forwarding_ratio, 4),
                                "sender_account": sender,
                                "intermediary_account": account,
                                "receiver_account": receiver,
                                "incoming_timestamp": in_data["transaction_time_iso"],
                                "outgoing_timestamp": out_data["transaction_time_iso"],
                            },
                            algorithm_version=ALGORITHM_VERSION,
                            missing_information=[
                                "Source of funds declaration for incoming transfer",
                                "Commercial rationale for immediate pass-through",
                            ],
                            legitimate_explanations=[
                                "Real-time escrow or payment processor settlement",
                                "FX conversion or urgent supplier payment",
                            ],
                        )
                    )

    return findings
