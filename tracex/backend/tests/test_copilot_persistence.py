from types import SimpleNamespace
from unittest.mock import patch

from tests.test_copilot import _seed_rich_dataset


def test_copilot_conversation_persistence_and_graph_restore(client, db_session, users):
    _seed_rich_dataset(db_session)

    with patch("app.ai.copilot_service.get_settings") as mock_settings:
        mock_settings.return_value = SimpleNamespace(
            GEMINI_API_KEY="",
            GEMINI_MODEL="gemini-3.5-flash-lite",
        )

        # 1. First message without conversation_id creates a conversation & auto-titles it
        r1 = client.post(
            "/api/copilot/chat",
            headers=users["inv_headers"],
            json={
                "question": "Tell me about SYN-ACC-0081",
                "client_request_id": "req-1",
            },
        )
        assert r1.status_code == 200
        b1 = r1.json()
        conv_id = b1["conversation_id"]
        assert conv_id is not None
        assert b1["conversation_title"] == "Tell me about SYN-ACC-0081"

        # 2. Duplicate client_request_id returns persisted response without duplicating
        r1_dup = client.post(
            "/api/copilot/chat",
            headers=users["inv_headers"],
            json={
                "question": "Tell me about SYN-ACC-0081",
                "conversation_id": conv_id,
                "client_request_id": "req-1",
            },
        )
        assert r1_dup.status_code == 200
        assert r1_dup.json()["message_id"] == b1["message_id"]

        # 3. Follow-up question WITHOUT passing client history uses persisted DB history
        r2 = client.post(
            "/api/copilot/chat",
            headers=users["inv_headers"],
            json={
                "question": "Show its graph.",
                "conversation_id": conv_id,
                "client_request_id": "req-2",
            },
        )
        assert r2.status_code == 200
        b2 = r2.json()
        assert b2["detected_intent"] == "GRAPH_VISUALIZATION"
        assert b2["response_type"] == "graph"
        assert b2["visualization_data"]["edge_count"] >= 2

        # 4. Restoring conversation returns all 4 messages (2 user + 2 assistant) with graph data
        detail = client.get(f"/api/copilot/conversations/{conv_id}", headers=users["inv_headers"])
        assert detail.status_code == 200
        d_body = detail.json()
        assert d_body["message_count"] == 4
        assert d_body["messages"][3]["visualization_data"]["edge_count"] >= 2

        # 5. Rename conversation
        patch_res = client.patch(
            f"/api/copilot/conversations/{conv_id}",
            headers=users["inv_headers"],
            json={"title": "SYN-ACC-0081 Rapid Flow"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["title"] == "SYN-ACC-0081 Rapid Flow"


def test_copilot_conversation_user_isolation_and_delete(client, db_session, users):
    _seed_rich_dataset(db_session)

    with patch("app.ai.copilot_service.get_settings") as mock_settings:
        mock_settings.return_value = SimpleNamespace(
            GEMINI_API_KEY="",
            GEMINI_MODEL="gemini-3.5-flash-lite",
        )
        r = client.post(
            "/api/copilot/chat",
            headers=users["inv_headers"],
            json={"question": "How many transactions are there?"},
        )
        conv_id = r.json()["conversation_id"]

    # Admin cannot read, rename, chat in, or delete Investigator's private conversation
    assert client.get(f"/api/copilot/conversations/{conv_id}", headers=users["admin_headers"]).status_code == 404
    assert client.get(f"/api/copilot/conversations/{conv_id}/messages", headers=users["admin_headers"]).status_code == 404
    assert (
        client.patch(
            f"/api/copilot/conversations/{conv_id}",
            headers=users["admin_headers"],
            json={"title": "Hijacked"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/copilot/conversations/{conv_id}", headers=users["admin_headers"]).status_code == 404

    # Admin's conversation list is empty
    admin_list = client.get("/api/copilot/conversations", headers=users["admin_headers"])
    assert admin_list.status_code == 200
    assert admin_list.json() == []

    # Investigator can delete their own conversation without deleting transactions
    del_res = client.delete(f"/api/copilot/conversations/{conv_id}", headers=users["inv_headers"])
    assert del_res.status_code == 200
    tx_list = client.get("/api/transactions", headers=users["inv_headers"])
    assert tx_list.json()["total"] == 2
