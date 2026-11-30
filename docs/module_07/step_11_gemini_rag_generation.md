# Step 7.11 — Gemini RAG Generation

Implemented in [gemini_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/gemini_service.py):

- Workflow: `User Question -> Input Guardrails -> Query Embedding -> FAISS Retrieval -> Grounded Prompt -> Gemini Generation (google-genai) -> Citation Validation -> Response`.
- Uses `gemini-3.5-flash-lite` with `temperature=0.2`, `max_output_tokens=650`, and `http_options=HttpOptions(timeout=20000)`.
- Validates `[S#]` citations against retrieved source IDs, strips fabricated citations, and never substitutes synthetic AI answers when Gemini is unavailable (instead returning honest `service_unavailable` status with clearly labelled raw retrieved excerpts).
