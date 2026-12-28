"""Intent classification and entity/pronoun resolution for TraceX Copilot."""
from dataclasses import dataclass, field
import re
from typing import Any, Dict, List, Optional

from app.schemas.copilot import CopilotMessage

SUPPORTED_INTENTS = {
    "GREETING",
    "GENERAL_CONVERSATION",
    "AML_KNOWLEDGE",
    "PROJECT_EXPLANATION",
    "ACCOUNT_LOOKUP",
    "TRANSACTION_LOOKUP",
    "CASE_LOOKUP",
    "RISK_ASSESSMENT",
    "RISK_COMPARISON",
    "GRAPH_VISUALIZATION",
    "MONEY_FLOW_TRACING",
    "PATTERN_EXPLANATION",
    "DATABASE_STATISTICS",
    "TRANSACTION_SEARCH",
    "EVIDENCE_ANALYSIS",
    "MISSING_EVIDENCE",
    "INVESTIGATION_RECOMMENDATION",
    "REPORT_GENERATION",
    "FOLLOW_UP_QUESTION",
    "UNKNOWN_INTENT",
}


@dataclass
class ClassifiedQuery:
    intent: str
    accounts: List[str] = field(default_factory=list)
    transactions: List[str] = field(default_factory=list)
    cases: List[str] = field(default_factory=list)
    min_amount: Optional[float] = None
    limit: int = 10
    pattern_type: Optional[str] = None
    language_hint: str = "english"
    uses_coreference: bool = False
    resolved_from_history: bool = False


def _parse_indian_or_standard_amount(text: str) -> Optional[float]:
    lower = text.lower().replace(",", "")
    m_lakh = re.search(r"(\d+(?:\.\d+)?)\s*(?:lakh|lac|lakhs|lacs)\b", lower)
    if m_lakh:
        return float(m_lakh.group(1)) * 100000.0
    m_cr = re.search(r"(\d+(?:\.\d+)?)\s*(?:crore|crores|cr)\b", lower)
    if m_cr:
        return float(m_cr.group(1)) * 10000000.0
    m_k = re.search(r"(\d+(?:\.\d+)?)\s*k\b", lower)
    if m_k:
        return float(m_k.group(1)) * 1000.0
    m_num = re.search(r"(?:above|over|greater than|more than|>=?)\s*(?:inr|rs\.?|₹|\$)?\s*(\d+(?:\.\d+)?)", lower)
    if m_num:
        return float(m_num.group(1))
    return None


def _extract_entities(text: str) -> tuple[List[str], List[str], List[str]]:
    accounts: List[str] = []
    transactions: List[str] = []
    cases: List[str] = []

    tokens = re.findall(r"\b([A-Za-z0-9]{2,12}(?:-[A-Za-z0-9]{1,16})+)\b", text)
    for tok in tokens:
        norm = tok.strip().upper()
        if norm.startswith("TRX-"):
            if norm not in cases:
                cases.append(norm)
        elif "-TX-" in norm or norm.startswith("TX-"):
            if norm not in transactions:
                transactions.append(norm)
        elif "-ACC-" in norm or norm.startswith("ACC-"):
            if norm not in accounts:
                accounts.append(norm)

    return accounts, transactions, cases


def _detect_language(lower: str) -> str:
    if re.search(r"[\u0B80-\u0BFF]", lower) or "tamil" in lower:
        return "tamil"
    if any(w in lower for w in ("tanglish", "eppadi", "enna", "sollu", "sollunga", "yen", "ethuku", "evlo")):
        return "tanglish"
    return "english"


def _detect_pattern(lower: str) -> Optional[str]:
    if "circular" in lower or "round-trip" in lower or "cycle" in lower:
        return "CIRCULAR"
    if "layering" in lower or "multi-hop" in lower or "multihop" in lower:
        return "LAYERING"
    if "rapid" in lower or "pass-through" in lower:
        return "RAPID_MOVEMENT"
    if "fan-in" in lower or "fan in" in lower:
        return "FAN_IN"
    if "fan-out" in lower or "fan out" in lower:
        return "FAN_OUT"
    if "isolation forest" in lower or "anomaly" in lower or "anomalies" in lower:
        return "ANOMALY"
    return None


def classify_question(
    question: str,
    *,
    history: Optional[List[CopilotMessage]] = None,
    explicit_account_number: Optional[str] = None,
    explicit_case_number: Optional[str] = None,
) -> ClassifiedQuery:
    q = question.strip()
    lower = q.lower()
    accounts, transactions, cases = _extract_entities(q)
    min_amount = _parse_indian_or_standard_amount(q)
    pattern_type = _detect_pattern(lower)
    lang = _detect_language(lower)

    # Check if user refers to prior context via pronouns
    coref = bool(
        re.search(
            r"\b(it|its|this account|that account|this transaction|that transaction|this case|that case|previous|them|those|in simple|tamil|tanglish|explain that)\b",
            lower,
        )
    )
    resolved_from_history = False
    if coref and history and not accounts and not transactions and not cases:
        for msg in reversed(history):
            h_acc, h_tx, h_case = _extract_entities(msg.content)
            if h_acc or h_tx or h_case:
                accounts = h_acc[:2]
                transactions = h_tx[:3]
                cases = h_case[:1]
                resolved_from_history = True
                break

    if not accounts and explicit_account_number and not coref:
        # Use sidebar scope only when question does not mention another account
        pass

    limit = 10
    m_top = re.search(r"\btop\s+(\d+)\b", lower)
    if m_top:
        limit = min(max(int(m_top.group(1)), 1), 25)

    # 1. Greetings
    if re.fullmatch(r"(hi|hello|hey|good morning|good afternoon|good evening|vanakkam|hii+|yo)[!.\s]*", lower):
        return ClassifiedQuery(intent="GREETING", language_hint=lang)

    # 2. Full Investigation Report
    if "full investigation report" in lower or "generate a report" in lower or "detailed report" in lower or "investigation report" in lower:
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="REPORT_GENERATION",
            accounts=accounts,
            cases=cases,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 3. Project / Algorithm Explanation
    if any(
        phrase in lower
        for phrase in (
            "what algorithms",
            "which algorithms",
            "how does tracex",
            "what is tracex",
            "tracex use",
            "architecture of tracex",
        )
    ):
        return ClassifiedQuery(intent="PROJECT_EXPLANATION", language_hint=lang)

    # 4. General AML Knowledge
    if any(
        phrase in lower
        for phrase in (
            "what is money laundering",
            "stages of money laundering",
            "what is aml",
            "explain layering",
            "what is smurfing",
            "what is structuring",
            "what is kyc",
        )
    ) and not accounts and not transactions:
        return ClassifiedQuery(intent="AML_KNOWLEDGE", pattern_type=pattern_type, language_hint=lang)

    # 5. Graph Visualization
    if any(w in lower for w in ("graph", "network", "visualize", "diagram", "connections")):
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="GRAPH_VISUALIZATION",
            accounts=accounts,
            pattern_type=pattern_type,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 6. Risk Comparison
    if "compare" in lower or ("top" in lower and "risk" in lower) or "highest risk" in lower:
        return ClassifiedQuery(
            intent="RISK_COMPARISON",
            accounts=accounts,
            limit=limit if "top" in lower else 5,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 7. Database Statistics / Counts / Volume over time
    if any(
        phrase in lower
        for phrase in (
            "how many transactions",
            "total transactions",
            "transaction count",
            "how many accounts",
            "total accounts",
            "dashboard statistics",
            "volume over time",
            "database stats",
            "dataset summary",
        )
    ):
        return ClassifiedQuery(intent="DATABASE_STATISTICS", language_hint=lang)

    # 8. Transaction Search (amount filter / list suspicious / timeline)
    if min_amount is not None or any(
        phrase in lower
        for phrase in ("list suspicious transactions", "show transactions", "transaction timeline", "transactions above")
    ):
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="TRANSACTION_SEARCH",
            accounts=accounts,
            min_amount=min_amount,
            limit=limit,
            language_hint=lang,
        )

    # 9. Money Flow Tracing
    if any(w in lower for w in ("how much money", "receive", "received", "incoming", "outgoing", "money flow", "trace", "sent")):
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="MONEY_FLOW_TRACING",
            accounts=accounts,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 10. Case Lookup
    if cases or "this case" in lower or "that case" in lower or "explain case" in lower or "explain this case" in lower:
        if not cases and explicit_case_number:
            cases = [explicit_case_number]
        return ClassifiedQuery(
            intent="CASE_LOOKUP",
            cases=cases,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 11. Transaction Lookup
    if transactions:
        return ClassifiedQuery(intent="TRANSACTION_LOOKUP", transactions=transactions, language_hint=lang)

    # 12. Missing Evidence / Legitimate Explanations / Recommendations
    if "missing" in lower or "what information is missing" in lower:
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="MISSING_EVIDENCE",
            accounts=accounts,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    if "next step" in lower or "recommend" in lower or "what should" in lower:
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="INVESTIGATION_RECOMMENDATION",
            accounts=accounts,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 13. Pattern Explanation
    if pattern_type and not accounts:
        return ClassifiedQuery(intent="PATTERN_EXPLANATION", pattern_type=pattern_type, language_hint=lang)

    # 14. Risk Assessment
    if ("risk" in lower or "flagged" in lower or "why" in lower) and (accounts or explicit_account_number or coref):
        if not accounts and explicit_account_number:
            accounts = [explicit_account_number]
        return ClassifiedQuery(
            intent="RISK_ASSESSMENT",
            accounts=accounts,
            language_hint=lang,
            uses_coreference=coref,
            resolved_from_history=resolved_from_history,
        )

    # 15. Follow-up translation / simplification (keeps resolved entities from history)
    if resolved_from_history and any(
        w in lower for w in ("simple", "tamil", "tanglish", "explain that", "summarize")
    ):
        return ClassifiedQuery(
            intent="FOLLOW_UP_QUESTION",
            accounts=accounts,
            transactions=transactions,
            cases=cases,
            language_hint=lang,
            uses_coreference=True,
            resolved_from_history=True,
        )

    # 16. Account Lookup
    if accounts:
        return ClassifiedQuery(intent="ACCOUNT_LOOKUP", accounts=accounts, language_hint=lang)

    # 16. Follow-up translation / simplification
    if coref and history:
        return ClassifiedQuery(
            intent="FOLLOW_UP_QUESTION",
            accounts=accounts,
            transactions=transactions,
            cases=cases,
            language_hint=lang,
            uses_coreference=True,
            resolved_from_history=True,
        )

    # 17. General conversation / fallback
    if len(q.split()) <= 5 and not explicit_account_number:
        return ClassifiedQuery(intent="GENERAL_CONVERSATION", language_hint=lang)

    return ClassifiedQuery(
        intent="EVIDENCE_ANALYSIS" if (explicit_account_number or explicit_case_number) else "UNKNOWN_INTENT",
        accounts=[explicit_account_number] if explicit_account_number else [],
        cases=[explicit_case_number] if explicit_case_number else [],
        language_hint=lang,
    )
