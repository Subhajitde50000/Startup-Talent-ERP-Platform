"""Support ticket attachments, role queue index, and support_attachment file kind.

Revision ID: 0094_support_attachments
Revises: 0093_resume_documents
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0094_support_attachments"
down_revision: str | None = "0093_resume_documents"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_OLD_FILE_KINDS = (
    "kind IN ('pitch_deck','financial_model','legal','resume','logo','document','image','other')"
)
_NEW_FILE_KINDS = (
    "kind IN ('pitch_deck','financial_model','legal','resume','logo','document','image','support_attachment','other')"
)


def upgrade() -> None:
    op.drop_constraint("file_kind_valid", "files", type_="check")
    op.create_check_constraint("file_kind_valid", "files", _NEW_FILE_KINDS)

    op.create_unique_constraint(
        "support_ticket_messages_id_ticket_key",
        "support_ticket_messages",
        ["id", "ticket_id"],
    )

    op.create_index(
        "support_tickets_role_status_created_idx",
        "support_tickets",
        ["requester_role", "status", sa.text("created_at DESC")],
    )

    op.create_table(
        "support_ticket_attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("ticket_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["ticket_id"], ["support_tickets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["message_id"], ["support_ticket_messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["file_id"], ["files.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["message_id", "ticket_id"],
            ["support_ticket_messages.id", "support_ticket_messages.ticket_id"],
            ondelete="CASCADE",
            name="support_ticket_attachments_msg_ticket_fkey",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("message_id", "file_id", name="support_ticket_attachments_msg_file_key"),
        sa.UniqueConstraint("file_id", name="support_ticket_attachments_file_key"),
    )
    op.create_index(
        "support_ticket_attachments_ticket_idx",
        "support_ticket_attachments",
        ["ticket_id", "message_id"],
    )


def downgrade() -> None:
    op.drop_index("support_ticket_attachments_ticket_idx", table_name="support_ticket_attachments")
    op.drop_table("support_ticket_attachments")

    op.drop_index("support_tickets_role_status_created_idx", table_name="support_tickets")
    op.drop_constraint(
        "support_ticket_messages_id_ticket_key", "support_ticket_messages", type_="unique"
    )

    op.drop_constraint("file_kind_valid", "files", type_="check")
    op.create_check_constraint("file_kind_valid", "files", _OLD_FILE_KINDS)
