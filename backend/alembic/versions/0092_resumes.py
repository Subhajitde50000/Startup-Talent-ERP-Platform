"""Create resumes table for resume-engine and re-link talent_profiles.resume_id.

Revision ID: 0092_resumes
Revises: 0091_drop_old_resume_builder
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0092_resumes"
down_revision: str | None = "0091_drop_old_resume_builder"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_DT = sa.DateTime(timezone=True)
_JSONB = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "resumes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False, server_default="candidate"),
        sa.Column("template", sa.String(length=64), nullable=False, server_default="classic"),
        sa.Column("target_role", sa.String(length=160), nullable=True),
        sa.Column("target_company", sa.String(length=160), nullable=True),
        sa.Column("job_description", sa.Text(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("share_token", sa.String(length=64), nullable=True),
        sa.Column("content", _JSONB, nullable=False),
        sa.Column("ats_score", sa.SmallInteger(), nullable=True),
        sa.Column("ats_report", _JSONB, nullable=True),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", _DT, nullable=True),
        sa.CheckConstraint("mode IN ('candidate','tailored')", name="resumes_mode_check"),
        sa.CheckConstraint(
            "ats_score IS NULL OR (ats_score >= 0 AND ats_score <= 100)",
            name="resumes_ats_score_check",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("share_token", name="resumes_share_token_uq"),
    )
    op.create_index(
        "resumes_one_default",
        "resumes",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("is_default AND deleted_at IS NULL"),
        sqlite_where=sa.text("is_default AND deleted_at IS NULL"),
    )
    op.create_index(
        "resumes_user_idx",
        "resumes",
        ["user_id"],
        unique=False,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )

    with op.batch_alter_table("talent_profiles") as batch_op:
        batch_op.create_foreign_key(
            "talent_profiles_resume_fk",
            "resumes",
            ["resume_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("talent_profiles") as batch_op:
        batch_op.drop_constraint("talent_profiles_resume_fk", type_="foreignkey")

    op.execute(sa.text("UPDATE talent_profiles SET resume_id = NULL WHERE resume_id IS NOT NULL"))
    op.drop_index("resumes_user_idx", table_name="resumes")
    op.drop_index("resumes_one_default", table_name="resumes")
    op.drop_table("resumes")
