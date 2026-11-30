# Module 1 — Step 1.7: System Architecture Design

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept  
**Subject Alignment:** CSE473 – Large Language Models and Agentic AI  
**Document Status:** Proposed Architecture Design (Zero Application Code Implemented; Aligned with 10-Module Roadmap)

---

## 1. High-Level Architecture (Modular Monolith)

The system follows a clean **modular monolithic web architecture** optimized for single-developer local Windows 11 execution, free-tier APIs, and straightforward college demonstration—avoiding microservices or overengineered orchestration.

```mermaid
flowchart TB
    TB["Tourist Browser (GPS / Demo Mode)"] -->|"HTTPS / REST & WebSocket"| FE["React + Vite + Tailwind + Leaflet Frontend"]
    AB["Administrator Browser"] -->|"HTTPS / REST & WebSocket"| FE
    FE -->|"REST JSON & JWT"| API["FastAPI Modular Monolith"]
    FE <-->|"WebSocket Alerts"| WS["WebSocket Notification Manager"]
    WS --- API

    subgraph BE["FastAPI Backend Modules"]
        AUTH["Auth Service (JWT / RBAC)"]
        LOC["Location & PostGIS Geofence Service"]
        INC["Deterministic SOS & Incident Service"]
        WX["Weather & Overpass Facility Services"]
        RISK["Rule-Based Risk Service"]
        RAG["FAISS + Sentence Transformers RAG"]
        GEM["Google Gemini Service"]
        AGT["LangGraph Coordinator + ReAct Read-Only Tools"]
    end

    API --- AUTH
    API --- LOC
    API --- INC
    API --- WX
    API --- RISK
    API --- AGT
    AGT -->|"Read-Only"| LOC
    AGT -->|"Read-Only"| WX
    AGT -->|"Read-Only"| RISK
    AGT -->|"Read-Only"| INC
    AGT --> RAG
    RAG --> GEM

    AUTH --> DB[("PostgreSQL + PostGIS")]
    LOC --> DB
    INC --> DB
    RISK --> DB
    RAG --> IDX[("Local FAISS Index + Curated Docs")]
    LOC -->|"Nominatim"| EXT1["OSM / Nominatim / Overpass"]
    WX -->|"Overpass / OWM"| EXT1
    WX --> EXT2["OpenWeatherMap API"]
    GEM --> EXT3["Google Gemini API"]
```

---

## 2. Frontend Design (React + Vite + Tailwind CSS + Leaflet.js)

Simple client architecture using React Router and lightweight Context/hook state (no Redux or heavy state stores), comprising **8 essential pages**:

| Page | Accessible Role | Core Purpose |
| :--- | :--- | :--- |
| **Landing Page** (`/`) | Public | Project overview, academic prototype disclaimer, `112` emergency notice, Login/Register links. |
| **Login Page** (`/login`) | Public | Email/username + password authentication for Tourists and Administrators. |
| **Registration Page** (`/register`) | Public | Tourist account registration only (`admin` role restricted from public signup). |
| **Tourist Dashboard** (`/dashboard`) | Tourist | Unified map (Leaflet + OSM), GPS consent & Demo Mode toggle, geofence alerts, weather, nearby hospitals/police, risk card, SOS button, live notifications. |
| **Incident History** (`/incidents`) | Tourist | Personal submitted SOS reports, location mode used, and administrator status timeline. |
| **AI Assistant Interface** (`/assistant`) | Tourist | Chat panel backed by Gemini + FAISS RAG + read-only multi-agent tools with source citations and uncertainty disclaimers. |
| **Administrator Dashboard** (`/admin`) | Administrator | Basic stats (users, active geofences, open SOS), SOS incident queue with manual status controls, geofence events, and basic agent execution summaries. |
| **Geofence Management** (`/admin/geofences`) | Administrator | Interactive map + form to create, toggle, and delete demonstration circular and polygon geofences. |

---

## 3. Backend Design (Python + FastAPI)

A single FastAPI codebase organized cleanly by domain responsibility:

```text
backend/app/
├── main.py                  # FastAPI app, CORS, router registration, exception handlers
├── core/
│   ├── config.py            # Pydantic Settings reading .env (never hardcoded secrets)
│   └── security.py          # Password hashing (bcrypt/Argon2), JWT creation & role checks
├── db/
│   ├── session.py           # SQLAlchemy engine & session dependency
│   └── base.py              # Base metadata for Alembic migrations
├── models/                  # SQLAlchemy + GeoAlchemy2 ORM models
├── schemas/                 # Pydantic request/response schemas
├── routers/                 # auth, location, geofences, weather, facilities, risk, incidents, admin, ai, notifications, health
├── services/                # Business logic (geofence checks, SOS idempotency, OWM, Overpass, Nominatim, risk rules)
├── ai/
│   ├── gemini_client.py     # Official google-genai SDK wrapper
│   ├── rag_service.py       # Sentence Transformers embeddings + FAISS retrieval + sufficiency gate
│   └── agents.py            # LangGraph Supervisor + Safety, Knowledge & Incident Support agents + 8 read-only tools
├── websocket/
│   └── manager.py           # Active WebSocket connection registry & alert broadcast
└── tests/                   # Pytest unit & integration tests
```

---

## 4. Database Design (PostgreSQL + PostGIS — 10 Core Tables)

Designed with **10 concise tables**. Precise tourist coordinates are **never** stored as continuous breadcrumb history—only active session state (`location_sessions`), discrete zone crossings (`geofence_events`), and optional SOS coordinates (`incidents`).

| Table | Purpose | Essential Fields & Types | PK / FKs | Important Constraints |
| :--- | :--- | :--- | :--- | :--- |
| **`users`** | Tourist & admin accounts | `id`, `email`, `full_name`, `password_hash`, `role` (`tourist`\|`admin`), `is_active`, `created_at` | PK: `id` | `email` unique; `role` defaults to `tourist`. |
| **`location_sessions`** | Active consent or Demo Mode state | `id`, `user_id`, `consent_granted`, `is_active`, `mode` (`live_gps`\|`simulated_demo`), `last_lat`, `last_lon`, `last_accuracy_m`, `last_updated_at`, `expires_at` | PK: `id`; FK: `user_id -> users.id` | Stores latest session fix only (no raw trail history); `expires_at` enforced. |
| **`geofences`** | Circular & polygon demo zones | `id`, `name`, `description`, `zone_type` (`circle`\|`polygon`), `zone_category` (`demonstration`\|`advisory`), `severity` (`low`\|`moderate`\|`high`), `geom` (`Geography(Geometry, 4326)`), `radius_m`, `is_active`, `created_by`, `created_at` | PK: `id`; FK: `created_by -> users.id` | `GIST` spatial index on `geom`; `radius_m > 0` for circles. |
| **`geofence_events`** | Debounced entry/exit logs | `id`, `user_id`, `geofence_id`, `event_type` (`enter`\|`exit`), `source` (`live_gps`\|`simulated_demo`), `accuracy_m`, `created_at` | PK: `id`; FKs: `user_id`, `geofence_id` | Records transitions only, not raw GPS streams. |
| **`incidents`** | Internal SOS incident reports | `id`, `user_id`, `idempotency_key`, `description`, `latitude` (nullable), `longitude` (nullable), `location_source` (`live_gps`\|`prior_consented`\|`manual_text`\|`simulated_demo`\|`unavailable`), `location_accuracy_m`, `location_captured_at`, `manual_location`, `status` (`Reported`\|`Acknowledged`\|`In Progress`\|`Resolved`), `created_at`, `updated_at` | PK: `id`; FK: `user_id -> users.id` | Unique `(user_id, idempotency_key)` prevents retry duplicates; coordinates optional. |
| **`incident_history`** | Manual status transition audit | `id`, `incident_id`, `previous_status`, `new_status`, `changed_by`, `note`, `changed_at` | PK: `id`; FKs: `incident_id`, `changed_by -> users.id` | Append-only status trail for accountability. |
| **`notifications`** | Persisted in-app WebSocket alerts | `id`, `user_id`, `title`, `message`, `category` (`geofence`\|`sos`\|`status`\|`system`), `is_read`, `created_at` | PK: `id`; FK: `user_id -> users.id` | Supports unread indicator & reconnect catch-up. |
| **`knowledge_documents`** | Metadata of RAG safety docs | `id`, `title`, `organization`, `category`, `source_url`, `file_name`, `chunk_count`, `indexed_at` | PK: `id` | Links FAISS chunk IDs back to verifiable source citations. |
| **`agent_logs`** | Basic read-only tool summaries | `id`, `user_id`, `execution_id`, `agent_name`, `tool_name`, `sanitized_summary`, `status` (`success`\|`error`\|`abstained`), `duration_ms`, `created_at` | PK: `id`; FK: `user_id -> users.id` | **No private model reasoning traces, secrets, or unnecessary PII/precise coords.** |
| **`risk_assessments`** | Cached/auditable rule risk outputs | `id`, `user_id`, `risk_level` (`Low`\|`Moderate`\|`High`\|`Unknown / Insufficient Data`), `factors_json`, `data_source` (`live_gps`\|`simulated_demo`), `is_illustrative`, `created_at` | PK: `id`; FK: `user_id -> users.id` | `is_illustrative` always `true`; stores factor explanation JSON. |

```mermaid
erDiagram
    users ||--o{ location_sessions : "has"
    users ||--o{ geofences : "manages"
    users ||--o{ geofence_events : "triggers"
    geofences ||--o{ geofence_events : "records"
    users ||--o{ incidents : "submits"
    incidents ||--o{ incident_history : "tracks"
    users ||--o{ incident_history : "updates"
    users ||--o{ notifications : "receives"
    users ||--o{ agent_logs : "initiates"
    users ||--o{ risk_assessments : "evaluates"
```

---

## 5. REST & WebSocket API Design

| Method | Path | Purpose | Role | Key Request / Response Fields |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Backend & PostgreSQL health check | Public | Resp: `status`, `database`, `timestamp` |
| `POST` | `/api/v1/auth/register` | Register new tourist account | Public | Req: `email`, `full_name`, `password` \| Resp: `user_id`, `role` (`tourist`) |
| `POST` | `/api/v1/auth/login` | Authenticate tourist or admin | Public | Req: `email`, `password` \| Resp: `access_token`, `token_type`, `role` |
| `POST` | `/api/v1/location/update` | Update consented or demo position & check geofences | Tourist | Req: `lat`, `lon`, `accuracy_m`, `mode`, `consent` \| Resp: `place_name`, `geofence_events`, `uncertain_boundary` |
| `POST` | `/api/v1/location/stop` | Stop active monitoring session | Tourist | Resp: `is_active: false` |
| `GET` | `/api/v1/geofences` | List active demonstration geofences | Tourist, Admin | Resp: GeoJSON FeatureCollection with `id`, `name`, `zone_type`, `severity`, `is_demo` |
| `POST` | `/api/v1/geofences` | Create circular or polygon geofence | Admin | Req: `name`, `zone_type`, `geometry` / `center` + `radius_m`, `severity` \| Resp: created geofence |
| `PATCH` / `DELETE` | `/api/v1/geofences/{id}` | Toggle or remove geofence | Admin | Req: `is_active` \| Resp: updated status |
| `GET` | `/api/v1/weather` | Get OpenWeatherMap current conditions | Tourist, Admin | Query: `lat`, `lon` \| Resp: `status`, `temp_c`, `condition`, `source`, `available` |
| `GET` | `/api/v1/facilities` | Find nearby hospitals & police via Overpass | Tourist, Admin | Query: `lat`, `lon`, `radius_m` \| Resp: `hospitals[]`, `police_stations[]`, `available` |
| `POST` | `/api/v1/risk/assess` | Compute illustrative rule-based risk | Tourist | Req: `lat`, `lon`, `mode` \| Resp: `risk_level`, `factors[]`, `disclaimer`, `timestamp` |
| `POST` | `/api/v1/incidents/sos` | Submit internal SOS (GPS optional, idempotent) | Tourist | Req: `idempotency_key`, `description`, `lat?`, `lon?`, `manual_location?`, `location_source` \| Resp: `incident_id`, `status`, `official_emergency_notice` (`112`) |
| `GET` | `/api/v1/incidents/my` | View personal SOS history | Tourist | Resp: list of personal incidents + status history |
| `GET` | `/api/v1/admin/incidents` | List all SOS incidents & summary stats | Admin | Resp: `stats`, `incidents[]` |
| `PATCH` | `/api/v1/admin/incidents/{id}/status` | Manually update SOS status | Admin | Req: `new_status`, `note?` \| Resp: updated incident |
| `GET` | `/api/v1/admin/agent-logs` | View basic tool execution summaries | Admin | Resp: sanitized `agent_logs[]` |
| `POST` | `/api/v1/ai/ask` | Query Gemini + RAG + multi-agent assistant | Tourist | Req: `question`, `lat?`, `lon?`, `mode?` \| Resp: `answer`, `sources[]`, `uncertainty_flag`, `agents_used[]` |
| `GET` | `/api/v1/notifications` | Fetch user notifications | Tourist, Admin | Resp: `notifications[]` |
| `WS` | `/ws/notifications` | Real-time geofence, SOS & status push | Authenticated | Token-authenticated WebSocket stream |

---

## 6. Core Workflow Specifications

### 6.1 Internal SOS Workflow
1. Tourist presses **SOS** (UI displays reminder: *"Academic prototype only — for real emergencies in India, dial 112"*).
2. Frontend collects description + available location (`live_gps`, authorized `prior_consented` labelled with age/accuracy, `manual_text`, `simulated_demo`, or `unavailable` with optional `lat`/`lon` omitted) + client `idempotency_key`.
3. FastAPI validates payload independently of Gemini, RAG, OWM, Nominatim, and Overpass.
4. Incident is persisted in PostgreSQL (`incidents` + `incident_history` with status `Reported`), distinguishing confirmed save, confirmed failure, or unknown network timeout (allowing safe idempotent retry).
5. Administrator receives an in-application WebSocket notification.
6. Administrator views the incident in `/admin`.
7. Administrator manually updates status (`Reported` → `Acknowledged` → `In Progress` → `Resolved`).
8. Tourist receives the updated status via WebSocket and `/incidents`.

### 6.2 Rule-Based Risk Assessment
Deterministic Python rules evaluate:
- **Demonstration Geofence State:** Inside high/moderate/low demo zone, or boundary uncertain.
- **Weather Conditions (OWM):** Heavy rain, thunderstorm, extreme heat/wind, or `unavailable`.
- **Sample Hazard Indicators:** Clearly labelled demonstration regional/facility checks.
- **Outputs:** `Low`, `Moderate`, `High`, or `Unknown / Insufficient Data` (when key inputs are missing), always paired with factor explanations and an explicit illustrative non-validated disclaimer.

### 6.3 Gemini and RAG Architecture
1. Tourist submits a safety question.
2. Backend determines whether RAG/tools are needed.
3. Sentence Transformers (`all-MiniLM-L6-v2`) embeds the query locally on CPU.
4. FAISS retrieves top-$k$ chunks from the small curated knowledge base (`knowledge_base/`).
5. Retrieved chunks are checked against relevance/sufficiency thresholds (and isolated as untrusted text).
6. Google Gemini (`google-genai`) generates an informational response (using minimal location context, zero personal PII).
7. UI displays the answer alongside cited document titles/sections.
8. If retrieved evidence is insufficient (or Gemini is unreachable), the assistant explicitly communicates uncertainty rather than guessing. No model training or fine-tuning is performed.

### 6.4 ReAct and Lightweight Multi-Agent Architecture
Orchestrated via **LangGraph** with **ReAct** tool selection to avoid unnecessary LLM calls:
- **Supervisor / Coordinator:** Routes user queries to one or more specialized agents and synthesizes the final response.
- **Safety Agent:** Handles weather, geofence status, and illustrative risk info.
- **Knowledge Agent:** Handles FAISS RAG safety guidance queries.
- **Incident Support Agent:** Handles nearby hospital/police discovery and authorized read-only incident-status retrieval.
- **8 Strictly Read-Only Tools:** `get_location`, `get_weather`, `find_hospitals`, `find_police_stations`, `check_geofence`, `get_risk_level`, `search_knowledge_base`, `get_incident_status`.
- **Guardrails:** Agents **cannot** dispatch emergency services, create SOS reports, or modify incident records (all writes occur only through standard authorized user/admin REST endpoints). `agent_logs` records basic sanitized tool execution summaries only, never private model reasoning traces.

---

## 7. Proposed Future Project Structure

*(Proposed layout for Modules 2–10; **none** of these directories/files exist during Module 1.)*

```text
Project-473/
├── frontend/                # React + Vite + Tailwind + Leaflet SPA
├── backend/                 # FastAPI modular monolith + Alembic + .venv
├── data/                    # Small demonstration JSON presets (Modules 4–6)
├── knowledge_base/          # Curated NDMA/MoT/IMD/112 PDFs & FAISS index (Module 7)
├── tests/                   # End-to-end & integration test suites (Module 10)
├── docs/                    # Module documentation (module_01/ exists now)
├── README.md
├── .gitignore
└── .env.example
```

---

*Status: Completed for Module 1, Step 1.7. Zero application directories or source files created.*
