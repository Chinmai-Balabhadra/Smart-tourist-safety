# Step 7.2 — Gemini API Configuration

- **SDK:** Official Google Gen AI Python SDK (`google-genai==3.6.1`). Deprecated `google-generativeai` is not used.
- **Live Model Discovery:** Listed `generateContent` models under the configured `GEMINI_API_KEY`. Note: `gemini-2.5-flash-lite` returned `404 NOT_FOUND` ("no longer available to new users"), whereas `gemini-3.5-flash-lite` succeeded live (`The single unified emergency helpline number in India is **112**.`).
- **Selected Model:** `gemini-3.5-flash-lite` (free-tier lightweight Flash-Lite model).
- **Environment Variables (`backend/app/core/config.py` & `backend/.env.example`):**
  - `GEMINI_API_KEY` (kept strictly server-side in `backend/.env`)
  - `GEMINI_MODEL="gemini-3.5-flash-lite"`
  - `GEMINI_TIMEOUT_SECONDS="20.0"`
  - `GEMINI_MAX_OUTPUT_TOKENS="650"`
  - `GEMINI_TEMPERATURE="0.2"`
  - `RAG_TOP_K="4"`, `RAG_CHUNK_SIZE="200"`, `RAG_CHUNK_OVERLAP="35"`
  - `RAG_EMBEDDING_MODEL="sentence-transformers/all-MiniLM-L6-v2"`
  - `RAG_SIMILARITY_THRESHOLD="0.42"`
- **Resilience:** Configured request timeouts, bounded retry (1 retry on transient 5xx/transport error), `429` quota/rate-limit handling, `401`/`403` invalid key handling, `404` model unavailable handling, sanitized logging, and graceful degradation when unconfigured.
