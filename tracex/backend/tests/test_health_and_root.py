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


def test_cors_preflight_and_origins_parsing(client):
    from app.core.config import Settings

    s_csv = Settings(CORS_ORIGINS="https://custom.example.com/, http://localhost:5173")
    assert "https://custom.example.com" in s_csv.cors_origins_list
    assert "https://trace-x-fawn.vercel.app" in s_csv.cors_origins_list
    assert "http://localhost:5173" in s_csv.cors_origins_list

    s_json = Settings(CORS_ORIGINS='["https://trace-x-fawn.vercel.app","http://localhost:5173"]')
    assert "https://trace-x-fawn.vercel.app" in s_json.cors_origins_list
    assert "http://127.0.0.1:5173" in s_json.cors_origins_list

    preflight = client.options(
        "/api/auth/login",
        headers={
            "Origin": "https://trace-x-fawn.vercel.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "https://trace-x-fawn.vercel.app"
    assert "POST" in preflight.headers.get("access-control-allow-methods", "")
