"""Add ``community`` to ``PolicySurface`` (``policy_rule_surface_valid`` CHECK).

Revision ID: 0085_policy_surface_community
Revises: 0084_event_banner_file

PostgreSQL-only: SQLite builds from the SQLAlchemy models directly and
cannot drop a named CHECK constraint in place.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0085_policy_surface_community"
down_revision: str | None = "0084_event_banner_file"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SURFACES_OLD = (
    "'job_posting','screening_question','message','offer_letter','assessment',"
    "'profile','mentorship_session','applicant_note','data_room','review'"
)
_SURFACES_NEW = _SURFACES_OLD + ",'community'"


def _swap(values: str) -> None:
    op.execute("ALTER TABLE policy_rules DROP CONSTRAINT policy_rule_surface_valid")
    op.execute(
        "ALTER TABLE policy_rules ADD CONSTRAINT policy_rule_surface_valid "
        f"CHECK (surface IS NULL OR surface IN ({values}))"
    )


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    _swap(_SURFACES_NEW)


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute("DELETE FROM policy_rules WHERE surface = 'community'")
    _swap(_SURFACES_OLD)
