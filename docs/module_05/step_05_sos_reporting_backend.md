# Module 5 — Step 5.5: SOS and Incident Reporting Backend

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Endpoints (`backend/app/routers/incidents.py`, prefix `/api/v1/incidents`)

- `POST /sos`: Creates or idempotently replays an explicitly confirmed SOS incident (`Critical` priority, `Reported` status, unique `STS-YYYYMMDD-XXXXXXXX` reference, and initial `IncidentHistory` row in a single DB transaction).
- `POST ""`: Creates or idempotently replays a detailed standard incident report.
- `GET ""`: Paginated personal incidents list strictly scoped to `Incident.user_id == current_user.id`.
- `GET /{incident_id}` & `GET /{incident_id}/history`: Returns incident details and chronological timeline; enforces ownership (`403` for other tourists, `404` if missing).

## 2. Idempotency, Independence, and Resilience

- Scoped uniqueness (`uq_incidents_user_idempotency_key`) plus SHA-256 `request_fingerprint` checks ensure retries return the original incident (`HTTP 200`, `idempotent_replay=True`) while conflicting payload reuse with the same key returns `HTTP 409`.
- Zero external API dependency: SOS creation succeeds even when GPS, Nominatim, map tiles, or internet access are unavailable.
