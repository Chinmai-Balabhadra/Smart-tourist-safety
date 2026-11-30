# Module 5 — Step 5.8: Tourist SOS Interface

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Accessible SOS Modal (`frontend/src/components/SosModal.jsx`)

- Integrated prominent red `SOS Emergency (Demo)` trigger button into `TouristDashboardPage.jsx`, `TouristMapPage.jsx`, and `TouristIncidentsPage.jsx`.
- Confirmation dialog (`role="dialog"`, `aria-modal="true"`, Escape closeable when idle) displays:
  - Explicit academic disclaimer (`"This is an academic demonstration. Submitting an SOS creates an internal incident record and does not contact police, ambulance services or real emergency responders."`) and India emergency number **`112`**.
  - Category selector, optional short description, and location attachment choices (Active session Live GPS/Simulated snapshot, Manual description, Manual coordinates, or `Location Not Provided`).
  - Double-click prevention (`disabled={submitting}`) and retained client `idempotency_key` allowing safe `"Retry / Reconcile SOS"` after uncertain timeout/network failures without falsely claiming no record was created.
  - Confirmation summary showing `incident_ref`, `status`, timestamp, attached location, and **View Incident** link without claiming help was dispatched.
- Separate **Report Incident** form provided on `/tourist/incidents` for non-SOS detailed reporting.
