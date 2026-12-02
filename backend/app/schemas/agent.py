from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


LocationMode = Literal["live_gps", "simulation", "manual_coordinates", "none"]


class AgentLocationContextInput(BaseModel):
    """Optional authorized location context passed from the authenticated frontend session."""

    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    location_source: LocationMode = "none"
    location_consent_given: bool = False
    destination_label: Optional[str] = Field(default=None, max_length=160)
    is_demo: bool = False


class AgentHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=1000)


class AgentChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1200)
    history: List[AgentHistoryTurn] = Field(default_factory=list, max_length=6)
    location_context: Optional[AgentLocationContextInput] = None


class ToolExecutionSummary(BaseModel):
    tool_name: str
    agent_name: str
    status: Literal["ok", "unavailable", "error", "skipped"]
    summary: str
    cached: bool = False
    duration_ms: int = 0


class AgentCitationItem(BaseModel):
    source_id: str
    chunk_id: str
    doc_id: str
    title: str
    publisher: str
    source_url: str
    topic: str
    page_number: Optional[int] = None
    page_end: Optional[int] = None
    section_title: Optional[str] = None
    similarity_score: float
    excerpt: str


class AgentChatResponse(BaseModel):
    execution_id: str
    answer: str
    status: str
    selected_agents: List[str] = Field(default_factory=list)
    tool_summaries: List[ToolExecutionSummary] = Field(default_factory=list)
    citations: List[AgentCitationItem] = Field(default_factory=list)
    cited_source_ids: List[str] = Field(default_factory=list)
    location_mode: str = "none"
    destination_label: Optional[str] = None
    is_demo: bool = False
    is_emergency: bool = False
    partial_result: bool = False
    provider_availability: Dict[str, Any] = Field(default_factory=dict)
    duration_ms: int = 0
    tool_calls: int = 0
    llm_calls: int = 0
    model_id: str
    academic_disclaimer: str
    responded_at: datetime
    detail: Optional[str] = None


class AgentToolInfo(BaseModel):
    name: str
    description: str
    allowed_agents: List[str]
    read_only: bool = True


class AgentToolsListResponse(BaseModel):
    tools: List[AgentToolInfo]
    total_tools: int


class AgentStatusResponse(BaseModel):
    gemini_configured: bool
    gemini_model: str
    faiss_ready: bool
    langgraph_ready: bool = True
    agents: List[str]
    limits: Dict[str, Any]


class AgentExecutionLogItem(BaseModel):
    execution_id: str
    user_id: int
    selected_agents: List[str]
    executed_tools: List[str]
    tool_summaries: List[str]
    status: str
    tool_call_count: int
    duration_ms: int
    model_id: str
    location_mode: str
    error_category: Optional[str] = None
    created_at: datetime


class AgentExecutionLogsResponse(BaseModel):
    items: List[AgentExecutionLogItem]
    total: int
    page: int
    page_size: int


class AdminAgentSummaryResponse(BaseModel):
    total_executions: int
    successful_executions: int
    partial_executions: int
    failed_executions: int
    avg_duration_ms: float
    agent_selection_counts: Dict[str, int]
    tool_execution_counts: Dict[str, int]
