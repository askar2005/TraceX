"""Safe Synthetic Demo Dataset Status & Reset Endpoints."""
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import require_admin, require_investigator_or_admin
from app.database.session import get_db
from app.models.account import Account, RiskLevel
from app.models.alert import Alert
from app.models.investigation import CaseNote, Investigation, InvestigationEvidence
from app.models.transaction import ImportBatch, Transaction
from app.models.user import User
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/datasets", tags=["Datasets"])


class ResetDemoRequest(BaseModel):
    dataset_id: Literal["synthetic_demo"] = "synthetic_demo"
    confirmation: str = Field(min_length=1, max_length=50)


@router.get("/demo-status")
def get_demo_status(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    settings = get_settings()
    syn_tx = (
        db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.is_synthetic.is_(True),
                Transaction.deleted_at.is_(None),
            )
        )
        or 0
    )
    real_tx = (
        db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.is_synthetic.is_(False),
                Transaction.deleted_at.is_(None),
            )
        )
        or 0
    )
    syn_acc = db.scalar(select(func.count(Account.id)).where(Account.is_synthetic.is_(True))) or 0
    syn_alerts = (
        db.scalar(
            select(func.count(Alert.id)).where(
                or_(
                    Alert.primary_account_id.in_(
                        select(Account.id).where(Account.is_synthetic.is_(True))
                    ),
                    Alert.primary_account_id.is_(None),
                )
            )
        )
        or 0
    )
    inv_count = db.scalar(select(func.count(Investigation.id))) or 0
    return {
        "demo_mode": settings.DEMO_MODE,
        "dataset_id": "synthetic_demo",
        "synthetic_transactions": syn_tx,
        "synthetic_accounts": syn_acc,
        "synthetic_alerts": syn_alerts,
        "investigations": inv_count,
        "real_transactions": real_tx,
    }


@router.post("/reset-demo")
def reset_demo_dataset(
    payload: ResetDemoRequest,
    current_admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    """Atomically reset verified synthetic demo data while preserving real records, users, audit logs, and Copilot history."""
    settings = get_settings()
    if not settings.DEMO_MODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo dataset reset is disabled. Set DEMO_MODE=true on the backend to enable.",
        )

    if payload.confirmation.strip().upper() != "RESET DEMO":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation text 'RESET DEMO' is required.",
        )

    try:
        # 1. Identify real vs synthetic transactions using verified is_synthetic metadata
        real_tx_ids = set(
            db.scalars(select(Transaction.external_tx_id).where(Transaction.is_synthetic.is_(False))).all()
        )
        real_tx_uuids = {
            str(tid)
            for tid in db.scalars(select(Transaction.id).where(Transaction.is_synthetic.is_(False))).all()
        }
        real_tx_refs = real_tx_ids | real_tx_uuids

        syn_tx_count = (
            db.scalar(select(func.count(Transaction.id)).where(Transaction.is_synthetic.is_(True)))
            or 0
        )
        syn_acc_ids = list(db.scalars(select(Account.id).where(Account.is_synthetic.is_(True))).all())

        # 2. Separate synthetic-only evidence from real/mixed investigation evidence
        all_evidence = db.scalars(select(InvestigationEvidence)).all()
        eligible_ev_ids = []
        preserved_ev_ids = []
        protected_case_ids = set()

        for ev in all_evidence:
            ev_txs = set(ev.transaction_ids or [])
            if ev_txs & real_tx_refs:
                preserved_ev_ids.append(ev.id)
                protected_case_ids.add(ev.investigation_id)
            else:
                eligible_ev_ids.append(ev.id)

        # 3. Delete eligible synthetic InvestigationEvidence first (FK order)
        deleted_evidence = 0
        if eligible_ev_ids:
            res_ev = db.execute(
                delete(InvestigationEvidence).where(InvestigationEvidence.id.in_(eligible_ev_ids))
            )
            deleted_evidence = res_ev.rowcount or len(eligible_ev_ids)

        # 4. Delete synthetic-only Investigation cases (excluding any case with preserved real evidence)
        all_cases = db.scalars(select(Investigation)).all()
        synthetic_case_ids = [c.id for c in all_cases if c.id not in protected_case_ids]
        deleted_investigations = 0
        if synthetic_case_ids:
            db.execute(delete(CaseNote).where(CaseNote.investigation_id.in_(synthetic_case_ids)))
            res_inv = db.execute(delete(Investigation).where(Investigation.id.in_(synthetic_case_ids)))
            deleted_investigations = res_inv.rowcount or len(synthetic_case_ids)

        # 5. Delete Alerts linked to synthetic accounts (not referenced by preserved evidence)
        preserved_alert_ids = {
            aid
            for aid in db.scalars(
                select(InvestigationEvidence.alert_id).where(
                    InvestigationEvidence.id.in_(preserved_ev_ids),
                    InvestigationEvidence.alert_id.is_not(None),
                )
            ).all()
        }
        alert_del_stmt = delete(Alert).where(
            or_(Alert.primary_account_id.in_(syn_acc_ids), Alert.primary_account_id.is_(None))
        )
        if preserved_alert_ids:
            alert_del_stmt = alert_del_stmt.where(~Alert.id.in_(preserved_alert_ids))
        res_alerts = db.execute(alert_del_stmt)
        deleted_alerts = res_alerts.rowcount or 0

        # 6. Delete synthetic Transactions (including soft-deleted synthetic rows)
        res_tx = db.execute(delete(Transaction).where(Transaction.is_synthetic.is_(True)))
        deleted_transactions = res_tx.rowcount or syn_tx_count

        # 7. Delete synthetic Accounts that no longer have any real transactions; reset scores on others
        accounts_with_real_txs = set(
            db.scalars(select(Transaction.from_account_id)).all()
        ) | set(db.scalars(select(Transaction.to_account_id)).all())

        deletable_acc_ids = [aid for aid in syn_acc_ids if aid not in accounts_with_real_txs]
        deleted_accounts = 0
        if deletable_acc_ids:
            res_acc = db.execute(delete(Account).where(Account.id.in_(deletable_acc_ids)))
            deleted_accounts = res_acc.rowcount or len(deletable_acc_ids)

        # Reset risk scores on remaining accounts without real alerts
        remaining_accounts = db.scalars(select(Account)).all()
        for acc in remaining_accounts:
            if acc.id in syn_acc_ids:
                acc.risk_score = Decimal("0.00")
                acc.risk_level = RiskLevel.LOW

        # Clean empty synthetic import batches
        db.execute(
            delete(ImportBatch).where(
                ~ImportBatch.id.in_(
                    select(Transaction.import_batch_id).where(Transaction.import_batch_id.is_not(None))
                )
            )
        )

        db.flush()
        remaining_active_tx = (
            db.scalar(select(func.count(Transaction.id)).where(Transaction.deleted_at.is_(None)))
            or 0
        )

        record_audit_log(
            db,
            user_id=current_admin.id,
            action="DEMO_DATASET_RESET",
            entity_type="Dataset",
            entity_id=payload.dataset_id,
            details={
                "deleted_transactions": deleted_transactions,
                "deleted_accounts": deleted_accounts,
                "deleted_alerts": deleted_alerts,
                "deleted_investigations": deleted_investigations,
                "deleted_evidence": deleted_evidence,
                "preserved_real_transactions": len(real_tx_ids),
                "preserved_real_evidence": len(preserved_ev_ids),
                "remaining_active_transactions": remaining_active_tx,
            },
        )
        db.commit()

        return {
            "status": "completed",
            "message": (
                f"Demo dataset reset complete. Removed {deleted_transactions} synthetic transaction(s) "
                f"and {deleted_alerts} alert(s)."
            ),
            "dataset_id": payload.dataset_id,
            "deleted_transactions": deleted_transactions,
            "archived_transactions": 0,
            "deleted_accounts": deleted_accounts,
            "deleted_alerts": deleted_alerts,
            "deleted_investigations": deleted_investigations,
            "archived_investigations": 0,
            "deleted_evidence": deleted_evidence,
            "cleared_risk_scores": len(syn_acc_ids),
            "preserved_records": len(real_tx_ids) + len(preserved_ev_ids),
            "preserved_real_transactions": len(real_tx_ids),
            "preserved_real_evidence": len(preserved_ev_ids),
            "remaining_transactions": remaining_active_tx,
            "remaining_active_transactions": remaining_active_tx,
        }
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error during demo dataset reset. All changes were rolled back.",
        ) from exc
