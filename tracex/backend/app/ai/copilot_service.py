"""Gemini AI Investigation Copilot grounded strictly in backend-verified evidence."""
import json
from typing import Any, Dict, List, Optional
import uuid

from google import genai
from google.genai import types
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.account import Account
from app.models.alert import Alert
from app.models.investigation import Investigation
from app.models.transaction import Transaction
from app.schemas.copilot import CopilotChatResponse, CopilotMessage

SYSTEM_INSTRUCTION = """You are the TraceX AI Investigation Copilot assisting human AML investigators.
CRITICAL RULES:
1. You must ONLY reference accounts, transaction IDs, amounts, timestamps, and alerts present in the VERIFIED_EVIDENCE JSON provided below.
2. NEVER invent, guess, or extrapolate transaction IDs, account numbers, amounts, or detection results.
3. NEVER state or conclude that a customer or account holder committed a crime or is guilty. Always use neutral terms such as "suspicious activity indicator", "investigation candidate", or "flagged pattern".
4. Always structure your response clearly with:
   - Summary of verified findings
   - Supporting transaction & account references
   - Missing information / gaps
   - Plausible legitimate explanations
   - Suggested next investigation steps
5. If VERIFIED_EVIDENCE is empty or insufficient to answer the question, explicitly state that evidence is insufficient and specify what data is needed."""


def _gather_verified_context(
    db: Session,
    *,
    account_id: Optional[uuid.UUID] = None,
    alert_id: Optional[uuid.UUID] = None,
    investigation_id: Optional[uuid.UUID] = None,
) -> Dict[str, Any]:
    context: Dict[str, Any] = {
        "accounts": [],
        "alerts": [],
        "transactions": [],
        "investigation": None,
    }
    tx_ids_seen: set[str] = set()
    acc_ids_seen: set[uuid.UUID] = set()

    if account_id:
        acc = db.get(Account, account_id)
        if acc:
            acc_ids_seen.add(acc.id)
            context["accounts"].append(
                {
                    "id": str(acc.id),
                    "account_number": acc.account_number,
                    "holder_name": acc.account_holder_name,
                    "bank_name": acc.bank_name,
                    "country": acc.country,
                    "risk_level": acc.risk_level.value,
                    "risk_score": float(acc.risk_score),
                    "is_synthetic": acc.is_synthetic,
                }
            )
            alerts = db.scalars(
                select(Alert).where(Alert.primary_account_id == acc.id).order_by(Alert.created_at.desc()).limit(10)
            ).all()
            for a in alerts:
                context["alerts"].append(
                    {
                        "id": str(a.id),
                        "pattern_type": a.pattern_type,
                        "severity": a.severity.value,
                        "risk_score": float(a.risk_score),
                        "description": a.description,
                        "evidence": a.evidence,
                        "algorithm_version": a.algorithm_version,
                    }
                )
            txs = db.scalars(
                select(Transaction)
                .where(
                    or_(Transaction.from_account_id == acc.id, Transaction.to_account_id == acc.id),
                    Transaction.deleted_at.is_(None),
                )
                .order_by(Transaction.transaction_time.desc())
                .limit(20)
            ).all()
            for tx in txs:
                if tx.external_tx_id not in tx_ids_seen:
                    tx_ids_seen.add(tx.external_tx_id)
                    context["transactions"].append(
                        {
                            "transaction_id": tx.external_tx_id,
                            "from_account": tx.from_account.account_number if tx.from_account else str(tx.from_account_id),
                            "to_account": tx.to_account.account_number if tx.to_account else str(tx.to_account_id),
                            "amount": str(tx.amount),
                            "currency": tx.currency,
                            "type": tx.transaction_type,
                            "channel": tx.channel,
                            "timestamp": tx.transaction_time.isoformat(),
                        }
                    )

    if alert_id:
        alert = db.get(Alert, alert_id)
        if alert:
            context["alerts"].append(
                {
                    "id": str(alert.id),
                    "pattern_type": alert.pattern_type,
                    "severity": alert.severity.value,
                    "risk_score": float(alert.risk_score),
                    "description": alert.description,
                    "evidence": alert.evidence,
                    "algorithm_version": alert.algorithm_version,
                }
            )
            ev_txs = alert.evidence.get("transaction_ids", [])
            if ev_txs:
                txs = db.scalars(
                    select(Transaction).where(Transaction.external_tx_id.in_(ev_txs))
                ).all()
                for tx in txs:
                    if tx.external_tx_id not in tx_ids_seen:
                        tx_ids_seen.add(tx.external_tx_id)
                        context["transactions"].append(
                            {
                                "transaction_id": tx.external_tx_id,
                                "from_account": tx.from_account.account_number if tx.from_account else str(tx.from_account_id),
                                "to_account": tx.to_account.account_number if tx.to_account else str(tx.to_account_id),
                                "amount": str(tx.amount),
                                "currency": tx.currency,
                                "type": tx.transaction_type,
                                "channel": tx.channel,
                                "timestamp": tx.transaction_time.isoformat(),
                            }
                        )

    if investigation_id:
        inv = db.get(Investigation, investigation_id)
        if inv:
            context["investigation"] = {
                "id": str(inv.id),
                "case_number": inv.case_number,
                "title": inv.title,
                "status": inv.status.value,
                "priority": inv.priority.value,
                "description": inv.description,
                "notes": [
                    {"note": n.note, "created_at": n.created_at.isoformat()}
                    for n in inv.notes[:10]
                ],
                "evidence_items": [
                    {
                        "transaction_ids": item.transaction_ids,
                        "account_ids": item.account_ids,
                        "details": item.evidence_details,
                    }
                    for item in inv.evidence_items
                ],
            }

    # If no specific entity was passed, provide top recent high-risk alerts as context
    if not account_id and not alert_id and not investigation_id:
        recent_alerts = db.scalars(
            select(Alert).order_by(Alert.risk_score.desc(), Alert.created_at.desc()).limit(5)
        ).all()
        for a in recent_alerts:
            context["alerts"].append(
                {
                    "id": str(a.id),
                    "pattern_type": a.pattern_type,
                    "severity": a.severity.value,
                    "risk_score": float(a.risk_score),
                    "description": a.description,
                    "evidence": a.evidence,
                }
            )

    return context


def _build_deterministic_fallback(question: str, context: Dict[str, Any], reason: str) -> str:
    alerts = context.get("alerts", [])
    txs = context.get("transactions", [])
    if not alerts and not txs:
        return (
            "Insufficient verified evidence is currently attached to answer this question. "
            "Please select an account, alert, or investigation case, or run the AML Detection Engine first."
        )

    lines = [f"Evidence-Grounded Summary ({reason}):", ""]
    if alerts:
        lines.append("Flagged Indicators:")
        for a in alerts[:5]:
            lines.append(f"- [{a['pattern_type']} | {a['severity']} | Score {a['risk_score']}]: {a['description']}")
            missing = a.get("evidence", {}).get("missing_information", [])
            legit = a.get("evidence", {}).get("legitimate_explanations", [])
            if missing:
                lines.append(f"  Missing Info: {'; '.join(missing)}")
            if legit:
                lines.append(f"  Plausible Legitimate Explanations: {'; '.join(legit)}")
    if txs:
        lines.append("")
        lines.append("Verified Transaction References:")
        for t in txs[:8]:
            lines.append(
                f"- {t['transaction_id']}: {t['from_account']} -> {t['to_account']} "
                f"({t['amount']} {t['currency']} at {t['timestamp']})"
            )
    lines.append("")
    lines.append("Note: These indicators require human investigator review and do not constitute proof of financial crime.")
    return "\n".join(lines)


def ask_copilot(
    db: Session,
    *,
    question: str,
    account_id: Optional[uuid.UUID] = None,
    alert_id: Optional[uuid.UUID] = None,
    investigation_id: Optional[uuid.UUID] = None,
    history: Optional[List[CopilotMessage]] = None,
) -> CopilotChatResponse:
    settings = get_settings()
    context = _gather_verified_context(
        db,
        account_id=account_id,
        alert_id=alert_id,
        investigation_id=investigation_id,
    )

    ref_tx_ids = sorted(
        {t["transaction_id"] for t in context["transactions"]}
        | {
            tx_id
            for a in context["alerts"]
            for tx_id in a.get("evidence", {}).get("transaction_ids", [])
        }
    )
    ref_acc_ids = sorted(
        {acc["account_number"] for acc in context["accounts"]}
        | {
            acc_num
            for a in context["alerts"]
            for acc_num in a.get("evidence", {}).get("accounts", [])
        }
    )
    ref_alert_ids = [a["id"] for a in context["alerts"]]
    evidence_sufficient = bool(context["alerts"] or context["transactions"] or context["investigation"])

    if not evidence_sufficient:
        return CopilotChatResponse(
            answer=(
                "Insufficient verified evidence is available in the selected scope. "
                "Select a flagged account, alert, or investigation case, or run AML detection to generate evidence."
            ),
            referenced_transaction_ids=[],
            referenced_account_ids=[],
            referenced_alert_ids=[],
            evidence_sufficient=False,
            model_used="none",
            context_summary={"alerts": 0, "transactions": 0, "accounts": 0},
        )

    if not settings.GEMINI_API_KEY:
        answer = _build_deterministic_fallback(
            question,
            context,
            reason="GEMINI_API_KEY not configured — deterministic evidence summary",
        )
        return CopilotChatResponse(
            answer=answer,
            referenced_transaction_ids=ref_tx_ids,
            referenced_account_ids=ref_acc_ids,
            referenced_alert_ids=ref_alert_ids,
            evidence_sufficient=True,
            model_used="deterministic-fallback",
            context_summary={
                "alerts": len(context["alerts"]),
                "transactions": len(context["transactions"]),
                "accounts": len(context["accounts"]),
            },
        )

    prompt = (
        f"VERIFIED_EVIDENCE:\n{json.dumps(context, indent=2, default=str)}\n\n"
        f"INVESTIGATOR_QUESTION:\n{question}"
    )

    try:
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        contents: List[types.Content] = []
        for msg in (history or [])[-6:]:
            role = "user" if msg.role == "user" else "model"
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=msg.content)]))
        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=prompt)]))

        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                temperature=0.2,
            ),
        )
        answer_text = response.text or "No response generated."
        model_used = settings.GEMINI_MODEL
    except Exception as exc:
        answer_text = _build_deterministic_fallback(
            question,
            context,
            reason=f"Gemini API unavailable ({type(exc).__name__})",
        )
        model_used = "deterministic-fallback"

    return CopilotChatResponse(
        answer=answer_text,
        referenced_transaction_ids=ref_tx_ids,
        referenced_account_ids=ref_acc_ids,
        referenced_alert_ids=ref_alert_ids,
        evidence_sufficient=evidence_sufficient,
        model_used=model_used,
        context_summary={
            "alerts": len(context["alerts"]),
            "transactions": len(context["transactions"]),
            "accounts": len(context["accounts"]),
        },
    )
