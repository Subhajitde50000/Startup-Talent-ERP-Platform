"""Add proposed_by_side to mentoring_sessions.

Tracks which side last scheduled or rescheduled a session so only the
opposite side may confirm it (prevents self-confirmation while still
letting mentors confirm startup-requested or startup-rescheduled sessions).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0095_session_proposed_by_side"
down_revision: str | None = "0094_support_attachments"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "mentoring_sessions",
        sa.Column("proposed_by_side", sa.String(length=16), nullable=True),
    )
    op.create_check_constraint(
        "mentoring_sessions_proposed_by_side_check",
        "mentoring_sessions",
        "proposed_by_side IS NULL OR proposed_by_side IN ('mentor','startup')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "mentoring_sessions_proposed_by_side_check",
        "mentoring_sessions",
        type_="check",
    )
    op.drop_column("mentoring_sessions", "proposed_by_side")
