# Module 11 — Step 11.1: Architecture and Dataset Audit

**Project:** Smart Tourist Safety Monitoring & Incident Response System  
**Date:** 2026-12-01  
**Status:** Audit Complete (No application code or database schema modified)

---

## 1. Existing PostGIS & Geofence Architecture

### 1.1 Database Schema & Models
Inspected `backend/app/models/geofence.py` and Alembic migrations (`0003_add_geofences_location_add_geofences_location_sessions_events.py` through `0008_add_notifications.py`):

- **`geofences` table** (PostgreSQL + PostGIS, SRID `4326`):
  - `id` (PK, integer)
  - `name` (`String(150)`), `description` (`Text`)
  - `zone_category` (`String(40)`): constrained to `'demonstration' | 'caution' | 'restricted' | 'advisory'`
  - `severity` (`String(20)`): constrained to `'low' | 'moderate' | 'high'`
  - `geofence_type` (`String(20)`): constrained to `'circle' | 'polygon'`
  - `center_geom` (`Geometry('POINT', srid=4326)`, spatially indexed)
  - `radius_m` (`Float`, constrained `> 0 AND <= 50000`)
  - `polygon_geom` (`Geometry('POLYGON', srid=4326)`, spatially indexed)
  - `destination_label` (`String(120)`, nullable)
  - `is_demo` (`Boolean`, default `true`)
  - `is_active` (`Boolean`, default `true`, indexed)
  - `created_by` (FK `users.id`), `created_at`, `updated_at`
- **Supporting tables**:
  - `location_sessions`: stores active `live` or `simulation` sessions and latest point (`latest_geom`).
  - `location_session_memberships`: tracks per-session inside/outside state for hysteresis.
  - `geofence_events`: logs discrete `entry` and `exit` transitions.

### 1.2 Spatial Queries & API Endpoints
Inspected `backend/app/services/geofence_service.py`, `backend/app/routers/geofences.py`, and `backend/app/routers/admin_geofences.py`:

- **Point-in-zone evaluation**: Uses PostGIS `geography` casts (`ST_DWithin` for circles with `0.01 m` tolerance; `ST_Covers` for polygons).
- **Polygon validation**: `validate_polygon_wkt_in_postgis` checks `ST_IsValid` and minimum area (`10 sq m`).
- **Tourist endpoints**:
  - `GET /api/v1/geofences`: currently returns **all** active geofences (`list_geofences_public(db, active_only=True)`) with no bounding-box or `is_demo` query filter.
  - `GET /api/v1/geofences/events`: paginated user entry/exit history.
- **Administrator endpoints**:
  - `GET/POST/PATCH /api/v1/admin/geofences`: full CRUD for circular and polygon zones.

---

## 2. Existing Map, Risk, Notification, RAG & Agent Components

- **Leaflet Map (`frontend/src/components/LeafletMap.jsx` & `TouristMapPage.jsx`)**:
  - Already separates **Explore India** (`!g.is_demo`) from **Academic Demonstration** (`g.is_demo`).
  - Displays `"No verified safety zone data is available for this location."` when no non-demo zones exist.
  - Context-aware legend only displays `Verified Safety Zones` when `!g.is_demo` zones are present.
- **Risk Assessment Engine (`backend/app/services/risk_assessment_service.py`)**:
  - `evaluate_geofence_rules` queries `query_active_geofences_containing_point(db, lat, lon)` and maps `restricted` / `high` -> High Risk, `caution` / `moderate` -> Moderate Risk, `advisory` / `low` -> Low Risk.
  - Currently treats all active geofences identically regardless of whether a zone is an **active live warning**, **historical susceptibility**, or **regulatory permit boundary**.
- **Notification System (`backend/app/services/notification_service.py`)**:
  - Real-time WebSocket + polling fallback for `geofence_event` notifications.
- **Gemini RAG & Multi-Agent Tools (`backend/app/services/rag_service.py`, `agent_tools.py`)**:
  - `knowledge_base/raw_documents/` contains 12 official Indian disaster/first-aid PDFs/HTMLs (NDMA, IMD, IRCS, MHA, SDMA). These are text documents for RAG Q&A, **not** spatial datasets.
  - `agent_tools.py` exposes `check_geofence` and `get_risk_level` read-only tools using `query_active_geofences_containing_point`.

---

## 3. Existing Project Data & Knowledge Base Audit

- `data/`: contains only `.gitkeep`. **No spatial hazard datasets are currently present.**
- `knowledge_base/raw_documents/`: 12 unstructured text/PDF documents (e.g., `ndma_landslide_avalanche_guidelines.pdf`, `ndma_flood_guidelines.pdf`, `imd_weather_health_advisory.pdf`, `mha_erss_112.html`). Useful for RAG guidance, not GIS polygons.

---

## 4. Reusable Components vs. Required Extensions

### Directly Reusable
1. PostGIS spatial engine (`SRID 4326`, `ST_DWithin`, `ST_Covers`, `ST_IsValid`).
2. `geofences` table (`is_demo=False`, `zone_category`, `severity`, `polygon_geom`, `center_geom`).
3. `LeafletMap.jsx` polygon & circle rendering + popup system.
4. `TouristMapPage.jsx` Explore India vs Academic Demonstration isolation.
5. `agent_tools.py` `check_geofence` and `risk_assessment_service.py` point-in-polygon evaluation.

### Required Extensions (Planned for Steps 11.2–11.7)
1. **Source Provenance & Lifecycle Metadata on `geofences`**:
   - Current table lacks `source_name`, `source_url`, `source_dataset`, `source_record_id`, `hazard_type`, `data_timestamp`, `expires_at`, `is_derived`, and `authority_notice`.
2. **Spatial Filtering on `GET /api/v1/geofences`**:
   - Sending all nationwide real-world polygons on every page load will not scale. Add optional `lat`, `lon`, `radius_m`, `bbox`, and `is_demo` query filters.
3. **Radius Cap & Geometry Normalization**:
   - `radius_m <= 50000` (50 km) is fine for local buffers, while state/district MultiPolygons (e.g. MHA ILP/PAP states) must be normalized into valid `POLYGON` parts (or `MultiPolygon` supported) and simplified (`ST_SimplifyPreserveTopology`) for fast browser rendering.
4. **Risk Engine Nuance**:
   - Distinguish **active emergency alerts** (e.g., NDMA Sachet CAP) from **historical susceptibility** (e.g., GSI landslide zones) and **regulatory permit zones** (e.g., MHA ILP/PAP/RAP) so historical susceptibility is never presented as an active emergency warning.

---

## 5. Proposed Data Classification Strategy

| Category | Meaning to Tourist | Qualifying Authoritative Sources | Mandatory Labeling |
| --- | --- | --- | --- |
| **Restricted Zone** (`restricted`) | Official entry permit or legal restriction applies | MHA **ILP** (Arunachal Pradesh, Nagaland, Mizoram, Manipur), **PAP/RAP** (Andaman & Nicobar Islands, parts of Sikkim, Kinnaur/Lahaul-Spiti, Ladakh border circuits) | Cites MHA Foreigners Division / BEFR 1873; clearly states permit requirement (e.g., ILP/PAP/RAP), never fabricated |
| **Caution Zone** (`caution`) | Active severe weather/disaster alert OR high historical hazard corridor | 1. **NDMA Sachet CAP** active `Extreme`/`Severe` alerts<br>2. **GSI** High/Very High landslide susceptibility (labeled historical)<br>3. **MoRTH** accident blackspots with explicit `500 m` analytical buffer | Historical susceptibility labeled `"Historical Susceptibility — Not Active Alert"`; buffers labeled `"Derived Analytical Buffer"` |
| **Advisory Zone** (`advisory`) | Informational weather watch, moderate susceptibility, or preparedness zone | 1. **NDMA Sachet CAP** `Moderate`/`Minor` advisories<br>2. **GSI** Moderate landslide susceptibility / **ISRO Bhuvan** flood-prone zone | Displays observation/publication timestamp and source attribution |

---

## 6. Dependencies & Schema Changes Identified (For Approval)

- **Python dependencies**: Standard library `xml.etree.ElementTree` handles NDMA Sachet CAP XML + RSS; `httpx` and `shapely` (or PostGIS `ST_GeomFromGeoJSON` / `ST_SimplifyPreserveTopology`) handle GeoJSON ingestion. Check if `shapely` is needed or if PostGIS native SQL functions (`ST_GeomFromGeoJSON`, `ST_Dump`, `ST_SimplifyPreserveTopology`) suffice — using PostGIS native SQL avoids adding heavy GIS dependencies!
- **Schema migration (`0009_add_geofence_provenance.py`)**:
  - Add nullable provenance columns to `geofences`: `source_name`, `source_url`, `source_dataset`, `source_record_id`, `hazard_type`, `data_timestamp`, `expires_at`, `is_derived` (`Boolean`, default `false`).
  - Unique partial index on `(source_dataset, source_record_id)` where both are non-null for idempotent re-ingestion.
