# Hazard Dataset Validation Report

**Audit & Ingestion Date:** 2026-12-01

| Dataset | Source | Fetch Status | Fetched | Inserted | Updated | Rejected | Geometry Validation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **NDMA Sachet CAP v1.2** (`ndma_sachet_cap`) | `https://sachet.ndma.gov.in/` | `ok` (HTTP 200) | 20 CAP XMLs | 10 | 10 (on re-sync) | 0 | PostGIS `ST_MakeValid` + `ST_SimplifyPreserveTopology(0.002)` + `ST_IsValid` |
| **MHA ILP/PAP/RAP** | `https://www.mha.gov.in/` | Rules verified; no official shapefile published | 0 | 0 | 0 | 0 | Parser ready (`parse_geojson_features` with `permit_required` & `is_derived=True`) |
| **GSI Bhukosh NLSM** | `https://bhukosh.gsi.gov.in/Bhukosh/Public` | Portal manual download required | 0 | 0 | 0 | 0 | Parser ready (`parse_geojson_features` with `is_historical=True`) |
| **MoRTH Blackspots** | `https://data.gov.in/` | Portal manual CSV download required | 0 | 0 | 0 | 0 | Parser ready (`parse_csv_blackspots` with `is_derived=True`) |
