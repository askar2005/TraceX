from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.core.config import get_settings
from app.database.session import check_db_connection, engine
from app.routes import (
    accounts,
    audit,
    auth,
    copilot,
    dashboard,
    detection,
    investigations,
    reports,
    transactions,
)

settings = get_settings()


def _ensure_transaction_soft_delete_columns() -> None:
    """Ensure soft-delete columns exist even if Alembic migration has not been run yet."""
    try:
        inspector = inspect(engine)
        if not inspector.has_table("transactions"):
            return
        cols = {c["name"] for c in inspector.get_columns("transactions")}
        with engine.begin() as conn:
            if "deleted_at" not in cols:
                conn.execute(text("ALTER TABLE transactions ADD COLUMN deleted_at TIMESTAMP WITH TIME ZONE"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_transactions_deleted_at ON transactions (deleted_at)"))
            if "deleted_by" not in cols:
                conn.execute(text("ALTER TABLE transactions ADD COLUMN deleted_by UUID REFERENCES users(id) ON DELETE SET NULL"))
    except Exception:
        # Do not block app startup if DB is temporarily unreachable
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.ENVIRONMENT != "test":
        _ensure_transaction_soft_delete_columns()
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
    allow_methods=["*"],
    allow_headers=["*"],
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


@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
def health_check() -> dict:
    db_ok = check_db_connection()
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "environment": settings.ENVIRONMENT,
    }
