"""Safe read-only database & graph tool registry for TraceX Copilot."""
from decimal import Decimal
from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.graph.builder import (
    analyze_account_relationships,
    build_transaction_graph,
    extract_account_subgraph,
    graph_to_cytoscape_elements,
)
from app.models.account import Account
from app.models.alert import Alert
from app.models.investigation import Investigation
from app.models.transaction import Transaction


class AccountQueryArgs(BaseModel):
    account_number: str = Field(min_length=2, max_length=64)


class SearchTransactionsArgs(BaseModel):
    account_number: Optional[str] = None
    min_amount: Optional[float] = Field(default=None, ge=0)
    limit: int = Field(default=20, ge=1, le=50)


def _sum_by_currency(txs: List[Transaction]) -> Dict[str, str]:
    totals: Dict[str, Decimal] = {}
    for tx in txs:
        totals[tx.currency] = totals.get(tx.currency, Decimal("0")) + tx.amount
    return {cur: f"{amt:.2f}" for cur, amt in totals.items()}


def tool_get_transaction_count(db: Session) -> Dict[str, Any]:
    tx_count = db.scalar(select(func.count(Transaction.id)).where(Transaction.deleted_at.is_(None))) or 0
    acc_count = db.scalar(select(func.count(Account.id))) or 0
    alert_count = db.scalar(select(func.count(Alert.id))) or 0
    case_count = db.scalar(select(func.count(Investigation.id))) or 0

    # Daily volume series (currency-aware totals)
    txs = db.scalars(
        select(Transaction).where(Transaction.deleted_at.is_(None)).order_by(Transaction.transaction_time.asc())
    ).all()
    daily: Dict[str, Dict[str, Any]] = {}
    for tx in txs:
        day = tx.transaction_time.strftime("%Y-%m-%d")
        b = daily.setdefault(day, {"date": day, "count": 0, "volume": Decimal("0")})
        b["count"] += 1
        b["volume"] += tx.amount

    return {
        "total_transactions": tx_count,
        "total_accounts": acc_count,
        "total_alerts": alert_count,
        "total_investigations": case_count,
        "volume_by_currency": _sum_by_currency(txs),
        "volume_series": [
            {"date": d["date"], "count": d["count"], "volume": float(d["volume"])}
            for d in list(daily.values())[-30:]
        ],
    }


def tool_get_account_details(db: Session, account_number: str) -> Optional[Dict[str, Any]]:
    args = AccountQueryArgs(account_number=account_number.strip().upper())
    acc = db.scalar(select(Account).where(func.upper(Account.account_number) == args.account_number))
    if acc is None:
        return None

    in_txs = db.scalars(
        select(Transaction)
        .options(joinedload(Transaction.from_account), joinedload(Transaction.to_account))
        .where(Transaction.to_account_id == acc.id, Transaction.deleted_at.is_(None))
        .order_by(Transaction.transaction_time.desc())
    ).all()
    out_txs = db.scalars(
        select(Transaction)
        .options(joinedload(Transaction.from_account), joinedload(Transaction.to_account))
        .where(Transaction.from_account_id == acc.id, Transaction.deleted_at.is_(None))
        .order_by(Transaction.transaction_time.desc())
    ).all()
    alerts = db.scalars(
        select(Alert).where(Alert.primary_account_id == acc.id).order_by(Alert.risk_score.desc())
    ).all()

    combined = sorted(in_txs + out_txs, key=lambda t: t.transaction_time, reverse=True)
    connected = {
        t.from_account.account_number for t in in_txs if t.from_account
    } | {
        t.to_account.account_number for t in out_txs if t.to_account
    }

    return {
        "id": str(acc.id),
        "account_number": acc.account_number,
        "account_type": acc.account_type,
        "bank_name": acc.bank_name,
        "country": acc.country,
        "risk_level": acc.risk_level.value,
        "risk_score": float(acc.risk_score),
        "incoming_count": len(in_txs),
        "outgoing_count": len(out_txs),
        "incoming_totals_by_currency": _sum_by_currency(in_txs),
        "outgoing_totals_by_currency": _sum_by_currency(out_txs),
        "connected_accounts": sorted(connected),
        "alerts": [
            {
                "id": str(a.id),
                "pattern_type": a.pattern_type,
                "severity": a.severity.value,
                "risk_score": float(a.risk_score),
                "description": a.description,
                "evidence": a.evidence,
            }
            for a in alerts
        ],
        "transactions": [
            {
                "transaction_id": t.external_tx_id,
                "from_account": t.from_account.account_number if t.from_account else "",
                "to_account": t.to_account.account_number if t.to_account else "",
                "amount": str(t.amount),
                "currency": t.currency,
                "type": t.transaction_type,
                "channel": t.channel,
                "timestamp": t.transaction_time.isoformat(),
            }
            for t in combined[:20]
        ],
    }


def tool_get_transaction_details(db: Session, tx_id: str) -> Optional[Dict[str, Any]]:
    tx = db.scalar(
        select(Transaction)
        .options(joinedload(Transaction.from_account), joinedload(Transaction.to_account))
        .where(
            func.upper(Transaction.external_tx_id) == tx_id.strip().upper(),
            Transaction.deleted_at.is_(None),
        )
    )
    if tx is None:
        return None
    return {
        "transaction_id": tx.external_tx_id,
        "from_account": tx.from_account.account_number if tx.from_account else "",
        "to_account": tx.to_account.account_number if tx.to_account else "",
        "amount": str(tx.amount),
        "currency": tx.currency,
        "type": tx.transaction_type,
        "channel": tx.channel,
        "status": tx.status,
        "timestamp": tx.transaction_time.isoformat(),
    }


def tool_get_top_risk_accounts(db: Session, limit: int = 5) -> List[Dict[str, Any]]:
    safe_limit = min(max(limit, 1), 25)
    accs = db.scalars(
        select(Account).order_by(Account.risk_score.desc(), Account.account_number.asc()).limit(safe_limit)
    ).all()
    return [
        {
            "account_number": a.account_number,
            "bank_name": a.bank_name,
            "country": a.country,
            "risk_score": float(a.risk_score),
            "risk_level": a.risk_level.value,
        }
        for a in accs
    ]


def tool_search_transactions(db: Session, args: SearchTransactionsArgs) -> List[Dict[str, Any]]:
    stmt = (
        select(Transaction)
        .options(joinedload(Transaction.from_account), joinedload(Transaction.to_account))
        .where(Transaction.deleted_at.is_(None))
    )
    if args.account_number:
        acc = db.scalar(
            select(Account).where(func.upper(Account.account_number) == args.account_number.strip().upper())
        )
        if acc:
            stmt = stmt.where(or_(Transaction.from_account_id == acc.id, Transaction.to_account_id == acc.id))
        else:
            return []
    if args.min_amount is not None:
        stmt = stmt.where(Transaction.amount >= Decimal(str(args.min_amount)))

    rows = db.scalars(stmt.order_by(Transaction.amount.desc(), Transaction.transaction_time.desc()).limit(args.limit)).all()
    return [
        {
            "transaction_id": t.external_tx_id,
            "from_account": t.from_account.account_number if t.from_account else "",
            "to_account": t.to_account.account_number if t.to_account else "",
            "amount": str(t.amount),
            "currency": t.currency,
            "type": t.transaction_type,
            "channel": t.channel,
            "timestamp": t.transaction_time.isoformat(),
        }
        for t in rows
    ]


def tool_get_transaction_graph(
    db: Session,
    *,
    account_number: Optional[str] = None,
    pattern_type: Optional[str] = None,
    depth: int = 2,
) -> Dict[str, Any]:
    graph = build_transaction_graph(db)
    alerts = db.scalars(select(Alert)).all()
    if pattern_type:
        alerts = [a for a in alerts if a.pattern_type == pattern_type]

    sus_txs = {tx_id for a in alerts for tx_id in a.evidence.get("transaction_ids", [])}
    sus_accs = {acc_num for a in alerts for acc_num in a.evidence.get("accounts", [])}

    if account_number:
        norm = account_number.strip().upper()
        if norm not in graph:
            return {"found": False, "elements": {"nodes": [], "edges": []}, "node_count": 0, "edge_count": 0}
        sub = extract_account_subgraph(graph, norm, depth=depth)
        rels = analyze_account_relationships(graph, norm)
        elements = graph_to_cytoscape_elements(sub, suspicious_tx_ids=sus_txs, suspicious_accounts=sus_accs)
        return {
            "found": True,
            "center_account": norm,
            "node_count": sub.number_of_nodes(),
            "edge_count": sub.number_of_edges(),
            "elements": elements,
            "relationships": rels,
        }

    if graph.number_of_edges() > 0:
        isolated = [n for n in graph.nodes if graph.degree(n) == 0]
        graph.remove_nodes_from(isolated)

    # Cap full graph inside chat to keep browser responsive
    if graph.number_of_nodes() > 60:
        top_nodes = sorted(graph.nodes, key=lambda n: graph.nodes[n].get("risk_score", 0), reverse=True)[:40]
        graph = graph.subgraph(top_nodes).copy()

    elements = graph_to_cytoscape_elements(graph, suspicious_tx_ids=sus_txs, suspicious_accounts=sus_accs)
    return {
        "found": graph.number_of_nodes() > 0,
        "node_count": graph.number_of_nodes(),
        "edge_count": graph.number_of_edges(),
        "elements": elements,
    }


def tool_get_case_details(db: Session, case_ref: str) -> Optional[Dict[str, Any]]:
    inv = None
    try:
        inv_uuid = uuid.UUID(case_ref)
        inv = db.get(Investigation, inv_uuid)
    except ValueError:
        inv = db.scalar(
            select(Investigation).where(func.upper(Investigation.case_number) == case_ref.strip().upper())
        )
    if inv is None:
        return None
    return {
        "id": str(inv.id),
        "case_number": inv.case_number,
        "title": inv.title,
        "status": inv.status.value,
        "priority": inv.priority.value,
        "description": inv.description,
        "notes": [{"note": n.note, "created_at": n.created_at.isoformat()} for n in inv.notes[:10]],
        "evidence_items": [
            {
                "transaction_ids": item.transaction_ids,
                "account_ids": item.account_ids,
                "details": item.evidence_details,
            }
            for item in inv.evidence_items
        ],
    }


def tool_get_detected_patterns(db: Session, pattern_type: Optional[str] = None) -> List[Dict[str, Any]]:
    stmt = select(Alert).order_by(Alert.risk_score.desc(), Alert.created_at.desc())
    if pattern_type:
        stmt = stmt.where(Alert.pattern_type == pattern_type)
    rows = db.scalars(stmt.limit(10)).all()
    return [
        {
            "id": str(a.id),
            "pattern_type": a.pattern_type,
            "severity": a.severity.value,
            "risk_score": float(a.risk_score),
            "description": a.description,
            "transaction_ids": a.evidence.get("transaction_ids", []),
            "accounts": a.evidence.get("accounts", []),
            "missing_information": a.evidence.get("missing_information", []),
            "legitimate_explanations": a.evidence.get("legitimate_explanations", []),
        }
        for a in rows
    ]
