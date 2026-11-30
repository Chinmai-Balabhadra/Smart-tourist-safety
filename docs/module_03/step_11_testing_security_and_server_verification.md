# Module 3 — Step 3.11: Testing, Security Hygiene, and Live Server Verification

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED (Automated Backend + Build + HTTP/CORS Verified; Interactive Browser UI Pending Manual Check)  

---

## 1. Backend Pytest Suite (`backend/tests/`)

Executed `.venv\Scripts\python.exe -m pytest -v` against live PostgreSQL 17.12 + PostGIS 3.6.2:

- **`24 passed, 1 warning in 3.51s`** (`0 failed`, `0 skipped`):
  - `test_config.py` (6/6): DB URL encoding + rejection of empty, short, or placeholder `JWT_SECRET_KEY` values.
  - `test_auth_security.py` (6/6): Argon2id hashing/policy, JWT create/decode/expiry/tamper/alg-mismatch, rate limiter blocking & LRU eviction, privilege-injection schema rejection, CSRF & untrusted-origin rejection (including mismatched `http://localhost:5173` rejection when standardized to `http://127.0.0.1:5173`), fail-closed `401` checks.
  - `test_auth_integration.py` (3/3): Live PostgreSQL tourist registration, Argon2id storage, duplicate `409`, `HttpOnly`/`Path=/`/`SameSite=lax` cookie attributes + `authentication_sessions` creation, `/auth/me` restore, `/users/me` `GET`/`PATCH`, tourist `403` on `/admin/users`, logout DB revocation + JWT replay rejection, 5-attempt `429` rate limit + `Retry-After`, inactive user `403`, admin RBAC user pagination. All test-created DB rows deleted automatically after each test.
  - `test_database_integration.py` (4/4): Non-superuser DB role, PostgreSQL + PostGIS 3.6.2 health, PostGIS spatial checks, `users` + `authentication_sessions` + `alembic_version` consistency.
  - `test_health.py` (5/5): `/api/v1/health`, `/docs`, `/openapi.json`, mocked DB `503`/`200`, and exact frontend contract keys (`app_name`, `version`, `environment`, `timestamp`, `database`, `postgis_available`, `postgis_version`, `detail`).
- Retained non-blocking warning: `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install `httpx2` instead.`

## 2. Frontend Regression Tests, Build & Secret Hygiene

- Frontend Node ESM regression tests (`npm.cmd test`): **`6 passed, 0 failed`** (`245.88 ms`):
  - `frontend/tests/healthStatus.test.mjs` (`3/3`): Verifies `mapBackendHealthResponse` and `mapDatabaseHealthResponse` across valid `/api/v1/health` + `/api/v1/health/db` payloads, optional `postgis_full_version`, malformed/missing fields, HTTP `503`/network outages, PostGIS-disabled warning state, and recovery.
  - `frontend/tests/authSession.test.mjs` (`3/3`): Verifies standardized `127.0.0.1` `API_BASE_URL`, `credentials: "include"`, global `401` unauthorized handler clearing stale auth state on protected endpoints without triggering on invalid login `401`, and `X-CSRF-Token` attachment on `PATCH /users/me`.
- `npm.cmd run build` succeeded cleanly: `59 modules transformed`, `dist/index.html` (`0.49 kB`), `dist/assets/index-Ck13ZLsT.css` (`24.64 kB`), `dist/assets/index-3GFGhVml.js` (`304.89 kB`), built in `1.39s`.
- Secret scan (`Select-String`) confirmed zero occurrences of `JWT_SECRET_KEY`, `DB_PASSWORD`, `smart_tourist_app`, or `postgresql://` in `frontend/dist/assets/*.js`, and zero `localStorage` or `sessionStorage` usage in `frontend/src/`.

## 3. Live Uvicorn + Vite HTTP/CORS Probe & Browser Subagent Status

- Initial live probe verified Uvicorn (`127.0.0.1:8000`) and Vite SPA routing, followed by an authenticated E2E HTTP/cookie probe (`http://127.0.0.1:18002` with `Origin: http://127.0.0.1:5173`):
  - Mismatched `Origin: http://localhost:5173` on `/auth/login` -> `403`
  - `/auth/register` -> `201`, `/auth/login` -> `200` (`sts_access_token` `HttpOnly; Path=/; SameSite=lax`, `sts_csrf_token` `Path=/; SameSite=lax`), `/auth/me` -> `200`, `GET /users/me` -> `200`, `PATCH /users/me` -> `200`, tourist `GET /admin/users` -> `403`, `/auth/logout` -> `200`, post-logout `/auth/me` -> `401`, admin `/auth/login` -> `200`, `GET /admin/users` -> `200`. Temporary probe accounts were cleaned up afterward while preserving existing database users.
- Automated `browser` subagent (`chrome_devtools` MCP): Failed to attach due to existing host environment constraint (`ENOENT` on `C:\Users\ASUS\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`). Temporary dev servers were terminated cleanly; interactive browser UI verification remains **PENDING MANUAL VERIFICATION**.

## 4. `/system-status` & Auth Hostname/`401` Fix Verification (2026-11-30)

- **`/system-status` Regression Fix:** Added validated health response mappers in `frontend/src/utils/healthStatus.js` and updated `SystemStatusPage.jsx` so status cards properly unwrap `{ ok, status, data, error }` and never render `undefined`.
- **Auth Cookie & Stale State Fix:**
  - **Root Cause:** Frontend was accessed on `http://localhost:5173` while Backend ran on `http://127.0.0.1:8000/api/v1`. Browsers treat `localhost` and `127.0.0.1` as distinct hosts/sites for cookies and `SameSite=Lax`, blocking `sts_access_token` (`HttpOnly`, `SameSite=lax`) and `sts_csrf_token` cookie sharing across `fetch()` calls. Additionally, `LoginPage.jsx` set in-memory React user state directly from the `POST /auth/login` body without confirming `GET /auth/me`, and `AuthContext` retained stale `user` state after subsequent `401` responses from `/users/me`.
  - **Resolution:** Standardized Vite (`host: "127.0.0.1"`, `port: 5173`, `strictPort: true`), `CORS_ORIGINS` (`http://127.0.0.1:5173`), `README.md`, and docs to `127.0.0.1`; updated `LoginPage.jsx` to verify session cookie persistence via `refreshUser({ silent: true })` (`/auth/me`); registered a global `401` unauthorized handler in `api.js` + `AuthContext.jsx` to clear stale authenticated state cleanly on `401`.
