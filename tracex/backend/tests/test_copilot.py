from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from google.genai import errors as genai_errors

from app.ai.copilot_service import ask_copilot
from app.models.account import Account, RiskLevel
from app.models.transaction import Transaction


def _seed_account_with_tx(db_session):
    a1 = Account(
        account_number="SYN-ACC-0081",
        account_holder_name="Synthetic Entity 081",
        risk_level=RiskLevel.HIGH,
        risk_score=Decimal("78.50"),
    )
    a2 = Account(
        account_number="SYN-ACC-0082",
        account_holder_name="Synthetic Entity 082",
        risk_level=RiskLevel.LOW,
        risk_score=Decimal("10.00"),
    )
    db_session.add_all([a1, a2])
    db_session.flush()
    tx = Transaction(
        external_tx_id="SYN-TX-008101",
        from_account_id=a1.id,
        to_account_id=a2.id,
        amount=Decimal("250000.0000"),
        currency="INR",
        transaction_type="WIRE",
        channel="RTGS",
        transaction_time=datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc),
        status="COMPLETED",
    )
    db_session.add(tx)
    db_session.commit()
    return a1, tx


def test_copilot_resolves_account_from_question_and_handles_missing(db_session):
    _seed_account_with_tx(db_session)

    # Without GEMINI_API_KEY, deterministic fallback still resolves SYN-ACC-0081 (case-insensitive)
    with patch("app.ai.copilot_service.get_settings") as mock_settings:
        mock_settings.return_value = SimpleNamespace(GEMINI_API_KEY="", GEMINI_MODEL="gemini-3.5-flash-lite")
        res = ask_copilot(db_session, question="Tell me about   syn-acc-0081  ")
        assert res.evidence_sufficient is True
        assert res.provider_status == "fallback"
        assert "SYN-ACC-0081" in res.referenced_account_ids
        assert "SYN-TX-008101" in res.referenced_transaction_ids

        # Missing account returns insufficient
        missing = ask_copilot(db_session, question="Tell me about SYN-ACC-9999")
        assert missing.evidence_sufficient is False
        assert missing.provider_status == "insufficient"


def test_copilot_404_model_fallback_to_gemini_3_5_flash_lite(db_session):
    _seed_account_with_tx(db_session)

    mock_client = MagicMock()
    err_404 = genai_errors.ClientError(404, {"error": {"code": 404, "message": "not found"}})
    mock_client.models.generate_content.side_effect = [
        err_404,
        SimpleNamespace(text="### Account Overview\nVerified `SYN-ACC-0081` (`SYN-TX-008101`)."),
    ]

    with (
        patch("app.ai.copilot_service.get_settings") as mock_settings,
        patch("app.ai.copilot_service.genai.Client", return_value=mock_client),
    ):
        mock_settings.return_value = SimpleNamespace(
            GEMINI_API_KEY="test-key",
            GEMINI_MODEL="gemini-2.5-flash",
        )
        res = ask_copilot(db_session, question="Tell me about SYN-ACC-0081")
        assert res.provider_status == "gemini"
        assert res.model_used == "gemini-3.5-flash-lite"
        assert "SYN-ACC-0081" in res.answer


def test_copilot_auth_error_falls_back_gracefully(db_session):
    _seed_account_with_tx(db_session)

    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = genai_errors.ClientError(
        401, {"error": {"code": 401, "message": "invalid key"}}
    )

    with (
        patch("app.ai.copilot_service.get_settings") as mock_settings,
        patch("app.ai.copilot_service.genai.Client", return_value=mock_client),
    ):
        mock_settings.return_value = SimpleNamespace(
            GEMINI_API_KEY="bad-key",
            GEMINI_MODEL="gemini-3.5-flash-lite",
        )
        res = ask_copilot(db_session, question="Tell me about SYN-ACC-0081")
        assert res.provider_status == "fallback"
        assert "HTTP 401" in (res.fallback_reason or "")
        assert "SYN-ACC-0081" in res.answer
