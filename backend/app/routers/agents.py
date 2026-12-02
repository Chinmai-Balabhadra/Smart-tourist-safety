from datetime import datetime, timezone
import logging
import time

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import get_current_active_user, get_db, require_csrf
from app.core.rate_limiter import InMemoryLoginRateLimiter
from app.models.user import User
from app.schemas.agent import (
    AgentChatRequest,
    AgentChatResponse,
    AgentCitationItem,
    AgentStatusResponse,
    AgentToolInfo,
    AgentToolsListResponse,
)
from app.services.agent_tools import AGENT_TOOL_ALLOWLIST, LANGCHAIN_TOOLS, ToolRuntimeContext
from app.services.multi_agent_service import multi_agent_orchestrator
from app.services.vector_store_service import vector_store_service


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agents", tags=["Multi-Agent Safety System"])

_settings = get_settings()
agent_rate_limiter = InMemoryLoginRateLimiter(
    max_attempts=_settings.agent_rate_limit_max_requests,
    window_seconds=_settings.agent_rate_limit_window_seconds,
)


@router.get(
    "/status",
    response_model=AgentStatusResponse,
    summary="Check LangGraph multi-agent system, Gemini, and FAISS readiness",
)
def get_agents_status(
    _: User = Depends(get_current_active_user),
) -> AgentStatusResponse:
    settings = get_settings()
    vs = vector_store_service.status()
    return AgentStatusResponse(
        gemini_configured=settings.is_gemini_configured,
        gemini_model=settings.gemini_model,
        faiss_ready=bool(vs["ready"]),
        langgraph_ready=True,
        agents=["supervisor_agent", "safety_agent", "knowledge_agent", "incident_support_agent"],
        limits={
            "max_tool_calls": settings.agent_max_tool_calls,
            "max_iterations_per_agent": settings.agent_max_iterations_per_agent,
            "max_agents_per_request": settings.agent_max_agents_per_request,
            "max_llm_calls": settings.agent_max_llm_calls,
            "per_tool_timeout_seconds": settings.agent_per_tool_timeout_seconds,
            "overall_deadline_seconds": settings.agent_overall_deadline_seconds,
        },
    )


@router.get(
    "/tools",
    response_model=AgentToolsListResponse,
    summary="List the 8 read-only LangChain tools and their agent allowlists",
)
def list_agent_tools(
    _: User = Depends(get_current_active_user),
) -> AgentToolsListResponse:
    items = []
    for name, lc_tool in LANGCHAIN_TOOLS.items():
        allowed_agents = [ag for ag, tools in AGENT_TOOL_ALLOWLIST.items() if name in tools]
        items.append(
            AgentToolInfo(
                name=name,
                description=lc_tool.description,
                allowed_agents=allowed_agents,
                read_only=True,
            )
        )
    return AgentToolsListResponse(tools=items, total_tools=len(items))


@router.post(
    "/chat",
    response_model=AgentChatResponse,
    summary="Execute bounded LangGraph ReAct multi-agent workflow for tourist safety",
)
def chat_with_agents(
    payload: AgentChatRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> AgentChatResponse:
    rate_key = f"agent:{current_user.id}"
    allowed, retry_after = agent_rate_limiter.check_rate_limit(rate_key)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Agent request rate limit reached. Please retry in {retry_after} seconds.",
        )
    agent_rate_limiter.record_failure(rate_key)

    settings = get_settings()
    ctx = ToolRuntimeContext(
        user_id=current_user.id,
        db=db,
        client_location=payload.location_context,
        deadline_mono=time.monotonic() + settings.agent_overall_deadline_seconds,
        max_tool_calls=settings.agent_max_tool_calls,
        per_tool_timeout_s=settings.agent_per_tool_timeout_seconds,
    )

    history_dicts = [{"role": t.role, "content": t.content} for t in payload.history]
    res = multi_agent_orchestrator.run(
        question=payload.question,
        history=history_dicts,
        ctx=ctx,
    )

    citations = [
        AgentCitationItem(
            source_id=s.source_id,
            chunk_id=s.chunk_id,
            doc_id=s.doc_id,
            title=s.title,
            publisher=s.publisher,
            source_url=s.source_url,
            topic=s.topic,
            page_number=s.page_number,
            page_end=s.page_end,
            section_title=s.section_title,
            similarity_score=s.similarity_score,
            excerpt=s.excerpt,
        )
        for s in res["citations"]
    ]

    return AgentChatResponse(
        execution_id=res["execution_id"],
        answer=res["answer"],
        status=res["status"],
        selected_agents=res["selected_agents"],
        tool_summaries=res["tool_summaries"],
        citations=citations,
        cited_source_ids=res["cited_source_ids"],
        location_mode=res["location_mode"],
        destination_label=res["destination_label"],
        is_demo=res["is_demo"],
        is_emergency=res["is_emergency"],
        partial_result=res["partial_result"],
        provider_availability=res["provider_availability"],
        duration_ms=res["duration_ms"],
        tool_calls=res["tool_calls"],
        llm_calls=res["llm_calls"],
        model_id=res["model_id"],
        academic_disclaimer=res["academic_disclaimer"],
        responded_at=datetime.now(timezone.utc),
        detail=res.get("detail"),
    )
