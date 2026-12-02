from datetime import datetime, timezone
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import (
    get_current_active_user,
    get_db,
    require_csrf,
)
from app.core.rate_limiter import InMemoryLoginRateLimiter
from app.models.knowledge_document import KnowledgeDocument
from app.models.user import User
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantStatusResponse,
    KnowledgeBaseListResponse,
    KnowledgeDocumentItem,
    SourceCitationItem,
)
from app.services.gemini_service import gemini_rag_service
from app.services.vector_store_service import vector_store_service


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/assistant", tags=["AI Safety Assistant"])

_settings = get_settings()
assistant_rate_limiter = InMemoryLoginRateLimiter(
    max_attempts=_settings.assistant_rate_limit_max_requests,
    window_seconds=_settings.assistant_rate_limit_window_seconds,
)


def _to_doc_item(row: KnowledgeDocument) -> KnowledgeDocumentItem:
    return KnowledgeDocumentItem(
        doc_id=row.doc_id,
        title=row.title,
        publisher=row.publisher,
        source_url=row.source_url,
        topic=row.topic,
        language=row.language,
        publication_date=row.publication_date,
        retrieval_date=row.retrieval_date,
        processing_status=row.processing_status,
        chunk_count=row.chunk_count,
    )


@router.get(
    "/status",
    response_model=AssistantStatusResponse,
    summary="Check Gemini and FAISS knowledge base readiness",
)
def get_assistant_status(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_active_user),
) -> AssistantStatusResponse:
    settings = get_settings()
    vs = vector_store_service.status()
    indexed_docs = int(vs["index_meta"].get("document_count", 0)) if vs["ready"] else 0
    total_chunks = int(vs["vector_count"]) if vs["ready"] else 0
    return AssistantStatusResponse(
        gemini_configured=settings.is_gemini_configured,
        gemini_model=settings.gemini_model,
        embedding_model=settings.rag_embedding_model,
        faiss_ready=bool(vs["ready"]),
        indexed_documents=indexed_docs,
        total_chunks=total_chunks,
        vector_dimension=int(vs["dimension"]),
        last_indexed_at=vs["index_meta"].get("built_at"),
        detail=vs.get("error"),
    )


@router.get(
    "/knowledge-base",
    response_model=KnowledgeBaseListResponse,
    summary="List authoritative safety documents indexed for RAG",
)
def list_knowledge_base_documents(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_active_user),
) -> KnowledgeBaseListResponse:
    docs = db.scalars(select(KnowledgeDocument).order_by(KnowledgeDocument.doc_id)).all()
    items = [_to_doc_item(d) for d in docs]
    return KnowledgeBaseListResponse(
        documents=items,
        total_documents=len(items),
        total_chunks=sum(i.chunk_count for i in items),
    )


@router.post(
    "/chat",
    response_model=AssistantChatResponse,
    summary="Ask the Gemini + FAISS RAG tourist safety assistant",
)
def chat_with_assistant(
    payload: AssistantChatRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
) -> AssistantChatResponse:
    rate_key = f"assistant:{current_user.id}"
    allowed, retry_after = assistant_rate_limiter.check_rate_limit(rate_key)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Assistant request rate limit reached. Please retry in {retry_after} seconds.",
        )
    assistant_rate_limiter.record_failure(rate_key)

    history_dicts = [{"role": t.role, "content": t.content} for t in payload.history]
    result = gemini_rag_service.answer_question(
        question=payload.question,
        conversation_history=history_dicts,
    )

    citations = [
        SourceCitationItem(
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
        for s in result.sources
    ]

    return AssistantChatResponse(
        answer=result.answer,
        status=result.status,
        insufficient_context=result.insufficient_context,
        is_emergency=result.is_emergency,
        citations=citations,
        cited_source_ids=result.cited_source_ids,
        academic_disclaimer=result.disclaimer,
        model_id=result.model_id,
        responded_at=datetime.now(timezone.utc),
        detail=result.detail,
    )
