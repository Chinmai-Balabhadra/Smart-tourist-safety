# Module 1 — Step 1.6: Dataset and External API Analysis

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept  
**Subject Alignment:** CSE473 – Large Language Models and Agentic AI  
**Document Status:** Module 1 Data & API Specification (No datasets downloaded, no seed files created, no API keys generated)  
**Target Roadmap:** 10-Module Roadmap

---

## 1. Scope Clarification on Datasets and ML

Per the finalized project scope, **machine learning model training (e.g., Random Forest, deep learning) and large-scale historical dataset pipelines are NOT required**. Instead, the project uses:
1. Small, clearly labelled **demonstration data** created during future implementation modules (Modules 4–6) to validate geofencing, risk rules, and internal SOS flows.
2. A compact, curated collection of **5–15 authoritative Indian safety documents** for the FAISS + Sentence Transformers RAG knowledge base (Module 7).
3. Six free/open external APIs configured safely for local development.

---

## 2. Required Demonstration Data (Planned for Future Modules)

> **Important:** No actual JSON/SQL seed files are created during Module 1. All demonstration data created in Modules 4–6 must carry explicit demonstration labels so it is never mistaken for verified live government advisories.

| Demonstration Data Type | Planned Sample Scope (Future Modules) | Purpose | Labelling & Separation Rule | Target Module |
| :--- | :--- | :--- | :--- | :--- |
| **Sample Circular Geofences** | 3–5 small circular zones (e.g., simulated caution zone, simulated restricted zone) across diverse sample Indian coordinates | Demonstrate PostGIS `ST_DWithin` distance geofencing and entry/exit alerts | Tagged `is_demo = true`, `zone_category = "demonstration"` in UI & DB | Module 4 |
| **Sample Polygon Geofences** | 2–3 GeoJSON polygons (`EPSG:4326`) representing simulated flood/terrain boundary examples | Demonstrate PostGIS `ST_Covers` polygon containment | Tagged `is_demo = true`; visually styled distinctly as Demo Zones | Module 4 |
| **Simulated Tourist Locations** | 4–6 sample coordinate presets + step-by-step path waypoints across multiple Indian regions | Power **Demonstration Mode** movement into/out of geofences reliably indoors | Explicitly marked `source = "simulated_demo"` (never mixed silently with real GPS) | Module 4 |
| **Sample Incident Records** | 3–5 demonstration SOS incident records (`Reported`, `Acknowledged`, `In Progress`, `Resolved`) | Populate Admin & Tourist incident history views for evaluation | Marked `is_demo = true`; internal DB records only | Module 5 |
| **Demonstration Risk Rules** | Transparent Python rules combining demo geofence state (`Inside High/Caution Zone`), OpenWeatherMap conditions (heavy rain, thunderstorm, extreme heat), and sample zone indicators | Drive explainable rule-based classifications (`Low`, `Moderate`, `High`, `Unknown / Insufficient Data`) | Output includes explicit note: *"Illustrative academic rule-based indicator, not a validated prediction"* | Module 6 |

---

## 3. Required RAG Knowledge Base Documents (Authoritative Indian Sources)

The following **10 authoritative public safety documents/resources** from official Government of India bodies are planned for the Module 7 RAG knowledge base. Exact portal URLs were verified via `search_web` on `2026-11-30`; direct PDF subpage URLs were not guessed and are marked for capture during Module 7 document download.

| # | Exact Document / Resource Title | Responsible Organization | Verified Source URL | Download URL Status | Intended KB Category | Usage / Licensing Considerations | Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | *National Disaster Management Guidelines on Management of Floods* (Jan 2008) | NDMA, Govt. of India | `https://www.ndma.gov.in` | Hosted under NDMA Guidelines/Publications section (deep PDF URL pending Module 7 capture) | Flood Safety | Public govt. policy guideline; cite NDMA & publication year | Verified Title & Portal (`search_web`) |
| 2 | *National Disaster Management Guidelines on Management of Urban Flooding* (Sep 2010) | NDMA, Govt. of India | `https://www.ndma.gov.in` | Hosted under NDMA Guidelines/Publications section (deep PDF URL pending Module 7 capture) | Flood Safety | Public govt. policy guideline; cite NDMA | Verified Title & Portal (`search_web`) |
| 3 | *National Disaster Management Guidelines on Management of Landslides and Snow Avalanches* (Jun 2009) | NDMA, Govt. of India | `https://www.ndma.gov.in` | Hosted under NDMA Guidelines/Publications section (deep PDF URL pending Module 7 capture) | Landslide Safety | Public govt. policy guideline; cite NDMA | Verified Title & Portal (`search_web`) |
| 4 | *National Landslide Risk Management Strategy* (Sep 2018) | NDMA, Govt. of India | `https://www.ndma.gov.in` | Hosted under NDMA Guidelines/Publications section (deep PDF URL pending Module 7 capture) | Landslide Safety | Public govt. strategy document; cite NDMA | Verified Title & Portal (`search_web`) |
| 5 | *National Disaster Management Guidelines on Management of Earthquakes* (Apr 2007) | NDMA, Govt. of India | `https://www.ndma.gov.in` | Hosted under NDMA Guidelines/Publications section (deep PDF URL pending Module 7 capture) | Earthquake Safety | Public govt. policy guideline; cite NDMA | Verified Title & Portal (`search_web`) |
| 6 | *Guidelines on Management of Glacial Lake Outburst Floods (GLOFs)* (Oct 2020) | NDMA, Govt. of India | `https://www.ndma.gov.in` | Hosted under NDMA Guidelines/Publications section (deep PDF URL pending Module 7 capture) | Flood / Mountain Hazard Safety | Public govt. policy guideline; cite NDMA | Verified Title & Portal (`search_web`) |
| 7 | *NDMA Hazard Do's and Don'ts (Floods, Earthquakes, Landslides, Heatwaves, Lightning)* | NDMA / SACHET, Govt. of India | `https://www.ndma.gov.in` \| `https://sachet.ndma.gov.in` | Web/handbook advisories available on NDMA & SACHET portals | Emergency Procedures & Hazard Safety | Official public citizen advisories; preserve exact Do/Don't wording | Verified Content & Portals (`search_web`) |
| 8 | *Code of Conduct for Safe and Honourable Tourism* | Ministry of Tourism, Govt. of India | `https://tourism.gov.in/` | Hosted under Ministry of Tourism Guidelines section (deep PDF URL pending Module 7 capture) | General Tourist Safety | Official govt. tourism safety code (`Suraksha` / `1091` / `1098` contacts) | Verified Title & Portal (`search_web`) |
| 9 | *Emergency Response Support System (ERSS 112) & 24x7 Multi-Lingual Tourist Helpline (1800-11-1363 / 1363) Citizen Guidance* | Ministry of Home Affairs & Ministry of Tourism, Govt. of India | `https://112.gov.in` \| `https://tourism.gov.in/` | Official portal pages & citizen guides on `112.gov.in` / `tourism.gov.in` | Official Emergency Contact Information | Academic attribution required; never claim live integration | Verified Portals & Numbers (`search_web`) |
| 10 | *IMD Color-Coded Weather Warning Terminology (Green / Yellow / Orange / Red)* | India Meteorological Department (IMD) | `https://mausam.imd.gov.in` | Official SOP/warning documentation on `mausam.imd.gov.in` | Weather Safety | Official meteorological terminology; cite IMD | Verified Terminology & Portal (`search_web`) |

---

## 4. Optional Historical Datasets (Not Required)

The following datasets are **optional and NOT required** for completing this college proof of concept:
- Historical road accident datasets.
- Accident blackspot records.
- Historical landslide inventories.
- Historical flood records.

**Explicit Exclusions (Not Required & Do Not Download):**
- Historical weather archive datasets.
- Complete India administrative boundary shapefiles.
- Complete India OpenStreetMap `.pbf` planet/country extracts.
- Supervised ML training datasets.

---

## 5. External APIs Analysis

| Service | Purpose | Official Docs URL | API Key Required? | SDK / Endpoint | Free-Tier Availability | Usage Limitations & Attribution | Privacy Considerations | Failure Handling | Target Module |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Google Gemini API** | Grounded RAG response synthesis & ReAct agent tool calling | `https://ai.google.dev/` | **Yes** (`GEMINI_API_KEY` server-side `.env`) | Official `google-genai` Python SDK | Free tier available via Google AI Studio (exact quotas vary by model/tier—verify in AI Studio; not unlimited) | Rate limits (RPM/TPM/RPD); internet required | **Never send personal tourist details or unnecessary precise coordinates** to free-tier Gemini | Show informational AI unavailable notice; SOS remains unaffected | M7, M8 |
| **OpenWeatherMap** | Current weather conditions for risk rules & Tourist Dashboard | `https://openweathermap.org/api` | **Yes** (`OPENWEATHERMAP_API_KEY` server-side `.env`) | REST Current Weather endpoint (`/data/2.5/weather`) | Free tier available (call-per-minute/day caps apply; not unlimited) | New keys may take time to activate; attribution per OWM terms | Pass minimum necessary coordinates only; key stays server-side | Return `Unknown` weather factor; rule engine handles missing weather gracefully | M6 |
| **Browser Geolocation API** | Explicit-consent client GPS/Wi-Fi coordinates | `https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API` | No | `navigator.geolocation.getCurrentPosition` / `watchPosition` | Free browser standard | Requires HTTPS (or `localhost`); foreground-only; `accuracy` is 95% W3C estimate | Explicit user consent required; Stop button halts capture | Allow Demo Mode, manual SOS location, or no-location SOS | M4, M5 |
| **OpenStreetMap Tile Services** | Base map raster tiles in Leaflet.js | `https://operations.osmfoundation.org/policies/tiles/` | No | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | Free public tiles for low-traffic/dev use | Requires attribution (`© OpenStreetMap contributors`), caching, unique `Referer`/`User-Agent`, no scraping | Standard browser tile requests only | Show tile-load fallback message; core forms still work | M4 |
| **Nominatim** | Reverse geocoding `(lat, lon)` to place/city/state | `https://nominatim.org/release-docs/latest/` \| `https://operations.osmfoundation.org/policies/nominatim/` | No | Public `/reverse` JSON endpoint (via backend) | Free public OSMF service | **Strict max 1 req/sec**, custom `User-Agent`, caching required, no bulk batching | Backend proxy hides client IP; send rounded/necessary coords | Fallback to raw/city-unknown label without crashing map or SOS | M4 |
| **Overpass API** | Query nearby hospitals & police stations | `https://overpass-api.de/` | No | Public `/api/interpreter` Overpass QL endpoint (via backend) | Free public read-only service | Query timeouts, load-shedding on heavy queries; rural coverage varies; **empty ≠ no facility exists** | Query around rounded area center from backend | Show facility lookup unavailable notice; SOS unaffected | M6 |

---

## 6. Concise Preparation Checklist (For Future Modules)

- **Documents to Download (Module 7):** Download 5–10 official PDFs/advisory texts listed in Section 3 into the future `knowledge_base/` folder and record exact download URLs/dates.
- **API Accounts to Create (Modules 6–7):**
  - OpenWeatherMap free account (prior to Module 6).
  - Google AI Studio free account (prior to Module 7).
- **API Keys Required (Server-Side `.env` Only — Never Commit or Paste in Chat):**
  - `OPENWEATHERMAP_API_KEY` (Module 6).
  - `GEMINI_API_KEY` (Module 7).
- **Resources Deferrable Until Later Modules:**
  - PostgreSQL + PostGIS local install (mandatory **before Module 2**).
  - Demonstration geofence/incident/rule seed data (Modules 4–6).
  - Sentence Transformers model (`all-MiniLM-L6-v2`) & FAISS index build (Module 7).

---

*Status: Completed for Module 1, Step 1.6. Zero datasets downloaded and zero API keys created.*
