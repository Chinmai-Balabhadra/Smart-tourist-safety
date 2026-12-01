# Module 11 — Real-World Hazard Dataset Inventory (India)

**Audit Date:** 2026-12-01  
**Policy:** Only verified public sources and endpoints are listed. Sources requiring registration, portal-only viewing, or unverified bulk downloads are explicitly marked.

---

## 1. Dataset Inventory

### 1.1 NDMA Sachet — National Disaster Alert Portal (CAP v1.2 Feeds)
- **Dataset Name:** Pan-India Multi-Hazard Common Alerting Protocol (CAP v1.2) Alerts (IMD, CWC, INCOIS, FSI, DGRE)
- **Publishing Organization:** National Disaster Management Authority (NDMA), Government of India
- **Official Source URL:** `https://sachet.ndma.gov.in/`
- **Direct Download / Feed URL:** RSS & CAP XML endpoints (`https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=...` and `FetchPolygonXMLFile?identifier=...`, linked from Sachet All-India / State RSS feeds)
- **File Format:** RSS XML + CAP 1.2 XML (with embedded `<polygon>` coordinates or `<geocode>` LGD district codes)
- **Geographical Coverage:** Pan-India (all states and union territories)
- **Dataset Publication Date:** Real-time continuous feed
- **Update Frequency:** Real-time (as alerts are issued/expired by IMD, CWC, INCOIS, FSI, DGRE)
- **Geographical Coordinates / Boundaries:** Polygon coordinates (WGS84 lat/lon) and LGD district geocodes inside CAP XML
- **Coordinate Reference System:** WGS84 (`EPSG:4326`)
- **Licensing / Redistribution:** Public Government of India early warning feed (attribution to NDMA Sachet & issuing agency required)
- **Suitability:** **High** — Ideal for live **Advisory** and **Caution** zones with explicit `effective` and `expires` timestamps.
- **Access Method:** **Automatic HTTP fetch** (no registration or API key required).

---

### 1.2 Geological Survey of India (GSI) — National Landslide Susceptibility Mapping (NLSM) & Landslide Inventory
- **Dataset Name:** National Landslide Susceptibility Mapping (1:50,000) & Historical Landslide Inventory
- **Publishing Organization:** Geological Survey of India (GSI), Ministry of Mines
- **Official Source URL:** `https://bhukosh.gsi.gov.in/Bhukosh/Public` (also viewer at GSI Bhusanket)
- **Direct Download URL:** Portal-interactive download via Bhukosh (no static unauthenticated direct file URL verified; open community GeoJSON/Parquet mirrors exist on platforms such as Bharatlas)
- **File Format:** Shapefile (`.shp`), GeoJSON (`.geojson`)
- **Geographical Coverage:** Landslide-prone states across India (~0.42 million sq km mapped, including Himachal Pradesh, Uttarakhand, Sikkim, Jammu & Kashmir, North-East, Western Ghats)
- **Dataset Publication Date:** Multi-year baseline (NLSM program)
- **Update Frequency:** Periodic updates as new inventories are validated
- **Geographical Coordinates / Boundaries:** Polygons (Low, Moderate, High, Very High susceptibility) and Points (historical landslide locations)
- **Coordinate Reference System:** WGS84 (`EPSG:4326`) / UTM (reprojected to `EPSG:4326` on export)
- **Licensing / Redistribution:** GSI / Government of India open baseline geoscience data (attribution required; non-commercial/academic use permitted)
- **Suitability:** **High** for Himalayan & Western Ghats **Caution / Advisory** zones (must be labeled as *historical susceptibility*, not active emergency alerts).
- **Access Method:** **Manual download** via Bhukosh portal (or verified open mirror).

---

### 1.3 Ministry of Home Affairs (MHA) — Inner Line Permit (ILP), Protected Area Permit (PAP) & Restricted Area Permit (RAP) Zones
- **Dataset Name:** Official ILP, PAP, and RAP Regulated Regions in India
- **Publishing Organization:** Ministry of Home Affairs (MHA), Foreigners Division, Government of India
- **Official Source URL:** `https://www.mha.gov.in/` (Foreigners Division — PAP/RAP guidelines) and `https://indianfrro.gov.in/efrro`
- **Direct Download URL:** Official rules are published as statutory notifications/PDFs (no official MHA shapefile/GeoJSON). Spatial boundaries are derived by matching official state/district lists against open India administrative boundaries (e.g., GeoJSON/HDX).
- **File Format:** Regulatory notifications (PDF/HTML) + Open Administrative GeoJSON
- **Geographical Coverage:** Arunachal Pradesh, Nagaland, Mizoram, Manipur (ILP); Andaman & Nicobar Islands (RAP); Sikkim, parts of Himachal Pradesh (Kinnaur, Lahaul & Spiti), parts of Ladakh, Rajasthan border belt (PAP)
- **Dataset Publication Date:** Statutory orders (BEFR 1873, Foreigners Protected Areas Order 1958, Restricted Areas Order 1963, as amended)
- **Update Frequency:** Infrequent (only on official MHA notification)
- **Geographical Coordinates / Boundaries:** State and District administrative polygons
- **Coordinate Reference System:** WGS84 (`EPSG:4326`)
- **Licensing / Redistribution:** Official statutory public information; open administrative boundaries under ODbL / CC-BY
- **Suitability:** **High** — Only authoritative source for **Restricted Zones** (permit-required travel).
- **Access Method:** Official list verified; administrative boundary GeoJSON can be fetched automatically or downloaded manually.

---

### 1.4 Ministry of Road Transport and Highways (MoRTH) — Highway Accident Blackspots
- **Dataset Name:** Identified Accident Blackspots on National & State Highways
- **Publishing Organization:** Ministry of Road Transport and Highways (MoRTH) / Open Government Data Platform India
- **Official Source URL:** `https://data.gov.in/` (search: *"Road Accident Black Spots"*)
- **Direct Download URL:** Portal-mediated CSV/XLSX downloads on `data.gov.in` (no single unauthenticated static URL)
- **File Format:** CSV / XLSX (with latitude/longitude or chainage & state/district columns)
- **Geographical Coverage:** National Highways across Indian states
- **Dataset Publication Date:** Annual/multi-year compilations
- **Update Frequency:** Annual
- **Geographical Coordinates / Boundaries:** Point coordinates (where geocoded) + textual highway chainage
- **Coordinate Reference System:** WGS84 (`EPSG:4326`)
- **Licensing / Redistribution:** Government Open Data License – India (GODL)
- **Suitability:** **Moderate** — Useful if filtered to rows with valid coordinates and buffered (e.g., 500 m), **strictly labeled** as `"Derived Analytical Caution Buffer (Historical MoRTH Blackspot)"`.
- **Access Method:** **Manual download** from `data.gov.in` (free, optional registration for API key).

---

### 1.5 ISRO Bhuvan — Disaster Services (Flood Hazard Zonation & Landslide Atlas)
- **Dataset Name:** Flood Hazard Zonation & Landslide Atlas Layers
- **Publishing Organization:** National Remote Sensing Centre (NRSC), ISRO
- **Official Source URL:** `https://bhuvan.nrsc.gov.in/`
- **Direct Download URL:** OGC WMS endpoints (`https://bhuvan-ras2.nrsc.gov.in/cgi-bin/flood.exe?`, `hazard.exe`) and Atlas PDFs; **bulk raw GeoJSON/Shapefile downloads are restricted** on the portal.
- **File Format:** OGC WMS (raster tiles) and Atlas PDFs
- **Geographical Coverage:** Flood-prone states (Assam, Bihar, UP, Odisha, West Bengal, etc.) and Himalayan/Western Ghats landslide corridors
- **Dataset Publication Date:** Multi-year satellite archive
- **Update Frequency:** Periodic
- **Geographical Coordinates / Boundaries:** Raster WMS overlays (not direct vector GeoJSON)
- **Coordinate Reference System:** `EPSG:4326` / `EPSG:3857`
- **Licensing / Redistribution:** ISRO/NRSC Bhuvan terms (non-commercial academic visualization; bulk vector redistribution restricted)
- **Suitability:** **Low for PostGIS vector geofencing** (best used optionally as a WMS visual map overlay, not PostGIS polygon ingestion).
- **Access Method:** WMS tile service (no bulk vector download).

---

### 1.6 India-WRIS & NWIC (Water Resources Information System)
- **Dataset Name:** River Networks, Basins, Water Bodies & Hydro-Meteorological Stations
- **Publishing Organization:** Central Water Commission (CWC) & National Water Informatics Centre (NWIC)
- **Official Source URL:** `https://indiawris.gov.in/` and `https://nwic.gov.in/`
- **Direct Download URL:** Portal WebGIS & NWIC API portal (requires registration for API access)
- **File Format:** WebGIS layers / REST API JSON
- **Geographical Coverage:** Pan-India river basins
- **Update Frequency:** Periodic / near-real-time for gauge stations
- **Suitability:** **Low–Moderate** (focuses on hydrology/infrastructure rather than direct tourist hazard polygons; flood warnings are already surfaced via CWC -> NDMA Sachet CAP).
- **Access Method:** Registration required for NWIC APIs.

---

### 1.7 India Meteorological Department (IMD) API Portal
- **Dataset Name:** District-level Weather Warnings & Real-Time Observations
- **Publishing Organization:** India Meteorological Department (IMD), Ministry of Earth Sciences
- **Official Source URL:** `https://mausam.imd.gov.in/` and `https://api.imd.gov.in/`
- **File Format:** JSON / CAP XML
- **Suitability:** **Moderate** — Requires developer registration (`X-API-KEY` + Bearer token). Note that IMD warnings are **already syndicated publicly without an API key via NDMA Sachet CAP feeds**.
- **Access Method:** Registration required (`api.imd.gov.in`).

---

## 2. Summary: Verified Accessible vs. Portal/Registration-Gated

| Source | Status | Access Type |
| --- | --- | --- |
| **NDMA Sachet CAP Feeds** | **Verified Public Feed** | Automatic HTTP RSS/XML (no registration) |
| **MHA ILP/PAP/RAP Official Lists + Admin Boundaries** | **Verified Public Rules** | Automatic/manual open admin GeoJSON + MHA rules |
| **GSI Bhukosh Landslide Data** | **Verified Portal** | Manual download via Bhukosh portal |
| **MoRTH Accident Blackspots (`data.gov.in`)** | **Verified Portal** | Manual CSV download from `data.gov.in` |
| **ISRO Bhuvan Hazard Layers** | **WMS Only (No Bulk Vector)** | WMS overlay only; bulk GeoJSON restricted |
| **IMD API / NWIC API** | **Registration Required** | API key / portal registration required |

---

## 3. Minimum Practical Set for College-Level Demonstration

To deliver a credible, verifiable, nationwide real-world safety zone experience without unmanageable bulk files or paid APIs, the minimum practical dataset set is:

1. **NDMA Sachet Live CAP Feed** (Automatic) — Real-time weather/flood/landslide/cyclone **Advisory** & **Caution** zones across India.
2. **MHA ILP / PAP / RAP Permit Boundaries** (State/District GeoJSON) — Authoritative **Restricted** (permit-required) zones across India.
3. **GSI Landslide Susceptibility / Inventory Sample** (Manual download from Bhukosh for Himalayan/tourist regions such as Himachal Pradesh / Uttarakhand) — Authoritative historical **Caution / Advisory** landslide zones.
4. *(Optional)* **MoRTH Highway Blackspots CSV** (Manual download from `data.gov.in`, filtered to valid lat/lon) — Derived `500 m` analytical **Caution** buffers.
