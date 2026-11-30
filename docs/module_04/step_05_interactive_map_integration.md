# Module 4 — Step 4.5: Interactive Leaflet Map Integration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Map Component (`frontend/src/components/LeafletMap.jsx`)

- Uses `MapContainer`, `TileLayer`, `Marker`, `Circle`, `Polygon`, `Popup`, and React Leaflet `useMap`/`useMapEvents` hooks backed by free OpenStreetMap tiles.
- Distinct visual styles:
  - **Tourist Marker:** Bundled Leaflet default marker icon with mode-labeled popup (`Current Browser GPS Position` vs `Simulated Tourist Position`).
  - **GPS Accuracy Circle:** Sky-blue dashed ring (`#0284c7`) shown only when `accuracy_m` is available in live mode, distinct from geofence overlays.
  - **Demonstration Geofences:** Restricted (`#be123c` rose dashed), Caution (`#b45309` amber), Advisory (`#4338ca` indigo dashed), Demonstration (`#0f766e` teal), and Inactive (`#64748b` slate).
- Interactive popups display visible `DEMO DATA` tags, category, severity, zone type/radius, and description.
- Neutral initial India center (`[20.5937, 78.9629]`, zoom `5`) is labeled as a neutral fallback view when location is unavailable rather than claiming it as the tourist's real position.
- Viewport recentering runs via `ViewportController` only on initial location acquisition, explicit `Recenter` clicks, or demo preset changes — preserving user pan/zoom during ongoing updates.
- Responsive map heights (`h-[340px] sm:h-[440px]`) and compact legend avoid horizontal page overflow on mobile viewports.
