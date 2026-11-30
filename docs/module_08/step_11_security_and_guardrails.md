# Step 8.11 — Security, Privacy & Emergency Guardrails

- **Read-Only Enforcement:** All 8 tools are strictly read-only; write actions (`resolve SOS`, `delete incident`, `create geofence`) are rejected deterministically.
- **Ownership & Auth:** `get_incident_status` filters strictly by authenticated `user_id` injected server-side; cross-user incident requests are blocked.
- **Privacy:** Precise GPS coordinates stay inside trusted backend services; email addresses are scrubbed (`_scrub_pii_for_llm`); raw conversations are not persisted in PostgreSQL or `localStorage`/`sessionStorage`.
  - *Limitation:* Regex-based PII detection covers email patterns and secret prefixes, not arbitrary free-text names or addresses entered by the user.
- **Emergency Policy:** Direct `112` inquiries return the deterministic `112` response without Gemini/LangGraph; immediate danger triggers the corrected `112` banner clarifying that academic SOS does not contact real responders; SOS remains independent of Gemini/LangGraph/FAISS.
