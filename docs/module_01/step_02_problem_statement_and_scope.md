# Module 1 — Step 1.2: Problem Statement and Project Scope

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept (College Project)  
**Subject Alignment:** CSE473 – Large Language Models and Agentic AI  
**Document Status:** Revised Specification (Aligned with Finalized 10-Module Roadmap & Simplified Academic Scope; Zero Application Code Implemented)  
**Prerequisite Reference:** [step_01_environment_audit.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_01_environment_audit.md) (Approved & Unchanged)

---

## Revision Summary (Scope Simplification)

Following project review, this specification was simplified from a broad 15-module design into a focused, college-demonstrable **10-module academic proof of concept**:
- **Roadmap Simplified:** Replaced the 15-module plan with the finalized **10-Module Roadmap** (Modules 1–10).
- **Risk Assessment Simplified:** Removed mandatory Random Forest / supervised ML model training and large historical dataset processing; retained a transparent **Python rule-based risk engine** producing illustrative risk outputs.
- **Agentic Workflow Simplified:** Replaced complex multi-stage human approval infrastructure with **read-only LangGraph/ReAct agent tools** (`Safety`, `Knowledge`, `Incident Support`, coordinated by a `Supervisor`), keeping incident creation and status updates in standard authorized REST workflows.
- **Demonstration Mode Added:** Added an explicit **Academic Demonstration Mode** supporting simulated sample coordinates and geofence entry/exit walkthroughs for live college evaluation, clearly separated from real browser GPS.
- **Production Overengineering Removed:** Excluded native mobile apps, PWAs, background tracking, LoRA/quantization/RL, microservices, Kubernetes, paid SMS/calling, and real-world emergency dispatch claims while preserving essential security, privacy, and honest disclaimers.

---

## 1. Project Background

Tourists visiting unfamiliar cities, hill regions, or coastal destinations across India often consult separate websites or apps for maps, weather forecasts, emergency facilities, and disaster safety advisories. Existing commercial and government tools address parts of this workflow—such as navigation, weather warnings, or official emergency calling—but an academic opportunity exists to study how geospatial monitoring, deterministic incident logging, retrieval-augmented generation (RAG), and tool-calling AI agents can work together in a single, responsive web prototype.

This project implements a college-level proof of concept using completely free, open-source tools and free-tier APIs (React, Vite, Tailwind CSS, Leaflet, OpenStreetMap, Python/FastAPI, PostgreSQL/PostGIS, Google Gemini, LangChain, Sentence Transformers, FAISS, and LangGraph) tailored for a single-student local Windows 11 development workflow.

---

## 2. Problem Statement

Travelers in unfamiliar geographical regions commonly face three practical information and coordination challenges:

1. **Scattered Local Safety Context:** Location-specific weather conditions, nearby emergency facilities (hospitals and police stations), and safety guidelines from disaster-management sources are rarely consolidated around a traveler's dynamic position in one simple web interface.
2. **Lack of Spatial Boundary Awareness:** Without interactive geofencing, users may be unaware when they enter or exit designated caution or demonstration hazard zones.
3. **Unstructured Emergency & Guidance Access:** Reading lengthy disaster guidelines during travel is cumbersome, while standalone generative AI chatbots without local tool access or document grounding risk inventing inaccurate regional advice.

> **Scope Boundary:** This problem statement defines a practical academic integration problem for CSE473. It does not claim that existing applications lack all safety features, nor does it aim to replace official Indian emergency services such as ERSS `112`.

---

## 3. Proposed Solution

The proposed system is a **responsive web application** with **Tourist** and **Administrator** portals, built for India initially using a coordinate-driven design (no hardcoded destinations such as Manali or Shimla).

Key proposed capabilities include:
- **Consent-Based & Simulated Location Tracking:** Explicit-consent Browser Geolocation API (foreground/session-based), plus a clearly labelled **Demonstration Mode** for simulating movement across geofences during evaluation.
- **Interactive Maps & PostGIS Geofencing:** Leaflet.js + OpenStreetMap displaying circular and polygon demonstration geofences stored in PostgreSQL/PostGIS, with basic entry/exit alerts.
- **Contextual Weather, Facilities & Illustrative Risk:** OpenWeatherMap current weather, Overpass API nearby hospitals/police stations, Nominatim reverse geocoding, and a simple Python rule-based engine producing illustrative classifications (`Low`, `Moderate`, `High`, `Unknown / Insufficient Data`) with factor explanations.
- **Internal Deterministic SOS Workflow:** Allows tourists to report internal prototype SOS incidents (with live GPS, optional manual location, or no location), independent of Gemini and external weather/geo APIs, updated manually by an administrator.
- **Gemini + RAG Safety Assistant:** Small curated knowledge base of official Indian safety guidelines indexed via Sentence Transformers and FAISS for source-attributed informational responses.
- **Lightweight ReAct & Multi-Agent System:** LangGraph coordinator managing read-only Safety, Knowledge, and Incident Support agents with ReAct tool calling and basic tool execution summaries.
- **Real-Time In-App Notifications:** Basic WebSocket alerts for geofence transitions, SOS notifications, and status updates.

> **Prototype Disclosures:**
> - **All SOS incidents are stored internally** in the project PostgreSQL database; **no actual police, ambulance, or government emergency service is contacted**.
> - **Geofences and risk rules use demonstration data** unless sourced from verified public advisories; **risk classifications are illustrative and are NOT validated safety predictions**.
> - **Missing hazard, facility, or weather data never implies that a location is safe.**
> - **The AI assistant is strictly informational** and does not replace official emergency guidance (`112` in India).
> - **This project is an academic proof of concept**, not a production-grade emergency platform.

---

## 4. Project Objectives

1. **Full-Stack Integration:** Build a clean, responsive React + FastAPI + PostgreSQL/PostGIS web application demonstrating end-to-end geospatial and incident-management workflows.
2. **Practical Geofencing:** Implement PostGIS circular and polygon geofence checks supporting both consented browser GPS and simulated demonstration movement.
3. **Deterministic Internal SOS:** Deliver an internal SOS reporting and admin status-tracking flow that operates independently of Gemini, RAG, weather, Nominatim, and Overpass APIs.
4. **Explainable Rule-Based Risk:** Implement an interpretable Python rule-based risk summary that explains contributing factors and explicitly flags `Unknown / Insufficient Data`.
5. **Grounded RAG & Lightweight Agents (CSE473):** Integrate Google Gemini, Sentence Transformers, FAISS, LangChain, and LangGraph using **read-only tools** and basic execution summaries.
6. **Basic Security & Privacy:** Enforce hashed passwords, role-based authorization, server-side secrets (`.env`), explicit location consent, and safe error handling.

---

## 5. Tourist and Administrator Roles

### A. Tourist Portal User
- Registers and logs in; grants or revokes browser location consent (or switches to clearly labelled Demonstration Mode).
- Views interactive map, reverse-geocoded place name, demonstration geofences, nearby hospitals/police stations, current weather, and illustrative risk explanation.
- Receives basic in-app geofence and SOS status notifications via WebSockets.
- Submits internal prototype SOS incidents (with or without GPS) and views personal incident history.
- Queries the Gemini + RAG + multi-agent assistant for informational safety guidance.

### B. Administrator Portal User (Academic Prototype Operator)
- Logs in with an authorized administrator account (not obtainable through public registration).
- Views dashboard summary statistics, reported internal SOS incidents, and geofence events.
- Manually updates incident statuses (`Reported` → `Acknowledged` → `In Progress` → `Resolved`).
- Creates, edits, and manages clearly labelled circular and polygon demonstration geofences.
- Views basic agent tool execution summaries (read-only logs without private model reasoning).

---

## 6. Essential Application Features

| Portal / Mode | Essential Features (Proposed) |
| :--- | :--- |
| **Tourist Portal** | Registration/login; start/stop location monitoring; interactive map; demonstration geofences; entry/exit alerts; weather display; nearby hospitals & police stations; illustrative risk breakdown; internal SOS submission (optional location); incident history; Gemini + RAG + agent Q&A; WebSocket notifications. |
| **Administrator Portal** | Authorized admin login; dashboard statistics; SOS incident list & manual status updates; circular/polygon geofence management; geofence event viewer; basic agent execution summaries. |
| **Demonstration Mode** | Select sample coordinate preset; simulate entering/exiting a geofence; demonstrate warning notifications, rule-based risk evaluation, and internal SOS reporting—explicitly labelled as simulated data and visually separated from real GPS. |

---

## 7. In-Scope and Out-of-Scope Features

| Category | In-Scope (Academic Prototype) | Out-of-Scope (Not Required) |
| :--- | :--- | :--- |
| **Platform** | Responsive web application (React, Vite, Tailwind CSS) for desktop & mobile browsers | Native Android/iOS apps, PWAs, continuous background GPS tracking |
| **Geolocation & Maps** | Explicit-consent Browser Geolocation API, Demonstration Mode, Leaflet + OpenStreetMap, Nominatim, Overpass API, PostGIS circular/polygon geofences | Satellite/hardware trackers, nationwide real-time hazard monitoring, complete India OSM PBF / boundary dumps |
| **Risk & Data** | Simple Python rule-based engine with demonstration rules & optional weather (OpenWeatherMap) | Random Forest / deep learning training, large historical dataset pipelines, calibrated clinical/safety predictions |
| **SOS & Dispatch** | Internal deterministic SOS persistence (optional GPS), idempotent retry handling, manual admin status updates, India `112` dialing reminder | Real police/ambulance/112 dispatch integration, paid SMS/calling gateways, production emergency SLAs |
| **AI & Agentic AI** | Google Gemini API, LangChain, Sentence Transformers, FAISS RAG, ReAct read-only tools, lightweight LangGraph multi-agent coordination, basic execution summaries | Custom transformer training, LoRA, quantization, RL/Q-learning, complex multi-stage agent approval workflows, storing private reasoning traces |
| **Infrastructure** | Local Windows 11 laptop, PostgreSQL/PostGIS, FastAPI monolith, WebSockets, Pytest + manual browser testing, Git/GitHub | Microservices, Kubernetes, paid cloud services, enterprise monitoring, mandatory online deployment |

---

## 8. Basic Application Workflow

```mermaid
flowchart TD
    A["User logs into Responsive Web App"] --> B{"Portal Role?"}
    B -- "Tourist" --> C["Choose Consented Browser GPS or Clearly Labelled Demo Mode"]
    C --> D["Load Leaflet/OSM Map, Geofences, Weather, Nearby POIs & Rule-Based Risk"]
    D --> E["PostGIS checks geofence entry/exit -> WebSocket In-App Alert"]
    D --> F["Ask Gemini + FAISS RAG + Read-Only LangGraph Agents -> Grounded Answer + Citations"]
    D --> G["Submit Internal SOS (GPS optional) -> FastAPI/PostgreSQL (No AI Dependency)"]
    G --> H["Admin receives WebSocket Alert -> Reviews & Manually Updates Status"]
    B -- "Administrator" --> I["Manage Demo Geofences, Monitor Incidents, View Basic Agent Summaries"]
    I --> H
```

---

## 9. Academic Demonstration Mode

To ensure reliable live evaluation inside classrooms or labs where indoor GPS may be weak or stationary, the application includes a proposed **Demonstration Mode**:
- **Capabilities:** Select sample coordinates across India (not restricted to a single hardcoded destination), simulate movement into and out of circular/polygon geofences, trigger demonstration geofence alerts, inspect rule-based risk recalculation, and test internal SOS submission.
- **Separation Rule:** Simulated coordinates, demonstration zones, and simulated risk states must be **explicitly badged in the UI and tagged in API payloads** (e.g., `source: "simulated_demo"`) so they are never confused with real browser GPS fixes or official government warnings.

---

## 10. Project Limitations

1. **Academic Prototype Only:** Not certified or designed for real-world emergency dispatch; real emergencies in India must use `112`.
2. **Browser Geolocation Limits:** Requires HTTPS in deployment (or `localhost` locally), cannot guarantee background tracking when tabs sleep or screens lock, and GPS accuracy varies indoors.
3. **Public API Dependencies:** Nominatim (1 req/s), Overpass API, OpenWeatherMap, and Gemini free tiers may throttle or fail; core SOS must remain independent of them.
4. **Illustrative Risk & Informational AI:** Rule-based risk scores are non-validated academic indicators, and RAG mitigates—but does not eliminate—LLM hallucinations.
5. **Local Hardware & Workspace:** Runs on a ~16 GB RAM Windows 11 laptop inside a OneDrive-synced folder (`Project-473`), requiring careful memory and sync awareness.

---

## 11. Proposed Acceptance Criteria

*(All implementation-dependent criteria are **Not Yet Tested** until Modules 2–10.)*

1. Tourists and administrators can register/authenticate cleanly; admin privileges are restricted from public signup.
2. Location monitoring starts only after explicit consent and can be stopped anytime; Demonstration Mode is clearly labelled.
3. PostGIS detects entry/exit across circular and polygon demonstration geofences and sends in-app WebSocket alerts.
4. Rule-based risk engine displays `Low`, `Moderate`, `High`, or `Unknown / Insufficient Data` with clear explanations.
5. Internal SOS works with live GPS, manual location, or no location, prevents duplicate retries, works when Gemini/external APIs fail, and shows explicit failure if backend/DB is down.
6. Gemini + FAISS RAG answers cite retrieved safety documents and communicate uncertainty when context is insufficient.
7. LangGraph ReAct + lightweight multi-agent workflow executes **read-only tools** and records basic tool execution summaries without private reasoning traces or secrets.
8. Pytest backend tests and manual desktop/mobile browser checks pass in Module 10.

---

## 12. Finalized 10-Module Roadmap

| Phase | Module | Title |
| :--- | :--- | :--- |
| **Phase 1 – Planning and Preparation** | **Module 1** | Research and Requirement Analysis *(Current)* |
| **Phase 1 – Planning and Preparation** | **Module 2** | Environment and Database Setup |
| **Phase 2 – Core Application Development** | **Module 3** | Authentication and User Management |
| **Phase 2 – Core Application Development** | **Module 4** | GPS, Interactive Maps and Geofencing |
| **Phase 2 – Core Application Development** | **Module 5** | SOS and Incident Response System |
| **Phase 3 – Safety Intelligence** | **Module 6** | Weather, Emergency Facilities and Rule-Based Risk Assessment |
| **Phase 3 – Safety Intelligence** | **Module 7** | Gemini AI Assistant and RAG |
| **Phase 4 – Agentic AI and Integration** | **Module 8** | ReAct Agent and Multi-Agent System |
| **Phase 4 – Agentic AI and Integration** | **Module 9** | Dashboard Integration and Notifications |
| **Phase 5 – Testing and Submission** | **Module 10** | Testing, Evaluation, Documentation and Optional Deployment |

---

*Status: Revised for simplified academic proof-of-concept scope. Zero application modules implemented.*
