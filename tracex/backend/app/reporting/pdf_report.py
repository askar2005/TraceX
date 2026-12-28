"""ReportLab PDF Investigation Report Generator."""
import io
from typing import List

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.investigation import Investigation


def generate_investigation_pdf(investigation: Investigation) -> bytes:
    """Render a structured AML Investigation Case Report as PDF bytes."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"TraceX Case Report - {investigation.case_number}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "TraceXTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "TraceXH2",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#0f766e"),
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = styles["BodyText"]

    story: List = []
    story.append(Paragraph("TraceX — AML Investigation Case Report", title_style))
    story.append(
        Paragraph(
            "Prototype Investigation Summary — Indicators require human review and do not constitute legal findings.",
            styles["Italic"],
        )
    )
    story.append(Spacer(1, 8))

    meta_rows = [
        ["Case Number", investigation.case_number],
        ["Title", investigation.title],
        ["Status", investigation.status.value],
        ["Priority", investigation.priority.value],
        ["Assigned To", investigation.assignee.full_name if investigation.assignee else "Unassigned"],
        ["Created At", investigation.created_at.strftime("%Y-%m-%d %H:%M UTC")],
    ]
    meta_table = Table(meta_rows, colWidths=[45 * mm, 125 * mm])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#e2e8f0")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(meta_table)

    story.append(Paragraph("Case Description", h2_style))
    story.append(Paragraph(investigation.description or "No description provided.", body_style))

    story.append(Paragraph("Linked Evidence & Risk Findings", h2_style))
    if not investigation.evidence_items:
        story.append(Paragraph("No alert evidence attached to this case.", body_style))
    else:
        ev_rows = [["Pattern", "Accounts", "Transaction IDs", "Details"]]
        for item in investigation.evidence_items:
            details = item.evidence_details or {}
            pattern = str(details.get("pattern", item.alert.pattern_type if item.alert else "EVIDENCE"))
            accs = ", ".join(item.account_ids[:6]) or "-"
            txs = ", ".join(item.transaction_ids[:8]) or "-"
            summary = str(details.get("explanation", ""))[:160]
            ev_rows.append(
                [
                    Paragraph(pattern, body_style),
                    Paragraph(accs, body_style),
                    Paragraph(txs, body_style),
                    Paragraph(summary, body_style),
                ]
            )
        ev_table = Table(ev_rows, colWidths=[30 * mm, 38 * mm, 44 * mm, 58 * mm])
        ev_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(ev_table)

    story.append(Paragraph("Investigator Case Notes", h2_style))
    if not investigation.notes:
        story.append(Paragraph("No case notes recorded.", body_style))
    else:
        for n in investigation.notes:
            author = n.author.full_name if n.author else "Investigator"
            ts = n.created_at.strftime("%Y-%m-%d %H:%M UTC")
            story.append(Paragraph(f"<b>{author}</b> ({ts}): {n.note}", body_style))
            story.append(Spacer(1, 4))

    doc.build(story)
    return buffer.getvalue()
