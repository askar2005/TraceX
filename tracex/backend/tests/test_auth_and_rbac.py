def test_login_and_me(client, users):
    res = client.post(
        "/api/auth/login",
        json={"email": "admin@test.local", "password": "AdminPass123!"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["user"]["role"] == "ADMIN"
    token = data["access_token"]

    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "admin@test.local"


def test_role_based_authorization(client, users):
    # Investigator cannot access admin-only audit logs or user management
    res_audit = client.get("/api/audit-logs", headers=users["inv_headers"])
    assert res_audit.status_code == 403

    res_users = client.get("/api/auth/users", headers=users["inv_headers"])
    assert res_users.status_code == 403

    # Admin can access both
    assert client.get("/api/audit-logs", headers=users["admin_headers"]).status_code == 200
    assert client.get("/api/auth/users", headers=users["admin_headers"]).status_code == 200
