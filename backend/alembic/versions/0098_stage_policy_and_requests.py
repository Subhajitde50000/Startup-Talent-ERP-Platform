"""Add stage verification status and stage_change_requests table.

Implements Option A (Verified vs Self-Reported stages) plus mentor approval
requests when a startup with an active mentor requests a stage move.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0098_stage_policy_and_requests"
down_revision: str | None = "0097_readiness_evidence_file"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "startup_profiles",
        sa.Column(
            "stage_verification",
            sa.String(length=24),
            nullable=False,
            server_default="self_reported",
        ),
    )
    op.create_check_constraint(
        "startup_profiles_stage_verification_check",
        "startup_profiles",
        "stage_verification IN ('self_reported','verified','admin_verified')",
    )

    op.add_column(
        "startup_stage_history",
        sa.Column(
            "verification_status",
            sa.String(length=24),
            nullable=False,
            server_default="self_reported",
        ),
    )
    op.create_check_constraint(
        "startup_stage_history_verification_status_check",
        "startup_stage_history",
        "verification_status IN ('self_reported','verified','admin_verified')",
    )
    op.add_column(
        "startup_stage_history",
        sa.Column(
            "approved_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )

    op.create_table(
        "stage_change_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "org_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("startup_profiles.org_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("from_stage", sa.String(length=16), nullable=False),
        sa.Column("to_stage", sa.String(length=16), nullable=False),
        sa.Column(
            "requested_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reason", sa.String(length=500), nullable=True),
        sa.Column(
            "status",
            sa.String(length=16),
            nullable=False,
            server_default="pending",
        ),
        sa.Column(
            "reviewed_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "reviewed_mentorship_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("mentorships.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("review_note", sa.String(length=500), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "status IN ('pending','approved','rejected','cancelled')",
            name="stage_change_requests_status_check",
        ),
    )
    op.create_index(
        "stage_change_requests_org_idx",
        "stage_change_requests",
        ["org_id", "created_at"],
    )
    op.create_index(
        "stage_change_requests_one_pending_org_idx",
        "stage_change_requests",
        ["org_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
        sqlite_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    op.drop_index(
        "stage_change_requests_one_pending_org_idx",
        table_name="stage_change_requests",
    )
    op.drop_index(
        "stage_change_requests_org_idx",
        table_name="stage_change_requests",
    )
    op.drop_table("stage_change_requests")

    op.drop_column("startup_stage_history", "approved_by")
    op.drop_constraint(
        "startup_stage_history_verification_status_check",
        "startup_stage_history",
        type_="check",
    )
    op.drop_column("startup_stage_history", "verification_status")

    op.drop_constraint(
        "startup_profiles_stage_verification_check",
        "startup_profiles",
        type_="check",
    )
    op.drop_column("startup_profiles", "stage_verification")
