"""One-time standalone script to inspect and permanently delete verified synthetic demo data.

Usage (from tracex/backend):
  # 1. Dry-run preview (default, no changes committed)
  python scripts/reset_demo_data.py --dry-run

  # 2. Execute permanent deletion with explicit confirmation
  python scripts/reset_demo_data.py --execute --confirm "RESET DEMO"
"""
import argparse
from decimal import Decimal
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.models.account import Account, RiskLevel
from app.models.alert import Alert
from app.models.audit import AuditLog
from app.models.conversation import Conversation, ConversationMessage
from app.models.investigation import CaseNote, Investigation, InvestigationEvidence
from app.models.transaction import ImportBatch, Transaction
from app.models.user import User


def compute_demo_impact(db: Session) -> dict:
    """Inspect actual database tables and return row counts for synthetic vs preserved records."""
    real_tx_ids = set(
        db.scalars(select(Transaction.external_tx_id).where(Transaction.is_synthetic.is_(False))).all()
    )
    real_tx_uuids = {
        str(tid)
        for tid in db.scalars(select(Transaction.id).where(Transaction.is_synthetic.is_(False))).all()
    }
    real_tx_refs = real_tx_ids | real_tx_uuids

    syn_tx_count = (
        db.scalar(select(func.count(Transaction.id)).where(Transaction.is_synthetic.is_(True))) or 0
    )
    syn_acc_ids = list(db.scalars(select(Account.id).where(Account.is_synthetic.is_(True))).all())

    all_evidence = db.scalars(select(InvestigationEvidence)).all()
    eligible_ev_ids = []
    preserved_ev_ids = []
    protected_case_ids = set()
    for ev in all_evidence:
        if set(ev.transaction_ids or []) & real_tx_refs:
            preserved_ev_ids.append(ev.id)
            protected_case_ids.add(ev.investigation_id)
        else:
            eligible_ev_ids.append(ev.id)

    all_cases = db.scalars(select(Investigation)).all()
    synthetic_case_ids = [c.id for c in all_cases if c.id not in protected_case_ids]

    case_notes_count = (
        db.scalar(select(func.count(CaseNote.id)).where(CaseNote.investigation_id.in_(synthetic_case_ids)))
        if synthetic_case_ids
        else 0
    ) or 0

    preserved_alert_ids = {
        aid
        for aid in db.scalars(
            select(InvestigationEvidence.alert_id).where(
                InvestigationEvidence.id.in_(preserved_ev_ids),
                InvestigationEvidence.alert_id.is_not(None),
            )
        ).all()
    }
    alert_stmt = select(func.count(Alert.id)).where(
        or_(Alert.primary_account_id.in_(syn_acc_ids), Alert.primary_account_id.is_(None))
    )
    if preserved_alert_ids:
        alert_stmt = alert_stmt.where(~Alert.id.in_(preserved_alert_ids))
    syn_alerts_count = db.scalar(alert_stmt) or 0

    return {
        "eligible_evidence_ids": eligible_ev_ids,
        "preserved_evidence_ids": preserved_ev_ids,
        "synthetic_case_ids": synthetic_case_ids,
        "synthetic_account_ids": syn_acc_ids,
        "preserved_alert_ids": preserved_alert_ids,
        "counts": {
            "investigation_evidence_to_delete": len(eligible_ev_ids),
            "case_notes_to_delete": case_notes_count,
            "investigations_to_delete": len(synthetic_case_ids),
            "alerts_to_delete": syn_alerts_count,
            "transactions_to_delete": syn_tx_count,
            "synthetic_accounts_inspected": len(syn_acc_ids),
            "real_transactions_preserved": len(real_tx_ids),
            "real_evidence_preserved": len(preserved_ev_ids),
            "users_preserved": db.scalar(select(func.count(User.id))) or 0,
            "copilot_conversations_preserved": db.scalar(select(func.count(Conversation.id))) or 0,
            "copilot_messages_preserved": db.scalar(select(func.count(ConversationMessage.id))) or 0,
            "audit_logs_preserved": db.scalar(select(func.count(AuditLog.id))) or 0,
        },
    }


def execute_demo_reset(db: Session) -> dict:
    """Permanently delete verified synthetic records in FK dependency order inside one atomic tx."""
    impact = compute_demo_impact(db)
    eligible_ev_ids = impact["eligible_evidence_ids"]
    synthetic_case_ids = impact["synthetic_case_ids"]
    syn_acc_ids = impact["synthetic_account_ids"]
    preserved_alert_ids = impact["preserved_alert_ids"]

    try:
        deleted_evidence = 0
        if eligible_ev_ids:
            res = db.execute(
                delete(InvestigationEvidence).where(InvestigationEvidence.id.in_(eligible_ev_ids))
            )
            deleted_evidence = res.rowcount or len(eligible_ev_ids)

        deleted_investigations = 0
        if synthetic_case_ids:
            db.execute(delete(CaseNote).where(CaseNote.investigation_id.in_(synthetic_case_ids)))
            res = db.execute(delete(Investigation).where(Investigation.id.in_(synthetic_case_ids)))
            deleted_investigations = res.rowcount or len(synthetic_case_ids)

        alert_del = delete(Alert).where(
            or_(Alert.primary_account_id.in_(syn_acc_ids), Alert.primary_account_id.is_(None))
        )
        if preserved_alert_ids:
            alert_del = alert_del.where(~Alert.id.in_(preserved_alert_ids))
        res_alerts = db.execute(alert_del)
        deleted_alerts = res_alerts.rowcount or 0

        res_tx = db.execute(delete(Transaction).where(Transaction.is_synthetic.is_(True)))
        deleted_transactions = res_tx.rowcount or 0

        accounts_with_real_txs = set(
            db.scalars(select(Transaction.from_account_id)).all()
        ) | set(db.scalars(select(Transaction.to_account_id)).all())
        deletable_acc_ids = [aid for aid in syn_acc_ids if aid not in accounts_with_real_txs]
        deleted_accounts = 0
        if deletable_acc_ids:
            res_acc = db.execute(delete(Account).where(Account.id.in_(deletable_acc_ids)))
            deleted_accounts = res_acc.rowcount or len(deletable_acc_ids)

        for acc in db.scalars(select(Account).where(Account.id.in_(syn_acc_ids))).all():
            acc.risk_score = Decimal("0.00")
            acc.risk_level = RiskLevel.LOW

        db.execute(
            delete(ImportBatch).where(
                ~ImportBatch.id.in_(
                    select(Transaction.import_batch_id).where(Transaction.import_batch_id.is_not(None))
                )
            )
        )

        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise

    return {
        "deleted_evidence": deleted_evidence,
        "deleted_investigations": deleted_investigations,
        "deleted_alerts": deleted_alerts,
        "deleted_transactions": deleted_transactions,
        "deleted_accounts": deleted_accounts,
        "remaining_synthetic_transactions": (
            db.scalar(select(func.count(Transaction.id)).where(Transaction.is_synthetic.is_(True)))
            or 0
        ),
        "remaining_total_transactions": db.scalar(select(func.count(Transaction.id))) or 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Reset verified synthetic demo data in PostgreSQL.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        default=False,
        help="Preview affected tables and row counts without modifying the database.",
    )
    parser.add_argument(
        "--execute",
        action="store_true",
        default=False,
        help="Permanently delete verified synthetic records (requires --confirm 'RESET DEMO').",
    )
    parser.add_argument(
        "--confirm",
        default="",
        help="Explicit confirmation string: must equal 'RESET DEMO'.",
    )
    args = parser.parse_args()

    settings = get_settings()
    if not settings.DATABASE_URL:
        print("ERROR: DATABASE_URL is not configured.", file=sys.stderr)
        return 1

    db = SessionLocal()
    try:
        impact = compute_demo_impact(db)
        print("=== TraceX Synthetic Demo Impact Summary ===")
        for key, val in impact["counts"].items():
            print(f"  {key}: {val}")

        if args.dry_run or not args.execute:
            print("\nDry-run mode: no database rows were modified.")
            return 0

        if args.confirm.strip().upper() != "RESET DEMO":
            print("\nERROR: --confirm \"RESET DEMO\" is required for --execute.", file=sys.stderr)
            return 2

        result = execute_demo_reset(db)
        print("\n=== Permanent Deletion Completed ===")
        for key, val in result.items():
            print(f"  {key}: {val}")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
