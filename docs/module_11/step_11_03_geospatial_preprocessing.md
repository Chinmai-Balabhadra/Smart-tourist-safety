# Step 11.3 — Geospatial Data Preprocessing

Implemented in `backend/app/services/hazard_ingestion_service.py` and `backend/app/services/sachet_cap_service.py`:

- **Safe XML Parsing:** Rejects `<!DOCTYPE` and `<!ENTITY` declarations to prevent XXE attacks.
- **Coordinate Conversion:**
  - CAP `<polygon>` (`lat,lon`) converted to PostGIS `lon lat` (`EPSG:4326`).
  - CAP `<circle>` (`lat,lon radius_km`) converted to `radius_m = radius_km * 1000.0` (clamped `100..50000` m).
  - GeoJSON `Point`, `Polygon`, and `MultiPolygon` (`lon, lat`) validated for WGS84 bounds (`[-90, 90]`, `[-180, 180]`) and ring closure.
  - `MultiPolygon` features split into individual valid `POLYGON` records (`#part1`, `#part2`, ...).
- **PostGIS Validation & Simplification:**
  - `ST_MakeValid`, `ST_CollectionExtract(..., 3)`, `ST_SimplifyPreserveTopology(..., 0.002)`, `ST_IsValid`, and `ST_Area(g::geography) >= 10.0` sq m.
- **Derived Analytical Buffers:** `parse_csv_blackspots` marks buffers with `is_derived=True`, `is_historical=True`, and explicit description labeling.
