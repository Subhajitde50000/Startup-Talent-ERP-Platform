"""Rewrite resume system tables with clean schema.

Revision ID: 0087_rewrite_resumes
Revises: 0086_mentorship_files
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0087_rewrite_resumes"
down_revision: str | None = "0086_mentorship_files"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_DT = sa.DateTime(timezone=True)
_JSONB = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    has_job_app_resume_id = any(
        col["name"] == "resume_id" for col in inspector.get_columns("job_applications")
    )

    with op.batch_alter_table("talent_profiles") as batch_op:
        batch_op.drop_constraint("talent_profiles_resume_fk", type_="foreignkey")

    op.execute(sa.text("UPDATE talent_profiles SET resume_id = NULL WHERE resume_id IS NOT NULL"))

    if has_job_app_resume_id:
        job_app_fks = {fk["name"] for fk in inspector.get_foreign_keys("job_applications")}
        if "fk_job_applications_resume_id" in job_app_fks:
            with op.batch_alter_table("job_applications") as batch_op:
                batch_op.drop_constraint("fk_job_applications_resume_id", type_="foreignkey")
        op.execute(sa.text("UPDATE job_applications SET resume_id = NULL WHERE resume_id IS NOT NULL"))

    op.drop_index("resume_ats_runs_resume_idx", table_name="resume_ats_runs")
    op.drop_table("resume_ats_runs")
    op.drop_table("resume_skills")
    op.drop_index("resume_education_resume_idx", table_name="resume_education")
    op.drop_table("resume_education")
    op.drop_index("resume_experiences_resume_idx", table_name="resume_experiences")
    op.drop_table("resume_experiences")
    op.drop_index("resumes_user_idx", table_name="resumes")
    op.drop_index("resumes_one_default", table_name="resumes")
    op.drop_table("resumes")

    op.create_table(
        "resumes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("target_role", sa.String(length=160), nullable=True),
        sa.Column(
            "status",
            sa.String(length=16),
            nullable=False,
            server_default="draft",
        ),
        sa.Column(
            "source",
            sa.String(length=16),
            nullable=False,
            server_default="manual",
        ),
        sa.Column(
            "is_default",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("share_token", sa.String(length=64), nullable=True),
        sa.Column("full_name", sa.String(length=160), nullable=True),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column("location", sa.String(length=160), nullable=True),
        sa.Column("linkedin_url", sa.Text(), nullable=True),
        sa.Column("github_url", sa.Text(), nullable=True),
        sa.Column("website_url", sa.Text(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", _DT, nullable=True),
        sa.CheckConstraint("status IN ('draft','generated')", name="resumes_status_check"),
        sa.CheckConstraint("source IN ('profile','manual')", name="resumes_source_check"),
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

    op.create_table(
        "resume_experiences",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("job_title", sa.String(length=160), nullable=False),
        sa.Column("company", sa.String(length=160), nullable=False),
        sa.Column("location", sa.String(length=160), nullable=True),
        sa.Column("start_date", sa.String(length=32), nullable=True),
        sa.Column("end_date", sa.String(length=32), nullable=True),
        sa.Column(
            "is_current",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("bullets", _JSONB, nullable=False, server_default=sa.text("'[]'")),
        sa.Column(
            "sort_order",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("sort_order >= 0", name="resume_experiences_sort_check"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_experiences_resume_idx",
        "resume_experiences",
        ["resume_id", "sort_order"],
        unique=False,
    )

    op.create_table(
        "resume_education",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("degree", sa.String(length=160), nullable=False),
        sa.Column("institution", sa.String(length=200), nullable=False),
        sa.Column("field_of_study", sa.String(length=160), nullable=True),
        sa.Column("start_year", sa.String(length=16), nullable=True),
        sa.Column("end_year", sa.String(length=16), nullable=True),
        sa.Column("grade", sa.String(length=64), nullable=True),
        sa.Column(
            "sort_order",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("sort_order >= 0", name="resume_education_sort_check"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_education_resume_idx",
        "resume_education",
        ["resume_id", "sort_order"],
        unique=False,
    )

    op.create_table(
        "resume_skills",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column(
            "sort_order",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("sort_order >= 0", name="resume_skills_sort_check"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["skill_id"], ["skills.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_skills_resume_idx",
        "resume_skills",
        ["resume_id", "sort_order"],
        unique=False,
    )

    op.create_table(
        "resume_ats_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("job_id", sa.Uuid(), nullable=True),
        sa.Column("run_type", sa.String(length=16), nullable=False, server_default="ats"),
        sa.Column("mode", sa.String(length=16), nullable=False, server_default="general"),
        sa.Column("job_description", sa.Text(), nullable=True),
        sa.Column("score", sa.SmallInteger(), nullable=True),
        sa.Column("matched_keywords", _JSONB, nullable=False, server_default=sa.text("'[]'")),
        sa.Column("missing_keywords", _JSONB, nullable=False, server_default=sa.text("'[]'")),
        sa.Column("suggestions", _JSONB, nullable=False, server_default=sa.text("'[]'")),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("run_type IN ('ats','tailor')", name="resume_ats_runs_type_check"),
        sa.CheckConstraint("mode IN ('general','job')", name="resume_ats_runs_mode_check"),
        sa.CheckConstraint(
            "score IS NULL OR (score >= 0 AND score <= 100)",
            name="resume_ats_runs_score_check",
        ),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_ats_runs_resume_idx",
        "resume_ats_runs",
        ["resume_id", sa.text("created_at DESC")],
        unique=False,
    )

    with op.batch_alter_table("talent_profiles") as batch_op:
        batch_op.create_foreign_key(
            "talent_profiles_resume_fk",
            "resumes",
            ["resume_id"],
            ["id"],
            ondelete="SET NULL",
        )

    if has_job_app_resume_id:
        with op.batch_alter_table("job_applications") as batch_op:
            batch_op.create_foreign_key(
                "fk_job_applications_resume_id",
                "resumes",
                ["resume_id"],
                ["id"],
                ondelete="SET NULL",
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    job_app_fks = {fk["name"] for fk in inspector.get_foreign_keys("job_applications")}
    if "fk_job_applications_resume_id" in job_app_fks:
        with op.batch_alter_table("job_applications") as batch_op:
            batch_op.drop_constraint("fk_job_applications_resume_id", type_="foreignkey")

    with op.batch_alter_table("talent_profiles") as batch_op:
        batch_op.drop_constraint("talent_profiles_resume_fk", type_="foreignkey")

    op.drop_index("resume_ats_runs_resume_idx", table_name="resume_ats_runs")
    op.drop_table("resume_ats_runs")
    op.drop_index("resume_skills_resume_idx", table_name="resume_skills")
    op.drop_table("resume_skills")
    op.drop_index("resume_education_resume_idx", table_name="resume_education")
    op.drop_table("resume_education")
    op.drop_index("resume_experiences_resume_idx", table_name="resume_experiences")
    op.drop_table("resume_experiences")
    op.drop_index("resumes_user_idx", table_name="resumes")
    op.drop_index("resumes_one_default", table_name="resumes")
    op.drop_table("resumes")

    op.create_table(
        "resumes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("target_role", sa.Text(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("template", sa.String(length=64), nullable=True),
        sa.Column("source", sa.String(length=16), nullable=False, server_default="manual"),
        sa.Column("ats_score", sa.SmallInteger(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", _DT, nullable=True),
        sa.CheckConstraint("source IN ('manual','profile','ai','import')", name="resumes_source_check"),
        sa.CheckConstraint(
            "ats_score IS NULL OR (ats_score >= 0 AND ats_score <= 100)",
            name="resumes_ats_score_check",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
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

    op.create_table(
        "resume_experiences",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("role_title", sa.Text(), nullable=False),
        sa.Column("company", sa.Text(), nullable=False),
        sa.Column("period_label", sa.Text(), nullable=True),
        sa.Column("started_on", sa.Date(), nullable=True),
        sa.Column("ended_on", sa.Date(), nullable=True),
        sa.Column("bullets", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("display_order", sa.SmallInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("display_order >= 0", name="resume_experiences_order_check"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_experiences_resume_idx",
        "resume_experiences",
        ["resume_id", "display_order"],
        unique=False,
    )

    op.create_table(
        "resume_education",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("degree", sa.Text(), nullable=False),
        sa.Column("school", sa.Text(), nullable=False),
        sa.Column("year_label", sa.Text(), nullable=True),
        sa.Column("display_order", sa.SmallInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("display_order >= 0", name="resume_education_order_check"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_education_resume_idx",
        "resume_education",
        ["resume_id", "display_order"],
        unique=False,
    )

    op.create_table(
        "resume_skills",
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["skill_id"], ["skills.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("resume_id", "skill_id"),
    )

    op.create_table(
        "resume_ats_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=True),
        sa.Column("run_type", sa.String(length=16), nullable=False, server_default="ats"),
        sa.Column("score", sa.SmallInteger(), nullable=True),
        sa.Column("missing_keywords", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("matched_keywords", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("suggestions", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("run_type IN ('ats','tailor')", name="resume_ats_runs_type_check"),
        sa.CheckConstraint(
            "score IS NULL OR (score >= 0 AND score <= 100)",
            name="resume_ats_runs_score_check",
        ),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_ats_runs_resume_idx",
        "resume_ats_runs",
        ["resume_id", sa.text("created_at DESC")],
        unique=False,
    )

    with op.batch_alter_table("talent_profiles") as batch_op:
        batch_op.create_foreign_key(
            "talent_profiles_resume_fk",
            "resumes",
            ["resume_id"],
            ["id"],
            ondelete="SET NULL",
        )
