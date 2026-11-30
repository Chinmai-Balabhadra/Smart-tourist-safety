# Module 5 — Step 5.4: Incident Schemas and Validation

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Pydantic Schemas (`backend/app/schemas/incident.py`)

- **Categories:** `Medical Emergency`, `Accident or Injury`, `Lost or Stranded Tourist`, `Personal Safety Concern`, `Theft or Lost Property`, `Natural Disaster`, `Other Emergency`.
- **Priority Levels:** `Low`, `Moderate`, `High`, `Critical`. Deterministic defaults in `incident_service.py` (without AI/LLM inference): `sos` defaults to `Critical`; `standard` maps deterministically by category (`High`, `Moderate`, `Low`).
- **Statuses:** `Reported`, `Acknowledged`, `In Progress`, `Resolved`.
- **Validation Rules (`ConfigDict(extra="forbid")`):**
  - `SOSReportRequest` requires explicit `confirmed=True` and bounded `idempotency_key`.
  - `StandardIncidentCreateRequest` enforces `title` (`3..200`) and `description` (`5..2000`).
  - `_IncidentLocationFieldsMixin` validates finite WGS84 coordinates, paired lat/lon presence, non-empty `location_label` for `manual_text`, consent for `live_gps`, and empty coordinates for `none`.
