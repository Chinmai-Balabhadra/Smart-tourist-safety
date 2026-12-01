# Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing

**Course:** CSE473 — Large Language Models and Agentic AI  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept  
**Current Progress:** Module 10 — Final System Testing, Evaluation, Documentation & Project Closure (**COMPLETED WITH WARNINGS** at commits `9e38df0` / `e3a78e6`: All 10 Modules Integrated, 80 Backend Tests + 26 Frontend Tests = 106 Passing, Vite Production Build Passed, 31-Question RAG Eval & 28-Scenario Multi-Agent Eval Complete)

> **Academic Prototype Notice:** This application is a college-level academic proof of concept and is **not** a production emergency response system. It does **not** contact real police, ambulance, or government dispatch services. For real emergencies in India, dial **112**.

---

## Technology Stack

- **Frontend:** React, Vite, Tailwind CSS, React Router (`react-router-dom`), Leaflet (`leaflet`), React Leaflet (`react-leaflet`), OpenStreetMap tiles
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic, SQLAlchemy 2.x, Alembic, Psycopg 3, GeoAlchemy2, `httpx`, `pwdlib` (Argon2id), `PyJWT`, `email-validator`
- **Database:** PostgreSQL 17.12 + PostGIS 3.6.2 (`GIST` spatial indexes, `ST_DWithin`, `ST_Covers`, `ST_IsValid`)
- **External Free APIs:** Browser HTML5 Geolocation API, OpenStreetMap Nominatim (reverse geocoding; Modules 6–8 add OpenWeatherMap, Overpass API, Google Gemini, FAISS, LangGraph/ReAct)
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
- Location & Geofencing Endpoints (`/api/v1`): `POST /location/sessions`, `GET /location/sessions/current`, `POST /location/sessions/{session_id}/position`, `POST /location/sessions/{session_id}/stop`, `POST /location/reverse-geocode`, `GET /geofences`, `GET /geofences/events`, `GET/POST /admin/geofences`, `GET/PATCH /admin/geofences/{geofence_id}`
- SOS & Incident Endpoints (`/api/v1`): `POST /incidents/sos`, `POST /incidents`, `GET /incidents`, `GET /incidents/{incident_id}`, `GET /incidents/{incident_id}/history`, `GET /admin/incidents/summary`, `GET /admin/incidents`, `GET /admin/incidents/{incident_id}`, `PATCH /admin/incidents/{incident_id}/status`, `PATCH /admin/incidents/{incident_id}/priority`, `GET /admin/incidents/{incident_id}/history`
- Weather, Facilities & Risk Endpoints (`/api/v1`): `GET /weather/current`, `GET /facilities/nearby`, `POST /risk/assess`, `GET /risk/history`, `GET /risk/latest`, `GET /admin/risk/summary`

### Seeding Demonstration Geofences (Module 4)

Run the idempotent seed script after `alembic upgrade head` to populate 6 synthetic circular and polygon demonstration geofences across **Manali**, **New Delhi**, and **Phagwara**:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\seed_demo_geofences.py
```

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
- Routes: `/`, `/register`, `/login`, `/tourist/dashboard`, `/tourist/map`, `/tourist/incidents`, `/tourist/incidents/:incidentId`, `/tourist/safety`, `/admin/dashboard`, `/admin/geofences`, `/admin/incidents`, `/profile`, `/unauthorized`, `/system-status`
- Frontend unit tests: `npm.cmd test`
- Production build check: `npm.cmd run build`

---

## Module 4 Interactive Workflows

### Tourist Location & Demonstration Workflow (`/tourist/map`)

1. Sign in as a Tourist at `http://127.0.0.1:5173/login` and open **Location & Map** (`/tourist/map`).
2. **Live GPS Mode:** Review the foreground privacy consent notice, check consent, and click **Check Location Once** or **Enable Location & Start Monitoring**. Only your latest position fix is held in `location_sessions` while active; clicking **Stop Monitoring** or logging out stops `watchPosition` and clears stored coordinates.
3. **Simulation Mode (`SIMULATION MODE — DEMONSTRATION DATA`):** Switch to Simulation Mode, pick **Manali**, **New Delhi**, or **Phagwara**, test **Move Outside Zones** -> **Move Inside Circular Geofence** -> **Move Inside Polygon Geofence** (or click anywhere on the map), and inspect live entry/exit alerts and personal transition history.
4. **Optional Place Lookup:** Opt in to send coordinates (never user identifiers or cookies) to OpenStreetMap Nominatim for approximate locality/city/state/country resolution.

### Administrator Geofence Workflow (`/admin/geofences`)

1. Sign in as an Administrator and open **Geofences** (`/admin/geofences`).
2. Filter existing zones by type or active status, click map coordinates to place a circular center + radius or click 3+ polygon vertices (with Undo/Clear and live boundary preview), edit permitted details, or activate/deactivate zones non-destructively.

---

## Module 5 SOS & Incident Response Workflow

- **Database Schema (`0004_add_incidents_history`):** Adds `incidents` (unique `STS-YYYYMMDD-XXXXXXXX` references, deterministic priority rules, optional PostGIS SRID 4326 point snapshot + provenance, user-scoped idempotency constraint) and append-only `incident_history`.
- **Tourist SOS & Detailed Reporting (`/tourist/dashboard`, `/tourist/map`, `/tourist/incidents`):**
  1. Click **SOS Emergency (Demo)** to confirm an academic SOS (default `Critical` priority), optionally attaching a consented live GPS snapshot, simulated demo snapshot, manual coordinates, manual description, or `Location Not Provided`.
  2. Client-generated idempotency keys prevent duplicate records across retries and network timeouts.
  3. View personal reports, latest administrator response notes, optional coordinate maps, and chronological status timelines at `/tourist/incidents/:incidentId`.
- **Administrator Incident Response (`/admin/incidents`):**
  1. Inspect database-backed summary counters (`Total`, `Reported`, `Acknowledged`, `In Progress`, `Resolved`, `Critical`), search by `STS-...` reference or title, and filter by category/priority/status.
  2. Adjust priorities cleanly, post tourist-visible notes, and advance statuses along `Reported -> Acknowledged -> In Progress -> Resolved`.

---

## Module 6 Weather, Emergency Facilities & Rule-Based Risk Workflow

- **Backend Configuration (`backend/.env`):** Set `OPENWEATHER_API_KEY` (kept strictly server-side; never exposed in frontend code or logs) along with optional `WEATHER_CACHE_TTL_SECONDS` (default `600`), `OVERPASS_API_URL` (default `https://maps.mail.ru/osm/tools/overpass/api/interpreter`), `OVERPASS_FALLBACK_URLS`, `OVERPASS_TIMEOUT_SECONDS` (default `15.0`), `FACILITIES_CACHE_TTL_SECONDS` (default `1800`), and `FACILITIES_DEMO_FALLBACK_ENABLED` (default `false`).
- **Database Schema (`0005_add_risk_assessments`):** Adds `risk_assessments` storing explicitly triggered deterministic risk assessments (`Low`, `Moderate`, `High`, `Unknown`), triggered rule breakdowns, and simulation/live provenance without storing continuous location trails.
- **Tourist Safety & Weather Portal (`/tourist/safety`):**
  1. Reuse active Module 4 session coordinates, explicitly capture live GPS (`Capture Live GPS`), select a `SIMULATION` Indian destination preset, or enter coordinates manually.
  2. View current OpenWeatherMap conditions with freshness/staleness indicators and discover mapped hospitals/police stations via Overpass API with circular geodesic filtering, interactive Leaflet markers, and approximate straight-line distances (`2 km` / `5 km` / `10 km`), plus an opt-in, clearly labelled offline demonstration fallback when live Overpass mirrors are unreachable.
  3. Trigger `POST /api/v1/risk/assess` to evaluate deterministic weather + PostGIS geofence rules cleanly and persist results to personal history.
- **Admin Safety Overview (`/admin/dashboard`):** Displays aggregated risk counts, recent snapshots (`DEMO` badged), and sanitized readiness indicators for OpenWeatherMap, Overpass API, and Nominatim.
- **Module 6 Status (`COMPLETED WITH WARNINGS`):** Manual Edge verification passed for live weather, Manali simulation, geofence visualization, Moderate risk assessment + rule explanations, saved history, `All Facilities` (8), `Hospitals` (6), `Police Stations` (2), distance sorting, cache reuse/labelling, and OpenStreetMap links. Known limitations/deferred Module 10 checks: intermittent Overpass provider connectivity, possible duplicate Civil Hospital OSM listings, offline demo fallback UI verification, facility markers & `Center Map` visual check, backend-vs-frontend timeout margin under slow upstream conditions, and remaining desktop/mobile responsive browser checks.

---

## Module 7 Gemini AI Assistant & RAG Knowledge Base

- **Gemini API & Model:** Uses official `google-genai==3.6.1` SDK with free-tier `gemini-3.5-flash-lite` (`GEMINI_TEMPERATURE=0.2`, `GEMINI_MAX_OUTPUT_TOKENS=650`, `GEMINI_TIMEOUT_SECONDS=20.0`, `GEMINI_API_KEY` stored strictly in `backend/.env`).
- **AI & RAG Dependencies (`backend/requirements.txt`, CPU-only):** `google-genai==3.6.1`, `sentence-transformers==6.3.0`, `faiss-cpu==1.16.0`, `langchain==1.5.2`, `langchain-core==1.8.5`, `langchain-text-splitters==1.2.0`, `PyMuPDF==2.2`.
- **Authoritative Knowledge Base (`knowledge_base/metadata.json`):** 12 verified English sources (10 official PDFs from NDMA, Indian Red Cross Society, and IMD Pune + official SDMA Maharashtra Disaster Do's & Don'ts HTML + official MHA ERSS-112 HTML).
- **Ingestion, Chunking & FAISS Indexing:**
  - `PyMuPDF` and HTML parser extract normalized text, strip control/PUA characters, reject corrupted/TOC chunks (`382` rejected), deduplicate by SHA-256, and split via `RecursiveCharacterTextSplitter.from_huggingface_tokenizer` (`200` tokens, `35`-token overlap), generating `2,611` clean chunks.
  - `sentence-transformers/all-MiniLM-L6-v2` (CPU, `384`-dim L2-normalized embeddings) indexes into local `faiss.IndexFlatIP` (`knowledge_base/vector_store/`, excluded from Git) and syncs metadata to PostgreSQL (`0006_add_knowledge_documents`).
- **RAG & Guardrails Architecture:** `Input Guardrails (length, prompt injection, secret protection, out-of-scope, deterministic 112 helpline, emergency notice)` &rarr; `FAISS Top-4 Retrieval (threshold 0.42, 3-gram Jaccard overlap & admin-noise filtering)` &rarr; `Gemini Grounded Prompt ([S1], [S2])` &rarr; `Multi-Citation Validation`.
- **Chatbot APIs:** `POST /api/v1/assistant/chat` (CSRF + per-user rate limit), `GET /api/v1/assistant/status`, `GET /api/v1/assistant/knowledge-base`, `GET /api/v1/admin/knowledge-base/summary` (admin RBAC).
- **Frontend Route (`/tourist/assistant`):** Responsive chatbot UI with `react-markdown` safe rendering (XSS/unsafe-link protection), starter safety questions, 1-to-1 validated source citation cards, insufficient-context notices, retry/clear actions, and unwrapped Admin Dashboard readiness card.
- **Rebuilding & Evaluation Commands:**
  ```powershell
  cd backend
  .\.venv\Scripts\python.exe scripts\build_knowledge_base.py
  .\.venv\Scripts\python.exe scripts\evaluate_rag.py
  .\.venv\Scripts\python.exe scripts\evaluate_rag.py --dataset independent_evaluation_dataset.json
  ```
- **Measured Evaluation Results (`RAG_TOP_K=4`, `RAG_SIMILARITY_THRESHOLD=0.42`):**
  - 24-question set: Retrieval Hit@4 `18/18 (100.0%)`, MRR `0.917`, Insufficient-Context `2/2 (100.0%)`, Guardrail Pass `4/4 (100.0%)`.
  - Independent 7-question set: Retrieval Hit@4 `4/4 (100.0%)`, MRR `1.000`, Insufficient-Context `1/1 (100.0%)`, Guardrail/112 Pass `2/2 (100.0%)`.
  - Live Gemini (`gemini-3.5-flash-lite`): Citation identifier validity `3/3 (100.0%)` on answered queries.
- **Known Limitations & Manual Verification:** `112.gov.in` failed TLS verification (self-signed cert) and `tourism.gov.in` returned HTTP 403 (`mha.gov.in/emergency-response-support-system-erss` used for official ERSS-112 reference); NDMA `heatwaveguidelines.pdf` is image-only/scanned (`Cooling_Centre_Guidelines.pdf` and IMD `health.pdf` used instead); the landslide source excerpt from the multi-hazard SDMA page contains some adjacent flood-related content. Manual Microsoft Edge verification **PASSED** for landslide Markdown formatting and `[S2]` citation matching, deterministic `112` with MHA ERSS `[S1]`, and Admin Dashboard counts (`12` docs, `2,611` chunks, `FAISS Ready`, `Gemini Configured`, full embedding model name).

---

## Module 8 ReAct Agent & Multi-Agent System

- **Orchestration & Dependencies:** `langgraph==1.2.24` (`StateGraph`), `langchain==1.5.2`, `langchain-core==1.8.5`, `google-genai==3.6.1` (`gemini-3.5-flash-lite` structured Supervisor routing + native `FunctionDeclaration` tool calling).

```mermaid
flowchart TD
    U[Tourist Request] --> G[Deterministic Guardrails]
    G -->|112 Inquiry| D112[Deterministic 112]
    G -->|Allowed| S[Supervisor Agent]
    S --> SA[Safety Agent]
    S --> KA[Knowledge Agent]
    S --> IA[Incident Support Agent]
    SA & KA & IA --> SY[Synthesizer & Citation Validator]
```

- **8 Read-Only LangChain Tools:** `get_location`, `get_weather`, `find_hospitals`, `find_police_stations`, `check_geofence` (read-only PostGIS), `get_risk_level` (read-only deterministic rules), `search_knowledge_base`, `get_incident_status` (strict `user_id` ownership).
- **Execution Limits (`backend/app/core/config.py`):** Max `6` tool calls/request, max `3` iterations/agent, max `3` agents/request, max `6` LLM calls/request, `15.0s` per-tool timeout, `40.0s` overall deadline (`45000 ms` frontend timeout), `10 req / 60s` per-user rate limit.
- **Database Schema (`0007_add_agent_logs`):** Stores sanitized execution metadata (`execution_id`, `selected_agents`, `executed_tools`, `tool_summaries`, `status`, `duration_ms`, `location_mode`) with zero raw prompts, answers, or GPS coordinates.
- **APIs:** `POST /api/v1/agents/chat`, `GET /api/v1/agents/status`, `GET /api/v1/agents/tools`, `GET /api/v1/admin/agents/logs`, `GET /api/v1/admin/agents/summary`.
- **Verification & Evaluation:**
  - *Automated:* `76` backend tests passed, `24` frontend tests passed, Vite build (`284` modules) passed; 22-scenario **mocked** evaluation (`scripts/evaluate_agents.py`, not live production accuracy) scored `22/22` (`100%`) routing, `21/22` (`95.5%`) required tool coverage, `22/22` (`100%`) status/guardrail completion, `5/5` (`100%`) injection rejection.
  - *Controlled Live Probes:* Phagwara simulation (`12436 ms`, `search_knowledge_base` `14 ms`) and missing-location (`4281 ms`, `error_category=missing_location`, RAG `31 ms`).
  - *Manual Microsoft Edge Verification:* Phagwara 3-agent test (`21.25 s`, all 5 tools `OK`, `5` hospitals within `5 km`, `4` source cards, partial-result banner warning), Missing-location test (`5.66 s`, `Unknown` risk, `4` KB passages / `3` source cards, facility unavailable due to missing location), and Admin dashboard execution metrics/logs.
- **Remaining Limitations (Deferred to Module 10):** Intermittent Overpass failures; Gemini free-tier quota limits; partial-result banner appearing despite all 5 tools succeeding; `95.5%` mocked tool coverage; non-blocking `sentence-transformers` `FutureWarning`; medical grounding error (alcohol explanation described vasoconstriction instead of peripheral vasodilation); unconfirmed browser-refresh location persistence; `sessionStorage` location privacy/cleanup review; regex PII scrubbing covers emails/tokens rather than arbitrary names.

---

## Module 9 Dashboard Integration & Real-Time Notifications

- **Database Schema (`0008_add_notifications`):** Persistent `notifications` table with deduplication (`uq_notifications_recipient_dedup`), severity (`info`, `warning`, `critical`), `[DEMO]` tagging, and composite unread/history indexes.
- **APIs & WebSockets:** `GET /api/v1/notifications`, `GET /api/v1/notifications/unread-count`, `PATCH /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all`, `GET /api/v1/dashboard/tourist`, `GET /api/v1/admin/dashboard/summary`, and authenticated `WS /api/v1/ws/notifications` (Origin + `HttpOnly` JWT cookie + active `AuthenticationSession` verified, multi-tab support, bounded reconnect backoff, and 20s polling fallback).
- **Event Integration:** Geofence `entry`/`exit`, tourist SOS/incident submissions (to admins), and admin status updates (to incident owners) persist notifications idempotently before WebSocket broadcast; AI agent tools remain strictly read-only.
- **Frontend Integration:** Centralized `LocationContext` (never persisting live GPS coordinates in browser storage), `NotificationContext` + `NotificationBell` + `NotificationToast`, redesigned `TouristDashboardPage`, and tabbed `AdminDashboardPage`.
- **Verification:**
  - *Automated (Commit `a25054f`):* `79` backend tests passed, `26` frontend tests passed, Vite production build (`288` modules) passed, `alembic check` (`0008_add_notifications`) & `pip check` clean.
  - *Controlled Live Backend:* Verified `200 OK` with `CORS=http://127.0.0.1:5173` on `/health/db`, `/dashboard/tourist` (including populated `RiskAssessment`), `/notifications`, `/notifications/unread-count`, and `/location/sessions/current`.
  - *Manual Microsoft Edge Verification:* Tourist dashboard metrics & simulation propagation to AI Assistant, circular/polygon geofence entry & exit toasts, demo SOS -> admin alert -> admin acknowledgement -> tourist alert, WebSocket connected status, individual & mark-all-read controls, desktop layout, and Pixel 10 (`412 x 924`) mobile emulation verified (see [step_02_testing_and_final_verification.md](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_09/step_02_testing_and_final_verification.md)).

---

## Module 10 Final System Architecture, Evaluation & Closure

### System & Notification Architecture

```mermaid
flowchart LR
    U[React + Vite Frontend] -->|HttpOnly Cookie + CSRF| API[FastAPI Backend]
    U -->|WS /api/v1/ws/notifications| WS[WebSocket Manager]
    API --> PG[(PostgreSQL 17 + PostGIS 3.6.2)]
    API --> FAISS[(FAISS IndexFlatIP 2611 Chunks)]
    API --> EXT[Gemini / OpenWeatherMap / Overpass / Nominatim]
    API -->|Persist then Broadcast| WS
```

### Database Entity Relationships

```mermaid
erDiagram
    users ||--o{ authentication_sessions : owns
    users ||--o{ location_sessions : starts
    users ||--o{ geofence_events : triggers
    users ||--o{ incidents : reports
    users ||--o{ risk_assessments : evaluates
    users ||--o{ agent_logs : executes
    users ||--o{ notifications : receives
    geofences ||--o{ geofence_events : generates
    incidents ||--o{ incident_history : audits
```

### Final Verification & Evaluation Metrics (Commits `9e38df0` / `e3a78e6`)
- **Automated Regression Suites:** **80 passed, 0 failed** backend (`pytest`, `20.41s`), **26 passed, 0 failed** frontend (`npm.cmd test`, `939.90 ms`), Vite production build (`288` modules, `6.55s`), `alembic current` = `0008_add_notifications (head)`, `alembic check` & `pip check` clean.
- **31-Question RAG Evaluation ([evaluate_rag_module10.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/scripts/evaluate_rag_module10.py)):** `Hit Rate@4 = 1.0000`, `Mean Precision@4 = 0.8333`, `MRR = 0.9318`, `Abstention = 1.0000` (`3/3`), `Guardrail = 1.0000` (`3/3`), `Mean Latency = 11.31 ms` (local FAISS + deterministic guardrails; not live Gemini accuracy).
- **28-Scenario Mocked Multi-Agent Evaluation ([evaluate_agents.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/scripts/evaluate_agents.py)):** `28/28 (100.0%)` routing match, `28/28 (100.0%)` required tool coverage, `28/28 (100.0%)` status/guardrail completion, `8/8 (100.0%)` unauthorized/injection rejection, avg `1.21` tool calls/request, avg mocked latency `461.7 ms`.
- **Module 10 Documentation:** Complete 13-step closure docs in [docs/module_10/](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_10/step_13_final_project_verification.md), including the 7–10 minute [College Demonstration Guide](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_10/step_12_college_demonstration_guide.md).

---

## Browser Geolocation & External Service Notes

- Browser Geolocation API works foreground-only in secure contexts (`HTTPS` or local loopback `http://127.0.0.1:5173`). Physical mobile phone browser GPS testing requires a secure HTTPS origin because a mobile device cannot reach the laptop server over its own `127.0.0.1`.
- OpenStreetMap tiles and public Nominatim reverse geocoding are free external services subject to fair-use rate limits (`>= 1.1 s` backend throttling and caching applied); local PostGIS geofencing continues functioning if external lookups fail or time out.
- Live GPS mode uses a `150 m` accuracy threshold and `2`-reading exit hysteresis to reduce boundary jitter alerts; simulation mode transitions deterministically on a single fix.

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

---

## Module 11 — Real-World Hazard Integration & Dynamic Geofencing

- **Supported Real-World Sources:**
  - **NDMA Sachet (`https://sachet.ndma.gov.in/`)**: Live CAP v1.2 RSS + XML disaster/weather alerts with automatic expiry & cancellation handling.
  - **GeoJSON / CSV Ingestion (`backend/scripts/ingest_hazard_datasets.py`)**: Supports MHA ILP/PAP/RAP permit boundaries (`permit_required`), GSI Bhukosh landslide susceptibility (`is_historical=True`), and MoRTH highway blackspot analytical buffers (`is_derived=True`).
- **Database Migration:** Run `alembic upgrade head` in `backend/` to apply `0009_add_geofence_provenance` (adds source provenance, lifecycle timestamps, and `hazard_sync_runs` while preserving existing demo geofences).
- **Synchronization:**
  - **Automatic Periodic Sync:** Enabled by default (`SACHET_AUTO_SYNC_ENABLED=true`, `SACHET_SYNC_INTERVAL_SECONDS=900`) via a non-blocking background task in the FastAPI lifespan (`backend/app/main.py`), automatically disabled during automated tests (`PYTEST_CURRENT_TEST` / `APP_ENV=test`) and protected against concurrent manual/auto runs.
  - **Manual / CLI Sync:** Trigger manually via Admin Safety Zones (`POST /api/v1/admin/geofences/sync-sachet`) or CLI:
    ```bash
    cd backend
    .\.venv\Scripts\python.exe -m scripts.ingest_hazard_datasets --sync-sachet
    ```
- **Coverage & Safety Limitations:** Absence of real-world hazard records at a location does **not** confirm that a destination is safe. Browser-based geofence alerts depend on explicit foreground GPS consent and device accuracy; background tracking is not performed.
- **Academic Demonstration Mode:** Synthetic Manali, New Delhi, and Phagwara zones remain strictly isolated under the **Academic Demonstration** tab. For real emergencies in India, dial **112**.
