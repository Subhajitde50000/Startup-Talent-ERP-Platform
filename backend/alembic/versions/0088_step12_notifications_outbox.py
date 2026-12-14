"""Step 12 notifications, delivery outbox, background jobs, and message templates.

Revision ID: 0088_step12_notifications_outbox
Revises: 0087_rewrite_resumes
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0088_step12_notifications_outbox"
down_revision: str | None = "0087_rewrite_resumes"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_DT = sa.DateTime(timezone=True)
_BIGINT = sa.BigInteger().with_variant(sa.Integer(), "sqlite")
_JSONB = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")

_TABLES = (
    "notifications",
    "notification_deliveries",
    "background_jobs",
    "message_templates",
)


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "role",
            sa.Enum(
                "startup",
                "mentor",
                "investor",
                "jobseeker",
                "employer",
                "admin",
                name="user_role",
                native_enum=False,
                length=24,
            ),
            nullable=True,
        ),
        sa.Column("event_key", sa.String(length=100), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("icon", sa.String(length=64), nullable=True),
        sa.Column("action_url", sa.String(length=512), nullable=True),
        sa.Column("action_label", sa.String(length=100), nullable=True),
        sa.Column(
            "is_urgent",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "is_read",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("read_at", _DT, nullable=True),
        sa.Column("expires_at", _DT, nullable=True),
        sa.Column("org_id", sa.Uuid(), nullable=True),
        sa.Column("entity_type", sa.String(length=64), nullable=True),
        sa.Column("entity_id", sa.String(length=64), nullable=True),
        sa.Column("dedupe_key", sa.String(length=255), nullable=True),
        sa.Column(
            "metadata",
            _JSONB,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column("archived_at", _DT, nullable=True),
        sa.Column("deleted_at", _DT, nullable=True),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "role IS NULL OR role IN ('startup','mentor','investor','jobseeker','employer','admin')",
            name="notifications_role_check",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["org_id"], ["organizations.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("notifications_inbox_idx", "notifications", ["user_id", "created_at"])
    op.create_index(
        "notifications_unread_idx",
        "notifications",
        ["user_id"],
        postgresql_where=sa.text("NOT is_read AND deleted_at IS NULL AND archived_at IS NULL"),
        sqlite_where=sa.text("NOT is_read AND deleted_at IS NULL AND archived_at IS NULL"),
    )
    op.create_index(
        "notifications_urgent_idx",
        "notifications",
        ["user_id"],
        postgresql_where=sa.text("is_urgent AND NOT is_read AND deleted_at IS NULL"),
        sqlite_where=sa.text("is_urgent AND NOT is_read AND deleted_at IS NULL"),
    )
    op.create_index(
        "notifications_dedupe_uidx",
        "notifications",
        ["dedupe_key"],
        unique=True,
        postgresql_where=sa.text("dedupe_key IS NOT NULL AND deleted_at IS NULL"),
        sqlite_where=sa.text("dedupe_key IS NOT NULL AND deleted_at IS NULL"),
    )
    op.create_index("notifications_event_key_idx", "notifications", ["event_key"])

    op.create_table(
        "notification_deliveries",
        sa.Column("id", _BIGINT, sa.Identity(always=True), nullable=False),
        sa.Column("notification_id", sa.Uuid(), nullable=True),
        sa.Column(
            "channel",
            sa.Enum(
                "in_app",
                "email",
                "push",
                name="notification_channel",
                native_enum=False,
                length=16,
            ),
            nullable=False,
        ),
        sa.Column("provider", sa.String(length=32), nullable=True),
        sa.Column("recipient_email", sa.String(length=320), nullable=True),
        sa.Column("provider_message_id", sa.String(length=255), nullable=True),
        sa.Column(
            "status",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'queued'"),
        ),
        sa.Column(
            "attempts",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("sent_at", _DT, nullable=True),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "channel IN ('in_app','email','push')",
            name="notification_deliveries_channel_check",
        ),
        sa.CheckConstraint(
            "status IN ('queued','sent','delivered','bounced','failed')",
            name="notification_deliveries_status_check",
        ),
        sa.ForeignKeyConstraint(
            ["notification_id"], ["notifications.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "notification_deliveries_status_idx",
        "notification_deliveries",
        ["status", "created_at"],
    )

    op.create_table(
        "background_jobs",
        sa.Column("id", _BIGINT, sa.Identity(always=True), nullable=False),
        sa.Column("job_type", sa.String(length=64), nullable=False),
        sa.Column(
            "payload",
            _JSONB,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column(
            "status",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'queued'"),
        ),
        sa.Column(
            "attempts",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "max_attempts",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("5"),
        ),
        sa.Column("run_after", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("locked_at", _DT, nullable=True),
        sa.Column("locked_by", sa.String(length=128), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "status IN ('queued','running','succeeded','failed','dead')",
            name="background_jobs_status_check",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "background_jobs_ready_idx",
        "background_jobs",
        ["run_after"],
        postgresql_where=sa.text("status = 'queued'"),
        sqlite_where=sa.text("status = 'queued'"),
    )

    op.create_table(
        "message_templates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("org_id", sa.Uuid(), nullable=True),
        sa.Column(
            "scope",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'org'"),
        ),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column(
            "channel",
            sa.Enum(
                "in_app",
                "email",
                "push",
                name="notification_channel",
                native_enum=False,
                length=16,
            ),
            nullable=False,
            server_default=sa.text("'email'"),
        ),
        sa.Column("subject", sa.String(length=255), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "version",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
        sa.Column(
            "status",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'draft'"),
        ),
        sa.Column(
            "platform_managed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "used_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", _DT, nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", _DT, nullable=True),
        sa.CheckConstraint(
            "scope IN ('platform','org')",
            name="message_templates_scope_check",
        ),
        sa.CheckConstraint(
            "channel IN ('in_app','email','push')",
            name="message_templates_channel_check",
        ),
        sa.CheckConstraint(
            "status IN ('draft','active','archived')",
            name="message_templates_status_check",
        ),
        sa.CheckConstraint(
            "(scope = 'platform') = platform_managed",
            name="message_templates_platform_managed_check",
        ),
        sa.ForeignKeyConstraint(["org_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("message_templates_org_idx", "message_templates", ["org_id", "status"])

    if op.get_bind().dialect.name == "postgresql":
        for table in _TABLES:
            op.execute(
                f"CREATE TRIGGER {table}_set_updated_at "
                f"BEFORE UPDATE ON {table} "
                f"FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
            )

    op.execute(
        """
        CREATE VIEW v_unread_notifications AS
        SELECT *
        FROM notifications
        WHERE NOT is_read
          AND deleted_at IS NULL
          AND archived_at IS NULL
        """
    )

    # Idempotent data migration: map legacy Step 3 notification_preferences keys
    # into the canonical Step 12 category taxonomy.
    op.execute(
        """
        WITH mapped AS (
            SELECT
                user_id,
                CASE category
                    WHEN 'email_alerts' THEN 'hiring_applications'
                    WHEN 'requests_and_invitations' THEN 'mentorship'
                    WHEN 'sessions' THEN 'mentorship'
                    WHEN 'summary_reminders' THEN 'mentorship'
                    WHEN 'sign_offs_and_deliverables' THEN 'mentorship'
                    WHEN 'agreements' THEN 'mentorship'
                    WHEN 'reviews_and_impact' THEN 'mentorship'
                    WHEN 'investor_events' THEN 'events_amas'
                    WHEN 'messages' THEN 'messaging'
                    WHEN 'payments_and_tax' THEN 'billing_legal'
                    WHEN 'security_alerts' THEN 'account_security'
                    WHEN 'suggested_dealflow_matches_saved_searches' THEN 'investor_pipeline'
                    WHEN 'intro_requests_and_founder_replies' THEN 'investor_pipeline'
                    WHEN 'data_room_access_document_uploads' THEN 'investor_pipeline'
                    WHEN 'diligence_question_responses' THEN 'investor_pipeline'
                    WHEN 'meeting_invitations_and_schedule_updates' THEN 'investor_pipeline'
                    WHEN 'offer_counters_and_term_sheet_revisions' THEN 'investor_pipeline'
                    WHEN 'capital_commitment_funds_settlement' THEN 'investor_pipeline'
                    WHEN 'portfolio_updates_and_reports' THEN 'investor_pipeline'
                END AS new_category,
                channel,
                is_enabled,
                created_at,
                updated_at
            FROM notification_preferences
            WHERE category IN (
                'email_alerts',
                'requests_and_invitations',
                'sessions',
                'summary_reminders',
                'sign_offs_and_deliverables',
                'agreements',
                'reviews_and_impact',
                'investor_events',
                'messages',
                'payments_and_tax',
                'security_alerts',
                'suggested_dealflow_matches_saved_searches',
                'intro_requests_and_founder_replies',
                'data_room_access_document_uploads',
                'diligence_question_responses',
                'meeting_invitations_and_schedule_updates',
                'offer_counters_and_term_sheet_revisions',
                'capital_commitment_funds_settlement',
                'portfolio_updates_and_reports'
            )
        )
        INSERT INTO notification_preferences (
            user_id, category, channel, is_enabled, created_at, updated_at
        )
        SELECT
            user_id,
            new_category,
            channel,
            CASE WHEN MAX(CASE WHEN is_enabled THEN 1 ELSE 0 END) = 1 THEN true ELSE false END,
            MIN(created_at),
            MAX(updated_at)
        FROM mapped
        GROUP BY user_id, new_category, channel
        ON CONFLICT (user_id, category, channel) DO NOTHING
        """
    )


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS v_unread_notifications")

    if op.get_bind().dialect.name == "postgresql":
        for table in _TABLES:
            op.execute(f"DROP TRIGGER IF EXISTS {table}_set_updated_at ON {table}")

    op.drop_index("message_templates_org_idx", table_name="message_templates")
    op.drop_table("message_templates")

    op.drop_index("background_jobs_ready_idx", table_name="background_jobs")
    op.drop_table("background_jobs")

    op.drop_index("notification_deliveries_status_idx", table_name="notification_deliveries")
    op.drop_table("notification_deliveries")

    op.drop_index("notifications_event_key_idx", table_name="notifications")
    op.drop_index("notifications_dedupe_uidx", table_name="notifications")
    op.drop_index("notifications_urgent_idx", table_name="notifications")
    op.drop_index("notifications_unread_idx", table_name="notifications")
    op.drop_index("notifications_inbox_idx", table_name="notifications")
    op.drop_table("notifications")
