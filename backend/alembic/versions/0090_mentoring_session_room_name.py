"""Add unique room_name to mentoring_sessions for LiveKit video rooms.

Revision ID: 0090_mentoring_session_room_name
Revises: 0089_investor_meeting_room_name
"""

from collections.abc import Sequence
import uuid

import sqlalchemy as sa

from alembic import op

revision: str = "0090_mentoring_session_room_name"
down_revision: str | None = "0089_investor_meeting_room_name"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "mentoring_sessions",
        sa.Column("room_name", sa.String(length=120), nullable=True),
    )

    conn = op.get_bind()
    rows = conn.execute(
        sa.text("SELECT id FROM mentoring_sessions WHERE room_name IS NULL")
    ).fetchall()
    for (session_id,) in rows:
        room_name = f"session-{uuid.uuid4().hex[:12]}"
        conn.execute(
            sa.text(
                "UPDATE mentoring_sessions SET room_name = :room_name WHERE id = :id"
            ),
            {"room_name": room_name, "id": session_id},
        )

    with op.batch_alter_table("mentoring_sessions") as batch_op:
        batch_op.alter_column(
            "room_name",
            existing_type=sa.String(length=120),
            nullable=False,
        )
        batch_op.create_unique_constraint(
            "uq_mentoring_sessions_room_name", ["room_name"]
        )


def downgrade() -> None:
    with op.batch_alter_table("mentoring_sessions") as batch_op:
        batch_op.drop_constraint(
            "uq_mentoring_sessions_room_name", type_="unique"
        )
        batch_op.drop_column("room_name")
