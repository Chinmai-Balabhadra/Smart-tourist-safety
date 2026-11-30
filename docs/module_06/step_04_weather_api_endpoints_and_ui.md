# Step 6.4 — Weather Endpoint and Tourist Weather UI

## 1. Backend Route

Exposed `GET /api/v1/weather/current` in [weather.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/weather.py):

- Requires authenticated user (`get_current_user`).
- Accepts query parameters `latitude` (`-90..90`), `longitude` (`-180..180`), and optional `refresh` boolean (`bypass_cache`).
- Returns structured `WeatherCurrentResponse` with explicit attribution (`Weather data © OpenWeatherMap (Current Weather API 2.5)`), `available`, `stale`, `cached`, `provider_status`, and human-readable degradation messages when unavailable.

## 2. Frontend Components

- Extended [api.js](file:///C:/Users/ASUS/OneDrive\Desktop\Project-473\frontend\src\services\api.js) with `fetchCurrentWeather`.
- Created [WeatherCard.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/components/WeatherCard.jsx) and [safety.js](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/utils/safety.js):
  - Displays temperature (`°C`), feels-like temperature, wind speed (`m/s` + `km/h`), visibility (`m` / `km`), humidity (`%`), 1h rain/snow volume, condition description, observation timestamp, and attribution.
  - Shows explicit `SIMULATION`, `Live observation`, `Cached (Recent)`, `Cached (Stale fallback)`, or `Live weather unavailable` indicators.
  - Enforces a 5-second manual refresh cooldown (`getRefreshCooldownRemainingMs`) and monotonic sequence guards (`isRequestLatest`) to avoid stale-response overwrites.
