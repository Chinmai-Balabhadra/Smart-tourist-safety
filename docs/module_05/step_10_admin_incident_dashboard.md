# Module 5 — Step 5.10: Administrator Incident Dashboard

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Protected Route (`/admin/incidents` — `AdminIncidentsPage.jsx`)

- Displays 6 database-backed summary metric cards (`Total Incidents`, `Reported`, `Acknowledged`, `In Progress`, `Resolved`, `Critical Priority`) plus an unacknowledged incident alert banner.
- Supports search by public `incident_ref` or title, filtering by category/priority/status, pagination, manual refresh, and lightweight 20s polling cleanup on unmount/logout.
- Clicking `View Details` loads the full incident inspection panel with reporter details, optional `<LeafletMap>` snapshot, tourist-visible response note input, deterministic single-step progression button (`Reported -> Acknowledged -> In Progress -> Resolved`), priority override control, and full audit history timeline.
