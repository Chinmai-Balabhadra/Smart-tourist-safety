from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class ChatHistoryTurn(BaseModel):
    """Single bounded conversation turn sent from client session state."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=1000)


class AssistantChatRequest(BaseModel):
    """Tourist safety AI assistant question payload."""

    question: str = Field(..., min_length=1, max_length=1200)
    history: List[ChatHistoryTurn] = Field(default_factory=list, max_length=6)


class SourceCitationItem(BaseModel):
    """Validated source citation pointing to an indexed authoritative document chunk."""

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


class AssistantChatResponse(BaseModel):
    """Grounded RAG response with validated citations, status, and academic disclaimer."""

    answer: str
    status: str
    insufficient_context: bool
    is_emergency: bool = False
    citations: List[SourceCitationItem] = Field(default_factory=list)
    cited_source_ids: List[str] = Field(default_factory=list)
    academic_disclaimer: str
    model_id: str
    responded_at: datetime
    detail: Optional[str] = None


class AssistantStatusResponse(BaseModel):
    """Sanitized AI assistant and RAG readiness status."""

    gemini_configured: bool
    gemini_model: str
    embedding_model: str
    faiss_ready: bool
    indexed_documents: int
    total_chunks: int
    vector_dimension: int
    last_indexed_at: Optional[str] = None
    detail: Optional[str] = None


class KnowledgeDocumentItem(BaseModel):
    """Authoritative safety document metadata record."""

    doc_id: str
    title: str
    publisher: str
    source_url: str
    topic: str
    language: str
    publication_date: Optional[str] = None
    retrieval_date: str
    processing_status: str
    chunk_count: int


class KnowledgeBaseListResponse(BaseModel):
    documents: List[KnowledgeDocumentItem]
    total_documents: int
    total_chunks: int


class AdminKnowledgeSummaryResponse(BaseModel):
    """Administrator overview of the Module 7 RAG knowledge base and Gemini readiness."""

    indexed_documents: int
    total_chunks: int
    embedding_model: str
    faiss_ready: bool
    vector_dimension: int
    gemini_configured: bool
    gemini_model: str
    last_indexed_at: Optional[str] = None
    documents: List[KnowledgeDocumentItem]
