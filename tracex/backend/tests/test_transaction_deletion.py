from datetime import datetime, timedelta, timezone
from decimal import Decimal

from unittest.mock import patch

from app.core.security import create_access_token
from app.models.account import Account, RiskLevel
from app.models.audit import AuditLog
from app.models.investigation import Investigation, InvestigationEvidence, InvestigationStatus
from app.models.transaction import Transaction


def _seed_pair(db_session, ext_id="TX-DEL-001"):
    a1 = Account(
        account_number="ACC-DEL-1",
        account_holder_name="Sender Demo",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("0.00"),
    )
    a2 = Account(
        account_number="ACC-DEL-2",
        account_holder_name="Receiver Demo",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("0.00"),
    )
    db_session.add_all([a1, a2])
    db_session.flush()

    tx = Transaction(
        external_tx_id=ext_id,
        from_account_id=a1.id,
        to_account_id=a2.id,
        amount=Decimal("250000.0000"),
        currency="INR",
        transaction_type="WIRE",
        channel="RTGS",
        transaction_time=datetime(2026, 12, 15, 10, 0, tzinfo=timezone.utc),
        status="COMPLETED",
    )
    db_session.add(tx)
    db_session.commit()
    return a1, a2, tx


def test_delete_transaction_success_and_sync(client, db_session, users):
    a1, _, tx = _seed_pair(db_session)

    # Admin deletes transaction via /api/v1/transactions/{id}
    with patch("app.routes.transactions._recalculate_analytics_background"):
        res = client.delete(f"/api/v1/transactions/{tx.id}", headers=users["admin_headers"])
    assert res.status_code == 200
    body = res.json()
    assert body["message"] == "Transaction deleted successfully."
    assert body["analytics_recalculated"] is True

    # Soft delete fields persisted, row preserved
    db_session.refresh(tx)
    assert tx.deleted_at is not None
    assert tx.deleted_by == users["admin"].id

    # Excluded from active transactions list, dashboard, account detail, and graph
    list_res = client.get("/api/transactions", headers=users["admin_headers"])
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 0

    dash_res = client.get("/api/dashboard/summary", headers=users["admin_headers"])
    assert dash_res.status_code == 200
    assert dash_res.json()["total_transactions"] == 0

    acc_res = client.get(f"/api/accounts/{a1.id}", headers=users["admin_headers"])
    assert acc_res.status_code == 200
    assert acc_res.json()["outgoing_count"] == 0

    graph_res = client.get("/api/graph/network", headers=users["admin_headers"])
    assert graph_res.status_code == 200
    assert graph_res.json()["edge_count"] == 0

    # Audit log recorded
    audit = db_session.query(AuditLog).filter(AuditLog.action == "TRANSACTION_DELETED").first()
    assert audit is not None
    assert audit.entity_id == str(tx.id)

    # Duplicate deletion returns 404
    dup_res = client.delete(f"/api/v1/transactions/{tx.id}", headers=users["admin_headers"])
    assert dup_res.status_code == 404


def test_delete_transaction_authorization_and_jwt(client, db_session, users):
    _, _, tx = _seed_pair(db_session, ext_id="TX-DEL-002")

    # Investigator is authorized to delete transactions
    with patch("app.routes.transactions._recalculate_analytics_background"):
        inv_res = client.delete(f"/api/v1/transactions/{tx.id}", headers=users["inv_headers"])
    assert inv_res.status_code == 200

    # Unauthenticated
    unauth_res = client.delete(f"/api/v1/transactions/{tx.id}")
    assert unauth_res.status_code == 401

    # Expired JWT
    expired_token = create_access_token(
        str(users["admin"].id),
        "ADMIN",
        expires_delta=timedelta(minutes=-5),
    )
    exp_res = client.delete(
        f"/api/v1/transactions/{tx.id}",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert exp_res.status_code == 401

    # Nonexistent ID
    not_found = client.delete("/api/v1/transactions/NON-EXISTENT-ID", headers=users["admin_headers"])
    assert not_found.status_code == 404


def test_delete_transaction_blocked_by_investigation_evidence(client, db_session, users):
    a1, _, tx = _seed_pair(db_session, ext_id="TX-DEL-003")

    inv = Investigation(
        case_number="TRX-CASE-PROTECTED",
        title="Protected Evidence Case",
        description="Active case",
        status=InvestigationStatus.OPEN,
    )
    db_session.add(inv)
    db_session.flush()

    ev = InvestigationEvidence(
        investigation_id=inv.id,
        transaction_ids=[tx.external_tx_id],
        account_ids=[a1.account_number],
        evidence_details={"pattern": "RAPID_MOVEMENT"},
    )
    db_session.add(ev)
    db_session.commit()

    res = client.delete(f"/api/v1/transactions/{tx.id}", headers=users["admin_headers"])
    assert res.status_code == 409
    detail = res.json()["detail"]
    assert detail["error_code"] == "PROTECTED_INVESTIGATION_EVIDENCE"
    assert "TRX-CASE-PROTECTED" in detail["message"]

    # Transaction remains active
    db_session.refresh(tx)
    assert tx.deleted_at is None


def test_bulk_delete_transactions_with_protected_evidence(client, db_session, users):
    a1, a2, tx1 = _seed_pair(db_session, ext_id="TX-BULK-1")
    tx2 = Transaction(
        external_tx_id="TX-BULK-2",
        from_account_id=a1.id,
        to_account_id=a2.id,
        amount=Decimal("50000.0000"),
        currency="INR",
        transaction_type="WIRE",
        channel="ONLINE",
        transaction_time=datetime(2026, 12, 16, 11, 0, tzinfo=timezone.utc),
        status="COMPLETED",
    )
    db_session.add(tx2)
    db_session.flush()

    inv = Investigation(
        case_number="TRX-BULK-CASE",
        title="Protected Bulk Case",
        description="Active case",
        status=InvestigationStatus.OPEN,
    )
    db_session.add(inv)
    db_session.flush()
    db_session.add(
        InvestigationEvidence(
            investigation_id=inv.id,
            transaction_ids=[tx2.external_tx_id],
            account_ids=[a1.account_number],
            evidence_details={"pattern": "CIRCULAR"},
        )
    )
    db_session.commit()

    with patch("app.routes.transactions._recalculate_analytics_background"):
        res = client.post(
            "/api/v1/transactions/bulk-delete",
            headers=users["inv_headers"],
            json={"transaction_ids": [str(tx1.id), str(tx2.id)]},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["deleted_count"] == 1
    assert body["skipped_protected"] == ["TX-BULK-2"]

    db_session.refresh(tx1)
    db_session.refresh(tx2)
    assert tx1.deleted_at is not None
    assert tx2.deleted_at is None


def test_bulk_delete_25_transactions_audit_entity_id_length(client, db_session, users):
    a1, a2, _ = _seed_pair(db_session, ext_id="SYN-TX-000000")
    txs = []
    for i in range(1, 26):
        t = Transaction(
            external_tx_id=f"SYN-TX-{i:06d}",
            from_account_id=a1.id,
            to_account_id=a2.id,
            amount=Decimal("10000.0000"),
            currency="INR",
            transaction_type="WIRE",
            channel="ONLINE",
            transaction_time=datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc),
            status="COMPLETED",
        )
        db_session.add(t)
        txs.append(t)
    db_session.commit()

    with patch("app.routes.transactions._recalculate_analytics_background"):
        res = client.post(
            "/api/v1/transactions/bulk-delete",
            headers=users["inv_headers"],
            json={"transaction_ids": [str(t.id) for t in txs]},
        )
    assert res.status_code == 200
    assert res.json()["deleted_count"] == 25
    audit = (
        db_session.query(AuditLog)
        .filter(AuditLog.action == "TRANSACTIONS_BULK_DELETED")
        .order_by(AuditLog.created_at.desc())
        .first()
    )
    assert audit is not None
    assert len(audit.entity_id or "") <= 100


def test_bulk_delete_76_transactions_all_active_and_all_matching(client, db_session, users):
    a1, a2, _ = _seed_pair(db_session, ext_id="SYN-TX-76-000")
    for i in range(1, 76):
        db_session.add(
            Transaction(
                external_tx_id=f"SYN-TX-76-{i:03d}",
                from_account_id=a1.id,
                to_account_id=a2.id,
                amount=Decimal("20000.0000") if i <= 50 else Decimal("90000.0000"),
                currency="INR",
                transaction_type="WIRE" if i <= 50 else "TRANSFER",
                channel="ONLINE",
                transaction_time=datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc),
                status="COMPLETED",
            )
        )
    db_session.commit()

    # 1) all_matching with filter (TRANSFER, min_amount 50000) and 1 excluded_id
    with patch("app.routes.transactions._recalculate_analytics_background"):
        res_filtered = client.post(
            "/api/v1/transactions/bulk-delete",
            headers=users["inv_headers"],
            json={
                "mode": "all_matching",
                "excluded_ids": ["SYN-TX-76-075"],
                "filters": {"transaction_type": "TRANSFER", "min_amount": "50000"},
            },
        )
    assert res_filtered.status_code == 200
    body_f = res_filtered.json()
    assert body_f["deleted_count"] == 24
    assert body_f["remaining_active_count"] == 52

    # 2) all_active deletes remaining 52 across all pages
    with patch("app.routes.transactions._recalculate_analytics_background"):
        res_all = client.post(
            "/api/v1/transactions/bulk-delete",
            headers=users["admin_headers"],
            json={"mode": "all_active"},
        )
    assert res_all.status_code == 200
    body_a = res_all.json()
    assert body_a["deleted_count"] == 52
    assert body_a["remaining_active_count"] == 0

    # 3) Deleting when dataset is empty returns 404
    empty_res = client.post(
        "/api/v1/transactions/bulk-delete",
        headers=users["admin_headers"],
        json={"mode": "all_active"},
    )
    assert empty_res.status_code == 404
