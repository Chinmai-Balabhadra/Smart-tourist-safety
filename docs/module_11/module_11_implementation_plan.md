# Module 11 — Implementation Plan (Steps 11.2–11.9)

**Objective:** Integrate authoritative real-world hazard, weather-alert, and regulatory permit zones into the Smart Tourist Safety system while preserving Academic Demonstration Mode and all existing functionality.

---

## Step 11.2 — Database Schema & Provenance Migration
- Create Alembic migration `0009_add_geofence_provenance.py` adding nullable provenance columns to `geofences`:
  - `source_name` (`String(120)`), `source_url` (`String(300)`), `source_dataset` (`String(80)`), `source_record_id` (`String(120)`)
  - `hazard_type` (`String(60)`, e.g. `landslide_susceptibility`, `cap_weather_alert`, `permit_restricted`, `accident_blackspot_buffer`)
  - `data_timestamp` (`DateTime(timezone=True)`), `expires_at` (`DateTime(timezone=True)`, indexed)
  - `is_derived` (`Boolean`, default `false`)
- Add partial unique index on `(source_dataset, source_record_id)` for idempotent updates.
- Update `GeofencePublic` schema to expose provenance fields to the frontend and AI agent.

## Step 11.3 — Offline Dataset Ingestion & Normalization Pipeline
- Build `backend/app/services/hazard_ingestion_service.py` + CLI script `backend/scripts/ingest_hazard_datasets.py`:
  - Ingests **MHA ILP/PAP/RAP** state/district GeoJSON polygons (`zone_category="restricted"`, `is_demo=False`, `is_derived=False`).
  - Ingests **GSI Landslide** GeoJSON/Shapefile (`zone_category="caution"` or `"advisory"`, `hazard_type="landslide_susceptibility"`, `is_demo=False`).
  - Optional **MoRTH Blackspots CSV** ingestion (`radius_m=500`, `is_derived=True`, explicit `"Derived Analytical Caution Buffer"` label).
  - Normalizes `MultiPolygon` features into individual valid `POLYGON` records, validates via `ST_IsValid`, and simplifies complex administrative boundaries (`ST_SimplifyPreserveTopology`) for fast Leaflet rendering.

## Step 11.4 — Live NDMA Sachet CAP Feed Integration
- Build `backend/app/services/sachet_cap_service.py`:
  - Polls NDMA Sachet RSS/CAP 1.2 XML feeds politely with caching and `ETag` / timeout protection.
  - Parses `<cap:event>`, `<cap:severity>`, `<cap:effective>`, `<cap:expires>`, and `<polygon>` boundaries.
  - Upserts active alerts into `geofences` (`hazard_type="cap_alert"`, `is_demo=False`) and automatically deactivates expired alerts (`expires_at < now()`).
  - Never blocks application startup if the external feed is unreachable.

## Step 11.5 — Spatial Query Optimization & Real-vs-Demo Isolation
- Extend `GET /api/v1/geofences` with optional query parameters: `lat`, `lon`, `radius_m` (e.g., 50 km), and `is_demo`.
- In **Explore India** mode, query only active, non-expired `!is_demo` geofences within the selected destination's viewport/radius (`ST_DWithin` on geography), preventing large nationwide payloads.
- In **Academic Demonstration** mode, query only `is_demo=True` synthetic geofences.

## Step 11.6 — Risk Assessment & Multi-Agent Integration
- Update `risk_assessment_service.py`:
  - Differentiate active CAP alerts, historical susceptibility zones, and regulatory permit zones in `triggered_rules` and plain-language explanations.
  - Never report historical susceptibility as an active emergency warning.
- Update `agent_tools.py` (`check_geofence`, `get_risk_level`):
  - Include `source_name`, `hazard_type`, `is_derived`, and `data_timestamp` in minimized tool summaries so the AI assistant explains *why* a zone is flagged and cites its source.

## Step 11.7 — Frontend Map, Zone Details & Admin Provenance UI
- Update `LeafletMap.jsx` and `TouristMapPage.jsx`:
  - Render real-world safety zone popups with source attribution, `hazard_type`, `data_timestamp` / `expires_at`, and derived-buffer notice where applicable.
  - Preserve `"No verified safety zone data is available for this location."` when no real zones cover the destination.
- Update `AdminGeofencesPage.jsx`:
  - Display real vs. demo filter and provenance metadata, plus an admin trigger/status view for Sachet CAP refresh.

## Step 11.8 — Automated Testing
- Unit & integration tests covering:
  - Provenance migration and idempotent GeoJSON/CSV ingestion.
  - CAP XML parsing, severity mapping, and automatic expiry deactivation.
  - Spatial radius filtering (`ST_DWithin`) and strict `is_demo=True` vs `is_demo=False` isolation.
  - Risk engine & AI agent differentiation of historical vs live vs permit zones.

## Step 11.9 — Final Module 11 Verification & Documentation
- End-to-end verification across real Indian destinations (e.g., Shimla, Arunachal Pradesh/Nagaland ILP, Hyderabad, Chennai, Manali demo) and final Module 11 verification report.
