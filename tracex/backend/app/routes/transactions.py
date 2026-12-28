from datetime import datetime, timezone
from decimal import Decimal
import math
from pathlib import Path
from threading import Lock
from typing import Annotated, Optional
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.deps import require_investigator_or_admin
from app.database.session import SessionLocal, get_db
from app.detection.engine import run_and_persist_detection
from app.models.account import Account
from app.models.investigation import Investigation, InvestigationEvidence, InvestigationStatus
from app.models.transaction import ImportBatch, Transaction
from app.models.user import User, UserRole
from app.schemas.common import PaginatedResponse
from app.schemas.transaction import (
    BulkDeleteTransactionsRequest,
    ImportBatchResponse,
    SyntheticGenerateRequest,
    TransactionResponse,
)
from app.services.audit_service import record_audit_log
from app.services.ingestion_service import ingest_transactions_csv
from app.services.synthetic_generator import export_synthetic_csv, seed_synthetic_dataset

router = APIRouter(prefix="/transactions", tags=["Transactions"])
_analysis_lock = Lock()
DEMO_CSV_PATH = Path(__file__).resolve().parents[3] / "datasets" / "tracex_demo_dataset.csv"


def _to_tx_response(tx: Transaction) -> TransactionResponse:
    return TransactionResponse(
        id=tx.id,
        external_tx_id=tx.external_tx_id,
        from_account_id=tx.from_account_id,
        to_account_id=tx.to_account_id,
        from_account_number=tx.from_account.account_number if tx.from_account else None,
        to_account_number=tx.to_account.account_number if tx.to_account else None,
        from_account_holder=tx.from_account.account_holder_name if tx.from_account else None,
        to_account_holder=tx.to_account.account_holder_name if tx.to_account else None,
        amount=tx.amount,
        currency=tx.currency,
        transaction_type=tx.transaction_type,
        channel=tx.channel,
        transaction_time=tx.transaction_time,
        status=tx.status,
        import_batch_id=tx.import_batch_id,
        is_synthetic=tx.is_synthetic,
        created_at=tx.created_at,
    )


@router.post("/import", response_model=ImportBatchResponse, status_code=status.HTTP_201_CREATED)
async def import_csv(
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    file: UploadFile = File(...),
) -> ImportBatchResponse:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are supported.",
        )

    settings = get_settings()
    content = await file.read()
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB} MB limit.",
        )

    try:
        batch = ingest_transactions_csv(
            db,
            filename=file.filename,
            content_bytes=content,
            uploaded_by=current_user.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    # Automatically run graph & AML analysis after DB commit
    analysis_status = "COMPLETED"
    detection_res: dict = {}
    if _analysis_lock.acquire(blocking=False):
        try:
            detection_res = run_and_persist_detection(
                db,
                user_id=current_user.id,
                clear_existing_open_alerts=True,
            )
        except Exception:
            analysis_status = "FAILED"
        finally:
            _analysis_lock.release()
    else:
        analysis_status = "SKIPPED_CONCURRENT"

    accounts_count = db.scalar(select(func.count(Account.id))) or 0
    resp = ImportBatchResponse.model_validate(batch)
    resp.analysis_status = analysis_status
    resp.ml_warning = detection_res.get("ml_warning")
    resp.accounts_identified = accounts_count
    resp.graph_nodes = detection_res.get("graph_nodes", accounts_count)
    resp.graph_edges = detection_res.get("graph_edges", 0)
    resp.detected_patterns = detection_res.get("summary_by_pattern", {})
    resp.alerts_created = detection_res.get("alerts_created", 0)
    return resp


@router.post("/generate-synthetic")
def generate_synthetic(
    payload: SyntheticGenerateRequest,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    stats = seed_synthetic_dataset(
        db,
        num_accounts=payload.num_accounts,
        num_normal_transactions=payload.num_normal_transactions,
        include_aml_scenarios=payload.include_aml_scenarios,
        seed=payload.seed,
    )
    export_synthetic_csv(
        DEMO_CSV_PATH,
        num_accounts=payload.num_accounts,
        num_normal_transactions=payload.num_normal_transactions,
        include_aml_scenarios=payload.include_aml_scenarios,
        seed=payload.seed,
    )
    record_audit_log(
        db,
        user_id=current_user.id,
        action="SYNTHETIC_DATA_GENERATED",
        entity_type="Dataset",
        details=stats,
    )
    db.commit()

    detection_res: dict = {}
    analysis_status = "COMPLETED"
    if _analysis_lock.acquire(blocking=False):
        try:
            detection_res = run_and_persist_detection(
                db,
                user_id=current_user.id,
                clear_existing_open_alerts=True,
            )
        except Exception:
            analysis_status = "FAILED"
        finally:
            _analysis_lock.release()
    else:
        analysis_status = "SKIPPED_CONCURRENT"

    return {
        "message": "Synthetic demonstration dataset generated and analyzed.",
        **stats,
        "analysis_status": analysis_status,
        "ml_warning": detection_res.get("ml_warning"),
        "graph_nodes": detection_res.get("graph_nodes", 0),
        "graph_edges": detection_res.get("graph_edges", 0),
        "detected_patterns": detection_res.get("summary_by_pattern", {}),
        "alerts_created": detection_res.get("alerts_created", 0),
    }


@router.get("/demo-csv")
def download_demo_csv(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
) -> Response:
    """Download reproducible synthetic demonstration CSV."""
    if not DEMO_CSV_PATH.exists():
        export_synthetic_csv(
            DEMO_CSV_PATH,
            num_accounts=30,
            num_normal_transactions=130,
            include_aml_scenarios=True,
            seed=42,
        )
    return Response(
        content=DEMO_CSV_PATH.read_bytes(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="tracex_demo_dataset.csv"'},
    )


def _apply_transaction_filters(
    stmt,
    *,
    search: Optional[str] = None,
    account_number: Optional[str] = None,
    transaction_type: Optional[str] = None,
    min_amount: Optional[Decimal] = None,
    max_amount: Optional[Decimal] = None,
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
):
    if search:
        pattern = f"%{search.strip()}%"
        matching_acc_ids = select(Account.id).where(
            or_(
                Account.account_number.ilike(pattern),
                Account.account_holder_name.ilike(pattern),
            )
        )
        stmt = stmt.where(
            or_(
                Transaction.external_tx_id.ilike(pattern),
                Transaction.channel.ilike(pattern),
                Transaction.from_account_id.in_(matching_acc_ids),
                Transaction.to_account_id.in_(matching_acc_ids),
            )
        )

    if account_number:
        acc_ids = select(Account.id).where(Account.account_number == account_number.strip())
        stmt = stmt.where(
            or_(
                Transaction.from_account_id.in_(acc_ids),
                Transaction.to_account_id.in_(acc_ids),
            )
        )

    if transaction_type:
        stmt = stmt.where(Transaction.transaction_type == transaction_type.upper())
    if min_amount is not None:
        stmt = stmt.where(Transaction.amount >= min_amount)
    if max_amount is not None:
        stmt = stmt.where(Transaction.amount <= max_amount)
    if start_date is not None:
        stmt = stmt.where(Transaction.transaction_time >= start_date)
    if end_date is not None:
        stmt = stmt.where(Transaction.transaction_time <= end_date)
    return stmt


@router.get("", response_model=PaginatedResponse[TransactionResponse])
def list_transactions(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    search: Optional[str] = Query(default=None),
    account_number: Optional[str] = Query(default=None),
    transaction_type: Optional[str] = Query(default=None),
    min_amount: Optional[Decimal] = Query(default=None),
    max_amount: Optional[Decimal] = Query(default=None),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    sort_by: str = Query(default="transaction_time", pattern="^(transaction_time|amount|created_at)$"),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
) -> PaginatedResponse[TransactionResponse]:
    stmt = (
        select(Transaction)
        .options(
            joinedload(Transaction.from_account),
            joinedload(Transaction.to_account),
        )
        .where(Transaction.deleted_at.is_(None))
    )
    stmt = _apply_transaction_filters(
        stmt,
        search=search,
        account_number=account_number,
        transaction_type=transaction_type,
        min_amount=min_amount,
        max_amount=max_amount,
        start_date=start_date,
        end_date=end_date,
    )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = db.scalar(count_stmt) or 0

    sort_col = getattr(Transaction, sort_by)
    stmt = stmt.order_by(sort_col.asc() if sort_order == "asc" else sort_col.desc())
    stmt = stmt.offset((page - 1) * page_size).limit(page_size)

    rows = db.scalars(stmt).all()
    total_pages = max(1, math.ceil(total / page_size))

    return PaginatedResponse[TransactionResponse](
        items=[_to_tx_response(tx) for tx in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/import-batches/{batch_id}/errors")
def get_import_batch_errors(
    batch_id: uuid.UUID,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    batch = db.get(ImportBatch, batch_id)
    if batch is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import batch not found.")
    return {
        "batch_id": str(batch.id),
        "filename": batch.filename,
        "import_status": batch.import_status,
        "errors": batch.error_report or [],
    }


def _find_active_transaction(db: Session, transaction_id: str) -> Optional[Transaction]:
    stmt = (
        select(Transaction)
        .options(joinedload(Transaction.from_account), joinedload(Transaction.to_account))
        .where(Transaction.deleted_at.is_(None))
    )
    try:
        tx_uuid = uuid.UUID(transaction_id)
        return db.scalar(stmt.where(Transaction.id == tx_uuid))
    except ValueError:
        return db.scalar(stmt.where(Transaction.external_tx_id == transaction_id))


@router.get("/{transaction_id}", response_model=TransactionResponse)
def get_transaction(
    transaction_id: str,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> TransactionResponse:
    tx = _find_active_transaction(db, transaction_id)
    if tx is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    return _to_tx_response(tx)


def _recalculate_analytics_background(user_id: uuid.UUID) -> None:
    """Recompute graph-based risk scores and open alerts in a separate DB session."""
    bg_db = SessionLocal()
    try:
        run_and_persist_detection(
            bg_db,
            user_id=user_id,
            clear_existing_open_alerts=True,
        )
    except Exception:
        bg_db.rollback()
    finally:
        bg_db.close()


@router.delete("/{transaction_id}")
def delete_transaction(
    transaction_id: str,
    background_tasks: BackgroundTasks,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    """Soft-delete a transaction if not linked to protected investigation evidence."""
    try:
        tx = _find_active_transaction(db, transaction_id)
        if tx is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Transaction not found or already deleted.",
            )

        # Protect evidence linked to active or existing investigations
        evidence_rows = db.scalars(
            select(InvestigationEvidence).options(joinedload(InvestigationEvidence.investigation))
        ).all()
        tx_identifiers = {tx.external_tx_id, str(tx.id)}
        for ev in evidence_rows:
            ev_txs = set(ev.transaction_ids or [])
            if tx_identifiers & ev_txs:
                inv = ev.investigation
                case_ref = inv.case_number if inv else str(ev.investigation_id)
                settings = get_settings()
                is_admin = current_user.role == UserRole.ADMIN
                demo_reset_available = bool(settings.DEMO_MODE and tx.is_synthetic and is_admin)
                requires_admin = bool(settings.DEMO_MODE and tx.is_synthetic and not is_admin)
                msg = (
                    f"Transaction {tx.external_tx_id} is linked to protected investigation "
                    f"{case_ref} and cannot be deleted."
                )
                if tx.is_synthetic and not settings.DEMO_MODE:
                    msg += " Demo dataset reset is currently disabled (DEMO_MODE=false on backend)."
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "error_code": "PROTECTED_INVESTIGATION_EVIDENCE",
                        "message": msg,
                        "protected_count": 1,
                        "dependency_types": ["InvestigationEvidence", "Investigation"],
                        "demo_mode_enabled": settings.DEMO_MODE,
                        "all_synthetic": bool(tx.is_synthetic),
                        "demo_reset_available": demo_reset_available,
                        "requires_admin": requires_admin,
                    },
                )

        deleted_at = datetime.now(timezone.utc)
        tx.deleted_at = deleted_at
        tx.deleted_by = current_user.id

        record_audit_log(
            db,
            user_id=current_user.id,
            action="TRANSACTION_DELETED",
            entity_type="Transaction",
            entity_id=str(tx.id),
            details={
                "external_tx_id": tx.external_tx_id,
                "amount": str(tx.amount),
                "currency": tx.currency,
                "deleted_at": deleted_at.isoformat(),
                "soft_delete": True,
            },
        )
        db.commit()

        # Queue analytics & graph recalculation asynchronously so DELETE responds immediately
        background_tasks.add_task(_recalculate_analytics_background, current_user.id)

        return {
            "message": "Transaction deleted successfully.",
            "transaction_id": tx.external_tx_id,
            "id": str(tx.id),
            "deleted_at": deleted_at.isoformat(),
            "analytics_recalculated": True,
        }
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database error while deleting transaction. Please try again.",
        ) from exc


def _split_id_filters(raw_ids: list[str]) -> tuple[list[uuid.UUID], list[str]]:
    uuids: list[uuid.UUID] = []
    ext_ids: list[str] = []
    for raw in raw_ids:
        cleaned = raw.strip()
        if not cleaned:
            continue
        try:
            uuids.append(uuid.UUID(cleaned))
        except ValueError:
            ext_ids.append(cleaned)
    return uuids, ext_ids


@router.post("/bulk-delete")
def bulk_delete_transactions(
    payload: BulkDeleteTransactionsRequest,
    background_tasks: BackgroundTasks,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    """Soft-delete multiple transactions across selected_ids, all_matching, or all_active modes."""
    try:
        stmt = select(Transaction).where(Transaction.deleted_at.is_(None))

        if payload.mode == "selected_ids":
            uuids, ext_ids = _split_id_filters(payload.transaction_ids)
            if not uuids and not ext_ids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No transaction IDs provided.",
                )
            id_conds = []
            if uuids:
                id_conds.append(Transaction.id.in_(uuids))
            if ext_ids:
                id_conds.append(Transaction.external_tx_id.in_(ext_ids))
            stmt = stmt.where(or_(*id_conds))
        elif payload.mode == "all_matching":
            f = payload.filters
            if f is not None:
                stmt = _apply_transaction_filters(
                    stmt,
                    search=f.search,
                    account_number=f.account_number,
                    transaction_type=f.transaction_type,
                    min_amount=f.min_amount,
                    max_amount=f.max_amount,
                    start_date=f.start_date,
                    end_date=f.end_date,
                )
        # mode == "all_active" queries all active rows directly

        if payload.excluded_ids:
            ex_uuids, ex_ext_ids = _split_id_filters(payload.excluded_ids)
            if ex_uuids:
                stmt = stmt.where(~Transaction.id.in_(ex_uuids))
            if ex_ext_ids:
                stmt = stmt.where(~Transaction.external_tx_id.in_(ex_ext_ids))

        txs = db.scalars(stmt).all()
        if not txs:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active matching transactions found.",
            )

        evidence_rows = db.scalars(select(InvestigationEvidence)).all()
        protected_ids: set[str] = set()
        for ev in evidence_rows:
            protected_ids.update(ev.transaction_ids or [])

        deleted_at = datetime.now(timezone.utc)
        deleted_ext_ids: list[str] = []
        skipped_protected: list[str] = []
        skipped_synthetic_flags: list[bool] = []

        for tx in txs:
            if tx.external_tx_id in protected_ids or str(tx.id) in protected_ids:
                skipped_protected.append(tx.external_tx_id)
                skipped_synthetic_flags.append(bool(tx.is_synthetic))
                continue
            tx.deleted_at = deleted_at
            tx.deleted_by = current_user.id
            deleted_ext_ids.append(tx.external_tx_id)

        requested_count = len(txs)
        deleted_count = len(deleted_ext_ids)
        skipped_count = len(skipped_protected)

        if deleted_count == 0 and skipped_count > 0:
            settings = get_settings()
            is_admin = current_user.role == UserRole.ADMIN
            all_synthetic = bool(skipped_synthetic_flags) and all(skipped_synthetic_flags)
            msg = (
                f"All {skipped_count} selected transaction(s) are linked to protected "
                "investigation evidence and were preserved."
            )
            if all_synthetic and not settings.DEMO_MODE:
                msg += " Demo dataset reset is currently disabled (DEMO_MODE=false on backend)."
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "error_code": "PROTECTED_INVESTIGATION_EVIDENCE",
                    "message": msg,
                    "protected_count": skipped_count,
                    "dependency_types": ["InvestigationEvidence", "Investigation"],
                    "demo_mode_enabled": settings.DEMO_MODE,
                    "all_synthetic": all_synthetic,
                    "demo_reset_available": bool(settings.DEMO_MODE and all_synthetic and is_admin),
                    "requires_admin": bool(settings.DEMO_MODE and all_synthetic and not is_admin),
                },
            )

        db.flush()
        remaining_active_count = (
            db.scalar(select(func.count(Transaction.id)).where(Transaction.deleted_at.is_(None)))
            or 0
        )

        record_audit_log(
            db,
            user_id=current_user.id,
            action="TRANSACTIONS_BULK_DELETED",
            entity_type="Transaction",
            entity_id=f"bulk:{payload.mode}:{deleted_count}"[:100],
            details={
                "mode": payload.mode,
                "requested_count": requested_count,
                "deleted_count": deleted_count,
                "skipped_count": skipped_count,
                "remaining_active_count": remaining_active_count,
                "deleted_transaction_ids": deleted_ext_ids[:200],
                "skipped_protected": skipped_protected[:100],
                "deleted_at": deleted_at.isoformat(),
            },
        )
        db.commit()

        background_tasks.add_task(_recalculate_analytics_background, current_user.id)

        if skipped_count > 0:
            msg = (
                f"{deleted_count} transaction{'s' if deleted_count != 1 else ''} deleted successfully. "
                f"{skipped_count} protected transaction{'s' if skipped_count != 1 else ''} "
                f"{'was' if skipped_count == 1 else 'were'} preserved."
            )
        else:
            msg = f"{deleted_count} transaction{'s' if deleted_count != 1 else ''} deleted successfully."

        return {
            "message": msg,
            "requested_count": requested_count,
            "deleted_count": deleted_count,
            "skipped_count": skipped_count,
            "failed_count": 0,
            "remaining_active_count": remaining_active_count,
            "skipped_protected": skipped_protected,
            "deleted_at": deleted_at.isoformat(),
        }
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database error while deleting transactions. Please try again.",
        ) from exc
