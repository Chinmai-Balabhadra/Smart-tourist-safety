# Step 7.8 — Sentence Transformers Embeddings

Implemented in [embedding_service.py](file:///C:/Users/ASUS/OneDrive\Desktop\Project-473\backend\app\services\embedding_service.py):
- **Model:** `sentence-transformers/all-MiniLM-L6-v2` (CPU-only, no fine-tuning, lazy-loaded with `Lock`).
- **Verified constraints:** Embedding dimension = `384`, `max_seq_length = 256`.
- **Features:** Batched `embed_documents` (`normalize_embeddings=True`, `float32`), `embed_query` with bounded LRU cache (256 entries), and clear error handling if model files are unavailable.
- **Measured indexing time:** `2,912` chunks embedded on CPU (`shape=(2912, 384)`) in `98.56s`.
