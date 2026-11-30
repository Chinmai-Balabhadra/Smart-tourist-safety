# Module 3 — Step 3.11: Testing, Security Hygiene, and Live Server Verification

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED (Automated Backend + Build + HTTP/CORS Verified; Interactive Browser UI Pending Manual Check)  

---

## 1. Backend Pytest Suite (`backend/tests/`)

Executed `.venv\Scripts\python.exe -m pytest -v` against live PostgreSQL 17.12 + PostGIS 3.6.2:

- **`23 passed, 1 warning in 2.53s`** (`0 failed`, `0 skipped`):
  - `test_config.py` (6/6): DB URL encoding + rejection of empty, short, or placeholder `JWT_SECRET_KEY` values.
  - `test_auth_security.py` (6/6): Argon2id hashing/policy, JWT create/decode/expiry/tamper/alg-mismatch, rate limiter blocking & LRU eviction, privilege-injection schema rejection, CSRF & untrusted-origin rejection, fail-closed `401` checks.
  - `test_auth_integration.py` (3/3): Live PostgreSQL tourist registration, Argon2id storage, duplicate `409`, `HttpOnly` cookie + `authentication_sessions` creation, `/auth/me` restore, `/users/me` `GET`/`PATCH`, tourist `403` on `/admin/users`, logout DB revocation + JWT replay rejection, 5-attempt `429` rate limit + `Retry-After`, inactive user `403`, admin RBAC user pagination. All test-created DB rows deleted automatically after each test.
  - `test_database_integration.py` (4/4): Non-superuser DB role, PostgreSQL + PostGIS 3.6.2 health, PostGIS spatial checks, `users` + `authentication_sessions` + `alembic_version` consistency.
  - `test_health.py` (4/4): `/api/v1/health`, `/docs`, `/openapi.json`, mocked DB `503`/`200`.
- Retained non-blocking warning: `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.`

## 2. Frontend Production Build & Secret Hygiene

- `npm.cmd run build` succeeded cleanly: `58 modules transformed`, `dist/index.html` (`0.49 kB`), `dist/assets/index-Ck13ZLsT.css` (`24.64 kB`), `dist/assets/index-BLvem0EL.js` (`302.93 kB`), built in `957ms`.
- Secret scan (`Select-String`) confirmed zero occurrences of `JWT_SECRET_KEY`, `DB_PASSWORD`, `smart_tourist_app`, or `postgresql://` in `frontend/dist/assets/*.js`, and zero `localStorage` or `sessionStorage` usage in `frontend/src/`.
- Database table check confirmed clean baseline (`users_count: 0`, `sessions_count: 0`).

## 3. Live Uvicorn + Vite HTTP/CORS Probe & Browser Subagent Status

- Live probe against Uvicorn (`127.0.0.1:8000`) and Vite (`localhost:5173`):
  - `/api/v1/health` -> `ok`
  - `/api/v1/health/db` -> `connected`, PostGIS `3.6.2`
  - CORS `OPTIONS /api/v1/auth/login` (`Origin: http://localhost:5173`) -> HTTP `200`, `Access-Control-Allow-Origin: http://localhost:5173`, `Access-Control-Allow-Credentials: true`
  - `GET /api/v1/auth/csrf` -> HTTP `200`, `sts_csrf_token=` cookie issued
  - `GET /api/v1/auth/me` (unauthenticated) -> HTTP `401`
  - Vite SPA routes (`/`, `/system-status`, `/login`) -> HTTP `200`
- Automated `browser` subagent (`chrome_devtools` MCP): Failed to attach due to existing host environment constraint (`ENOENT` on `C:\Users\ASUS\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`). Temporary dev servers were terminated cleanly; interactive browser UI verification remains **PENDING MANUAL VERIFICATION**.
