from datetime import datetime, timezone
import math
from typing import Annotated, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.models.alert import Alert, AlertStatus
from app.models.investigation import (
    CaseNote,
    Investigation,
    InvestigationEvidence,
    InvestigationStatus,
)
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.investigation import (
    CaseNoteCreate,
    CaseNoteResponse,
    InvestigationCreate,
    InvestigationEvidenceResponse,
    InvestigationResponse,
    InvestigationUpdate,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/investigations", tags=["Investigations"])


def _to_investigation_response(inv: Investigation) -> InvestigationResponse:
    return InvestigationResponse(
        id=inv.id,
        case_number=inv.case_number,
        title=inv.title,
        description=inv.description,
        priority=inv.priority,
        status=inv.status,
        assigned_to=inv.assigned_to,
        assignee_name=inv.assignee.full_name if inv.assignee else None,
        created_by=inv.created_by,
        created_at=inv.created_at,
        updated_at=inv.updated_at,
        evidence_items=[
            InvestigationEvidenceResponse.model_validate(item) for item in inv.evidence_items
        ],
        notes=[
            CaseNoteResponse(
                id=n.id,
                investigation_id=n.investigation_id,
                user_id=n.user_id,
                author_name=n.author.full_name if n.author else "Investigator",
                note=n.note,
                created_at=n.created_at,
            )
            for n in inv.notes
        ],
    )


def _attach_alerts_to_case(db: Session, inv: Investigation, alert_ids: list[uuid.UUID]) -> None:
    for aid in alert_ids:
        alert = db.get(Alert, aid)
        if alert is None:
            continue
        ev = InvestigationEvidence(
            investigation_id=inv.id,
            alert_id=alert.id,
            transaction_ids=alert.evidence.get("transaction_ids", []),
            account_ids=alert.evidence.get("accounts", []),
            evidence_details=alert.evidence,
        )
        db.add(ev)
        if alert.status == AlertStatus.OPEN:
            alert.status = AlertStatus.UNDER_REVIEW


@router.post("", response_model=InvestigationResponse, status_code=status.HTTP_201_CREATED)
def create_investigation(
    payload: InvestigationCreate,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> InvestigationResponse:
    ts_part = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    case_number = f"TRX-{ts_part}-{str(uuid.uuid4())[:4].upper()}"

    inv = Investigation(
        case_number=case_number,
        title=payload.title.strip(),
        description=payload.description.strip(),
        priority=payload.priority,
        status=InvestigationStatus.OPEN,
        assigned_to=payload.assigned_to or current_user.id,
        created_by=current_user.id,
    )
    db.add(inv)
    db.flush()

    if payload.alert_ids:
        _attach_alerts_to_case(db, inv, payload.alert_ids)

    record_audit_log(
        db,
        user_id=current_user.id,
        action="INVESTIGATION_CREATED",
        entity_type="Investigation",
        entity_id=str(inv.id),
        details={"case_number": case_number, "linked_alerts": len(payload.alert_ids)},
    )
    db.commit()
    db.refresh(inv)
    return _to_investigation_response(inv)


@router.get("", response_model=PaginatedResponse[InvestigationResponse])
def list_investigations(
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
    case_status: Optional[InvestigationStatus] = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedResponse[InvestigationResponse]:
    stmt = select(Investigation).options(
        joinedload(Investigation.assignee),
        joinedload(Investigation.evidence_items),
        joinedload(Investigation.notes).joinedload(CaseNote.author),
    )
    if case_status:
        stmt = stmt.where(Investigation.status == case_status)

    total = db.scalar(select(func.count(Investigation.id))) or 0
    if case_status:
        total = (
            db.scalar(
                select(func.count(Investigation.id)).where(Investigation.status == case_status)
            )
            or 0
        )

    rows = (
        db.scalars(
            stmt.order_by(Investigation.updated_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .unique()
        .all()
    )

    return PaginatedResponse[InvestigationResponse](
        items=[_to_investigation_response(inv) for inv in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/{case_id}", response_model=InvestigationResponse)
def get_investigation(
    case_id: uuid.UUID,
    _user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> InvestigationResponse:
    inv = db.scalar(
        select(Investigation)
        .options(
            joinedload(Investigation.assignee),
            joinedload(Investigation.evidence_items),
            joinedload(Investigation.notes).joinedload(CaseNote.author),
        )
        .where(Investigation.id == case_id)
    )
    if inv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found.")
    return _to_investigation_response(inv)


@router.patch("/{case_id}", response_model=InvestigationResponse)
def update_investigation(
    case_id: uuid.UUID,
    payload: InvestigationUpdate,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> InvestigationResponse:
    inv = db.get(Investigation, case_id)
    if inv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found.")

    if payload.title is not None:
        inv.title = payload.title.strip()
    if payload.description is not None:
        inv.description = payload.description.strip()
    if payload.priority is not None:
        inv.priority = payload.priority
    if payload.status is not None:
        inv.status = payload.status
    if payload.assigned_to is not None:
        inv.assigned_to = payload.assigned_to
    if payload.link_alert_ids:
        _attach_alerts_to_case(db, inv, payload.link_alert_ids)

    inv.updated_at = datetime.now(timezone.utc)
    record_audit_log(
        db,
        user_id=current_user.id,
        action="INVESTIGATION_UPDATED",
        entity_type="Investigation",
        entity_id=str(inv.id),
        details=payload.model_dump(exclude_none=True, mode="json"),
    )
    db.commit()
    db.refresh(inv)
    return _to_investigation_response(inv)


@router.post("/{case_id}/notes", response_model=CaseNoteResponse, status_code=status.HTTP_201_CREATED)
def add_case_note(
    case_id: uuid.UUID,
    payload: CaseNoteCreate,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> CaseNoteResponse:
    inv = db.get(Investigation, case_id)
    if inv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found.")

    note = CaseNote(
        investigation_id=inv.id,
        user_id=current_user.id,
        note=payload.note.strip(),
    )
    db.add(note)
    inv.updated_at = datetime.now(timezone.utc)
    db.flush()

    record_audit_log(
        db,
        user_id=current_user.id,
        action="CASE_NOTE_ADDED",
        entity_type="Investigation",
        entity_id=str(inv.id),
        details={"note_id": str(note.id)},
    )
    db.commit()
    db.refresh(note)
    return CaseNoteResponse(
        id=note.id,
        investigation_id=note.investigation_id,
        user_id=note.user_id,
        author_name=current_user.full_name,
        note=note.note,
        created_at=note.created_at,
    )
