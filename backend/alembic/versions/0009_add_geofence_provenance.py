"""Add provenance, lifecycle, and hazard metadata to geofences for Module 11.

Revision ID: 0009_add_geofence_provenance
Revises: 0008_add_notifications
Create Date: 2026-12-01 23:45:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0009_add_geofence_provenance"
down_revision = "0008_add_notifications"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("valid_geofence_category", "geofences", type_="check")
    op.create_check_constraint(
        "valid_geofence_category",
        "geofences",
        "zone_category IN ('demonstration', 'caution', 'restricted', 'advisory', 'permit_required', 'other')",
    )

    op.add_column("geofences", sa.Column("source_name", sa.String(length=150), nullable=True))
    op.add_column("geofences", sa.Column("source_url", sa.String(length=400), nullable=True))
    op.add_column("geofences", sa.Column("source_dataset", sa.String(length=80), nullable=True))
    op.add_column("geofences", sa.Column("source_record_id", sa.String(length=160), nullable=True))
    op.add_column("geofences", sa.Column("hazard_type", sa.String(length=80), nullable=True))
    op.add_column("geofences", sa.Column("source_severity", sa.String(length=40), nullable=True))
    op.add_column("geofences", sa.Column("source_urgency", sa.String(length=40), nullable=True))
    op.add_column("geofences", sa.Column("source_certainty", sa.String(length=40), nullable=True))
    op.add_column("geofences", sa.Column("source_status", sa.String(length=40), nullable=True))
    op.add_column("geofences", sa.Column("restriction_type", sa.String(length=80), nullable=True))
    op.add_column("geofences", sa.Column("applicability", sa.String(length=250), nullable=True))
    op.add_column("geofences", sa.Column("instructions", sa.Text(), nullable=True))
    op.add_column("geofences", sa.Column("source_references", sa.Text(), nullable=True))
    op.add_column("geofences", sa.Column("data_timestamp", sa.DateTime(timezone=True), nullable=True))
    op.add_column("geofences", sa.Column("effective_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("geofences", sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("geofences", sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "geofences",
        sa.Column("is_derived", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "geofences",
        sa.Column("is_historical", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )

    op.create_index("ix_geofences_expires_at", "geofences", ["expires_at"])
    op.create_index("ix_geofences_source_dataset", "geofences", ["source_dataset"])
    op.create_index(
        "uq_geofences_source_record",
        "geofences",
        ["source_dataset", "source_record_id"],
        unique=True,
        postgresql_where=sa.text("source_dataset IS NOT NULL AND source_record_id IS NOT NULL"),
    )

    op.create_table(
        "hazard_sync_runs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("source_dataset", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("fetched_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("inserted_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("updated_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("expired_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("rejected_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("synced_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("hazard_sync_runs")
    op.drop_index("uq_geofences_source_record", table_name="geofences")
    op.drop_index("ix_geofences_source_dataset", table_name="geofences")
    op.drop_index("ix_geofences_expires_at", table_name="geofences")

    for col in (
        "is_historical",
        "is_derived",
        "last_synced_at",
        "expires_at",
        "effective_at",
        "data_timestamp",
        "source_references",
        "instructions",
        "applicability",
        "restriction_type",
        "source_status",
        "source_certainty",
        "source_urgency",
        "source_severity",
        "hazard_type",
        "source_record_id",
        "source_dataset",
        "source_url",
        "source_name",
    ):
        op.drop_column("geofences", col)

    op.drop_constraint("valid_geofence_category", "geofences", type_="check")
    op.create_check_constraint(
        "valid_geofence_category",
        "geofences",
        "zone_category IN ('demonstration', 'caution', 'restricted', 'advisory')",
    )
