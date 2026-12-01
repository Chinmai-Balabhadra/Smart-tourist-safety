# Step 11.2 — Dataset Acquisition & Validation

## Primary Live Source: NDMA Sachet (CAP v1.2)
- **Official Portal:** `https://sachet.ndma.gov.in/`
- **Verified RSS Feed:** `https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml`
- **Verified CAP XML Endpoint:** `https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=<id>`
- **Verified Polygon XML Endpoint:** `https://sachet.ndma.gov.in/cap_public_website/FetchPolygonXMLFile?identifier=<id>`
- **Live Acquisition Result (2026-12-01):**
  - RSS returned HTTP `200` (`59,461` bytes).
  - Fetched `20` newest CAP XML alerts; `10` active spatial public alerts ingested into PostGIS with `0` rejections.
  - Multilingual `<info>` blocks (e.g., `en-IN` and regional languages) deduplicated by preferring English (`en*`).
  - `Test`, `Exercise`, `Draft`, non-`Public`, and expired alerts excluded.

## Secondary & Optional Sources
- **MHA ILP/PAP/RAP:** Official rules verified (`mha.gov.in`, `indianfrro.gov.in/efrro`). Pipeline supports GeoJSON ingestion with `zone_category="permit_required"` and `is_derived=True`; no unverified boundary files were fabricated.
- **GSI Bhukosh & MoRTH (`data.gov.in`):** Require manual portal download; ingestion parsers (`parse_geojson_features`, `parse_csv_blackspots`) are implemented and verified with unit tests.
