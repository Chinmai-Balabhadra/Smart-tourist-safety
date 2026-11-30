# Module 5 — Step 5.9: Tourist Incident History & Detail Pages

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Protected Routes (`frontend/src/App.jsx`)

- `/tourist/incidents` (`TouristIncidentsPage.jsx`):
  - Paginated table of authenticated tourist's own incidents (`incident_ref`, category, title, priority badge, status badge, created date, location source label, View Details link).
  - Status & category filters, loading/empty/error/retry states, detailed non-SOS reporting form, and SOS trigger.
- `/tourist/incidents/:incidentId` (`TouristIncidentDetailPage.jsx`):
  - Displays full incident details, official disclaimer, location provenance or `"Location Not Provided"`, optional `<LeafletMap>` coordinate snapshot when coordinates exist, latest administrator response note, updated timestamp, and full chronological status history timeline.
