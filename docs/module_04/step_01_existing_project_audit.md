# Module 4 — Step 4.1: Existing Project Audit and Module Planning

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Existing Repository & Baseline Verification

Audited Module 1 SRS/Architecture, Module 2 verification, Module 3 final verification, and live repository state on branch `main` (`9a621a0`):

- **Alembic Current & Schema Check:** `0002_add_auth_sessions (head)`, `No new upgrade operations detected.`
- **Backend Baseline Suite:** `24 passed, 1 warning in 3.39s` (`StarletteDeprecationWarning` on `httpx` retained).
- **Frontend Baseline Suite:** `6 passed, 0 failed` (`205.42 ms` via `node --test`).
- **Python Environment:** Python 3.12.10, `GeoAlchemy2==0.21.0`, `httpx==0.29.0`, `SQLAlchemy==2.1.9`, `FastAPI==0.165.0`, `psycopg==3.3.9`.
- **Canonical URLs:** Frontend `http://127.0.0.1:5173`, Backend `http://127.0.0.1:8000/api/v1`.
- **Discrepancies Noted Between Prompts/SRS and Actual Repository:**
  1. Module 1 SRS proposed `/dashboard` and `/admin` routes (`8 pages`); Module 3 actually implemented `/tourist/dashboard`, `/admin/dashboard`, `/profile`, `/unauthorized`, and `/system-status`. Module 4 preserves all Module 3 routes and adds `/tourist/map` and `/admin/geofences`.
  2. Module 1 Architecture drafted `/api/v1/location/update`; Module 4 implements the granular session endpoints (`/api/v1/location/sessions`, `/sessions/current`, `/sessions/{id}/position`, `/sessions/{id}/stop`, `/reverse-geocode`, `/geofences`, `/geofences/events`, `/admin/geofences`).

## 2. Recorded Baseline SHA-256 Digests (`docs/module_03/*.md`)

Module 1 and Module 2 digests remain verified in `docs/module_03/step_01_existing_project_verification.md`. Module 3 baseline digests recorded before Module 4 edits:

- `step_01_existing_project_verification.md`: `2196D2C2F595BB77D4D37D4E059007EFEAB8A374B60E1E6342C10165E3007705`
- `step_02_dependencies_and_environment_configuration.md`: `D3D38F538A8A5AD4F820E269D5DF001E0787EDD9D49623B5F269CE58D2F37852`
- `step_03_database_schema_and_migration.md`: `3CDBA92DFCD0D49E4AD3E4C9643411533DCF3E92548E4FB99B5194D98E43BD7D`
- `step_04_password_hashing_and_jwt_security.md`: `34998975B280E16EF679EED3E6FF3FC92DC2C721F737105E8B0F54F777032FAE`
- `step_05_registration_and_login_api.md`: `44C39EF2CAE9F9E318D29E136A72B0A016463E749D9E5B247EDABCDB3DAB9F41`
- `step_06_session_validation_csrf_and_rbac.md`: `48D43FF09F1F125FFFFDAC3AA627F6C4ABC520681565A143FF83136B604BE5CD`
- `step_07_profile_and_admin_endpoints.md`: `2A7AD617F892AAAF66BA933B340DCED049AB0B4C50193C97B2FD3687259A0DBF`
- `step_08_admin_provisioning_script.md`: `ACB18ED5CD568608CA67CD3386273CAF4F935D450D60315C55E9B50E0BDF52BD`
- `step_09_frontend_auth_context_and_routing.md`: `CA37B8D1FF26ADEB546308BF290FDDBCFA36B5193B5AEC5D775DB16BBD70145F`
- `step_10_frontend_auth_and_dashboard_pages.md`: `FB3AC0C5D78D426A395C160CC3ADE7484CD41B5D27E43FBC17CB463F1E92DDF6`
- `step_11_testing_security_and_server_verification.md`: `07EA57E51DA5A586315AE987A9DD76E5F6385714F1C272929612A5659CE6F8A9`
- `step_12_module_03_final_verification.md`: `0152B48118C895E910A0014ECCA2C88584A3222C499665414DD209C349B740D7`

## 3. Module 4 Implementation Plan

- **Database & Migration (`0003`):** `geofences`, `location_sessions`, `location_session_memberships`, and `geofence_events`.
- **Backend Services & Routers:** `geofence_service.py`, `nominatim_service.py`, `routers/location.py`, `routers/geofences.py`, `routers/admin_geofences.py`, `scripts/seed_demo_geofences.py`.
- **Frontend:** Leaflet + React Leaflet map components (`LeafletMap.jsx`, `AdminGeofenceMap.jsx`), location utilities (`geolocation.js`), `TouristMapPage.jsx` (`/tourist/map`), `AdminGeofencesPage.jsx` (`/admin/geofences`), and dashboard/navbar integration.
