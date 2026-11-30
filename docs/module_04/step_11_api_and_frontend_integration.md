# Module 4 — Step 4.11: REST API Contract and Frontend Integration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Module 4 REST API Contract (`/api/v1`)

| Method | Path | Role | Auth & CSRF | Purpose |
|---|---|---|---|---|
| `POST` | `/api/v1/location/sessions` | Tourist / Auth | Cookie JWT + CSRF | Start consented `live` or `simulation` session |
| `GET` | `/api/v1/location/sessions/current` | Tourist / Auth | Cookie JWT | Restore active session & current zone membership |
| `POST` | `/api/v1/location/sessions/{session_id}/position` | Owner only | Cookie JWT + CSRF | Evaluate PostGIS geofences & record discrete transitions |
| `POST` | `/api/v1/location/sessions/{session_id}/stop` | Owner only | Cookie JWT + CSRF | Stop monitoring & clear stored latest coordinates |
| `POST` | `/api/v1/location/reverse-geocode` | Consented Auth | Cookie JWT + CSRF | Throttled, cached Nominatim place lookup |
| `GET` | `/api/v1/geofences` | Auth | Cookie JWT | List active circular & polygon geofences |
| `GET` | `/api/v1/geofences/events` | Auth | Cookie JWT | Paginated personal entry/exit event history |
| `GET` | `/api/v1/admin/geofences` | Admin only | Cookie JWT | Filterable admin list of all geofences |
| `POST` | `/api/v1/admin/geofences` | Admin only | Cookie JWT + CSRF | Create PostGIS-validated circle/polygon zone |
| `GET` | `/api/v1/admin/geofences/{geofence_id}` | Admin only | Cookie JWT | Fetch specific geofence details |
| `PATCH` | `/api/v1/admin/geofences/{geofence_id}` | Admin only | Cookie JWT + CSRF | Edit metadata/radius or activate/deactivate zone |

## 2. Frontend Integration & Canonical Origin Discipline

- Canonical local URLs preserved: Frontend `http://127.0.0.1:5173`, Backend `http://127.0.0.1:8000/api/v1` (avoiding `localhost` vs `127.0.0.1` cookie mismatch).
- Routes added in `App.jsx`: `/tourist/map` (`TouristMapPage`) and `/admin/geofences` (`AdminGeofencesPage`).
- Replaced Module 4 placeholder cards in `TouristDashboardPage.jsx` and `AdminDashboardPage.jsx` while keeping Modules 5–8/9 clearly labeled as upcoming.
- **Mobile Geolocation Note:** Browser Geolocation on a physical phone requires a secure context (trusted HTTPS) and cannot reach a laptop via the phone's own `127.0.0.1` loopback address; physical mobile testing is deferred until a secure HTTPS origin is configured.
