"""add knowledge_documents metadata table

Revision ID: 0006_add_knowledge_documents
Revises: 0005_add_risk_assessments
Create Date: 2026-11-30 23:48:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0006_add_knowledge_documents"
down_revision = "0005_add_risk_assessments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "knowledge_documents",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("doc_id", sa.String(length=128), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("publisher", sa.String(length=255), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=False),
        sa.Column("topic", sa.String(length=120), nullable=False),
        sa.Column("language", sa.String(length=16), nullable=False),
        sa.Column("content_checksum", sa.String(length=64), nullable=False),
        sa.Column("publication_date", sa.String(length=64), nullable=True),
        sa.Column("retrieval_date", sa.String(length=64), nullable=False),
        sa.Column("processing_status", sa.String(length=40), nullable=False),
        sa.Column("chunk_count", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_knowledge_documents_doc_id"), "knowledge_documents", ["doc_id"], unique=True)
    op.create_index(op.f("ix_knowledge_documents_topic"), "knowledge_documents", ["topic"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_knowledge_documents_topic"), table_name="knowledge_documents")
    op.drop_index(op.f("ix_knowledge_documents_doc_id"), table_name="knowledge_documents")
    op.drop_table("knowledge_documents")
