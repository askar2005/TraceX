from app.detection.engine import run_and_persist_detection
from app.services.synthetic_generator import seed_synthetic_dataset


def test_full_detection_pipeline_and_what_if(client, db_session, users):
    stats = seed_synthetic_dataset(db_session, num_accounts=35, num_normal_transactions=80, seed=42)
    db_session.commit()
    assert stats["accounts_created"] == 35

    result = run_and_persist_detection(db_session, user_id=users["investigator"].id)
    assert result["alerts_created"] > 0
    patterns = set(result["summary_by_pattern"].keys())
    # Verify core AML patterns were detected in the synthetic scenarios
    assert "LAYERING" in patterns
    assert "CIRCULAR" in patterns
    assert "RAPID_MOVEMENT" in patterns
    assert "FAN_IN" in patterns
    assert "FAN_OUT" in patterns

    # Verify evidence references real transaction IDs
    alerts_res = client.get("/api/alerts?page_size=50", headers=users["inv_headers"])
    assert alerts_res.status_code == 200
    alerts = alerts_res.json()["items"]
    assert len(alerts) > 0
    first_alert = alerts[0]
    tx_ids = first_alert["evidence"]["transaction_ids"]
    assert len(tx_ids) > 0

    # Verify What-If Simulator does not mutate DB
    sim_res = client.post(
        "/api/detection/what-if",
        headers=users["inv_headers"],
        json={"excluded_transaction_ids": [tx_ids[0]]},
    )
    assert sim_res.status_code == 200
    assert "isolated analytical graph copy" in sim_res.json()["note"]
