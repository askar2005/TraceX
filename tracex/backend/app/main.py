from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text

from app.core.config import get_settings
from app.database.session import check_db_connection, engine
from app.routes import (
    accounts,
    audit,
    auth,
    copilot,
    dashboard,
    datasets,
    detection,
    investigations,
    reports,
    transactions,
)

settings = get_settings()


def _ensure_schema_updates() -> None:
    """Ensure soft-delete columns and copilot conversation tables exist on startup."""
    try:
        from app.models.conversation import Conversation, ConversationMessage

        inspector = inspect(engine)
        if inspector.has_table("transactions"):
            cols = {c["name"] for c in inspector.get_columns("transactions")}
            with engine.begin() as conn:
                if "deleted_at" not in cols:
                    conn.execute(text("ALTER TABLE transactions ADD COLUMN deleted_at TIMESTAMP WITH TIME ZONE"))
                    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_transactions_deleted_at ON transactions (deleted_at)"))
                if "deleted_by" not in cols:
                    conn.execute(text("ALTER TABLE transactions ADD COLUMN deleted_by UUID REFERENCES users(id) ON DELETE SET NULL"))
        Conversation.__table__.create(bind=engine, checkfirst=True)
        ConversationMessage.__table__.create(bind=engine, checkfirst=True)
    except Exception:
        # Do not block app startup if DB is temporarily unreachable
        pass


logger = logging.getLogger("tracex.startup")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info(
        "TraceX startup | environment=%s | cors_origins=%s",
        settings.ENVIRONMENT,
        settings.cors_origins_list,
    )
    if settings.ENVIRONMENT != "test":
        _ensure_schema_updates()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="TraceX Intelligent Anti-Money-Laundering Investigation Platform API",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "Origin", "X-Requested-With"],
)

API_PREFIX = "/api"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(dashboard.router, prefix=API_PREFIX)
app.include_router(transactions.router, prefix=API_PREFIX)
app.include_router(transactions.router, prefix="/api/v1", include_in_schema=False)
app.include_router(accounts.router, prefix=API_PREFIX)
app.include_router(detection.router, prefix=API_PREFIX)
app.include_router(investigations.router, prefix=API_PREFIX)
app.include_router(copilot.router, prefix=API_PREFIX)
app.include_router(reports.router, prefix=API_PREFIX)
app.include_router(audit.router, prefix=API_PREFIX)
app.include_router(datasets.router, prefix=API_PREFIX)
app.include_router(datasets.router, prefix="/api/v1", include_in_schema=False)


TRACEX_FAVICON_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">'
    '<rect width="64" height="64" rx="14" fill="#111310" stroke="#303630" stroke-width="2"/>'
    '<path d="M18 22H46M18 22L32 46M46 22L32 46" stroke="#A6B497" stroke-width="2.5" stroke-linecap="round"/>'
    '<circle cx="18" cy="22" r="4.5" fill="#171A17" stroke="#A6B497" stroke-width="2"/>'
    '<circle cx="46" cy="22" r="4.5" fill="#221616" stroke="#EF7777" stroke-width="2"/>'
    '<circle cx="32" cy="46" r="4.5" fill="#171A17" stroke="#91B59A" stroke-width="2"/>'
    '</svg>'
)


@app.get("/", tags=["Root"])
def read_root() -> dict:
    return {
        "application": "TraceX API",
        "status": "online",
        "description": "AML Investigation and Financial Intelligence Platform",
        "docs_url": "/docs",
        "redoc_url": "/redoc",
        "health_url": "/health",
        "readiness_url": "/health/ready",
    }


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(content=TRACEX_FAVICON_SVG, media_type="image/svg+xml")


@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health_check() -> dict:
    db_ok = check_db_connection()
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "environment": settings.ENVIRONMENT,
    }


@app.get("/health/ready", tags=["Health"])
@app.get("/api/health/ready", tags=["Health"])
def readiness_check():
    db_ok = check_db_connection()
    payload = {
        "status": "ready" if db_ok else "unavailable",
        "database": "connected" if db_ok else "unreachable",
    }
    if not db_ok:
        return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=payload)
    return payload
