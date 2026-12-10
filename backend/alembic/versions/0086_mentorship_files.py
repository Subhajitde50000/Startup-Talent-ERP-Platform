"""Add mentorship_files table.

Revision ID: 0086_mentorship_files
Revises: 0085_policy_surface_community
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0086_mentorship_files"
down_revision: str | None = "0085_policy_surface_community"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DT = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "mentorship_files",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "mentorship_id",
            sa.Uuid(),
            sa.ForeignKey("mentorships.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "file_id",
            sa.Uuid(),
            sa.ForeignKey("files.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "shared_by",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("mentorship_id", "file_id", name="uq_mentorship_files_pair"),
    )
    op.create_index(
        "mentorship_files_mentorship_idx",
        "mentorship_files",
        ["mentorship_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("mentorship_files_mentorship_idx", table_name="mentorship_files")
    op.drop_table("mentorship_files")
