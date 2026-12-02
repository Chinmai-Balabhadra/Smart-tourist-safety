"""CLI script to ingest safety documents, generate chunks/embeddings, build FAISS index, and sync DB metadata."""

import argparse
from pathlib import Path
import sys
import time

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.knowledge_document import KnowledgeDocument  # noqa: E402
from app.services.document_ingestion_service import document_ingestion_service  # noqa: E402
from app.services.embedding_service import embedding_service  # noqa: E402
from app.services.vector_store_service import vector_store_service  # noqa: E402


def sync_db_metadata(updated_docs: list[dict]) -> int:
    """Upsert KnowledgeDocument metadata rows into PostgreSQL without touching other tables."""
    db = SessionLocal()
    count = 0
    try:
        for doc in updated_docs:
            existing = db.scalar(
                select(KnowledgeDocument).where(KnowledgeDocument.doc_id == doc["doc_id"])
            )
            if existing is None:
                existing = KnowledgeDocument(
                    doc_id=doc["doc_id"],
                    title=doc["title"],
                    publisher=doc["publisher"],
                    source_url=doc["source_url"],
                    topic=doc["topic"],
                    language=doc.get("language", "en"),
                    content_checksum=doc.get("content_checksum", ""),
                    publication_date=doc.get("publication_date"),
                    retrieval_date=doc.get("retrieval_date", ""),
                    processing_status=doc.get("processing_status", "processed"),
                    chunk_count=int(doc.get("chunk_count", 0)),
                )
                db.add(existing)
            else:
                existing.title = doc["title"]
                existing.publisher = doc["publisher"]
                existing.source_url = doc["source_url"]
                existing.topic = doc["topic"]
                existing.language = doc.get("language", "en")
                existing.content_checksum = doc.get("content_checksum", "")
                existing.publication_date = doc.get("publication_date")
                existing.retrieval_date = doc.get("retrieval_date", "")
                existing.processing_status = doc.get("processing_status", "processed")
                existing.chunk_count = int(doc.get("chunk_count", 0))
            count += 1
        db.commit()
        return count
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Module 7 RAG knowledge base and FAISS index.")
    parser.add_argument(
        "--skip-db",
        action="store_true",
        help="Build FAISS index and JSON artifacts without writing to PostgreSQL.",
    )
    args = parser.parse_args()

    settings = get_settings()
    kb_root = PROJECT_ROOT / "knowledge_base"
    t_start = time.monotonic()

    print(f"Loading embedding model: {settings.rag_embedding_model} (CPU)...")
    dim = embedding_service.embedding_dimension
    max_seq = embedding_service.max_seq_length
    tokenizer = embedding_service.tokenizer
    print(f"Model ready: dim={dim}, max_seq_length={max_seq}")

    print("Ingesting and chunking documents...")
    updated_docs, chunks = document_ingestion_service.ingest_knowledge_base(
        kb_root=kb_root,
        tokenizer=tokenizer,
        max_sequence_length=max_seq,
        progress=lambda message: print(message, flush=True),
    )
    for d in updated_docs:
        print(f"  - {d['doc_id']}: status={d['processing_status']} chunks={d.get('chunk_count', 0)}")
    print(f"Total generated chunks: {len(chunks)}")

    if not chunks:
        raise RuntimeError("No chunks were generated from the knowledge base.")

    print("Generating normalized embeddings on CPU...")
    t_embed = time.monotonic()
    texts = [c.text for c in chunks]
    vectors = embedding_service.embed_documents(texts, batch_size=64)
    embed_sec = time.monotonic() - t_embed
    print(f"Embeddings generated: shape={vectors.shape} in {embed_sec:.2f}s")

    total_sec = time.monotonic() - t_start
    meta = vector_store_service.build_and_save(
        vectors=vectors,
        chunks_meta=[c.to_dict() for c in chunks],
        embedding_model=settings.rag_embedding_model,
        chunk_size=settings.rag_chunk_size,
        chunk_overlap=settings.rag_chunk_overlap,
        document_count=sum(1 for d in updated_docs if d.get("processing_status") == "processed"),
        build_seconds=total_sec,
    )
    print(f"FAISS index saved: {meta}")

    if not args.skip_db:
        synced = sync_db_metadata(updated_docs)
        print(f"Synced {synced} document metadata records to PostgreSQL knowledge_documents table.")


if __name__ == "__main__":
    main()
