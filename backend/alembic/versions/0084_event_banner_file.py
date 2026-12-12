"""Add banner_file_id to events.

Revision ID: 0084_event_banner_file
Revises: 0083_drop_community_follows
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0084_event_banner_file"
down_revision: str | None = "0083_drop_community_follows"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "events",
        sa.Column(
            "banner_file_id",
            sa.Uuid(),
            sa.ForeignKey("files.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("events", "banner_file_id")
