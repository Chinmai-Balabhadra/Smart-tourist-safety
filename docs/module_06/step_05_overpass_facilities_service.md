# Step 6.5 — Nearby Emergency Facilities (OpenStreetMap Overpass API)

## 1. Implementation

Implemented `FacilitiesService`, `build_overpass_query`, `compute_geodesic_distance_m`, and `NearbyFacilitiesResponse` in:

- [facility.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/schemas/facility.py)
- [facilities_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/facilities_service.py)
- [facilities.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/facilities.py)

## 2. Query Bounding, Parsing & Integrity

- Queries OpenStreetMap `node`, `way`, and `relation` elements for `amenity=hospital`, `healthcare=hospital`, and `amenity=police` using `out center tags 80;` and a clamped radius of `100 m`–`10000 m`.
- Computes WGS84 Haversine straight-line distance (`compute_geodesic_distance_m`) and sorts nearest-first with an explicit `distance_notice` clarifying straight-line distances only (no fake travel time or turn-by-turn routing).
- Applies conservative deduplication when identical category, facility name, and 4-decimal grid coordinate share `node`/`way`/`relation` entries, retaining the entry with richer contact metadata (`phone`, `address`, `website`, `opening_hours`).
- Implements 30-minute in-memory LRU caching and 1.2-second upstream request spacing so rapid UI clicks return `provider_status="rate_limited"` cleanly instead of hammering Overpass.
- Preserves clean empty-list responses (`available=True, total_count=0`) separately from upstream HTTP/timeout failures (`available=False`).
