# Module 4 — Step 4.6: Dynamic Destination Detection via Nominatim

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Backend Reverse Geocoding Service (`backend/app/services/nominatim_service.py`)

- Endpoint: `POST /api/v1/location/reverse-geocode` (authenticated + CSRF-protected + requires `consent_granted: true`).
- Sends only WGS84 `latitude` and `longitude`, `format=jsonv2`, `addressdetails=1`, `zoom=16`, and application `User-Agent` header (`NOMINATIM_USER_AGENT`) to configurable `NOMINATIM_BASE_URL` (`https://nominatim.openstreetmap.org`). Zero emails, IDs, cookies, or tokens are transmitted.
- **Compliance & Resilience:**
  - Enforces minimum request interval (`NOMINATIM_MIN_INTERVAL_SECONDS = 1.1`) between outbound HTTP requests.
  - Caches responses in a bounded LRU cache (`max_cache_entries=500`, `cache_ttl_seconds=1800`) keyed by `(round(lat, 3), round(lon, 3))`.
  - Extracts optional fields (`locality`, `city`, `state`, `country`, and human-readable `label`) safely when partial address metadata is returned.
  - Includes attribution: `Data © OpenStreetMap contributors, ODbL 1.0 (Nominatim)`.
  - Falls back cleanly (`available=False`) on timeout, HTTP error, disabled setting, or throttling without breaking local geofence functionality or coordinate display.
- Frontend exposes this as an explicit user-triggered, consent-gated lookup rather than auto-calling Nominatim on every GPS update.
