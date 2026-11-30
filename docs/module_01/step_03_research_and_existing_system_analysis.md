# Module 1 — Step 1.3: Research and Existing System Analysis

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept (College Project)  
**Subject Alignment:** CSE473 – Large Language Models and Agentic AI  
**Document Status:** Revised & Corrected Module 1 Research Deliverable (Aligned with 10-Module Roadmap; Zero Code Implemented)  
**Date Compiled / Search Verified:** 2026-11-30  
**Approved Prerequisite (Unchanged):** [step_01_environment_audit.md](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473/docs/module_01/step_01_environment_audit.md)

---

## Revision Summary (Step 1.3 Corrections Applied)

- Corrected Browser Geolocation API `accuracy` confidence level to **95%** per the W3C Geolocation API specification (noting OS-level estimation differences such as Android's historical 68% definition and that reported accuracy is always an estimate).
- Clarified geofence hysteresis/debouncing reduce—but do not eliminate—every false alert, and clarified PostGIS `geometry` vs. `geography` distance units and boundary inclusion (`ST_Covers`, `ST_Contains`, `ST_DWithin`).
- Removed unsupported numeric performance claims and removed mandatory Random Forest / ML training experiments to match the finalized **rule-based risk engine**; retained ML/hazard literature strictly as background context.
- Clarified search-summary verification vs. directly inspected files, distinguished `NOT DOCUMENTED` from `VERIFIED ABSENT`, clarified RAG does not eliminate hallucinations, noted prompt delimiters alone do not stop prompt injection, replaced complex agent approval checkpoints with **read-only agent tools** + manual admin incident updates, added confirmed-success/confirmed-failure/unknown SOS outcomes with idempotent retries, simplified CSE473 syllabus alignment, and updated all module references to the **10-Module Roadmap**.

---

## 1. Executive Summary

This document synthesizes existing-system findings, geospatial/AI/LLM/agentic technology analysis, background academic literature, CSE473 syllabus alignment, technology justifications, and research-based risks for the **Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing**.

Nine existing systems (`ERSS 112`, `112 India`, `NDMA SACHET`, `IMD MAUSAM`, `Ministry of Tourism 1363 / Incredible India`, `Google Maps`, `Google Personal Safety`, `Life360`, and `GeoSure`) were investigated using online search summaries (`2026-11-30`). Official Indian platforms provide authoritative real-world emergency dispatch (`112`) or agency disaster warnings (`SACHET`, `IMD`) that an academic prototype cannot replicate. Our proposed system focuses strictly on a simplified, college-demonstrable web proof of concept integrating Leaflet/OpenStreetMap, PostGIS geofencing (with Demonstration Mode), internal optional-GPS SOS, rule-based risk explanation, FAISS + Sentence Transformers RAG over safety guidelines, and lightweight read-only LangGraph/ReAct agents—without claiming superiority over commercial or government systems.

---

## 2. Research Objectives

1. Investigate relevant Indian emergency/disaster systems and global safety apps using explicit evidence classifications (`VERIFIED PRESENT`, `VERIFIED ABSENT`, `PARTIALLY SUPPORTED`, `NOT DOCUMENTED`, `NOT APPLICABLE`, `UNVERIFIED`).
2. Verify core technical behaviors, limitations, and privacy constraints for Browser Geolocation, PostGIS, OSM/Nominatim/Overpass, Gemini API, RAG, and LangGraph ReAct agents.
3. Synthesize foundational academic publications as verified background context without fabricating metrics or full-text claims.
4. Justify the finalized 22-item college technology stack and map relevant concepts to CSE473 on the **10-Module Roadmap**.

---

## 3. Research Methodology

- **Search & Source Scope:** Queries executed via `search_web` (`2026-11-30`) targeting Government of India portals (`112.gov.in`, `sachet.ndma.gov.in`, `mausam.imd.gov.in`, `tourism.gov.in`, `ndma.gov.in`), standards (`w3.org`, `developer.mozilla.org`, `datatracker.ietf.org`), official project docs (`postgis.net`, `operations.osmfoundation.org`, `ai.google.dev`, `python.langchain.com`, `langchain-ai.github.io/langgraph`, `faiss.ai`, `sbert.net`), and peer-reviewed/preprint literature (`IEEE`, `ACM`, `ACL`, `NeurIPS`, `ICLR`, `Springer`, `Elsevier`, `arXiv`).
- **Evidence Verification Distinction:** Workspace local files were inspected directly; external websites and academic papers were verified via **online search summaries** (`search_web`) rather than full-text PDF downloads or direct HTTP scraping. Specific subpage links not directly returned in search snippets are marked **Partially Verified / Portal Root Verified** rather than invented.
- **Exclusion Rules:** Excluded unverified blogs, fabricated benchmarks, and unattributed capability claims. Features omitted from retrieved summaries are classified as `NOT DOCUMENTED`, never assumed absent.

---

## 4. Research Questions

- **RQ1:** What capabilities and platform/privacy limits characterize existing Indian emergency/disaster systems and commercial safety apps?
- **RQ2:** How do W3C/Browser Geolocation accuracy estimates, PostGIS `geography`/`geometry` functions, and hysteresis/debouncing affect practical web geofencing?
- **RQ3:** How can a simple Python rule-based engine communicate hazard indicators and `Unknown / Insufficient Data` honestly without ML training?
- **RQ4:** How can FAISS RAG + Gemini provide grounded, source-attributed safety guidance while acknowledging residual hallucination and prompt-injection risks?
- **RQ5:** How can read-only LangGraph ReAct multi-agent tools support informational safety queries while keeping SOS deterministic and administrator-controlled?

---

## 5. Existing Tourist Safety Systems

| System | Developer & Official URL | Purpose & Platforms | Location & Geofencing | Emergency, Weather & AI Notes | Evidence-Based Limitations & Privacy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Google Maps (SOS & Crisis Alerts)** [1], [2] | Google LLC (`https://support.google.com/maps`, `https://crisisresilience.google`) | Navigation & crisis awareness. Web, Android, iOS (`VERIFIED PRESENT`). | Live navigation GPS (`VERIFIED PRESENT`). Crisis perimeters/rerouting (`PARTIALLY SUPPORTED` — system-driven, not custom user/admin PostGIS zones). | Advises dialing `911`/`112` instead of dispatch (`VERIFIED ABSENT` for direct rescue dispatch). Flood, wildfire, earthquake, cyclone layers + AI hazard forecasting (`VERIFIED PRESENT`). | Alerts may not display for broad queries or outside warning zones; relies on external official alerts [1], [2]. |
| **Google Personal Safety** [3], [4] | Google LLC (`https://support.google.com/pixelphone`, `https://support.google.com/android`) | Mobile personal SOS & check-ins. Native Android/Pixel (`VERIFIED PRESENT`); standalone web portal (`VERIFIED ABSENT`). | Emergency Sharing live location (`VERIFIED PRESENT`). Geofencing (`NOT DOCUMENTED`). | Hardware SOS (5x power), `911`/emergency calls, Safety Check timer, Crisis Alerts (`VERIFIED PRESENT`); Pixel Car Crash Detection (`PARTIALLY SUPPORTED`). | Hardware/Android-dependent; unavailable as a cross-platform web app [3], [4]. |
| **Life360** [5], [6] | Life360, Inc. (`https://www.life360.com`, `https://support.life360.com`) | Family/circle tracking & alerts. Android/iOS (`VERIFIED PRESENT`); web portal (`NOT DOCUMENTED`). | Opt-in GPS sharing (`VERIFIED PRESENT`). Custom "Place Alerts" geofencing (`PARTIALLY SUPPORTED` — expanded places paid). | SOS button with 10s countdown; 24/7 dispatch only in paid tiers & select countries excluding India (`PARTIALLY SUPPORTED`). Weather/AI assistant (`NOT DOCUMENTED`). | *The Markup* (2021) documented prior precise location data sales to brokers before policy shifts; API scraping incident also occurred [6]. |
| **MoT 24x7 Helpline (1363) & Incredible India App** [7], [8] | Ministry of Tourism, Govt. of India (`https://tourism.gov.in/`) | Multilingual tourist helpline & approved travel directory. Voice `1800-11-1363`/`1363`, Web, Android/iOS (`VERIFIED PRESENT`). | Location tracking & geofencing (`NOT DOCUMENTED`). | 24x7 helpline in 12 languages connecting callers to authorities when needed (`VERIFIED PRESENT`). Weather/AI (`NOT DOCUMENTED`). | Voice helpline and travel guide focus rather than interactive geofencing or RAG chat [7], [8]. |
| **GeoSure** [9] | GeoSure (`https://www.geosure.ai`) | Hyper-local neighborhood safety scores (`GeoSafeScores`). Mobile app & enterprise API/MCP (`VERIFIED PRESENT`). | Location tracking & geofencing (`NOT DOCUMENTED`). | Multi-category risk scores and enterprise MCP integrations (`VERIFIED PRESENT`); SOS/weather (`NOT DOCUMENTED`). | Proprietary scoring methodology; commercial/enterprise focus rather than open-source academic prototype [9]. |

---

## 6. Emergency Response and Disaster Management Systems

| System | Developer & Official URL | Purpose & Platforms | Location & Geofencing | Emergency, Weather & AI Notes | Role Relative to Academic Prototype |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ERSS 112 India** [10] | Ministry of Home Affairs, Govt. of India (`https://112.gov.in`) | Unified Police/Fire/Health/Disaster dispatch. Voice `112`, hardware panic shortcuts, SMS, email, web, mobile app across 36 States/UTs (`VERIFIED PRESENT`). | Caller/app GPS routed to State PSAPs (`VERIFIED PRESENT`). CAD unit/volunteer proximity (`PARTIALLY SUPPORTED`). | Official real-world Computer-Aided Dispatch (`VERIFIED PRESENT`). AI/RAG (`NOT DOCUMENTED`). | Authoritative real-world dispatch; our prototype **cannot** connect to ERSS `112` and must advise Indian users to dial `112` for real emergencies [10]. |
| **112 India Mobile App** [11] | Ministry of Home Affairs (`https://112.gov.in`) | Digital ERSS companion. Android/iOS (`VERIFIED PRESENT`); web (`NOT DOCUMENTED`). | On-request Trip Tracking & SOS GPS (`VERIFIED PRESENT`). Proximity `SHOUT` volunteer alert (`PARTIALLY SUPPORTED`). | One-touch SOS + automatic `112` voice call + SHOUT (`VERIFIED PRESENT`). Weather/AI (`NOT DOCUMENTED`). | Requires phone-number OTP registration and native mobile install [11]. |
| **NDMA SACHET** [12] | NDMA & C-DOT (`https://sachet.ndma.gov.in`, `https://www.ndma.gov.in`) | Pan-India CAP geo-targeted disaster alerts. Web, Android/iOS, SMS, Cell Broadcast, browser alerts, RSS (`VERIFIED PRESENT`). | Geo-targeted disaster alert zones (`VERIFIED PRESENT`). | Aggregates IMD, CWC, INCOIS, DGRE, FSI & SDMA alerts in regional languages (`VERIFIED PRESENT`). Two-way SOS dispatch (`VERIFIED ABSENT` / `NOT APPLICABLE`). AI (`NOT DOCUMENTED`). | Authoritative one-way warning portal; complements rather than competes with our academic Q&A/geofence demo [12]. |
| **IMD MAUSAM** [13] | India Meteorological Dept. (`https://mausam.imd.gov.in`) | Forecasts, nowcasts, radar/satellite & color-coded warnings (Green/Yellow/Orange/Red). Web, Android/iOS, UMANG (`VERIFIED PRESENT`). | District/subdivision warning selection (`NOT DOCUMENTED` for custom polygons). | Severe weather warnings & nowcasts (`VERIFIED PRESENT`). SOS (`NOT APPLICABLE`). AI (`NOT DOCUMENTED`). | Authoritative Indian weather reference; lacks user geofences, SOS, or RAG assistant [13]. |

---

## 7. Geofencing and Geospatial Technology Review

- **Browser Geolocation API & Accuracy Estimation:** Uses `navigator.geolocation` (`getCurrentPosition`, `watchPosition`, `clearWatch`) strictly in **secure contexts (`HTTPS` in deployment, `localhost` in dev)** with explicit user permission [14], [15]. Per the **W3C Geolocation API specification**, `GeolocationCoordinates.accuracy` represents the horizontal radius of uncertainty in meters that **should correspond to a 95% confidence level** (roughly 19 of 20 readings within the circle) [14]. However, host OS location engines vary (for example, Android's underlying location APIs historically defined accuracy at a 68% confidence level), and browser coordinates can come from GPS, Wi-Fi, cell towers, or IP routing [14], [15]. Therefore, **reported GPS accuracy is always an estimate**, never a guarantee.
- **Browser Background Limitations:** Browsers throttle or pause `watchPosition` callbacks and JS timers when tabs are hidden/backgrounded or mobile screens lock [15]. Continuous background tracking is unsupported and out of scope.
- **Circular & Polygon Geofencing, Point-in-Polygon & Haversine:** Circular geofences check radial distance from a center; polygon geofences model arbitrary GeoJSON rings. Haversine computes great-circle spherical distances cleanly in Python/JS as an approximation, while **PostGIS** performs authoritative spatial checks [16].
- **PostGIS (`EPSG:4326`, `geometry` vs. `geography`, `ST_Contains`, `ST_Covers`, `ST_DWithin`):**
  - `EPSG:4326` stores WGS-84 longitude/latitude coordinates.
  - **`geometry`** uses planar calculations in the SRID's units (degrees for unprojected `4326`, which distorts distances/areas across latitudes); **`geography`** performs geodetic calculations on the WGS-84 spheroid with **distances in meters** [16].
  - **Boundary Inclusion:** `ST_Contains` checks interior containment strictly (points lying exactly on the polygon boundary return `FALSE`) and lacks native `geography` polygon support; **`ST_Covers(geographyA, geographyB)`** returns `TRUE` for interior **and boundary** points on `geography` [16]. **`ST_DWithin(geog1, geog2, distance_meters)`** leverages `GIST` spatial indexes for meter-accurate circular geofencing [16].
- **GPS Drift, Boundary Oscillation, Debouncing & Hysteresis:** Noisy fixes near a boundary cause repeated enter/exit toggles [17]. Applying accuracy cutoffs, spatial hysteresis margins, and time-based debouncing **reduces duplicate or spurious alerts, but does not eliminate every false alert** under severe GPS drift or indoor multipath errors.
- **OpenStreetMap, Leaflet.js, Nominatim & Overpass API:** Leaflet.js renders OSM raster tiles (`tile.openstreetmap.org`, requiring HTTPS, `User-Agent`/`Referer`, caching, attribution, and no bulk scraping) [18], [19]. **Nominatim** provides reverse geocoding under strict OSMF limits (**max 1 request/sec**, custom `User-Agent`, caching) [20]. **Overpass API** queries nearby `hospital`/`police` amenities on public instances with query timeouts and load limits [21]; empty OSM results **never prove no facility exists**.

---

## 8. AI and Machine Learning Review (Simplified Scope)

- **Selected Approach — Explainable Python Rule-Based Engine (Module 6):** Evaluates transparent rules over demonstration geofence status, available OpenWeatherMap weather conditions, and clearly labelled sample hazard indicators to produce `Low`, `Moderate`, `High`, or `Unknown / Insufficient Data` with human-readable factor explanations.
- **Why ML Model Training Is Not Required:** Supervised algorithms such as **Random Forest** [22] require verified, non-leaky labelled datasets (requiring spatial/temporal block cross-validation [23] and calibration) and are sensitive to missing data and label noise. In a college proof of concept without verified individual tourist-risk labels, **forcing supervised ML training risks invalid claims**. Therefore, Random Forest and deep learning training are **removed from mandatory scope**, and academic hazard-ML literature [22], [23], [24] is retained strictly as background context.

| Approach | Required Data | Interpretability | Laptop Compute | Project Role |
| :--- | :--- | :--- | :--- | :--- |
| **Simple Rule-Based Engine** | Demo geofence state, optional OWM weather, sample rules | **High** (transparent factor list) | Very low (CPU) | **Selected & Finalized (Module 6)** |
| **Logistic Regression / Decision Trees** | Clean labelled tabular data | High | Very low (CPU) | Background comparison only (Not required) |
| **Random Forest / Gradient Boosting** | Verified labelled hazard dataset | Medium | Low–Moderate (CPU) | **Not Required** (Removed from mandatory scope) |
| **Deep Learning** | Large labelled spatiotemporal datasets | Low (black-box) | High (GPU preferred) | **Not Suitable / Out of Scope** |

---

## 9. LLM and RAG Review

- **LLM Fundamentals & Google Gemini (`google-genai`):** Transformer models process subword tokens via self-attention [25]. The official `google-genai` Python SDK supports Pydantic-typed structured outputs and typed function calling via server-side `GEMINI_API_KEY` [26].
- **RAG Pipeline (LangChain, Sentence Transformers, FAISS):** Curated safety guidelines are split into chunks, embedded locally using Siamese Sentence-BERT (`sentence-transformers`) [27], and indexed in local **FAISS** (`faiss-cpu`) for vector similarity search [28].
- **Grounding, Sufficiency & Honest Limits:**
  - Retrieved chunks are checked against relevance/sufficiency thresholds; when insufficient, the assistant states uncertainty (`Safe Abstention`).
  - **RAG mitigates—but does NOT eliminate—hallucinations** [29], [30], [31]. Models can still misinterpret retrieved text or extrapolate unsupported details.
  - **Prompt Injection:** Indirect Prompt Injection (IPI) can hide malicious instructions inside retrieved text or external tool outputs [32]. **Prompt delimiters alone do not prevent prompt injection**; retrieved text and tool outputs must be treated as untrusted data alongside strict schema validation, read-only tools, and output constraints.
  - **Privacy:** Never send unnecessary precise tourist coordinates or personal details to free-tier Gemini requests.

---

## 10. Agentic AI and Multi-Agent Systems Review

- **ReAct & Tool Calling:** The **ReAct** loop interleaves reasoning steps with external tool calls (`Observation`) to ground responses in live/structured data [33].
- **LangGraph Lightweight Multi-Agent Coordination:** **LangGraph** orchestrates stateful agent graphs [34]: a **Supervisor** coordinates **Safety Agent** (location/weather/geofence/risk), **Knowledge Agent** (FAISS RAG), and **Incident Support Agent** (facilities & authorized incident status). Multi-agent graphs improve modularity for demonstration, though **multi-agent systems are not inherently superior to single-agent loops** and introduce extra latency/LLM calls if overused [35].
- **Simplified Safety Controls (Read-Only Tools & Manual Admin Updates):**
  - **All 8 agent tools are strictly read-only** (`get_location`, `get_weather`, `find_hospitals`, `find_police_stations`, `check_geofence`, `get_risk_level`, `search_knowledge_base`, `get_incident_status`).
  - Agents **cannot** dispatch emergency services, create SOS records, or modify incident statuses; incident updates are performed **manually by administrators** via normal authorized APIs.
  - **Basic Execution Summaries:** Log only tool names, sanitized inputs/results, status, duration, and errors—**never private model reasoning traces or secrets**.
- **SOS Independence & Retry Reliability:** Deterministic SOS submission bypasses Gemini/RAG/agents completely. Because network drops can leave clients unsure whether a submission succeeded, the design distinguishes **confirmed success**, **confirmed failure**, and **unknown submission outcome**, using **basic idempotent retry handling** (`idempotency_key`) to prevent duplicate records.

---

## 11. Academic Literature Review (Background Context)

*(Verified via `search_web` summaries on `2026-11-30`; access depth is `Abstract / Metadata via search summary`. Foundational works plus background hazard/geofencing references are retained concisely.)*

1. **Vaswani et al. (2017)** — *"Attention Is All You Need"*, *NeurIPS 30*, DOI: `10.48550/arXiv.1706.03762` (Peer-reviewed). Foundation of Transformer self-attention underlying Gemini and BERT embeddings.
2. **Lewis et al. (2020)** — *"Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks"*, *NeurIPS 33*, DOI: `10.48550/arXiv.2005.11401` (Peer-reviewed). Establishes dense retrieval + seq2seq generation (Module 7 RAG basis).
3. **Reimers & Gurevych (2019)** — *"Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks"*, *EMNLP-IJCNLP*, DOI: `10.18653/v1/D19-1410` (Peer-reviewed). Efficient dense embeddings powering `sentence-transformers`.
4. **Johnson, Douze, & Jégou (2021)** — *"Billion-Scale Similarity Search with GPUs"*, *IEEE Trans. Big Data*, DOI: `10.1109/TBDATA.2019.2921572` (Peer-reviewed). Underlies FAISS dense vector indexing.
5. **Yao et al. (2023)** — *"ReAct: Synergizing Reasoning and Acting in Language Models"*, *ICLR*, DOI: `10.48550/arXiv.2210.03629` (Peer-reviewed). Basis for Module 8 ReAct tool-calling loop.
6. **Greshake et al. (2023)** — *"Not what you've signed up for: Compromising Real-World LLM-Integrated Applications with Indirect Prompt Injection"*, *ACM AISec@CCS*, DOI: `10.1145/3605764.3623985` (Peer-reviewed). Demonstrates indirect injection risks in retrieved/external data, motivating read-only tools.
7. **Gao et al. (2023)** — *"Retrieval-Augmented Generation for Large Language Models: A Survey"*, `arXiv:2312.10997` (**Preprint**). Guides chunking, context relevance, and faithfulness checks.
8. **Huang et al. (2025)** — *"A Survey on Hallucination in Large Language Models"*, *ACM TOIS*, DOI: `10.1145/3703155` (Peer-reviewed). Confirms hallucinations cannot be eliminated completely by RAG alone.
9. **Wang et al. (2024)** — *"A Survey on Large Language Model based Autonomous Agents"*, *Frontiers of Computer Science*, `arXiv:2308.11432` (Peer-reviewed). Surveys memory, planning, tool misuse, and evaluation.
10. **Wu et al. (2023)** — *"AutoGen: Enabling Next-Gen LLM Applications via Multi-Agent Conversation"*, `arXiv:2308.08155` (**Preprint**). Multi-agent conversation design reference.
11. **Reclus & Drouard (2009)** — *"Geofencing for fleet & freight management"*, *IEEE ITST*, DOI: `10.1109/ITST.2009.5399328` (Peer-reviewed). Background on virtual perimeters and GPS boundary jitter.
12. **Breiman (2001)**, **Roberts et al. (2017)**, & **Merghadi et al. (2020)** — *Machine Learning* (`10.1023/A:1010933404324`), *Ecography* (`10.1111/ecog.02881`), *Earth-Science Reviews* (`10.1016/j.earscirev.2020.103225`) (Peer-reviewed). Background context explaining why spatial leakage and label requirements make supervised hazard ML unsuitable without verified datasets.
13. **Amodei et al. (2016)** — *"Concrete Problems in AI Safety"*, `arXiv:1606.06565` (**Preprint**). Supports bounding autonomous actions via read-only tools.

---

## 12. Existing System Comparison Matrix

*(All proposed system features are marked **`PROPOSED`**. Official Indian systems offer real-world dispatch/warnings that this academic prototype does not replicate.)*

| Feature | ERSS 112 [10] | 112 India [11] | SACHET [12] | IMD [13] | MoT 1363 [7] | Google Maps [1] | Personal Safety [3] | Life360 [5] | GeoSure [9] | **Proposed Prototype** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Responsive Web** | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `PARTIALLY SUPPORTED` | `VERIFIED PRESENT` | `VERIFIED ABSENT` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | **`PROPOSED`** |
| **Native Mobile App** | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED ABSENT` (Out of Scope) |
| **Location Detection** | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `NOT DOCUMENTED` | **`PROPOSED`** (Consent + Demo Mode) |
| **Geofencing** | `PARTIALLY SUPPORTED` | `PARTIALLY SUPPORTED` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `VERIFIED PRESENT` | `NOT DOCUMENTED` | **`PROPOSED`** (PostGIS Demo Zones) |
| **Emergency Facilities** | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT APPLICABLE` | `NOT DOCUMENTED` | `VERIFIED PRESENT` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | **`PROPOSED`** (Overpass API) |
| **Weather Info** | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `NOT DOCUMENTED` | `PARTIALLY SUPPORTED` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | **`PROPOSED`** (OWM) |
| **Rule-Based Risk** | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `PARTIALLY SUPPORTED` | **`PROPOSED`** (Illustrative) |
| **Internal SOS** | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `VERIFIED ABSENT` | `NOT APPLICABLE` | `VERIFIED PRESENT` | `VERIFIED ABSENT` | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `NOT DOCUMENTED` | **`PROPOSED`** (Internal Only) |
| **Live Dispatch** | **`VERIFIED PRESENT`** | **`VERIFIED PRESENT`** | `NOT APPLICABLE` | `NOT APPLICABLE` | `PARTIALLY SUPPORTED` | `VERIFIED ABSENT` | `VERIFIED PRESENT` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | **`VERIFIED ABSENT`** |
| **Admin Portal** | `VERIFIED PRESENT` | `VERIFIED PRESENT` | `NOT APPLICABLE` | `NOT APPLICABLE` | `PARTIALLY SUPPORTED` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT DOCUMENTED` | **`PROPOSED`** |
| **Gemini + RAG** | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `PARTIALLY SUPPORTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | **`PROPOSED`** |
| **Read-Only Agents** | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `NOT DOCUMENTED` | `PARTIALLY SUPPORTED` | **`PROPOSED`** (LangGraph ReAct) |

---

## 13. Research Gap and Proposed Contributions

- **Observation & Academic Gap:** Official emergency/warning apps provide real-world dispatch or disaster alerts, while commercial tools target native mobile OSes or proprietary risk scores. For a B.Tech CSE473 project, there is clear educational value in combining responsive browser mapping, PostGIS demonstration geofencing, internal idempotent SOS, explainable rule-based risk, FAISS RAG, and read-only LangGraph ReAct agents in one transparent codebase.
- **Proposed Contribution:** An academic proof of concept demonstrating and evaluating these components together safely on local free-tier resources—without claiming superiority, commercial novelty, or real-world emergency efficacy.

---

## 14. Technology Selection Justification (10-Module Roadmap)

| Technology | Purpose | Status / License | Windows Notes | Official Docs | Module |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **React + Vite + Tailwind CSS** | Responsive SPA UI | Open-source (MIT) | Use `npm.cmd` | [react.dev](https://react.dev/) / [vite.dev](https://vite.dev/) / [tailwindcss.com](https://tailwindcss.com/docs) | M2–M4, M9 |
| **Leaflet.js + OpenStreetMap** | Interactive web map & tiles | OSS (BSD-2) / ODbL | Respect OSMF tile caching | [leafletjs.com](https://leafletjs.com/) / [osmfoundation.org](https://operations.osmfoundation.org/policies/tiles/) | M4 |
| **Python + FastAPI + Pydantic** | REST/WS API & schema validation | Open-source (MIT) | Use `.venv` (`Scripts\python.exe`) | [fastapi.tiangolo.com](https://fastapi.tiangolo.com/) / [docs.pydantic.dev](https://docs.pydantic.dev/) | M2–M10 |
| **PostgreSQL + PostGIS + SQLAlchemy + Alembic** | Relational + spatial DB & migrations | Open-source | Install PG + PostGIS pre-M2 | [postgresql.org](https://www.postgresql.org/docs/) / [postgis.net](https://postgis.net/documentation/) / [sqlalchemy.org](https://www.sqlalchemy.org/) | M2, M4–M5 |
| **Nominatim & Overpass API** | Geocoding & nearby POIs | Free public OSM APIs | 1 req/s limit; timeout handling | [nominatim.org](https://nominatim.org/release-docs/latest/) / [overpass-api.de](https://overpass-api.de/) | M4, M6 |
| **OpenWeatherMap** | Current weather context | Proprietary (Free-tier) | Server-side `.env` key | [openweathermap.org](https://openweathermap.org/api) | M6 |
| **Google Gemini (`google-genai`)** | LLM responses & tool calling | Proprietary (Free-tier) | Server-side `.env` key | [ai.google.dev](https://ai.google.dev/) | M7–M8 |
| **LangChain + Sentence Transformers + FAISS** | Chunking, local embeddings & vector search | Open-source | Manage ~16 GB RAM & OneDrive | [python.langchain.com](https://python.langchain.com/) / [sbert.net](https://www.sbert.net/) / [faiss.ai](https://faiss.ai/) | M7 |
| **LangGraph + ReAct** | Stateful read-only multi-agent orchestration | Open-source (MIT) | Runs in `.venv` | [langchain-ai.github.io/langgraph](https://langchain-ai.github.io/langgraph/) | M8 |
| **WebSockets + Git/GitHub + Pytest** | Live alerts, VCS & backend testing | Open standards / OSS | `.gitignore` for `.env`/`.venv` | [datatracker.ietf.org](https://datatracker.ietf.org/doc/html/rfc6455) / [git-scm.com](https://git-scm.com/doc) | M2, M9–M10 |

---

## 15. Simplified CSE473 Syllabus Alignment

*(The CSE473 syllabus serves as a conceptual reference; standalone advanced topics like LoRA, quantization, and Q-learning are not required in this application.)*

| Unit | Referenced Concepts | Role in Proposed College Prototype |
| :--- | :--- | :--- |
| **Unit I** | Transformers, tokenization, attention, agent perception/action | Conceptual foundation for Gemini & SBERT embeddings; agent tool inputs/outputs (M7–M8). |
| **Unit II** | Prompt engineering, zero/few-shot prompting, structured function calling, memory/planning | Grounded system prompts, Pydantic tool schemas, LangGraph session state (M7–M8). |
| **Unit IV** | RAG, embeddings, chunking, vector search, multi-agent coordination | Sentence Transformers + FAISS RAG + Supervisor/Safety/Knowledge/Incident agents (M7–M8). |
| **Unit V** | ReAct, LangChain tools, agent workflows | ReAct tool selection over 8 strictly read-only tools (M8). |
| **Unit VI** | Evaluation, AI safety, guardrails | RAG source attribution, abstention, prompt-injection testing, read-only tool limits (M10). |

---

## 16. Research-Based Risks and Mitigations

| Risk | Potential Impact | Proposed Mitigation (Not Implemented) | Target Module |
| :--- | :--- | :--- | :--- |
| **GPS Drift & Accuracy Estimates** | Boundary oscillation alerts near geofence edges | Apply accuracy threshold, hysteresis/debouncing, and Demo Mode for reliable demos | M4 |
| **Browser Background Throttling** | Updates stop when tab is hidden or screen locked | Explicit foreground-only notice + start/stop controls | M4 |
| **External API Outages / Rate Limits** | Weather, Nominatim, Overpass, or Gemini fails | Timeouts, caching, fallback messages, deterministic SOS independence | M5–M8 |
| **Hallucinations & Prompt Injection** | Misleading safety text or untrusted doc hijacking | Sufficiency threshold, abstention, citations, untrusted data isolation, read-only tools | M7–M8, M10 |
| **SOS Network Drop / Retries** | Duplicate SOS or uncertain submission status | `idempotency_key`, explicit confirmed/failed/unknown UI states + `112` reminder | M5 |
| **False Dispatch / Validation Assumptions** | Users mistake prototype for `112` or validated ML | Prominent academic/demo banners and illustrative-risk disclaimers | M5–M6, M9 |
| **Privacy Leakage / Weak Admin Auth** | Coordinate/key exposure or unauthorized admin access | Server-side `.env`, restricted admin accounts, redacted tool summaries | M2–M3, M7–M8 |
| **Hardware & OneDrive Conflicts** | RAM contention or OneDrive file locking | Lightweight CPU embeddings (`all-MiniLM-L6-v2`), monitor sync | M2, M7 |

---

## 17. Research Limitations and Unresolved Questions

- Online verification relied on `search_web` summaries (`2026-11-30`) rather than full-text paywalled PDFs; specific subpage URLs not directly observed are marked as portal root URLs or pending verification.
- Exact hysteresis radius and FAISS chunk-size parameters remain to be tuned empirically during Modules 4, 7, and 10.

---

## 18. References and Source Verification Register

*(All URLs accessed/verified via `search_web` summaries on `2026-11-30`.)*

[1] Google LLC, "Crisis-related alerts in Google Maps," *Google Support*, https://support.google.com/maps (Portal/Support verified via search summary).  
[2] Google LLC, "Google Crisis Resilience & Public Alerts," https://crisisresilience.google | https://www.google.org/publicalerts (Verified via search summary).  
[3] Google LLC, "Google Pixel Personal Safety," https://support.google.com/pixelphone (Verified via search summary).  
[4] Google LLC, "Android Emergency SOS & Personal Safety," https://support.google.com/android (Verified via search summary).  
[5] Life360, Inc., "Life360 Features & Help," https://www.life360.com | https://support.life360.com (Verified via search summary).  
[6] The Markup, "Life360 Location Data Investigation (Dec 2021)," https://themarkup.org (Verified via search summary).  
[7] Ministry of Tourism, Govt. of India, "24x7 Tourist Helpline (1800-11-1363 / 1363) & Guidelines," https://tourism.gov.in/ (Portal verified via search summary).  
[8] Press Information Bureau (PIB), "Incredible India App & Safe Tourism," https://pib.gov.in (Verified via search summary).  
[9] GeoSure, "GeoSafeScores Platform," https://www.geosure.ai (Verified via search summary).  
[10] Ministry of Home Affairs, Govt. of India, "Emergency Response Support System (ERSS 112)," https://112.gov.in (Portal verified via search summary).  
[11] Ministry of Home Affairs, Govt. of India, "112 India Mobile Application," https://112.gov.in (Verified via search summary).  
[12] NDMA & C-DOT, "SACHET National Disaster Alert Portal & NDMA Guidelines," https://sachet.ndma.gov.in | https://www.ndma.gov.in (Portals verified via search summary).  
[13] India Meteorological Department, "MAUSAM Weather Portal & Warning Codes," https://mausam.imd.gov.in (Portal verified via search summary).  
[14] W3C, "Geolocation API Specification (95% confidence level for `accuracy`)," https://www.w3.org/TR/geolocation/ (Verified via search summary).  
[15] MDN Web Docs, "Geolocation API," https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API (Verified via search summary).  
[16] PostGIS Project, "PostGIS Documentation (`geography`, `ST_Covers`, `ST_DWithin`)," https://postgis.net/documentation/ (Verified via search summary).  
[17] F. Reclus & K. Drouard, "Geofencing for fleet & freight management," *IEEE ITST*, 2009, DOI: `10.1109/ITST.2009.5399328`.  
[18] Leaflet, https://leafletjs.com/ | [19] OSMF Tile Policy, https://operations.osmfoundation.org/policies/tiles/ | [20] OSMF Nominatim Policy, https://operations.osmfoundation.org/policies/nominatim/ | [21] Overpass API, https://overpass-api.de/.  
[22] L. Breiman, "Random Forests," *Machine Learning*, 2001, DOI: `10.1023/A:1010933404324`.  
[23] D. R. Roberts et al., "Cross-validation strategies for temporal/spatial data," *Ecography*, 2017, DOI: `10.1111/ecog.02881`.  
[24] A. Merghadi et al., "ML methods for landslide susceptibility," *Earth-Science Reviews*, 2020, DOI: `10.1016/j.earscirev.2020.103225`.  
[25] A. Vaswani et al., "Attention Is All You Need," *NeurIPS*, 2017, DOI: `10.48550/arXiv.1706.03762`.  
[26] Google AI for Developers, "Google GenAI SDK (`google-genai`)," https://ai.google.dev/.  
[27] N. Reimers & I. Gurevych, "Sentence-BERT," *EMNLP*, 2019, DOI: `10.18653/v1/D19-1410`.  
[28] J. Johnson et al., "Billion-Scale Similarity Search with GPUs," *IEEE TBD*, 2021, DOI: `10.1109/TBDATA.2019.2921572`.  
[29] P. Lewis et al., "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks," *NeurIPS*, 2020, DOI: `10.48550/arXiv.2005.11401`.  
[30] Y. Gao et al., "RAG for LLMs: A Survey," `arXiv:2312.10997` (Preprint).  
[31] L. Huang et al., "A Survey on Hallucination in LLMs," *ACM TOIS*, 2025, DOI: `10.1145/3703155`.  
[32] K. Greshake et al., "Indirect Prompt Injection," *ACM AISec@CCS*, 2023, DOI: `10.1145/3605764.3623985`.  
[33] S. Yao et al., "ReAct," *ICLR*, 2023, DOI: `10.48550/arXiv.2210.03629`.  
[34] LangChain AI, "LangGraph," https://langchain-ai.github.io/langgraph/ | LangChain, https://python.langchain.com/.  
[35] L. Wang et al., "Survey on LLM Autonomous Agents," *FCS*, 2024 (`arXiv:2308.11432`) | Q. Wu et al., "AutoGen," `arXiv:2308.08155` (Preprint) | D. Amodei et al., "Concrete Problems in AI Safety," `arXiv:1606.06565` (Preprint).

---

## 19. Step 1.3 Acceptance Criteria

| Criterion | Status | Evidence |
| :--- | :--- | :--- |
| Corrected Geolocation confidence (95% W3C estimate) & hysteresis/PostGIS notes | `PASS` | Section 7 |
| Removed mandatory ML training & unsupported metrics; simplified CSE473 alignment | `PASS` | Sections 8, 11, 15 |
| Clarified RAG hallucination limits, delimiter limits & read-only agent tools | `PASS` | Sections 9–10 |
| Added SOS outcome states & idempotent retry guidance; updated to 10-Module Roadmap | `PASS` | Sections 10, 14–16 |

---

## 20. Final Completion Status

**Status: `COMPLETED`** (Revised Step 1.3 aligned with 10-Module Roadmap).
