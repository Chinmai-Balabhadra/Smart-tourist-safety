# Step 8.1 — Module Scope & Baseline Verification

- **Starting Baseline:** Commit `4a934b3` (`docs(module-07): finalize manual verification and module closure`) on `main`, clean working tree.
- **Database & Alembic:** PostgreSQL `17.12`, PostGIS `3.6`, Alembic `0006_add_knowledge_documents` (upgraded cleanly to `0007_add_agent_logs`).
- **Preserved Records:** Existing `users`, `geofences`, `incidents`, `risk_assessments`, and `knowledge_documents` (`12` documents, `2,611` chunks) preserved.
- **Module 8 Scope:** ReAct tool-calling + LangGraph multi-agent orchestration (`Supervisor`, `Safety`, `Knowledge`, `Incident Support`), 8 strictly read-only LangChain tools, sanitized `agent_logs`, `/tourist/assistant` mode selector, and `/admin/dashboard` execution logs.
