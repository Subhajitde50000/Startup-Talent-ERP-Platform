"""Add proposed_by_side to investor_meetings.

Tracks which side last proposed or rescheduled a meeting so only the
opposite side can confirm it (prevents self-confirmation while still
letting either side confirm the other side's proposal or reschedule).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0096_meeting_proposed_by_side"
down_revision: str | None = "0095_session_proposed_by_side"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "investor_meetings",
        sa.Column("proposed_by_side", sa.String(length=16), nullable=True),
    )
    op.create_check_constraint(
        "investor_meetings_proposed_by_side_check",
        "investor_meetings",
        "proposed_by_side IS NULL OR proposed_by_side IN ('investor','startup')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "investor_meetings_proposed_by_side_check",
        "investor_meetings",
        type_="check",
    )
    op.drop_column("investor_meetings", "proposed_by_side")
