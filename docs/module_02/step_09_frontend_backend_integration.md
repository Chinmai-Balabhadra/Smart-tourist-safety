# Module 2 — Step 2.9: Frontend and Backend Integration

**Objective:** Connect the React frontend (`VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1`) to FastAPI and PostgreSQL/PostGIS, verifying connected, unavailable, and loading states.

---

## Work Performed

1. Configured `frontend/.env` with `VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1`.
2. Implemented `frontend/src/services/api.js` and `frontend/src/pages/HomePage.jsx` to fetch `GET /api/v1/health` and `GET /api/v1/health/db` with loading states, 5s timeout handling, and distinct `Backend connected`, `Backend unavailable`, `Database connected` (+ PostGIS version), and `Database unavailable` UI states.
3. Verified live FastAPI (`127.0.0.1:8000`) + Vite (`127.0.0.1:5173`) integration via Python HTTP + CORS checks.
4. Attempted live Chrome DevTools browser verification via browser subagent.

---

## Actual Verification Results

| Check | Status | Observed Evidence |
| :--- | :--- | :--- |
| FastAPI `/api/v1/health` | `PASS` | `200 OK`, `{"status":"ok","version":"0.2.0",...}` |
| FastAPI `/api/v1/health/db` (live DB) | `PASS` | `200 OK`, `{"status":"ok","database":"connected","postgis_available":true,"postgis_version":"3.6.2"}` |
| FastAPI CORS for `http://127.0.0.1:5173` | `PASS` | `access-control-allow-origin: http://127.0.0.1:5173` |
| Backend DB-down error (`503`) | `PASS` | Verified in `tests/test_health.py` (`503`, `database: unavailable`) and earlier live probe before DB setup |
| Vite dev server root (`127.0.0.1:5173`) | `PASS` | `200 OK` (`650` bytes HTML shell) |
| Automated Chrome DevTools Console Check | `PENDING` | `chrome_devtools` MCP could not connect (`DevToolsActivePort` not found / remote debugging not enabled in local Chrome) |

---

## Manual Browser Verification Steps (Pending Local Check)

1. Start Backend (`uvicorn app.main:app --host 127.0.0.1 --port 8000`) and Frontend (`npm.cmd run dev` in `frontend/`).
2. Open `http://127.0.0.1:5173/` in Chrome/Edge; confirm **Frontend ready**, **Backend connected**, and **Database connected (`PostGIS 3.6.2 enabled`)** with zero Console errors.
3. Stop FastAPI (`Ctrl+C`), click **Refresh Connectivity Checks**, and confirm **Backend unavailable** and **Database unavailable** appear cleanly.
4. Restart FastAPI and click **Refresh Connectivity Checks** to confirm recovery.

---

## Completion Status

**Status:** `COMPLETED WITH WARNINGS` (Automated HTTP, CORS, build, and Pytest integration verified; interactive Chrome DevTools visual/console inspection marked `PENDING` for manual verification).
