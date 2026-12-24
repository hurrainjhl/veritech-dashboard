"""Persist content identification and upload custody metadata.

Revision ID: 0002_evidence_validation
Revises: 0001_owned_cases
Create Date: 2026-12-25
"""

from alembic import op

revision = "0002_evidence_validation"
down_revision = "0001_owned_cases"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS detected_format VARCHAR(100)
        """
    )
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS file_category VARCHAR(50)
        """
    )
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS validation_status VARCHAR(50)
        """
    )
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS identification_basis VARCHAR(100)
        """
    )
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS validation_details TEXT
        """
    )
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS uploaded_by_user_id VARCHAR(36)
        REFERENCES users(id) ON DELETE SET NULL
        """
    )
    op.execute(
        """
        ALTER TABLE evidence_files
        ADD COLUMN IF NOT EXISTS read_only_warning TEXT
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_evidence_files_validation_status
        ON evidence_files (validation_status)
        """
    )
    # Existing rows predate content validation and must not be represented as validated.
    op.execute(
        """
        UPDATE evidence_files
        SET validation_status = 'legacy_unverified'
        WHERE validation_status IS NULL
        """
    )


def downgrade() -> None:
    raise RuntimeError(
        "This migration is intentionally irreversible to preserve evidence validation history."
    )
