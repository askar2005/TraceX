from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy.exc import SQLAlchemyError

from app.models.account import Account, RiskLevel
from app.models.alert import Alert, AlertStatus
from app.models.audit import AuditLog
from app.models.conversation import Conversation, ConversationMessage
from app.models.investigation import Investigation, InvestigationEvidence, InvestigationStatus
from app.models.transaction import Transaction


def _seed_synthetic_and_real(db_session, admin_id):
    syn_a1 = Account(
        account_number="SYN-RST-1",
        account_holder_name="Synth 1",
        risk_level=RiskLevel.HIGH,
        risk_score=Decimal("80.00"),
        is_synthetic=True,
    )
    syn_a2 = Account(
        account_number="SYN-RST-2",
        account_holder_name="Synth 2",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("10.00"),
        is_synthetic=True,
    )
    real_a1 = Account(
        account_number="REAL-ACC-1",
        account_holder_name="Real Entity 1",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("0.00"),
        is_synthetic=False,
    )
    real_a2 = Account(
        account_number="REAL-ACC-2",
        account_holder_name="Real Entity 2",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("0.00"),
        is_synthetic=False,
    )
    db_session.add_all([syn_a1, syn_a2, real_a1, real_a2])
    db_session.flush()

    syn_tx_ids = []
    for i in range(10):
        tx = Transaction(
            external_tx_id=f"SYN-RST-TX-{i:03d}",
            from_account_id=syn_a1.id,
            to_account_id=syn_a2.id,
            amount=Decimal("50000.0000"),
            currency="INR",
            transaction_type="WIRE",
            channel="RTGS",
            transaction_time=datetime(2026, 12, 20, 10, i, tzinfo=timezone.utc),
            status="COMPLETED",
            is_synthetic=True,
        )
        db_session.add(tx)
        syn_tx_ids.append(tx.external_tx_id)

    real_tx = Transaction(
        external_tx_id="REAL-TX-001",
        from_account_id=real_a1.id,
        to_account_id=real_a2.id,
        amount=Decimal("95000.0000"),
        currency="INR",
        transaction_type="WIRE",
        channel="RTGS",
        transaction_time=datetime(2026, 12, 21, 9, 0, tzinfo=timezone.utc),
        status="COMPLETED",
        is_synthetic=False,
    )
    db_session.add(real_tx)
    db_session.flush()

    syn_alert = Alert(
        pattern_type="RAPID_MOVEMENT",
        severity=RiskLevel.HIGH,
        risk_score=Decimal("80.00"),
        primary_account_id=syn_a1.id,
        description="Synthetic alert",
        evidence={"transaction_ids": syn_tx_ids[:2], "accounts": ["SYN-RST-1", "SYN-RST-2"]},
        status=AlertStatus.OPEN,
    )
    db_session.add(syn_alert)
    db_session.flush()

    syn_case = Investigation(
        case_number="TRX-SYN-CASE",
        title="Synthetic Case",
        description="Linked to synthetic txs",
        status=InvestigationStatus.OPEN,
    )
    real_case = Investigation(
        case_number="TRX-REAL-CASE",
        title="Real Case",
        description="Linked to real tx",
        status=InvestigationStatus.OPEN,
    )
    db_session.add_all([syn_case, real_case])
    db_session.flush()

    db_session.add(
        InvestigationEvidence(
            investigation_id=syn_case.id,
            alert_id=syn_alert.id,
            transaction_ids=syn_tx_ids[:2],
            account_ids=["SYN-RST-1", "SYN-RST-2"],
            evidence_details={"pattern": "RAPID_MOVEMENT"},
        )
    )
    db_session.add(
        InvestigationEvidence(
            investigation_id=real_case.id,
            transaction_ids=["REAL-TX-001"],
            account_ids=["REAL-ACC-1", "REAL-ACC-2"],
            evidence_details={"pattern": "MANUAL"},
        )
    )

    conv = Conversation(user_id=admin_id, title="Saved Copilot Chat", context={})
    db_session.add(conv)
    db_session.flush()
    db_session.add(
        ConversationMessage(
            conversation_id=conv.id,
            role="user",
            content="Tell me about SYN-RST-1",
            response_type="text",
            detected_intent="ACCOUNT_LOOKUP",
            provider="user",
            model_used="user",
            status="completed",
        )
    )
    db_session.commit()


def test_reset_demo_requires_demo_mode_and_admin_role(client, db_session, users):
    _seed_synthetic_and_real(db_session, users["admin"].id)

    # DEMO_MODE=false blocks reset even for Admin
    with patch("app.routes.datasets.get_settings", return_value=SimpleNamespace(DEMO_MODE=False)):
        res = client.post(
            "/api/datasets/reset-demo",
            headers=users["admin_headers"],
            json={"dataset_id": "synthetic_demo", "confirmation": "RESET DEMO"},
        )
        assert res.status_code == 403

    # Investigator cannot reset even when DEMO_MODE=true
    with patch("app.routes.datasets.get_settings", return_value=SimpleNamespace(DEMO_MODE=True)):
        inv_res = client.post(
            "/api/datasets/reset-demo",
            headers=users["inv_headers"],
            json={"dataset_id": "synthetic_demo", "confirmation": "RESET DEMO"},
        )
        assert inv_res.status_code == 403


def test_reset_demo_clears_synthetic_and_preserves_real_copilot_and_users(client, db_session, users):
    _seed_synthetic_and_real(db_session, users["admin"].id)

    with patch("app.routes.datasets.get_settings", return_value=SimpleNamespace(DEMO_MODE=True)):
        # Wrong confirmation text rejected
        bad = client.post(
            "/api/datasets/reset-demo",
            headers=users["admin_headers"],
            json={"dataset_id": "synthetic_demo", "confirmation": "WRONG"},
        )
        assert bad.status_code == 400

        # Valid reset
        res = client.post(
            "/api/datasets/reset-demo",
            headers=users["admin_headers"],
            json={"dataset_id": "synthetic_demo", "confirmation": "RESET DEMO"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["deleted_transactions"] == 10
        assert body["deleted_accounts"] == 2
        assert body["deleted_alerts"] == 1
        assert body["deleted_investigations"] == 1
        assert body["deleted_evidence"] == 1
        assert body["preserved_real_transactions"] == 1
        assert body["preserved_real_evidence"] == 1
        assert body["remaining_active_transactions"] == 1

    # Real transaction & real case preserved
    assert db_session.query(Transaction).filter(Transaction.external_tx_id == "REAL-TX-001").count() == 1
    assert db_session.query(Investigation).filter(Investigation.case_number == "TRX-REAL-CASE").count() == 1

    # Copilot conversation preserved
    convs = client.get("/api/copilot/conversations", headers=users["admin_headers"]).json()
    assert len(convs) == 1
    assert convs[0]["title"] == "Saved Copilot Chat"

    # Audit log recorded
    assert db_session.query(AuditLog).filter(AuditLog.action == "DEMO_DATASET_RESET").count() == 1

    # Fresh CSV import works immediately after reset
    csv_bytes = (
        "transaction_id,sender_account,receiver_account,amount,currency,transaction_time,transaction_type,channel,status\n"
        "FRESH-001,NEW-A,NEW-B,120000.00,INR,2026-12-22T10:00:00Z,WIRE,RTGS,COMPLETED\n"
    ).encode("utf-8")
    imp = client.post(
        "/api/transactions/import",
        headers=users["admin_headers"],
        files={"file": ("fresh.csv", csv_bytes, "text/csv")},
    )
    assert imp.status_code == 201
    assert imp.json()["valid_records"] == 1


def test_reset_demo_rolls_back_on_db_error(client, db_session, users):
    _seed_synthetic_and_real(db_session, users["admin"].id)

    with (
        patch("app.routes.datasets.get_settings", return_value=SimpleNamespace(DEMO_MODE=True)),
        patch("app.routes.datasets.record_audit_log", side_effect=SQLAlchemyError("simulated failure")),
    ):
        res = client.post(
            "/api/datasets/reset-demo",
            headers=users["admin_headers"],
            json={"dataset_id": "synthetic_demo", "confirmation": "RESET DEMO"},
        )
        assert res.status_code == 500

    # All 10 synthetic transactions rolled back and intact
    assert db_session.query(Transaction).filter(Transaction.is_synthetic.is_(True)).count() == 10


def test_v1_bulk_delete_returns_structured_409_and_v1_reset_demo_succeeds(client, db_session, users):
    _seed_synthetic_and_real(db_session, users["admin"].id)

    with patch("app.routes.transactions.get_settings", return_value=SimpleNamespace(DEMO_MODE=True)):
        conflict_res = client.post(
            "/api/v1/transactions/bulk-delete",
            headers=users["admin_headers"],
            json={"mode": "all_matching", "filters": {"search": "SYN-RST-TX-000"}},
        )
        assert conflict_res.status_code == 409
        detail = conflict_res.json()["detail"]
        assert detail["error_code"] == "PROTECTED_INVESTIGATION_EVIDENCE"
        assert detail["protected_count"] == 1
        assert detail["demo_reset_available"] is True
        assert detail["requires_admin"] is False

    with patch("app.routes.datasets.get_settings", return_value=SimpleNamespace(DEMO_MODE=True)):
        reset_res = client.post(
            "/api/v1/datasets/reset-demo",
            headers=users["admin_headers"],
            json={"dataset_id": "synthetic_demo", "confirmation": "RESET DEMO"},
        )
        assert reset_res.status_code == 200
        body = reset_res.json()
        assert body["status"] == "completed"
        assert body["deleted_transactions"] == 10
        assert body["archived_transactions"] == 0
        assert body["deleted_alerts"] == 1
        assert body["deleted_investigations"] == 1
        assert body["archived_investigations"] == 0
        assert body["cleared_risk_scores"] == 2
        assert body["preserved_records"] == 2
        assert body["remaining_transactions"] == 1


def test_standalone_reset_demo_script_dry_run_and_execute(db_session, users):
    from sqlalchemy import inspect as sa_inspect
    from scripts.reset_demo_data import compute_demo_impact, execute_demo_reset

    _seed_synthetic_and_real(db_session, users["admin"].id)
    impact = compute_demo_impact(db_session)
    assert impact["counts"]["transactions_to_delete"] == 10
    assert impact["counts"]["real_transactions_preserved"] == 1
    assert impact["counts"]["copilot_conversations_preserved"] == 1

    res = execute_demo_reset(db_session)
    assert res["deleted_transactions"] == 10
    assert res["remaining_synthetic_transactions"] == 0
    assert res["remaining_total_transactions"] == 1

    # Verify all core tables remain intact
    tables = set(sa_inspect(db_session.bind).get_table_names())
    for expected in ("users", "accounts", "transactions", "alerts", "investigations", "investigation_evidence", "audit_logs", "conversations"):
        assert expected in tables
