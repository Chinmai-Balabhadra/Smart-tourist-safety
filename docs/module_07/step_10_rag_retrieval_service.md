# Step 7.10 — RAG Retrieval Service

Implemented in [rag_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/rag_service.py):

- Validates non-empty user questions and generates normalized query embeddings.
- Searches FAISS `IndexFlatIP` (`top_k * 3` candidates) and filters by `RAG_SIMILARITY_THRESHOLD` (calibrated to `0.42`).
- Deduplicates near-identical chunks and caps per-document dominance (`<= 2` chunks per document when other sources exist) within `max_context_chars=3800`.
- Maps selected chunks to `[S1]`, `[S2]`, ... with title, publisher, source URL, page number, and excerpt.
- Explicitly sets `insufficient_context=True` when no chunk meets the similarity threshold.
