"""Add unique room_name to investor_meetings for LiveKit video rooms.

Revision ID: 0089_investor_meeting_room_name
Revises: 0088_step12_notifications_outbox
"""

from collections.abc import Sequence
import uuid

import sqlalchemy as sa

from alembic import op

revision: str = "0089_investor_meeting_room_name"
down_revision: str | None = "0088_step12_notifications_outbox"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "investor_meetings",
        sa.Column("room_name", sa.String(length=120), nullable=True),
    )

    conn = op.get_bind()
    rows = conn.execute(
        sa.text("SELECT id FROM investor_meetings WHERE room_name IS NULL")
    ).fetchall()
    for (meeting_id,) in rows:
        room_name = f"meeting-{uuid.uuid4().hex[:12]}"
        conn.execute(
            sa.text(
                "UPDATE investor_meetings SET room_name = :room_name WHERE id = :id"
            ),
            {"room_name": room_name, "id": meeting_id},
        )

    with op.batch_alter_table("investor_meetings") as batch_op:
        batch_op.alter_column(
            "room_name",
            existing_type=sa.String(length=120),
            nullable=False,
        )
        batch_op.create_unique_constraint(
            "uq_investor_meetings_room_name", ["room_name"]
        )


def downgrade() -> None:
    with op.batch_alter_table("investor_meetings") as batch_op:
        batch_op.drop_constraint(
            "uq_investor_meetings_room_name", type_="unique"
        )
        batch_op.drop_column("room_name")
