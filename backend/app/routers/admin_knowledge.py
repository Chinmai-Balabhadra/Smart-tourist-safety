from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import get_db, require_admin
from app.models.knowledge_document import KnowledgeDocument
from app.models.user import User
from app.routers.assistant import _to_doc_item
from app.schemas.assistant import AdminKnowledgeSummaryResponse
from app.services.vector_store_service import vector_store_service


router = APIRouter(prefix="/admin/knowledge-base", tags=["Admin Knowledge Base"])


@router.get(
    "/summary",
    response_model=AdminKnowledgeSummaryResponse,
    summary="Admin overview of indexed documents, FAISS vector store, and Gemini readiness",
)
def get_admin_knowledge_summary(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> AdminKnowledgeSummaryResponse:
    settings = get_settings()
    vs = vector_store_service.status()
    docs = db.scalars(select(KnowledgeDocument).order_by(KnowledgeDocument.doc_id)).all()
    indexed_docs = int(vs["index_meta"].get("document_count", 0)) if vs["ready"] else 0
    total_chunks = int(vs["vector_count"]) if vs["ready"] else 0

    return AdminKnowledgeSummaryResponse(
        indexed_documents=indexed_docs,
        total_chunks=total_chunks,
        embedding_model=settings.rag_embedding_model,
        faiss_ready=bool(vs["ready"]),
        vector_dimension=int(vs["dimension"]),
        gemini_configured=settings.is_gemini_configured,
        gemini_model=settings.gemini_model,
        last_indexed_at=vs["index_meta"].get("built_at"),
        documents=[_to_doc_item(d) for d in docs],
    )
