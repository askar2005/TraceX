def test_csv_import_validation_and_deduplication(client, users):
    csv_content = (
        "transaction_id,sender_account,receiver_account,amount,currency,transaction_time,transaction_type,channel,status\n"
        "TX-1001,ACC-A,ACC-B,150000.00,INR,2026-12-10T10:00:00Z,WIRE,RTGS,COMPLETED\n"
        "TX-1001,ACC-A,ACC-B,150000.00,INR,2026-12-10T10:00:00Z,WIRE,RTGS,COMPLETED\n"
        "TX-1002,ACC-A,ACC-A,5000.00,INR,2026-12-10T10:05:00Z,WIRE,RTGS,COMPLETED\n"
        "TX-1003,ACC-B,,12000.00,INR,2026-12-10T10:10:00Z,WIRE,RTGS,COMPLETED\n"
    ).encode("utf-8")

    res = client.post(
        "/api/transactions/import",
        headers=users["inv_headers"],
        files={"file": ("test.csv", csv_content, "text/csv")},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["total_records"] == 4
    assert body["valid_records"] == 1
    assert body["duplicate_records"] == 1
    assert body["invalid_records"] == 2
    assert body["import_status"] == "PARTIAL"
