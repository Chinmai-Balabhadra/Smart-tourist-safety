# Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing

**Course:** CSE473 — Large Language Models and Agentic AI  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept  
**Current Progress:** Module 3 — Authentication and User Management (Completed — Manual Edge Verification & Post-Fix Final Verification Recorded)

> **Academic Prototype Notice:** This application is a college-level academic proof of concept and is **not** a production emergency response system. It does **not** contact real police, ambulance, or government dispatch services. For real emergencies in India, dial **112**.

---

## Technology Stack

- **Frontend:** React, Vite, Tailwind CSS, React Router (`react-router-dom`) (Leaflet.js + OpenStreetMap in Module 4)
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic, SQLAlchemy 2.x, Alembic, Psycopg 3, GeoAlchemy2, `pwdlib` (Argon2id), `PyJWT`, `email-validator`
- **Database:** PostgreSQL 17.12 + PostGIS 3.6.2
- **Future AI / Agentic Stack (Modules 6–8):** OpenWeatherMap, Nominatim, Overpass API, Google Gemini (`google-genai`), LangChain, Sentence Transformers (`all-MiniLM-L6-v2`), FAISS, LangGraph & ReAct (read-only tools)
- **Testing & VCS:** Pytest, Git, GitHub

---

## Module 3 Authentication & Authorization Architecture

- **Password Hashing:** Argon2id via `pwdlib[argon2]` with minimum 12-character policy and dummy-hash timing equalization on unknown-email logins.
- **Session & Token Design:** Short-lived HS256 JWT (`sts_access_token` `HttpOnly` cookie) paired with server-side session tracking in PostgreSQL `authentication_sessions` for immediate `POST /api/v1/auth/logout` revocation.
- **CSRF & Origin Protection:** Trusted `Origin` / `Referer` validation plus double-submit CSRF cookie (`sts_csrf_token`) and `X-CSRF-Token` request header on authenticated state-changing endpoints (`POST /api/v1/auth/logout`, `PATCH /api/v1/users/me`).
- **Role-Based Access Control (RBAC):** Two server-enforced roles: `tourist` (self-registration via `POST /api/v1/auth/register`) and `admin` (provisioned strictly via local CLI `backend/scripts/create_admin.py` — never via public signup).
- **Rate Limiting:** Single-process in-memory sliding-window login limiter (5 failed attempts per `ip:email` within 60 seconds returns HTTP `429` with `Retry-After`). Academic prototype limitation: rate-limit state resets on server restart and does not synchronize across multiple workers.

---

## Prerequisites (Windows 11)

- Python 3.12+
- Node.js 24+ (use `npm.cmd` in PowerShell if script execution policy blocks `npm.ps1`)
- PostgreSQL 17 with PostGIS 3.6+ installed locally
- Git

---

## Local Database Setup (PostgreSQL + PostGIS)

1. Connect to local PostgreSQL (`localhost:5432`) as an administrator (e.g., via `psql` or pgAdmin 4).
2. Create the dedicated non-superuser application role and UTF-8 project database:
   ```sql
   CREATE ROLE smart_tourist_app WITH LOGIN PASSWORD 'YOUR_STRONG_LOCAL_PASSWORD';
   CREATE DATABASE smart_tourist_safety WITH OWNER = smart_tourist_app ENCODING = 'UTF8';
   ```
3. Connect to `smart_tourist_safety` as administrator and enable PostGIS:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   GRANT ALL PRIVILEGES ON DATABASE smart_tourist_safety TO smart_tourist_app;
   GRANT USAGE, CREATE ON SCHEMA public TO smart_tourist_app;
   ```
4. Copy `backend/.env.example` to `backend/.env`, set your local `DB_PASSWORD`, and configure a strong random `JWT_SECRET_KEY` (at least 32 characters; never commit `.env`).
   - Authentication environment variables in `backend/.env`: `JWT_SECRET_KEY`, `JWT_ALGORITHM` (`HS256`), `JWT_ISSUER`, `JWT_AUDIENCE`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `AUTH_COOKIE_NAME`, `CSRF_COOKIE_NAME`, `AUTH_COOKIE_SECURE` (`false` for HTTP `localhost`), `AUTH_COOKIE_SAMESITE` (`lax`).
5. **Windows PostGIS Note:** If `CREATE EXTENSION postgis;` fails with `SQLSTATE 58P01` due to a missing `libwinpthread-1.dll`, copy `libwinpthread-1.dll` from PostgreSQL's PostGIS GUI directory (e.g., `C:\Program Files\PostgreSQL\17\bin\postgisgui\`) into `C:\Program Files\PostgreSQL\17\bin\` and restart the `postgresql-x64-17` Windows service.

---

## Backend Setup & Startup

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- Swagger UI: `http://127.0.0.1:8000/docs`
- Application Health: `http://127.0.0.1:8000/api/v1/health`
- Database Readiness: `http://127.0.0.1:8000/api/v1/health/db`
- Auth & User Endpoints (`/api/v1`): `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `GET /users/me`, `PATCH /users/me`, `GET /admin/users`

### Provisioning a Local Administrator

Administrator accounts cannot be created through the public registration API or UI. Use the local CLI script instead:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\create_admin.py
```

---

## Frontend Setup & Startup

1. Copy `frontend/.env.example` to `frontend/.env`.
2. Install dependencies and start Vite:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

- Frontend URL: `http://127.0.0.1:5173` (standardized to `127.0.0.1` to match `VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1` and `CORS_ORIGINS` so `SameSite=Lax` and `HttpOnly` cookies work consistently across ports)
- Routes: `/`, `/register`, `/login`, `/tourist/dashboard`, `/admin/dashboard`, `/profile`, `/unauthorized`, `/system-status`
- Frontend unit tests: `npm.cmd test`
- Production build check: `npm.cmd run build`

---

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v

cd ..\frontend
npm.cmd test
```

---

## Academic Prototype Limitations

- SOS incidents are stored internally in PostgreSQL and do not trigger real-world emergency dispatch.
- Browser geolocation works reliably only in foreground/secure contexts (`HTTPS` or `localhost`) and provides estimated coordinates.
- Risk indicators (Module 6) and AI safety responses (Modules 7–8) are illustrative/informational only.
