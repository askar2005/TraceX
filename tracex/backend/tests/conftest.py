import os
import sys
from pathlib import Path
import pytest

os.environ.setdefault("ENVIRONMENT", "test")
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import create_access_token, hash_password  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session):
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def users(db_session):
    admin = User(
        full_name="Test Admin",
        email="admin@test.local",
        password_hash=hash_password("AdminPass123!"),
        role=UserRole.ADMIN,
    )
    inv = User(
        full_name="Test Investigator",
        email="investigator@test.local",
        password_hash=hash_password("InvPass123!"),
        role=UserRole.INVESTIGATOR,
    )
    db_session.add_all([admin, inv])
    db_session.commit()
    return {
        "admin": admin,
        "investigator": inv,
        "admin_headers": {"Authorization": f"Bearer {create_access_token(str(admin.id), 'ADMIN')}"},
        "inv_headers": {"Authorization": f"Bearer {create_access_token(str(inv.id), 'INVESTIGATOR')}"},
    }
