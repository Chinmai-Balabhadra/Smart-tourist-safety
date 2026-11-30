from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_db, require_admin
from app.models.user import User
from app.schemas.agent import AdminAgentSummaryResponse, AgentExecutionLogsResponse
from app.services.agent_logging_service import (
    compute_admin_agent_summary,
    list_agent_logs_paginated,
)


router = APIRouter(prefix="/admin/agents", tags=["Admin Multi-Agent Logs"])


@router.get(
    "/logs",
    response_model=AgentExecutionLogsResponse,
    summary="Paginated sanitized multi-agent execution logs (admin only)",
)
def get_admin_agent_logs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> AgentExecutionLogsResponse:
    return list_agent_logs_paginated(db, page=page, page_size=page_size)


@router.get(
    "/summary",
    response_model=AdminAgentSummaryResponse,
    summary="Aggregated database-backed multi-agent execution statistics (admin only)",
)
def get_admin_agent_summary(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> AdminAgentSummaryResponse:
    return compute_admin_agent_summary(db)
