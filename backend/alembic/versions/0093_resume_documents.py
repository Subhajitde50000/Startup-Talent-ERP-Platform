"""Create resume_documents table for supporting proofs per resume section/entry.

Revision ID: 0093_resume_documents
Revises: 0092_resumes
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0093_resume_documents"
down_revision: str | None = "0092_resumes"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_DT = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "resume_documents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("resume_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("section", sa.String(length=24), nullable=False),
        sa.Column("entry_id", sa.Uuid(), nullable=True),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("label", sa.String(length=160), nullable=True),
        sa.Column("sort_order", sa.SmallInteger(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", _DT, nullable=True),
        sa.CheckConstraint(
            "section IN ('experience','education','projects','skills','certifications')",
            name="resume_documents_section_check",
        ),
        sa.CheckConstraint(
            "(section = 'skills' AND entry_id IS NULL) OR (section <> 'skills' AND entry_id IS NOT NULL)",
            name="resume_documents_entry_id_check",
        ),
        sa.CheckConstraint("sort_order >= 0", name="resume_documents_sort_check"),
        sa.ForeignKeyConstraint(["resume_id"], ["resumes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["file_id"], ["files.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "resume_documents_lookup_idx",
        "resume_documents",
        ["resume_id", "section", "entry_id", "sort_order"],
        unique=False,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "resume_documents_user_idx",
        "resume_documents",
        ["user_id"],
        unique=False,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "resume_documents_unique_file",
        "resume_documents",
        ["resume_id", "file_id"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("resume_documents_unique_file", table_name="resume_documents")
    op.drop_index("resume_documents_user_idx", table_name="resume_documents")
    op.drop_index("resume_documents_lookup_idx", table_name="resume_documents")
    op.drop_table("resume_documents")
