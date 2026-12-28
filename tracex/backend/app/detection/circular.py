"""B. Circular Transaction Detection: Directed round-trip fund cycles."""
from typing import Dict, List, Set

import networkx as nx

from app.detection.base import DetectionFinding

ALGORITHM_VERSION = "circular-v1.0"


def detect_circular_transactions(
    graph: nx.MultiDiGraph,
    *,
    min_cycle_length: int = 3,
    max_cycle_length: int = 6,
    min_amount: float = 10000.0,
) -> List[DetectionFinding]:
    """Detect directed cycles (A -> B -> C -> A) and compare amounts & duration."""
    findings: List[DetectionFinding] = []

    # Build a simple DiGraph of qualifying edges for cycle enumeration
    simple_g = nx.DiGraph()
    for u, v, data in graph.edges(data=True):
        if data.get("amount", 0.0) >= min_amount:
            simple_g.add_edge(u, v)

    seen_cycles: Set[frozenset[str]] = set()
    for cycle in nx.simple_cycles(simple_g, length_bound=max_cycle_length):
        if len(findings) >= 50:
            break
        if len(cycle) < min_cycle_length or len(cycle) > max_cycle_length:
            continue
        cycle_set = frozenset(cycle)
        if cycle_set in seen_cycles:
            continue
        seen_cycles.add(cycle_set)

        # Gather representative edges along the cycle
        cycle_edges: List[dict] = []
        valid_cycle = True
        for i in range(len(cycle)):
            u = cycle[i]
            v = cycle[(i + 1) % len(cycle)]
            edge_map: Dict[str, dict] = graph.get_edge_data(u, v) or {}
            qualifying = [d for d in edge_map.values() if d.get("amount", 0.0) >= min_amount]
            if not qualifying:
                valid_cycle = False
                break
            qualifying.sort(key=lambda d: d["transaction_time"])
            cycle_edges.append(qualifying[0])

        if not valid_cycle or not cycle_edges:
            continue

        amounts = [e["amount"] for e in cycle_edges]
        times = [e["transaction_time"] for e in cycle_edges]
        duration_mins = round((max(times) - min(times)).total_seconds() / 60.0, 2)
        min_amt = min(amounts)
        max_amt = max(amounts)
        consistency = round(min_amt / max_amt, 4) if max_amt > 0 else 0.0

        # Check if cycle repeats multiple times
        repeat_count = min(
            len([d for d in (graph.get_edge_data(cycle[i], cycle[(i + 1) % len(cycle)]) or {}).values() if d.get("amount", 0.0) >= min_amount])
            for i in range(len(cycle))
        )

        score = min(100.0, 65.0 + consistency * 20.0 + (repeat_count - 1) * 10.0)
        ordered_cycle = cycle + [cycle[0]]

        findings.append(
            DetectionFinding(
                pattern_type="CIRCULAR",
                primary_account=cycle[0],
                accounts=ordered_cycle,
                transaction_ids=[e["transaction_id"] for e in cycle_edges],
                raw_score=round(score, 2),
                description=(
                    f"Circular fund flow detected across {len(cycle)} accounts "
                    f"({ ' -> '.join(ordered_cycle) }) with {consistency * 100:.1f}% amount consistency."
                ),
                evidence={
                    "cycle_length": len(cycle),
                    "cycle_accounts": ordered_cycle,
                    "duration_minutes": duration_mins,
                    "min_amount": min_amt,
                    "max_amount": max_amt,
                    "amount_consistency_ratio": consistency,
                    "repeat_count": repeat_count,
                    "transactions": [
                        {
                            "transaction_id": e["transaction_id"],
                            "amount": e["amount"],
                            "currency": e["currency"],
                            "timestamp": e["transaction_time_iso"],
                        }
                        for e in cycle_edges
                    ],
                },
                algorithm_version=ALGORITHM_VERSION,
                missing_information=[
                    "Purpose of round-trip transfers and whether parties share common control",
                    "Account KYC profiles and declared business activities",
                ],
                legitimate_explanations=[
                    "Bilateral trade reversals, refunds, or netting settlements",
                    "Intra-group liquidity balancing",
                ],
            )
        )

    return findings
