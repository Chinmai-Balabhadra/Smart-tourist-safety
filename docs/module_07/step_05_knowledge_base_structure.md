# Step 7.5 — Knowledge Base Directory Structure

Created `knowledge_base/` with:
- `raw_documents/`: Source PDFs (excluded from Git via `.gitignore` `knowledge_base/raw_documents/*.pdf`)
- `processed_documents/`: Normalized UTF-8 text extractions (excluded from Git)
- `chunks/`: Deterministic `chunks.json` (excluded from Git)
- `vector_store/`: Local FAISS `IndexFlatIP` binary + JSON metadata (excluded from Git)
- `metadata.json`: Authoritative document manifest (SHA-256 checksums, URLs, publishers, topics, page counts, retrieval dates, processing status)
- `evaluation_dataset.json`: 24-question RAG & guardrail evaluation dataset
- `README.md`: Reproducible rebuild instructions (`python scripts/build_knowledge_base.py`)
