from typing import Annotated
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_investigator_or_admin
from app.database.session import get_db
from app.models.investigation import CaseNote, Investigation, InvestigationEvidence
from app.models.user import User
from app.reporting.pdf_report import generate_investigation_pdf
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get("/investigations/{case_id}/pdf")
def download_investigation_pdf(
    case_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_investigator_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    inv = db.scalar(
        select(Investigation)
        .options(
            joinedload(Investigation.assignee),
            joinedload(Investigation.evidence_items).joinedload(InvestigationEvidence.alert),
            joinedload(Investigation.notes).joinedload(CaseNote.author),
        )
        .where(Investigation.id == case_id)
    )
    if inv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found.")

    pdf_bytes = generate_investigation_pdf(inv)
    record_audit_log(
        db,
        user_id=current_user.id,
        action="REPORT_PDF_GENERATED",
        entity_type="Investigation",
        entity_id=str(inv.id),
        details={"case_number": inv.case_number},
    )
    db.commit()

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{inv.case_number}-report.pdf"'
        },
    )
