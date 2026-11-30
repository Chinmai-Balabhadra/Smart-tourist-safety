# Module 4 — Step 4.8: Geofence Transition Detection, Hysteresis, and Alerts

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Transition Semantics & Concurrency Safety

- Each position update locks the owning `LocationSession` row with `SELECT ... FOR UPDATE` (`with_for_update()`) inside a single PostgreSQL transaction so concurrent requests cannot double-emit events.
- Stale or out-of-order updates (`client_timestamp < session.latest_position_at`) return `ignored_stale=True` without changing membership state.
- Per-session `LocationSessionMembership` rows track each active geofence independently (supporting overlapping zones):
  - Outside -> Inside: emits one `entry` event (first valid reading inside a zone triggers initial entry).
  - Inside -> Inside: zero duplicate entry events.
  - Inside -> Outside: emits one `exit` event.
  - Outside -> Outside: zero events.

## 2. Live GPS Accuracy Guard & Exit Hysteresis

- **Documented Thresholds (`geofence_service.py`):**
  - `POOR_GPS_ACCURACY_THRESHOLD_M = 150.0`: In `live` mode, readings with `accuracy_m > 150.0` set `uncertain_boundary=True` and defer boundary transitions to avoid noisy alerts.
  - `LIVE_EXIT_CONFIRMATION_COUNT = 2`: In `live` mode, `exit` requires 2 consecutive accurate outside readings (`consecutive_outside_count >= 2`).
  - `simulation` mode transitions deterministically on a single fix (`1` step).
- **Limitations:** Thresholds reduce rapid boundary jitter alerts in foreground demonstration usage but cannot eliminate all urban multipath GPS drift or OS provider latency.

## 3. Frontend Alert Presentation (`GeofenceAlertsBanner.jsx`, `TouristMapPage.jsx`)

- Displays active geofence warning banners, dismissible `Live GPS` / `Simulation` entry/exit notifications, active membership summaries, and paginated transition history (`GET /api/v1/geofences/events`).
- Uses standard Module 4 REST responses (WebSocket push remains deferred to Module 9) and explicitly states alerts never automatically file SOS reports or contact emergency dispatch.
