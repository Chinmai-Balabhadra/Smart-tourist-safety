# Module 4 — Step 4.2: Mapping Dependencies and Configuration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Frontend Mapping Dependencies (`frontend/package.json`)

Installed via `npm.cmd install leaflet react-leaflet`:

- `leaflet`: `^1.9.4`
- `react-leaflet`: `^5.0.0` (compatible with React `^19.0.0` and Vite `^6.0.0`)
- Zero npm security vulnerabilities (`found 0 vulnerabilities`; retained non-blocking `esbuild@0.25.12` `allow-scripts` notice).
- Leaflet stylesheet imported once in `frontend/src/main.jsx` (`import "leaflet/dist/leaflet.css";`), and default Leaflet PNG marker assets (`marker-icon.png`, `marker-icon-2x.png`, `marker-shadow.png`) imported as ESM modules in `frontend/src/components/LeafletMap.jsx` for reliable Vite bundling.

## 2. Backend Geospatial & HTTP Dependencies (`backend/requirements.txt`)

- Retained `geoalchemy2==0.21.0` with PostgreSQL `17.12` + PostGIS `3.6.2`.
- Declared `httpx==0.29.0` explicitly in `backend/requirements.txt` for outbound Nominatim requests.
- Added configurable Nominatim settings (`NOMINATIM_ENABLED`, `NOMINATIM_BASE_URL`, `NOMINATIM_USER_AGENT`, `NOMINATIM_TIMEOUT_SECONDS`, `NOMINATIM_MIN_INTERVAL_SECONDS`) to `backend/app/core/config.py` and `backend/.env.example`.

## 3. OpenStreetMap Attribution & Usage Policy

- OpenStreetMap tiles (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`) display `&copy; OpenStreetMap contributors` attribution and attach `tileerror` / `tileload` handlers to surface non-blocking tile failure warnings without breaking coordinate display or PostGIS evaluation.
- No commercial mapping SDKs, bulk tile downloads, or tile scraping are performed.
