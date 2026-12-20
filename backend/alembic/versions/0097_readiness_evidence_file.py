"""Add evidence_file_id to startup_readiness.

Allows startups to attach an uploaded document (from the files table) as
evidence for both investment readiness items and stage exit criteria.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0097_readiness_evidence_file"
down_revision: str | None = "0096_meeting_proposed_by_side"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "startup_readiness",
        sa.Column(
            "evidence_file_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("files.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "idx_startup_readiness_evidence_file_id",
        "startup_readiness",
        ["evidence_file_id"],
    )


def downgrade() -> None:
    op.drop_index("idx_startup_readiness_evidence_file_id", table_name="startup_readiness")
    op.drop_column("startup_readiness", "evidence_file_id")
