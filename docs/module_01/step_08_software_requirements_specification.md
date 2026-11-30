# Module 1 — Step 1.8: Software Requirements Specification (SRS)

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept (College Project)  
**Subject Alignment:** CSE473 – Large Language Models and Agentic AI  
**Version:** 1.0 (Academic Prototype Specification; Aligned with 10-Module Roadmap)  

---

## 1. Introduction
This Software Requirements Specification (SRS) consolidates the functional, non-functional, architectural, database, API, AI, and safety/privacy requirements for the **Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing**. It serves as the authoritative baseline for Modules 2–10.

## 2. Purpose
The purpose of this system is to demonstrate—within a single responsive web prototype—how browser geolocation (and simulated demonstration movement), PostGIS spatial geofencing, deterministic internal SOS reporting, explainable rule-based risk indicators, source-grounded FAISS RAG, and lightweight read-only LangGraph/ReAct agents can interoperate cleanly using free resources.

## 3. Problem Statement
Travelers visiting unfamiliar regions often encounter scattered weather, emergency facility, and safety advisory information, lack real-time awareness of boundary zones, and face hallucination risks when querying ungrounded AI assistants. This project explores an integrated, transparent academic solution within a college-feasible scope (see [step_02_problem_statement_and_scope.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_02_problem_statement_and_scope.md)).

## 4. Project Objectives
1. Deliver a responsive React + FastAPI + PostgreSQL/PostGIS web application.
2. Implement PostGIS circular/polygon demonstration geofencing with consent-based GPS and Demonstration Mode.
3. Provide an internal, idempotent, optional-GPS SOS workflow independent of AI and external info APIs.
4. Implement an explainable rule-based risk engine with `Unknown / Insufficient Data` handling.
5. Integrate Google Gemini, Sentence Transformers, FAISS RAG, and read-only LangGraph ReAct agents.
6. Enforce basic authentication, authorization, privacy minimization, and error handling.

## 5. Scope
- **In-Scope:** Responsive web app (Tourist & Admin portals), JWT/RBAC auth, consent-based Browser Geolocation + Demo Mode, Leaflet/OSM, PostGIS geofencing, Nominatim, Overpass, OpenWeatherMap, rule-based risk engine, internal SOS, Gemini + FAISS RAG, read-only LangGraph/ReAct agents, WebSocket alerts, Pytest + manual browser testing.
- **Out-of-Scope:** Real police/112/ambulance dispatch, native mobile apps, PWAs, continuous background GPS tracking, ML/Random Forest/deep learning training, LoRA/quantization/RL, microservices, paid SMS/calling, paid cloud hosting.

## 6. User Roles
- **Tourist:** Registers/logs in, controls location consent or Demo Mode, inspects maps/weather/POIs/risk, submits internal SOS, views personal incident history, queries AI assistant, receives WebSocket alerts.
- **Administrator (Academic Prototype Operator):** Logs into restricted admin account (not via public signup), views stats/events/agent summaries, manages demonstration geofences, and manually updates SOS statuses (`Reported` → `Acknowledged` → `In Progress` → `Resolved`).

## 7. Operating Environment
- **Development Host:** Windows 11 (64-bit), ~16 GB RAM, existing `Project-473` workspace inside OneDrive (accepted warning), Google Antigravity IDE.
- **Runtimes & Tooling:** Python 3.12 (`.venv` via `Scripts\python.exe` in Module 2), Node.js 24 (`npm.cmd`), Git 2.55, local PostgreSQL + PostGIS (mandatory install prior to Module 2).
- **Client Browsers:** Modern desktop, laptop, and mobile web browsers (HTTPS required in deployment for Geolocation API; `localhost` supported locally).

## 8. Technology Stack
- **Frontend:** React, Vite, Tailwind CSS, Leaflet.js, OpenStreetMap.
- **Backend & DB:** Python, FastAPI, SQLAlchemy, Alembic, Pydantic, PostgreSQL, PostGIS, WebSockets.
- **External APIs:** Browser Geolocation API, Nominatim, Overpass API, OpenWeatherMap, Google Gemini API (`google-genai`).
- **AI / RAG / Agents:** LangChain, Sentence Transformers, FAISS, ReAct, LangGraph.
- **Testing & VCS:** Pytest, manual browser testing, Git, GitHub.

## 9. Functional Requirements
All 32 functional requirements are defined in [step_04_functional_requirements.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_04_functional_requirements.md):
- **Authentication & Access (M3):** `FR-001`–`FR-003` (Tourist registration/login, restricted Admin login, RBAC).
- **Location, Maps & Geofencing (M4):** `FR-004`–`FR-012`, `FR-032` (consent, GPS capture, Nominatim, Leaflet/OSM, PostGIS circular/polygon geofences, entry/exit detection, Demonstration Mode, admin geofence CRUD, privacy stop control).
- **SOS & Incident Management (M5):** `FR-018`–`FR-022` (AI-independent SOS, optional location/manual/none, idempotent persistence, tourist history, admin manual updates).
- **Weather, Facilities & Risk (M6):** `FR-013`–`FR-017` (OpenWeatherMap, Overpass hospitals & police, rule-based risk & factor explanations).
- **Gemini, RAG & Agents (M7–M8):** `FR-023`–`FR-027` (Gemini chat, FAISS retrieval, grounded responses + uncertainty, read-only ReAct tools, lightweight LangGraph multi-agent coordination).
- **Dashboards, Alerts & Errors (M9):** `FR-028`–`FR-031` (Tourist/Admin dashboards, WebSocket notifications, structured error handling).

## 10. Non-Functional Requirements
All 15 non-functional requirements (`NFR-001` through `NFR-015`) are defined in [step_05_non_functional_requirements.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_05_non_functional_requirements.md), covering responsive UI (`NFR-001`), usability (`NFR-002`), accessibility (`NFR-003`), password hashing (`NFR-004`), JWT/RBAC (`NFR-005`), Pydantic validation (`NFR-006`), `.env` secret protection (`NFR-007`), consent (`NFR-008`), minimal storage (`NFR-009`), error & API failure resilience (`NFR-010`–`NFR-011`), maintainability (`NFR-012`), local performance (`NFR-013`), AI grounding (`NFR-014`), and laptop compatibility (`NFR-015`). All runtime tests remain `Not Yet Tested`.

## 11. System Architecture
Modular FastAPI monolith + React SPA + WebSocket notification manager + PostgreSQL/PostGIS + local FAISS index, exposing 8 essential frontend pages and REST endpoints under `/api/v1/*` as detailed in [step_07_system_architecture_design.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_07_system_architecture_design.md).

## 12. Database Design Summary
Ten relational/spatial tables in PostgreSQL + PostGIS: `users`, `location_sessions`, `geofences` (`Geography(Geometry, 4326)` with `GIST` index), `geofence_events`, `incidents` (optional `latitude`/`longitude`, unique `(user_id, idempotency_key)`), `incident_history`, `notifications`, `knowledge_documents`, `agent_logs` (sanitized summaries only), and `risk_assessments`.

## 13. External API Requirements
Six external interfaces defined in [step_06_dataset_and_external_api_analysis.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_06_dataset_and_external_api_analysis.md): Google Gemini API (`GEMINI_API_KEY`), OpenWeatherMap (`OPENWEATHERMAP_API_KEY`), Browser Geolocation API, OpenStreetMap tiles, Nominatim (max 1 req/s, caching), and Overpass API.

## 14. AI and Agentic AI Requirements
- **RAG:** Curated official Indian safety PDFs/advisories (`knowledge_base/`) embedded locally with Sentence Transformers and indexed in FAISS; relevance threshold checks; source citations; uncertainty abstention when insufficient; RAG reduces but does not eliminate hallucinations.
- **Agents:** LangGraph Supervisor coordinating Safety, Knowledge, and Incident Support agents with ReAct over 8 strictly **read-only** tools. Agents cannot dispatch help or mutate incident records, and `agent_logs` omits private reasoning traces.

## 15. Data Requirements
Small clearly labelled demonstration geofences, simulated coordinates, sample incidents, and demonstration risk rules (created in Modules 4–6), plus 5–15 authoritative Indian safety documents for RAG (downloaded in Module 7). Historical hazard datasets and ML training datasets are optional/not required.

## 16. Security and Privacy
- Salted password hashes, JWT auth, restricted admin accounts, Pydantic validation, server-side `.env` secrets.
- Explicit location consent, foreground-only disclosure, no continuous coordinate history, minimal data sent to external APIs/Gemini.
- Prominent academic disclaimers: internal SOS only (`112` reminded for real emergencies in India), illustrative risk only, missing data ≠ safe.

## 17. Project Limitations
Academic proof of concept only; no real emergency agency integration; foreground browser geolocation limits (`95%` W3C accuracy estimate, varies by OS/device); public OSM/OWM/Gemini rate limits; illustrative non-validated risk scores; RAG cannot guarantee zero hallucinations.

## 18. Acceptance Criteria
Module-level acceptance aligns with `FR-001`–`FR-032` and `NFR-001`–`NFR-015`, verified in **Module 10** via Pytest backend suites, API failure/abstention checks, and manual desktop/mobile browser walkthroughs (including Demonstration Mode). All implementation test statuses are currently **`Not Yet Tested`**.

## 19. Finalized 10-Module Roadmap

| Module | Phase | Deliverable Focus |
| :--- | :--- | :--- |
| **Module 1** | Phase 1 – Planning & Preparation | Research & Requirement Analysis *(Completed upon Step 1.9 verification)* |
| **Module 2** | Phase 1 – Planning & Preparation | Python `.venv`, PostgreSQL/PostGIS setup, FastAPI & Vite scaffolding (`npm.cmd`) |
| **Module 3** | Phase 2 – Core App Development | Auth, Password Hashing, JWT & RBAC (`FR-001`–`FR-003`) |
| **Module 4** | Phase 2 – Core App Development | Browser GPS, Demo Mode, Leaflet/OSM, Nominatim & PostGIS Geofencing (`FR-004`–`FR-012`) |
| **Module 5** | Phase 2 – Core App Development | Internal Optional-GPS Idempotent SOS & Admin Incident Updates (`FR-018`–`FR-022`) |
| **Module 6** | Phase 3 – Safety Intelligence | OpenWeatherMap, Overpass Hospitals/Police & Rule-Based Risk (`FR-013`–`FR-017`) |
| **Module 7** | Phase 3 – Safety Intelligence | RAG Knowledge Base (FAISS + SBERT) & Google Gemini Assistant (`FR-023`–`FR-025`) |
| **Module 8** | Phase 4 – Agentic AI & Integration | ReAct Read-Only Tools & LangGraph Multi-Agent Coordination (`FR-026`–`FR-027`) |
| **Module 9** | Phase 4 – Agentic AI & Integration | Tourist/Admin Dashboards & WebSocket Notifications (`FR-028`–`FR-031`) |
| **Module 10** | Phase 5 – Testing & Submission | Pytest, AI Grounding/Safety Checks, Browser Testing, Docs & Optional Deployment |
