from datetime import datetime
from decimal import Decimal
import math
from typing import Annotated, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.graph.builder import (
    analyze_account_relationships,
    build_transaction_graph,
    extract_account_subgraph,
    find_shortest_path,
    graph_to_cytoscape_elements,
)
from app.models.account import Account, RiskLevel
from app.models.alert import Alert
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.account import AccountDetail, AccountSummary
from app.schemas.common import PaginatedResponse

router = APIRouter(tags=["Accounts & Graph"])


@router.get("/accounts", response_model=PaginatedResponse[AccountSummary])
def list_accounts(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    search: Optional[str] = Query(default=None),
    risk_level: Optional[RiskLevel] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
) -> PaginatedResponse[AccountSummary]:
    stmt = select(Account)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Account.account_number.ilike(pattern),
                Account.account_holder_name.ilike(pattern),
                Account.bank_name.ilike(pattern),
            )
        )
    if risk_level:
        stmt = stmt.where(Account.risk_level == risk_level)

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Account.risk_score.desc(), Account.account_number.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return PaginatedResponse[AccountSummary](
        items=[AccountSummary.model_validate(a) for a in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/accounts/{account_id}", response_model=AccountDetail)
def get_account_detail(
    account_id: str,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> AccountDetail:
    acc = None
    try:
        acc_uuid = uuid.UUID(account_id)
        acc = db.get(Account, acc_uuid)
    except ValueError:
        acc = db.scalar(select(Account).where(Account.account_number == account_id))

    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    in_txs = db.scalars(
        select(Transaction)
        .where(Transaction.to_account_id == acc.id, Transaction.deleted_at.is_(None))
        .order_by(Transaction.transaction_time.desc())
    ).all()
    out_txs = db.scalars(
        select(Transaction)
        .where(Transaction.from_account_id == acc.id, Transaction.deleted_at.is_(None))
        .order_by(Transaction.transaction_time.desc())
    ).all()

    total_in = sum((t.amount for t in in_txs), Decimal("0.00"))
    total_out = sum((t.amount for t in out_txs), Decimal("0.00"))
    connected_ids = {t.from_account_id for t in in_txs} | {t.to_account_id for t in out_txs}

    alerts = db.scalars(
        select(Alert).where(Alert.primary_account_id == acc.id).order_by(Alert.created_at.desc())
    ).all()

    combined = sorted(in_txs + out_txs, key=lambda t: t.transaction_time, reverse=True)
    recent_txs = [
        {
            "id": str(t.id),
            "transaction_id": t.external_tx_id,
            "direction": "INCOMING" if t.to_account_id == acc.id else "OUTGOING",
            "counterparty": (
                t.from_account.account_number if t.to_account_id == acc.id else t.to_account.account_number
            ),
            "amount": str(t.amount),
            "currency": t.currency,
            "channel": t.channel,
            "transaction_time": t.transaction_time.isoformat(),
        }
        for t in combined[:30]
    ]

    timeline = [
        {
            "timestamp": t["transaction_time"],
            "event": f"{t['direction']} {t['amount']} {t['currency']} ({t['transaction_id']})",
            "direction": t["direction"],
        }
        for t in recent_txs
    ]

    return AccountDetail(
        **AccountSummary.model_validate(acc).model_dump(),
        incoming_count=len(in_txs),
        outgoing_count=len(out_txs),
        total_incoming_amount=total_in,
        total_outgoing_amount=total_out,
        connected_accounts_count=len(connected_ids),
        alerts=[
            {
                "id": str(a.id),
                "pattern_type": a.pattern_type,
                "severity": a.severity.value,
                "risk_score": float(a.risk_score),
                "description": a.description,
                "status": a.status.value,
                "created_at": a.created_at.isoformat(),
            }
            for a in alerts
        ],
        recent_transactions=recent_txs,
        timeline=timeline,
    )


@router.get("/accounts/{account_id}/network")
def get_account_network(
    account_id: str,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    depth: int = Query(default=2, ge=1, le=4),
    min_amount: Optional[float] = Query(default=None, ge=0),
) -> dict:
    acc = None
    try:
        acc_uuid = uuid.UUID(account_id)
        acc = db.get(Account, acc_uuid)
    except ValueError:
        acc = db.scalar(select(Account).where(Account.account_number == account_id))

    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    graph = build_transaction_graph(db, min_amount=min_amount)
    sub = extract_account_subgraph(graph, acc.account_number, depth=depth)
    relationships = analyze_account_relationships(graph, acc.account_number)

    alerts = db.scalars(select(Alert)).all()
    sus_txs = {tx_id for a in alerts for tx_id in a.evidence.get("transaction_ids", [])}
    sus_accs = {acc_num for a in alerts for acc_num in a.evidence.get("accounts", [])}

    elements = graph_to_cytoscape_elements(sub, suspicious_tx_ids=sus_txs, suspicious_accounts=sus_accs)
    return {
        "center_account": acc.account_number,
        "elements": elements,
        "relationships": relationships,
    }


@router.get("/graph/network")
def get_full_network(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    start_time: Optional[datetime] = Query(default=None),
    end_time: Optional[datetime] = Query(default=None),
    min_amount: Optional[float] = Query(default=None, ge=0),
) -> dict:
    graph = build_transaction_graph(
        db,
        start_time=start_time,
        end_time=end_time,
        min_amount=min_amount,
    )
    # Remove isolated zero-degree nodes when transactions exist so imported subgraphs stay focused
    if graph.number_of_edges() > 0:
        isolated = [n for n in graph.nodes if graph.degree(n) == 0]
        graph.remove_nodes_from(isolated)

    alerts = db.scalars(select(Alert).order_by(Alert.risk_score.desc())).all()
    sus_txs = {tx_id for a in alerts for tx_id in a.evidence.get("transaction_ids", [])}
    sus_accs = {acc_num for a in alerts for acc_num in a.evidence.get("accounts", [])}

    patterns: dict[str, dict] = {}
    for a in alerts:
        p = patterns.setdefault(
            a.pattern_type,
            {"count": 0, "transaction_ids": [], "accounts": [], "alerts": []},
        )
        p["count"] += 1
        ev_txs = a.evidence.get("transaction_ids", [])
        ev_accs = a.evidence.get("accounts", [])
        for t in ev_txs:
            if t not in p["transaction_ids"]:
                p["transaction_ids"].append(t)
        for acc_num in ev_accs:
            if acc_num not in p["accounts"]:
                p["accounts"].append(acc_num)
        p["alerts"].append(
            {
                "id": str(a.id),
                "severity": a.severity.value,
                "risk_score": float(a.risk_score),
                "description": a.description,
                "transaction_ids": ev_txs,
                "accounts": ev_accs,
            }
        )

    elements = graph_to_cytoscape_elements(graph, suspicious_tx_ids=sus_txs, suspicious_accounts=sus_accs)
    return {
        "node_count": graph.number_of_nodes(),
        "edge_count": graph.number_of_edges(),
        "elements": elements,
        "patterns": patterns,
    }


@router.get("/graph/shortest-path")
def get_shortest_path(
    source: str,
    target: str,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    graph = build_transaction_graph(db)
    return find_shortest_path(graph, source.strip(), target.strip())
