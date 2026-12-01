# Step 11.5 — Dynamic Safety Zone Map Visualization

- **Spatial Viewport Filtering:** `GET /api/v1/geofences` supports `lat`, `lon`, `radius_m`, `is_demo`, `zone_category`, `include_expired`, and `limit` using PostGIS `ST_DWithin`.
- **Explore India Integration:** [TouristMapPage.jsx](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473-v1/frontend/src/pages/TouristMapPage.jsx) fetches geographically relevant `!is_demo` zones for the selected destination, GPS location, or clicked map point, with category filters (`All`, `Advisory`, `Caution`, `Restricted`, `Permit Required`, `Other`).
- **Consistent Styling & Accessibility:** [geolocation.js](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473-v1/frontend/src/utils/geolocation.js) and [LeafletMap.jsx](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473-v1/frontend/src/components/LeafletMap.jsx) style Advisory (Indigo), Caution (Amber), Restricted (Red), Permit Required (Purple), and Other (Teal) zones with transparent fills and context-aware legends.
- **Provenance Details:** Selecting a zone displays hazard type, official severity, source precautions, publishing authority, official link, effective/expiration timestamps, and derived/historical badges.
- **Missing Coverage Handling:** Displays `"No verified safety zone data is currently available for this location. This does not confirm that the destination is safe."`
