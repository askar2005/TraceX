def test_investigation_workflow_and_pdf_report(client, db_session, users):
    # Create case
    create_res = client.post(
        "/api/investigations",
        headers=users["inv_headers"],
        json={
            "title": "Suspected Rapid Pass-Through Ring",
            "description": "Investigating rapid 96% forwarding chain.",
            "priority": "HIGH",
            "alert_ids": [],
        },
    )
    assert create_res.status_code == 201
    case = create_res.json()
    case_id = case["id"]
    assert case["status"] == "OPEN"

    # Update status
    patch_res = client.patch(
        f"/api/investigations/{case_id}",
        headers=users["inv_headers"],
        json={"status": "UNDER_REVIEW"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "UNDER_REVIEW"

    # Add note
    note_res = client.post(
        f"/api/investigations/{case_id}/notes",
        headers=users["inv_headers"],
        json={"note": "Requested KYC documentation for intermediary account."},
    )
    assert note_res.status_code == 201

    # Generate PDF report
    pdf_res = client.get(
        f"/api/reports/investigations/{case_id}/pdf",
        headers=users["inv_headers"],
    )
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"
