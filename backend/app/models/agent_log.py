from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AgentExecutionLog(Base):
    """Sanitized execution metadata for Module 8 LangGraph multi-agent runs.

    Never stores raw prompts, raw responses, precise GPS coordinates, private model reasoning,
    or API keys.
    """

    __tablename__ = "agent_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    execution_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    selected_agents_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    executed_tools_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    tool_summaries_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    status: Mapped[str] = mapped_column(String(32), index=True, nullable=False, default="ok")
    tool_call_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    model_id: Mapped[str] = mapped_column(String(80), nullable=False)
    location_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="none")
    error_category: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True, nullable=False
    )
