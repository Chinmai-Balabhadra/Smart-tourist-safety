# Step 6.12 — Live External API & Security Audit

## 1. Controlled Live Integration Verification

Executed scratch probe against public demonstration coordinates after log sanitization hardening:

- **OpenWeatherMap Current Weather 2.5 (`GET /api/v1/weather/current`)**:
  - New Delhi (`28.6139, 77.2090`): HTTP `200 OK`, `available=True`, `provider_status="ok"`, `location_name="Parliament House, Delhi"`, `country_code="IN"`, `temperature_c=16.99`, `weather_condition="Mist"`, `wind_speed_ms=0.0`, `visibility_m=1300`.
  - Manali (`32.2432, 77.1892`): HTTP `200 OK`, `available=True`, `provider_status="ok"`, `location_name="Manali"`, `temperature_c=3.69`, `weather_condition="Clouds"`.
- **Overpass API (`GET /api/v1/facilities/nearby`)** — Post-fix results after `fix(module-06)` commit:
  - **Root cause identified**: FOSSGIS public mirrors (`overpass-api.de`, `lz4.overpass-api.de`, `z.overpass-api.de`) and `overpass.kumi.systems` / `overpass.private.coffee` all produced `WinError 10054` (TLS/TCP reset at handshake) or `ReadTimeout` from this machine's IP — consistent with ISP/CGNAT IP-level blocking on FOSSGIS infrastructure.
  - **Working endpoint confirmed**: `maps.mail.ru/osm/tools/overpass/api/interpreter` returned HTTP `200 OK` with real India-wide OSM data. Status page confirmed 8 available rate-limit slots.
    - New Delhi bbox query (5 km radius): HTTP `200`, 10 OSM elements including `General Williams Hospital`, `Guru Harkrishan Polyclinic Bangla Sahib`, and police entries — **real facility data verified**.
    - Manali bbox query: HTTP `200`, 7 elements — **real facility data verified**.
  - **`around:` vs bbox**: `around:3000` radius queries to `maps.mail.ru` timed out (HTTP 504 — expensive server-side). Equivalent **bounding box** queries succeeded in ~10 s.
  - **Fix applied**: `build_overpass_query()` switched from `around:{radius_m}` to computed WGS84 bounding box. `search_nearby_facilities()` now iterates an ordered endpoint list (primary `OVERPASS_API_URL` → `OVERPASS_FALLBACK_URLS` list) and stops at first HTTP 200. No retries within the same endpoint; single attempt per mirror eliminates unnecessary wait on blocked hosts.
  - **`maps.mail.ru` now configured as default primary** in both `config.py` defaults and `.env.example`. `overpass-api.de` retained as fallback for environments where it works (other networks/deployments).
  - **`overpass.osm.ch`**: Returns HTTP 200 but zero elements for Indian coordinates — Swiss regional mirror only; excluded from fallback chain.
- **End-to-End Rule-Based Risk & Cleanup**:
  - `POST /api/v1/risk/assess` on Shimla Ridge (`31.1048, 77.1734`, `location_source="simulation"`) returned HTTP `201 Created` (`overall="Moderate"`, `weather="Low"`, `geofence="Moderate"`, `is_demo=True`, `rule_codes=["GF_MOD_ZONE"]`).
  - `GET /api/v1/admin/risk/summary` returned HTTP `200 OK` with `openweather_configured=True`, `overpass_configured=True`, `nominatim_enabled=True`.
  - Temporary probe users and assessments deleted cleanly (`users=2`, `geofences=8`, `risk_assessments=0`).

## 2. Overpass Connectivity Troubleshooting Summary

| Endpoint | Probe Result |
|---|---|
| `overpass-api.de` (FOSSGIS Main) | `ConnectError WinError 10054` — TLS blocked |
| `lz4.overpass-api.de` (FOSSGIS LZ4) | `ConnectError WinError 10054` — TLS blocked |
| `z.overpass-api.de` (FOSSGIS Z) | `ReadTimeout` |
| `overpass.kumi.systems` | `ReadTimeout` |
| `overpass.private.coffee` | `ReadTimeout` |
| `overpass.osm.ch` | HTTP 200 but 0 elements (Swiss regional only) |
| `maps.mail.ru` | **HTTP 200 — WORKING** (global India coverage, bbox queries) |

## 3. Security Audit Checklist

- `backend/.env` confirmed ignored by `.gitignore`.
- `httpx` and `httpcore` loggers pinned to `WARNING` in [logging_config.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/core/logging_config.py) so `appid=` query parameters never appear in logs.
- Zero `localStorage` or `sessionStorage` usage anywhere in `frontend/src/`.
- `OPENWEATHER_API_KEY` absent from frontend code and documentation.
