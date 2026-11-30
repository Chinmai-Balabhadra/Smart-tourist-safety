# Module 5 — Step 5.7: Administrator Incident Response Backend

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Role-Protected Admin Endpoints (`backend/app/routers/admin_incidents.py`, prefix `/api/v1/admin/incidents`)

Protected strictly by `require_admin` and `require_csrf` (`403` for tourists):

- `GET /summary`: Real PostgreSQL counts (`total`, `reported`, `acknowledged`, `in_progress`, `resolved`, `critical_priority`, `open_unacknowledged`).
- `GET ""`: Paginated queue with filtering by `category`, `status`, `priority`, and case-insensitive `search` on `incident_ref` or `title`, plus reporter metadata.
- `GET /{incident_id}` & `GET /{incident_id}/history`: Full details and audit timeline.
- `PATCH /{incident_id}/status`: Row-locked (`SELECT ... FOR UPDATE`) strict progression `Reported -> Acknowledged -> In Progress -> Resolved`; rejects skipped/backwards transitions (`422`), duplicate unchanged status (`409`), sets `resolved_at` on `Resolved`, records `actor_user_id` and tourist-visible notes.
- `PATCH /{incident_id}/priority`: Allows administrators to adjust priority cleanly without creating duplicate status history entries.
