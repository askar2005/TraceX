"""NetworkX MultiDiGraph construction and relationship analysis engine."""
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Set
import uuid

import networkx as nx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.account import Account
from app.models.transaction import Transaction


def build_transaction_graph(
    db: Session,
    *,
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    min_amount: Optional[float] = None,
    excluded_tx_ids: Optional[Set[str]] = None,
) -> nx.MultiDiGraph:
    """Build a NetworkX MultiDiGraph from persisted accounts and transactions."""
    graph = nx.MultiDiGraph()
    excluded = excluded_tx_ids or set()

    accounts = db.scalars(select(Account)).all()
    acc_by_id: Dict[uuid.UUID, Account] = {}
    for acc in accounts:
        acc_by_id[acc.id] = acc
        graph.add_node(
            acc.account_number,
            account_id=str(acc.id),
            account_number=acc.account_number,
            account_holder_name=acc.account_holder_name,
            account_type=acc.account_type,
            bank_name=acc.bank_name,
            country=acc.country,
            risk_level=acc.risk_level.value,
            risk_score=float(acc.risk_score),
            is_synthetic=acc.is_synthetic,
        )

    stmt = (
        select(Transaction)
        .where(Transaction.deleted_at.is_(None))
        .order_by(Transaction.transaction_time.asc())
    )
    if start_time is not None:
        stmt = stmt.where(Transaction.transaction_time >= start_time)
    if end_time is not None:
        stmt = stmt.where(Transaction.transaction_time <= end_time)

    transactions = db.scalars(stmt).all()
    for tx in transactions:
        if tx.external_tx_id in excluded or str(tx.id) in excluded:
            continue
        amt_float = float(tx.amount)
        if min_amount is not None and amt_float < min_amount:
            continue

        from_acc = acc_by_id.get(tx.from_account_id)
        to_acc = acc_by_id.get(tx.to_account_id)
        if from_acc is None or to_acc is None:
            continue

        graph.add_edge(
            from_acc.account_number,
            to_acc.account_number,
            key=tx.external_tx_id,
            transaction_id=tx.external_tx_id,
            db_id=str(tx.id),
            amount=amt_float,
            amount_str=str(tx.amount),
            currency=tx.currency,
            transaction_time=tx.transaction_time,
            transaction_time_iso=tx.transaction_time.isoformat(),
            transaction_type=tx.transaction_type,
            channel=tx.channel,
            status=tx.status,
        )

    return graph


def extract_account_subgraph(
    graph: nx.MultiDiGraph,
    center_account: str,
    depth: int = 2,
) -> nx.MultiDiGraph:
    """Extract an ego-centric directed/undirected k-hop subgraph around an account."""
    if center_account not in graph:
        return nx.MultiDiGraph()

    visited: Set[str] = {center_account}
    frontier: Set[str] = {center_account}
    for _ in range(depth):
        next_frontier: Set[str] = set()
        for node in frontier:
            next_frontier.update(graph.successors(node))
            next_frontier.update(graph.predecessors(node))
        next_frontier -= visited
        visited.update(next_frontier)
        frontier = next_frontier
        if not frontier:
            break

    return graph.subgraph(visited).copy()


def analyze_account_relationships(
    graph: nx.MultiDiGraph,
    account_number: str,
) -> Dict[str, Any]:
    """Return incoming, outgoing, neighbours, and hidden relationship insights."""
    if account_number not in graph:
        return {
            "account_number": account_number,
            "incoming_edges": [],
            "outgoing_edges": [],
            "predecessors": [],
            "successors": [],
            "shared_counterparties": [],
            "common_intermediaries": [],
            "connected_component_size": 0,
        }

    incoming = [
        {
            "from_account": u,
            "to_account": v,
            **data,
            "transaction_time": data["transaction_time_iso"],
        }
        for u, v, data in graph.in_edges(account_number, data=True)
    ]
    outgoing = [
        {
            "from_account": u,
            "to_account": v,
            **data,
            "transaction_time": data["transaction_time_iso"],
        }
        for u, v, data in graph.out_edges(account_number, data=True)
    ]

    preds = set(graph.predecessors(account_number))
    succs = set(graph.successors(account_number))
    direct_neighbors = preds | succs

    # Hidden relationships: 2-hop accounts sharing counterparties or acting as intermediaries
    shared_counterparties: List[Dict[str, Any]] = []
    common_intermediaries: List[Dict[str, Any]] = []

    for neighbor in direct_neighbors:
        # Other accounts that also send to or receive from this neighbor
        second_hop = (set(graph.predecessors(neighbor)) | set(graph.successors(neighbor))) - {
            account_number
        }
        for other in second_hop:
            if other not in direct_neighbors:
                shared_counterparties.append(
                    {
                        "related_account": other,
                        "via_intermediary": neighbor,
                    }
                )
        if neighbor in preds and neighbor in succs:
            common_intermediaries.append({"account": neighbor, "role": "bidirectional_hub"})

    undirected = graph.to_undirected(as_view=True)
    comp = nx.node_connected_component(undirected, account_number)

    return {
        "account_number": account_number,
        "incoming_edges": incoming,
        "outgoing_edges": outgoing,
        "predecessors": sorted(preds),
        "successors": sorted(succs),
        "shared_counterparties": shared_counterparties[:25],
        "common_intermediaries": common_intermediaries[:15],
        "connected_component_size": len(comp),
    }


def find_shortest_path(
    graph: nx.MultiDiGraph,
    source_account: str,
    target_account: str,
) -> Dict[str, Any]:
    """Find shortest directed path between two accounts."""
    if source_account not in graph or target_account not in graph:
        return {"found": False, "path": [], "edges": []}
    try:
        path = nx.shortest_path(graph, source=source_account, target=target_account)
    except nx.NetworkXNoPath:
        return {"found": False, "path": [], "edges": []}

    edges: List[Dict[str, Any]] = []
    for i in range(len(path) - 1):
        u, v = path[i], path[i + 1]
        edge_dict = graph.get_edge_data(u, v) or {}
        first_edge = next(iter(edge_dict.values()), {})
        edges.append(
            {
                "from": u,
                "to": v,
                "transaction_id": first_edge.get("transaction_id"),
                "amount": first_edge.get("amount"),
                "transaction_time": first_edge.get("transaction_time_iso"),
            }
        )
    return {"found": True, "path": path, "edges": edges}


def graph_to_cytoscape_elements(
    graph: nx.MultiDiGraph,
    suspicious_tx_ids: Optional[Iterable[str]] = None,
    suspicious_accounts: Optional[Iterable[str]] = None,
) -> Dict[str, Any]:
    """Serialize a MultiDiGraph into Cytoscape.js nodes and edges."""
    sus_txs = set(suspicious_tx_ids or [])
    sus_accs = set(suspicious_accounts or [])

    nodes = []
    for node_id, data in graph.nodes(data=True):
        nodes.append(
            {
                "data": {
                    "id": node_id,
                    "label": node_id,
                    "account_id": data.get("account_id"),
                    "holder_name": data.get("account_holder_name"),
                    "bank_name": data.get("bank_name"),
                    "country": data.get("country"),
                    "risk_level": data.get("risk_level", "LOW"),
                    "risk_score": data.get("risk_score", 0.0),
                    "is_suspicious": node_id in sus_accs or data.get("risk_level") in {"HIGH", "CRITICAL"},
                }
            }
        )

    edges = []
    for u, v, _key, data in graph.edges(keys=True, data=True):
        tx_id = data.get("transaction_id")
        edges.append(
            {
                "data": {
                    "id": tx_id,
                    "source": u,
                    "target": v,
                    "transaction_id": tx_id,
                    "db_id": data.get("db_id"),
                    "amount": data.get("amount"),
                    "amount_str": data.get("amount_str"),
                    "currency": data.get("currency"),
                    "transaction_time": data.get("transaction_time_iso"),
                    "transaction_type": data.get("transaction_type"),
                    "channel": data.get("channel"),
                    "is_suspicious": tx_id in sus_txs,
                }
            }
        )

    return {"nodes": nodes, "edges": edges}
