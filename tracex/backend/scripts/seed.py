"""Secure database seed script for TraceX.

Reads credentials from environment variables (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`,
`SEED_INVESTIGATOR_EMAIL`, `SEED_INVESTIGATOR_PASSWORD`). If passwords are not set,
generates strong random passwords at runtime and prints them once to stdout.
Never hardcodes passwords in source code.
"""
import os
import secrets
import sys
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import select

# Ensure backend root is on sys.path
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

load_dotenv(BACKEND_DIR / ".env")

from app.core.security import hash_password  # noqa: E402
from app.database.session import SessionLocal  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.services.synthetic_generator import seed_synthetic_dataset  # noqa: E402


def _ensure_user(
    db,
    *,
    email: str,
    full_name: str,
    role: UserRole,
    env_password: str | None,
) -> tuple[User, str | None]:
    existing = db.scalar(select(User).where(User.email == email.lower()))
    if existing:
        return existing, None

    generated_password: str | None = None
    password = (env_password or "").strip()
    if not password:
        generated_password = secrets.token_urlsafe(14)
        password = generated_password

    user = User(
        full_name=full_name,
        email=email.lower(),
        password_hash=hash_password(password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user, generated_password


def main() -> None:
    admin_email = os.getenv("SEED_ADMIN_EMAIL", "admin@tracex.local")
    admin_pw = os.getenv("SEED_ADMIN_PASSWORD")
    inv_email = os.getenv("SEED_INVESTIGATOR_EMAIL", "investigator@tracex.local")
    inv_pw = os.getenv("SEED_INVESTIGATOR_PASSWORD")

    db = SessionLocal()
    try:
        admin, gen_admin_pw = _ensure_user(
            db,
            email=admin_email,
            full_name="TraceX Lead Administrator",
            role=UserRole.ADMIN,
            env_password=admin_pw,
        )
        inv, gen_inv_pw = _ensure_user(
            db,
            email=inv_email,
            full_name="Senior AML Investigator",
            role=UserRole.INVESTIGATOR,
            env_password=inv_pw,
        )

        stats = seed_synthetic_dataset(db, num_accounts=35, num_normal_transactions=120, seed=42)
        db.commit()

        print("=== TraceX Seed Complete ===")
        print(f"Admin account: {admin.email} ({'created' if gen_admin_pw or admin_pw else 'existing'})")
        if gen_admin_pw:
            print(f"  Generated one-time admin password: {gen_admin_pw}")
        print(f"Investigator account: {inv.email}")
        if gen_inv_pw:
            print(f"  Generated one-time investigator password: {gen_inv_pw}")
        print(f"Synthetic demo data: {stats}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
