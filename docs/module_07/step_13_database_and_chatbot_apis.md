# Step 7.13 — Database Models and Chatbot APIs

- **Model & Migration:** Added [knowledge_document.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/models/knowledge_document.py) (`knowledge_documents` table) and non-destructive Alembic migration `0006_add_knowledge_documents`. Raw chat conversations are kept in frontend session state (not persisted in PostgreSQL by default).
- **Authenticated Endpoints:**
  - `POST /api/v1/assistant/chat` (CSRF-protected, per-user rate limit `12 req / 60s`)
  - `GET /api/v1/assistant/status`
  - `GET /api/v1/assistant/knowledge-base`
  - `GET /api/v1/admin/knowledge-base/summary` (`require_admin` RBAC)
