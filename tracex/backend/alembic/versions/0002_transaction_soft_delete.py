"""Add soft delete columns to transactions

Revision ID: 0002_tx_soft_delete
Revises: 0001_initial
Create Date: 2026-12-28 12:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_tx_soft_delete"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "transactions",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "transactions",
        sa.Column(
            "deleted_by",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_transactions_deleted_at", "transactions", ["deleted_at"])


def downgrade() -> None:
    op.drop_index("ix_transactions_deleted_at", table_name="transactions")
    op.drop_column("transactions", "deleted_by")
    op.drop_column("transactions", "deleted_at")
