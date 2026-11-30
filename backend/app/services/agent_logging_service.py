from collections import Counter
import json
import logging
from typing import Dict, List, Optional

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models.agent_log import AgentExecutionLog
from app.schemas.agent import (
    AdminAgentSummaryResponse,
    AgentExecutionLogItem,
    AgentExecutionLogsResponse,
)


logger = logging.getLogger(__name__)


def record_agent_execution(
    db: Session,
    *,
    execution_id: str,
    user_id: int,
    selected_agents: List[str],
    executed_tools: List[str],
    tool_summaries: List[str],
    status: str,
    tool_call_count: int,
    duration_ms: int,
    model_id: str,
    location_mode: str,
    error_category: Optional[str] = None,
) -> AgentExecutionLog:
    """Persist sanitized multi-agent execution metadata without raw prompts, answers, or GPS."""
    row = AgentExecutionLog(
        execution_id=execution_id,
        user_id=user_id,
        selected_agents_json=json.dumps(selected_agents),
        executed_tools_json=json.dumps(executed_tools),
        tool_summaries_json=json.dumps(tool_summaries),
        status=status,
        tool_call_count=int(tool_call_count),
        duration_ms=int(duration_ms),
        model_id=model_id[:80],
        location_mode=location_mode[:32],
        error_category=error_category[:80] if error_category else None,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _parse_json_list(raw: str) -> List[str]:
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except Exception:
        pass
    return []


def list_agent_logs_paginated(
    db: Session,
    *,
    page: int = 1,
    page_size: int = 10,
) -> AgentExecutionLogsResponse:
    total = int(db.scalar(select(func.count(AgentExecutionLog.id))) or 0)
    offset = (max(1, page) - 1) * page_size
    rows = db.scalars(
        select(AgentExecutionLog)
        .order_by(desc(AgentExecutionLog.created_at), desc(AgentExecutionLog.id))
        .offset(offset)
        .limit(page_size)
    ).all()

    items = [
        AgentExecutionLogItem(
            execution_id=r.execution_id,
            user_id=r.user_id,
            selected_agents=_parse_json_list(r.selected_agents_json),
            executed_tools=_parse_json_list(r.executed_tools_json),
            tool_summaries=_parse_json_list(r.tool_summaries_json),
            status=r.status,
            tool_call_count=r.tool_call_count,
            duration_ms=r.duration_ms,
            model_id=r.model_id,
            location_mode=r.location_mode,
            error_category=r.error_category,
            created_at=r.created_at,
        )
        for r in rows
    ]
    return AgentExecutionLogsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )


def compute_admin_agent_summary(db: Session) -> AdminAgentSummaryResponse:
    rows = db.scalars(select(AgentExecutionLog)).all()
    total = len(rows)
    successful = sum(1 for r in rows if r.status in ("ok", "deterministic_112"))
    partial = sum(1 for r in rows if r.status == "partial")
    failed = sum(1 for r in rows if r.status in ("failed", "rate_limited", "service_unavailable"))
    avg_dur = round(sum(r.duration_ms for r in rows) / total, 1) if total > 0 else 0.0

    agent_counts: Counter[str] = Counter()
    tool_counts: Counter[str] = Counter()
    for r in rows:
        for a in _parse_json_list(r.selected_agents_json):
            agent_counts[a] += 1
        for t in _parse_json_list(r.executed_tools_json):
            tool_counts[t] += 1

    return AdminAgentSummaryResponse(
        total_executions=total,
        successful_executions=successful,
        partial_executions=partial,
        failed_executions=failed,
        avg_duration_ms=avg_dur,
        agent_selection_counts=dict(agent_counts.most_common()),
        tool_execution_counts=dict(tool_counts.most_common()),
    )
