# Module 5 — Step 5.11: In-Application Notifications and Dashboard Integration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. REST Notifications & Cleanup (Module 9 WebSockets Deferred)

- **Tourists (`TouristDashboardPage.jsx`, `TouristIncidentsPage.jsx`):** Displays database-backed recent incident status updates and latest administrator response notes; polls every 20s only while mounted/logged in (`clearInterval` cleanup on unmount/logout) and deduplicates notifications using `(id, status, updated_at, note)` signatures.
- **Administrators (`AdminDashboardPage.jsx`, `AdminIncidentsPage.jsx`):** Highlights `open_unacknowledged` (`Reported`) count using real PostgreSQL counts (`GET /api/v1/admin/incidents/summary`), with clean polling teardown.
- Updated `Navbar.jsx`, `TouristDashboardPage.jsx`, `TouristMapPage.jsx`, and `AdminDashboardPage.jsx` while keeping Modules 6–8 marked upcoming and ensuring geofence events never auto-trigger SOS.
