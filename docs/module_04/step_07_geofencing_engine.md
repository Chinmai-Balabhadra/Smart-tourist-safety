# Module 4 — Step 4.7: Authoritative PostGIS Geofencing Engine

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Authoritative Spatial Evaluation (`backend/app/services/geofence_service.py`)

- **Coordinate Ordering:**
  - Leaflet consumes `[latitude, longitude]`.
  - GeoJSON & PostGIS EWKT require `[longitude, latitude]` (`SRID=4326;POINT(lon lat)` and closed `POLYGON((lon lat, ...))`). Explicit helpers (`to_postgis_point_wkt`, `to_postgis_polygon_wkt`) and PostGIS `ST_AsGeoJSON` serialization guarantee consistent conversion.
- **PostGIS Geometry Validation:**
  - Polygon inputs are validated in PostgreSQL via `ST_IsValid`, `ST_IsValidReason`, and `ST_Area(geom::geography) >= 10.0` before storage (`HTTP 422` on self-intersecting or degenerate polygons).
- **Spatial Membership Queries:**
  - Only `is_active = True` geofences are evaluated against submitted points.
  - **Circular Geofences:** `ST_DWithin(center_geom::geography, pt::geography, radius_m + 0.01)` using SRID 4326 geography metre calculations and `0.01 m` numerical boundary tolerance.
  - **Polygon Geofences:** Boundary-inclusive `ST_Covers(polygon_geom::geography, pt::geography)`.
  - Supports overlapping geofences independently and never labels outside-zone positions as guaranteed "safe" (`status_note` states outside zones does not guarantee physical safety).
