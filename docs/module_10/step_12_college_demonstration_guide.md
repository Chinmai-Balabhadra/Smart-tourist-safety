# Step 10.12 — College Demonstration Guide (7–10 Minutes)

## 1. Local Startup Commands
1. **Backend (`C:\Users\ASUS\OneDrive\Desktop\Project-473\backend`):**
   `.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000`
2. **Frontend (`C:\Users\ASUS\OneDrive\Desktop\Project-473\frontend`):**
   `npm.cmd run dev` (opens `http://127.0.0.1:5173`)

## 2. 7–10 Minute Demonstration Sequence
1. **System Status & Architecture (`1 min`):** Open `/system-status` to show FastAPI + PostgreSQL 17 + PostGIS 3.6.2 health.
2. **Tourist Login & Dashboard (`1.5 min`):** Login as tourist -> `/tourist/dashboard` showing `Latest Saved Risk`, `8` active demo geofences, Quick Actions, and WebSocket bell.
3. **Simulation & Geofence Notifications (`2 min`):** Select `Sim: Phagwara` -> open `/tourist/map` -> enter `[DEMO] Phagwara Town Transit Demo Circle` -> show real-time toast & single-`[DEMO]` bell notification.
4. **Weather, Facilities & Deterministic Risk (`1.5 min`):** Open `/tourist/safety` -> run live weather, Overpass hospital/police lookup, and rule-based risk evaluation.
5. **RAG & Multi-Agent AI Assistant (`2 min`):** Open `/tourist/assistant` -> test Knowledge Mode (`"What is the emergency number in India?"` -> deterministic `112`; `"cold weather precautions"` -> cited NDMA passages) -> switch to Agentic Mode (`"Check my current weather and risk, explain cold weather precautions, and find nearby hospitals."` -> show expandable tool summaries).
6. **SOS -> Admin Real-Time Response (`2 min`):** Trigger Demo SOS -> switch to Admin browser session on `/admin/dashboard` -> show `incident_reported` notification & auto-updated incident metric -> acknowledge incident on `/admin/incidents` -> show tourist receives `incident_acknowledged` and Mark Read / Mark All Read updates unread badge accurately.
