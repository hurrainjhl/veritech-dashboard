"""Add nullable case ownership and per-case workspace persistence.

Revision ID: 0001_owned_cases
Revises:
Create Date: 2026-03-19
"""

from alembic import op

revision = "0001_owned_cases"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE cases
        ADD COLUMN IF NOT EXISTS owner_id VARCHAR(36)
        REFERENCES users(id) ON DELETE RESTRICT
        """
    )
    op.execute(
        "ALTER TABLE cases ADD COLUMN IF NOT EXISTS case_number VARCHAR(100)"
    )
    op.execute(
        "ALTER TABLE cases ADD COLUMN IF NOT EXISTS priority VARCHAR(30) "
        "NOT NULL DEFAULT 'medium'"
    )
    op.execute(
        "ALTER TABLE cases ADD COLUMN IF NOT EXISTS classification VARCHAR(100)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_cases_owner_id ON cases (owner_id)"
    )
    op.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS uq_cases_case_number
        ON cases (case_number)
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS case_workspaces (
            case_id VARCHAR(36) PRIMARY KEY
                REFERENCES cases(id) ON DELETE CASCADE,
            owner_id VARCHAR(36) NOT NULL
                REFERENCES users(id) ON DELETE CASCADE,
            data JSON NOT NULL DEFAULT '{}'::json,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_case_workspaces_owner_id "
        "ON case_workspaces (owner_id)"
    )


def downgrade() -> None:
    raise RuntimeError(
        "This migration is intentionally irreversible to protect existing cases and workspaces."
    )
