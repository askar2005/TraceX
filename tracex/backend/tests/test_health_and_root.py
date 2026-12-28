from unittest.mock import patch


def test_root_health_favicon_and_docs(client):
    root = client.get("/")
    assert root.status_code == 200
    body = root.json()
    assert body["application"] == "TraceX API"
    assert body["status"] == "online"
    assert body["docs_url"] == "/docs"
    assert body["health_url"] == "/health"

    fav = client.get("/favicon.ico")
    assert fav.status_code == 200
    assert "svg" in fav.headers["content-type"]

    docs = client.get("/docs")
    assert docs.status_code == 200

    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200

    with patch("app.main.check_db_connection", return_value=True):
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        r = client.get("/health/ready")
        assert r.status_code == 200
        assert r.json()["status"] == "ready"

    with patch("app.main.check_db_connection", return_value=False):
        r_fail = client.get("/health/ready")
        assert r_fail.status_code == 503
        assert r_fail.json()["status"] == "unavailable"
