def test_small_3_tx_and_1_tx_csv_import_renders_graph(client, users):
    # 1) Single transaction -> 2 connected nodes, 1 edge, ML skipped with explicit warning
    csv_1 = (
        "transaction_id,sender_account,receiver_account,amount,currency,transaction_time,transaction_type,channel,status\n"
        "DEMO-1TX-001,ACC-ONE,ACC-TWO,50000.00,INR,2026-12-20T10:00:00Z,WIRE,RTGS,COMPLETED\n"
    ).encode("utf-8")
    res_1 = client.post(
        "/api/transactions/import",
        headers=users["inv_headers"],
        files={"file": ("single.csv", csv_1, "text/csv")},
    )
    assert res_1.status_code == 201
    b1 = res_1.json()
    assert b1["valid_records"] == 1
    assert b1["analysis_status"] == "COMPLETED"
    assert b1["ml_warning"] is not None
    assert b1["graph_nodes"] == 2
    assert b1["graph_edges"] == 1

    g1 = client.get("/api/graph/network", headers=users["inv_headers"])
    assert g1.status_code == 200
    assert g1.json()["node_count"] == 2
    assert g1.json()["edge_count"] == 1

    # 2) 3 valid transactions + 1 rejected placeholder row
    csv_3 = (
        "transaction_id,sender_account,receiver_account,amount,currency,transaction_time,transaction_type,channel,status\n"
        "DEMO-3TX-001,ACC-A,ACC-B,100000.00,INR,2026-12-21T10:00:00Z,WIRE,RTGS,COMPLETED\n"
        "DEMO-3TX-002,ACC-B,ACC-C,96000.00,INR,2026-12-21T10:03:00Z,WIRE,RTGS,COMPLETED\n"
        "DEMO-3TX-003,ACC-C,ACC-A,95000.00,INR,2026-12-21T10:10:00Z,WIRE,RTGS,COMPLETED\n"
        "PLACEHOLDER,,,,INR,,,,\n"
    ).encode("utf-8")
    res_3 = client.post(
        "/api/transactions/import",
        headers=users["inv_headers"],
        files={"file": ("three.csv", csv_3, "text/csv")},
    )
    assert res_3.status_code == 201
    b3 = res_3.json()
    assert b3["valid_records"] == 3
    assert b3["invalid_records"] == 1
    assert b3["graph_edges"] == 4  # 1 + 3 active transactions

    g3 = client.get("/api/graph/network", headers=users["inv_headers"])
    assert g3.status_code == 200
    assert g3.json()["edge_count"] == 4
    assert "CIRCULAR" in g3.json()["patterns"]


def test_generate_synthetic_demo_and_download_csv(client, users):
    res = client.post(
        "/api/transactions/generate-synthetic",
        headers=users["inv_headers"],
        json={"num_accounts": 30, "num_normal_transactions": 130, "include_aml_scenarios": True, "seed": 42},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["accounts_created"] == 30
    assert body["transactions_created"] >= 145
    assert body["analysis_status"] == "COMPLETED"
    assert body["alerts_created"] > 0
    assert body["graph_nodes"] == 30
    assert body["graph_edges"] >= 145

    g = client.get("/api/graph/network", headers=users["inv_headers"])
    assert g.status_code == 200
    patterns = g.json()["patterns"]
    assert "CIRCULAR" in patterns
    assert "LAYERING" in patterns
    assert "RAPID_MOVEMENT" in patterns

    csv_res = client.get("/api/transactions/demo-csv", headers=users["inv_headers"])
    assert csv_res.status_code == 200
    assert "transaction_id,sender_account,receiver_account" in csv_res.text
