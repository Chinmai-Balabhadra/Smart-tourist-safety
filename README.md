# Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing

**Course:** CSE473 — Large Language Models and Agentic AI  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept  
**Current Progress:** Module 2 — Environment and Database Setup

> **Academic Prototype Notice:** This application is a college-level academic proof of concept and is **not** a production emergency response system. It does **not** contact real police, ambulance, or government dispatch services. For real emergencies in India, dial **112**.

---

## Technology Stack

- **Frontend:** React, Vite, Tailwind CSS (Leaflet.js + OpenStreetMap in Module 4)
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic, SQLAlchemy 2.x, Alembic, Psycopg 3, GeoAlchemy2
- **Database:** PostgreSQL 17.12 + PostGIS 3.6.2
- **Future AI / Agentic Stack (Modules 6–8):** OpenWeatherMap, Nominatim, Overpass API, Google Gemini (`google-genai`), LangChain, Sentence Transformers (`all-MiniLM-L6-v2`), FAISS, LangGraph & ReAct (read-only tools)
- **Testing & VCS:** Pytest, Git, GitHub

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
4. Copy `backend/.env.example` to `backend/.env` and set your local `DB_PASSWORD` (never commit `.env`).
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

---

## Frontend Setup & Startup

1. Copy `frontend/.env.example` to `frontend/.env`.
2. Install dependencies and start Vite:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

- Frontend URL: `http://127.0.0.1:5173` (or `http://localhost:5173`)
- Production build check: `npm.cmd run build`

---

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Academic Prototype Limitations

- SOS incidents are stored internally in PostgreSQL and do not trigger real-world emergency dispatch.
- Browser geolocation works reliably only in foreground/secure contexts (`HTTPS` or `localhost`) and provides estimated coordinates.
- Risk indicators (Module 6) and AI safety responses (Modules 7–8) are illustrative/informational only.
