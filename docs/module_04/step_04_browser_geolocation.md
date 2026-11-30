# Module 4 — Step 4.4: Browser Geolocation and Location Sessions

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Consent-Based Foreground Geolocation (`frontend/src/utils/geolocation.js`, `TouristMapPage.jsx`)

- Location detection never starts automatically on login; users review an explicit consent disclosure before requesting live coordinates.
- Uses `navigator.geolocation.getCurrentPosition()` for initial/manual reads (`Check Location Once` / `Refresh Location`) and `navigator.geolocation.watchPosition()` only while active monitoring is enabled (`Enable Location & Start Monitoring`).
- Client-side throttling (`shouldThrottlePositionSend`, `5000 ms` minimum interval) prevents flooding the backend on frequent GPS updates.
- Watcher cleanup (`clearLocationWatcher`) automatically clears `watchPosition` on `Stop Monitoring`, mode switching, component unmount, and user logout.

## 2. Error & Edge-Case Handling

- Handles permission denied (`code === 1`), unavailable position (`code === 2`), timeout (`code === 3`), unsupported browsers, non-secure origins (`!isSecureContext` outside `127.0.0.1`/`localhost`), degraded accuracy (`> 150 m`), and backend unavailability.
- Never substitutes fabricated coordinates when live GPS fails, and discloses that browser geolocation is foreground-only and device-dependent (not guaranteed accurate or tamper-proof).
- Backend enforces authentication, CSRF validation, and `LocationSession.user_id == current_user.id` ownership on every session endpoint (`403` on foreign sessions).
