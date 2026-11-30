# Step 6.7 — Safety Assessment & Location Context Flow

## 1. Route & Navigation Wiring

- Registered `/tourist/safety` route wrapped in `<RoleProtectedRoute allowedRoles={["tourist"]}>` inside [App.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/App.jsx).
- Added desktop & mobile `"Safety & Weather"` link for tourist users in [Navbar.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/components/Navbar.jsx).
- Replaced the Module 6 upcoming card in [TouristDashboardPage.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/pages/TouristDashboardPage.jsx) with an active card & header link to `/tourist/safety`, keeping Module 7 (`AI Safety Assistant`) cleanly marked upcoming.

## 2. Explicit Consent & Race Safety

In [TouristSafetyPage.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/pages/TouristSafetyPage.jsx):

- Reuses active Module 4 session coordinates if present (showing live vs simulation provenance).
- Never triggers `navigator.geolocation.getCurrentPosition` silently on page load; requires explicit click on `"Capture Live GPS"`.
- Provides curated Indian Simulation Presets (Manali Mall Road, Shimla Ridge, India Gate New Delhi, Gateway of India Mumbai) labeled `SIMULATION`, plus manual coordinate inputs.
- Protects async Weather & Overpass fetches using monotonic sequence refs (`weatherSeqRef`, `facilitiesSeqRef`) so earlier slow requests cannot overwrite newer user selections.
- Embeds `SosModal` so SOS alerts stay immediately reachable regardless of weather/Overpass health.
