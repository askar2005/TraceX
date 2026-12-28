"""CSV Transaction Ingestion, Validation, and Deduplication Service."""
import csv
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import io
from typing import Any, Dict, List
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.account import Account, RiskLevel
from app.models.transaction import ImportBatch, Transaction
from app.services.audit_service import record_audit_log

REQUIRED_CSV_FIELDS = {
    "transaction_id",
    "sender_account",
    "receiver_account",
    "amount",
    "currency",
    "transaction_time",
    "transaction_type",
    "channel",
    "status",
}


def _parse_timestamp(raw: str) -> datetime:
    cleaned = raw.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _get_or_create_account(
    db: Session,
    account_cache: Dict[str, Account],
    account_number: str,
    is_synthetic: bool = True,
) -> Account:
    if account_number in account_cache:
        return account_cache[account_number]
    acc = Account(
        account_number=account_number,
        account_holder_name=f"Imported Account {account_number}",
        account_type="CHECKING",
        bank_name="External / Imported Institution",
        country="IN",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("0.00"),
        is_synthetic=is_synthetic,
    )
    db.add(acc)
    db.flush()
    account_cache[account_number] = acc
    return acc


def ingest_transactions_csv(
    db: Session,
    *,
    filename: str,
    content_bytes: bytes,
    uploaded_by: uuid.UUID,
    is_synthetic: bool = True,
) -> ImportBatch:
    """Validate and ingest a CSV file of transactions into the database."""
    try:
        text_stream = io.StringIO(content_bytes.decode("utf-8-sig"))
    except UnicodeDecodeError as exc:
        raise ValueError("CSV file must be UTF-8 encoded.") from exc

    reader = csv.DictReader(text_stream)
    if reader.fieldnames is None:
        raise ValueError("CSV file is empty or missing header row.")

    normalized_headers = {h.strip() for h in reader.fieldnames if h}
    missing_headers = sorted(REQUIRED_CSV_FIELDS - normalized_headers)
    if missing_headers:
        raise ValueError(f"Missing required CSV columns: {', '.join(missing_headers)}")

    existing_tx_ids = set(db.scalars(select(Transaction.external_tx_id)).all())
    account_cache = {a.account_number: a for a in db.scalars(select(Account)).all()}

    batch = ImportBatch(
        filename=filename,
        total_records=0,
        valid_records=0,
        invalid_records=0,
        duplicate_records=0,
        import_status="PROCESSING",
        error_report=[],
        uploaded_by=uploaded_by,
    )
    db.add(batch)
    db.flush()

    errors: List[Dict[str, Any]] = []
    seen_in_file: set[str] = set()
    total = 0
    valid = 0
    invalid = 0
    duplicates = 0

    for row_num, raw_row in enumerate(reader, start=2):
        total += 1
        row = {k.strip(): (v.strip() if v is not None else "") for k, v in raw_row.items() if k}

        missing_vals = [f for f in REQUIRED_CSV_FIELDS if not row.get(f)]
        if missing_vals:
            invalid += 1
            errors.append(
                {
                    "row": row_num,
                    "transaction_id": row.get("transaction_id", ""),
                    "error": f"Missing required fields: {', '.join(sorted(missing_vals))}",
                }
            )
            continue

        ext_tx_id = row["transaction_id"]
        if ext_tx_id in existing_tx_ids or ext_tx_id in seen_in_file:
            duplicates += 1
            errors.append(
                {
                    "row": row_num,
                    "transaction_id": ext_tx_id,
                    "error": "Duplicate transaction_id skipped.",
                }
            )
            continue

        sender_num = row["sender_account"]
        receiver_num = row["receiver_account"]
        if sender_num == receiver_num:
            invalid += 1
            errors.append(
                {
                    "row": row_num,
                    "transaction_id": ext_tx_id,
                    "error": "sender_account and receiver_account cannot be identical.",
                }
            )
            continue

        try:
            amount = Decimal(row["amount"])
            if amount <= 0:
                raise InvalidOperation("Amount must be positive.")
        except (InvalidOperation, ValueError):
            invalid += 1
            errors.append(
                {
                    "row": row_num,
                    "transaction_id": ext_tx_id,
                    "error": f"Invalid positive decimal amount: '{row['amount']}'",
                }
            )
            continue

        try:
            tx_time = _parse_timestamp(row["transaction_time"])
        except ValueError:
            invalid += 1
            errors.append(
                {
                    "row": row_num,
                    "transaction_id": ext_tx_id,
                    "error": f"Invalid ISO timestamp: '{row['transaction_time']}'",
                }
            )
            continue

        from_acc = _get_or_create_account(db, account_cache, sender_num, is_synthetic=is_synthetic)
        to_acc = _get_or_create_account(db, account_cache, receiver_num, is_synthetic=is_synthetic)

        tx = Transaction(
            external_tx_id=ext_tx_id,
            from_account_id=from_acc.id,
            to_account_id=to_acc.id,
            amount=amount.quantize(Decimal("0.0001")),
            currency=row["currency"].upper()[:10],
            transaction_type=row["transaction_type"].upper()[:40],
            channel=row["channel"].upper()[:40],
            transaction_time=tx_time,
            status=row["status"].upper()[:30],
            import_batch_id=batch.id,
            is_synthetic=is_synthetic,
        )
        db.add(tx)
        seen_in_file.add(ext_tx_id)
        existing_tx_ids.add(ext_tx_id)
        valid += 1

    batch.total_records = total
    batch.valid_records = valid
    batch.invalid_records = invalid
    batch.duplicate_records = duplicates
    batch.error_report = errors
    if valid == 0 and total > 0:
        batch.import_status = "FAILED"
    elif invalid > 0 or duplicates > 0:
        batch.import_status = "PARTIAL"
    else:
        batch.import_status = "COMPLETED"

    record_audit_log(
        db,
        user_id=uploaded_by,
        action="TRANSACTIONS_CSV_IMPORTED",
        entity_type="ImportBatch",
        entity_id=str(batch.id),
        details={
            "filename": filename,
            "total": total,
            "valid": valid,
            "invalid": invalid,
            "duplicates": duplicates,
            "status": batch.import_status,
        },
    )
    db.commit()
    db.refresh(batch)
    return batch
