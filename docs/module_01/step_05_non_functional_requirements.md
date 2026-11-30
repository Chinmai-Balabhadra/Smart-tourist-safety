# Module 1 — Step 1.5: Non-Functional Requirements

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Project Type:** Individual B.Tech CSE Academic Proof of Concept  
**Subject Alignment:** CSE473 – Large Language Models and Agentic AI  
**Document Status:** Proposed Non-Functional Specification (15 Requirements; All Implementation Results Marked `Not Yet Tested`)

---

## 1. Non-Functional Requirements Specification

> **Measurement Boundary:** All targets below are **proposed acceptance criteria** for an individual local academic prototype (not enterprise production SLAs). Every implementation-dependent verification status is currently **`Not Yet Tested`**.

| NFR ID | Category | Requirement Description | Proposed Acceptance Criteria | Target Module | Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **NFR-001** | **Responsive Interface** | Frontend pages must adapt cleanly across desktop, laptop, and mobile browser viewports using Tailwind CSS. | Core Tourist and Admin views render without horizontal overflow at `1280x720` and `375x812` in browser DevTools testing. | Module 4, 9, 10 | Not Yet Tested |
| **NFR-002** | **Basic Usability** | Primary workflows (location toggle/demo mode, map inspection, SOS submission, AI chat, admin status update) must be intuitive with clear prototype/demo labels. | Manual browser walkthrough confirms clear labels distinguishing Demo Mode, illustrative risk, and internal SOS (`112` guidance visible). | Module 9, 10 | Not Yet Tested |
| **NFR-003** | **Accessibility** | UI components must support readable contrast, semantic HTML headings/landmarks, form labels, and keyboard navigation for core actions. | All form inputs have associated labels; buttons (including SOS and Stop Monitoring) are keyboard-focusable with visible focus states. | Module 3–9, 10 | Not Yet Tested |
| **NFR-004** | **Secure Password Hashing** | User passwords must never be stored in plaintext; use strong salted hashing (e.g., bcrypt/Argon2). | Inspecting the `users` table confirms only salted password hashes are stored and plaintext passwords are rejected from logs. | Module 3, 10 | Not Yet Tested |
| **NFR-005** | **Authentication & Authorization** | Protected REST and WebSocket endpoints must enforce JWT/session validation and strict `tourist` vs. `admin` role checks. | Unauthenticated requests return `401`; tourist requests to admin endpoints return `403`; public signup cannot create `admin` accounts. | Module 3, 10 | Not Yet Tested |
| **NFR-006** | **Input Validation** | All API payloads (coordinates, GeoJSON polygons, SOS text, chat prompts) must be validated using Pydantic schemas. | Invalid lat/lon ranges, unclosed GeoJSON polygons, oversized text, or missing required fields return structured `422` validation errors. | Module 2–9, 10 | Not Yet Tested |
| **NFR-007** | **Environment Variable Protection** | API keys (`GEMINI_API_KEY`, OpenWeatherMap key), JWT secrets, and DB credentials must remain strictly in server-side `.env` files. | `.env` is listed in `.gitignore`; `.env.example` holds placeholders only; compiled React frontend bundle contains zero secret keys. | Module 2, 7, 10 | Not Yet Tested |
| **NFR-008** | **Location Consent** | Browser geolocation must activate only after explicit opt-in consent and stop immediately upon user revocation or Stop click. | Browser geolocation API is never invoked on initial anonymous/unconsented page load; clicking Stop stops location API calls. | Module 4, 10 | Not Yet Tested |
| **NFR-009** | **Minimal Personal Data Storage** | Store only essential user, active session, and submitted SOS data; avoid storing continuous raw location trails or private LLM reasoning. | No unbounded historical breadcrumb tracking table exists; `agent_logs` stores only sanitized tool execution summaries. | Module 4, 8, 10 | Not Yet Tested |
| **NFR-010** | **Basic Error Handling** | Backend and frontend must handle malformed inputs, DB errors, and missing resources gracefully without unhandled crashes or leaked stack traces. | Simulated DB or validation errors return clean JSON error payloads and visible non-crashing UI alert banners. | Module 2–10 | Not Yet Tested |
| **NFR-011** | **External API Failure Handling** | Timeouts, rate limits (`429`), or outages from Nominatim, Overpass, OpenWeatherMap, or Gemini must degrade gracefully without breaking SOS. | With external APIs disabled/mocked as failing, UI displays unavailable notices and SOS submission still succeeds against PostgreSQL. | Module 5–8, 10 | Not Yet Tested |
| **NFR-012** | **Maintainable Source Code** | Follow modular monolith organization (routers, schemas, services, models separated) with clear configuration and setup documentation. | Backend and frontend follow documented directory structure; setup instructions allow clean local launch in `.venv` using `npm.cmd`. | Module 2–10 | Not Yet Tested |
| **NFR-013** | **Reasonable Local Performance** | Local REST, PostGIS spatial queries, and FAISS vector lookups should respond promptly enough for smooth interactive college demos. | Standard local REST/PostGIS checks and cached/local FAISS lookups complete cleanly during interactive demo without hanging the UI. *(No artificial SLA claimed.)* | Module 4–8, 10 | Not Yet Tested |
| **NFR-014** | **AI Response Grounding & Uncertainty** | AI safety responses must cite retrieved RAG sources when grounded and communicate uncertainty when evidence is insufficient or Gemini fails. | Out-of-scope queries trigger uncertainty/abstention messaging; valid queries include source titles without claiming 100% factual certainty. | Module 7, 8, 10 | Not Yet Tested |
| **NFR-015** | **Development Laptop Compatibility** | Application stack must run concurrently on the local Windows 11 laptop (~16 GB RAM, Python 3.12, Node 24, `npm.cmd`, OneDrive workspace). | PostgreSQL + FastAPI (`.venv`) + Vite (`npm.cmd`) + lightweight CPU Sentence Transformers (`all-MiniLM-L6-v2`) run stably on the audit hardware. | Module 2–10 | Not Yet Tested |

---

*Total Non-Functional Requirements: 15 (`NFR-001` through `NFR-015`). Verification status: `Not Yet Tested`.*
