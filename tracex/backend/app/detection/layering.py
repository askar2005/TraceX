"""A. Layering Detection: Multi-hop chronological fund forwarding chains."""
from datetime import timedelta
from typing import Dict, List, Set

import networkx as nx

from app.detection.base import DetectionFinding

ALGORITHM_VERSION = "layering-v1.0"


def detect_layering(
    graph: nx.MultiDiGraph,
    *,
    min_hops: int = 3,
    max_hops: int = 6,
    time_window_hours: int = 72,
    min_amount: float = 10000.0,
    min_retention_ratio: float = 0.65,
) -> List[DetectionFinding]:
    """Detect suspicious multi-hop chronological transaction chains."""
    findings: List[DetectionFinding] = []
    seen_chains: Set[tuple[str, ...]] = set()
    max_delta = timedelta(hours=time_window_hours)

    # Sort outgoing edges by timestamp for each node
    out_edges_by_node: Dict[str, List[tuple[str, dict]]] = {}
    for u in graph.nodes:
        edges = [
            (v, data)
            for _, v, data in graph.out_edges(u, data=True)
            if data.get("amount", 0.0) >= min_amount
        ]
        edges.sort(key=lambda item: item[1]["transaction_time"])
        if edges:
            out_edges_by_node[u] = edges

    def dfs(
        path_nodes: List[str],
        path_edges: List[dict],
        first_amount: float,
        start_time,
    ) -> None:
        if len(findings) >= 50:
            return
        current = path_nodes[-1]
        hops = len(path_edges)
        if hops >= min_hops:
            chain_key = tuple(e["transaction_id"] for e in path_edges)
            if chain_key not in seen_chains:
                seen_chains.add(chain_key)
                final_amount = path_edges[-1]["amount"]
                retention = round(final_amount / first_amount, 4) if first_amount > 0 else 0.0
                duration_mins = round(
                    (path_edges[-1]["transaction_time"] - start_time).total_seconds() / 60.0,
                    2,
                )
                score = min(100.0, 55.0 + (hops - min_hops) * 10.0 + retention * 25.0)
                findings.append(
                    DetectionFinding(
                        pattern_type="LAYERING",
                        primary_account=path_nodes[0],
                        accounts=list(path_nodes),
                        transaction_ids=[e["transaction_id"] for e in path_edges],
                        raw_score=round(score, 2),
                        description=(
                            f"Multi-hop layering chain across {hops} transfers "
                            f"({ ' -> '.join(path_nodes) }) retaining {retention * 100:.1f}% of initial value."
                        ),
                        evidence={
                            "hop_count": hops,
                            "initial_amount": first_amount,
                            "final_amount": final_amount,
                            "forwarding_retention_ratio": retention,
                            "duration_minutes": duration_mins,
                            "path_accounts": list(path_nodes),
                            "transactions": [
                                {
                                    "transaction_id": e["transaction_id"],
                                    "amount": e["amount"],
                                    "currency": e["currency"],
                                    "timestamp": e["transaction_time_iso"],
                                }
                                for e in path_edges
                            ],
                        },
                        algorithm_version=ALGORITHM_VERSION,
                        missing_information=[
                            "Beneficial ownership and corporate relationship between intermediary accounts",
                            "Underlying invoices or commercial contracts for each hop",
                        ],
                        legitimate_explanations=[
                            "Multi-tier supply chain settlement or escrow disbursement",
                            "Treasury sweep across affiliated subsidiary accounts",
                        ],
                    )
                )

        if hops >= max_hops:
            return

        last_edge = path_edges[-1]
        last_time = last_edge["transaction_time"]
        last_amt = last_edge["amount"]

        for nxt, data in out_edges_by_node.get(current, []):
            if nxt in path_nodes:
                continue  # cycles handled by circular detector
            tx_time = data["transaction_time"]
            if tx_time < last_time or (tx_time - start_time) > max_delta:
                continue
            # Require plausible forwarding ratio relative to previous hop
            if data["amount"] > last_amt * 1.15 or data["amount"] < last_amt * min_retention_ratio:
                continue
            dfs(path_nodes + [nxt], path_edges + [data], first_amount, start_time)

    for start_node, edges in out_edges_by_node.items():
        for nxt, data in edges:
            if nxt == start_node:
                continue
            dfs([start_node, nxt], [data], data["amount"], data["transaction_time"])

    return findings
