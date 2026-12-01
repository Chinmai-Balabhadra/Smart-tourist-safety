# Step 11.8 — RAG and Multi-Agent AI Integration

- **Existing Architecture Preserved:** Gemini API, Sentence Transformers, FAISS vector index, LangGraph supervisor, and read-only tool allowlists remain intact.
- **Dynamic Hazard Lookup (`agent_tools.py`):**
  - `_exec_check_geofence` filters `is_demo` to match `loc["is_demo"]` (fixing the previous hardcoded `is_demo: True`) and exposes `hazard_type`, `source_name`, `source_url`, `source_severity`, `source_urgency`, `instructions`, `effective_at`, `expires_at`, `restriction_type`, `applicability`, `is_derived`, and `is_historical` directly from PostGIS.
  - Time-sensitive active alerts are queried live from PostGIS rather than static FAISS embeddings, so the vector index does not need rebuilding on every CAP update.
- **RAG Knowledge Base:** Continues to ground disaster preparedness, first aid, and MHA ERSS 112 guidance with verified citations.
