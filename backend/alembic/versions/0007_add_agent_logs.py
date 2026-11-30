"""add agent_logs table for Module 8 sanitized multi-agent execution metadata

Revision ID: 0007_add_agent_logs
Revises: 0006_add_knowledge_documents
Create Date: 2026-12-01 00:34:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0007_add_agent_logs"
down_revision = "0006_add_knowledge_documents"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "agent_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("execution_id", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("selected_agents_json", sa.Text(), nullable=False),
        sa.Column("executed_tools_json", sa.Text(), nullable=False),
        sa.Column("tool_summaries_json", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("tool_call_count", sa.Integer(), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("model_id", sa.String(length=80), nullable=False),
        sa.Column("location_mode", sa.String(length=32), nullable=False),
        sa.Column("error_category", sa.String(length=80), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_agent_logs_created_at"), "agent_logs", ["created_at"], unique=False)
    op.create_index(op.f("ix_agent_logs_execution_id"), "agent_logs", ["execution_id"], unique=True)
    op.create_index(op.f("ix_agent_logs_status"), "agent_logs", ["status"], unique=False)
    op.create_index(op.f("ix_agent_logs_user_id"), "agent_logs", ["user_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_agent_logs_user_id"), table_name="agent_logs")
    op.drop_index(op.f("ix_agent_logs_status"), table_name="agent_logs")
    op.drop_index(op.f("ix_agent_logs_execution_id"), table_name="agent_logs")
    op.drop_index(op.f("ix_agent_logs_created_at"), table_name="agent_logs")
    op.drop_table("agent_logs")
