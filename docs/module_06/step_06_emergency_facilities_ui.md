# Step 6.6 — Interactive Emergency Facility Map & List UI

## 1. Map Layer Integration

Extended [LeafletMap.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/components/LeafletMap.jsx) to support optional Module 6 overlays without altering existing Module 4/5 usages:

- Added `facilities` and `searchRadiusOverlay` props.
- Distinct high-contrast offline-safe Leaflet `L.divIcon` markers (`+` in red for OpenStreetMap hospitals, `P` in blue for OpenStreetMap police stations).
- Informative facility `<Popup>` cards displaying category, approximate straight-line distance (`formatDistanceM`), facility name, address, phone number, opening hours, emergency tag, and clickable OpenStreetMap URL (`target="_blank" rel="noopener noreferrer"`).
- Dashed cyan search radius overlay circle centered on active search coordinates.
- Conditional Legend badges shown when facility markers are loaded.

## 2. Facilities Panel

Created [FacilitiesPanel.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/components/FacilitiesPanel.jsx) and integrated it inside [TouristSafetyPage.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/pages/TouristSafetyPage.jsx):

- Category filters (`All Facilities`, `Hospitals`, `Police Stations`) and search radius selector (`2 km`, `5 km`, `10 km`).
- Nearest-first sorted list with `"Center Map"` button to pan/zoom Leaflet directly onto any selected facility.
- Explicit straight-line geodesic distance notice and clean empty-result / upstream-outage recovery UI.
