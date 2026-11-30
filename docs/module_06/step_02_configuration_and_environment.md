# Step 6.2 — Configuration and Environment Setup

## 1. Summary

Extended backend configuration (`backend/app/core/config.py`) and sample configuration (`backend/.env.example`) for OpenWeatherMap Current Weather API 2.5 and OpenStreetMap Overpass API integration without exposing or committing live API keys.

## 2. Added Environment Variables

- `OPENWEATHER_API_KEY`: Backend-only API key read from `backend/.env` (placeholder-checked via `Settings.is_openweather_configured` so empty, `CHANGE_ME`, `REPLACE`, `DEFERRED`, `YOUR_`, and `PLACEHOLDER` strings safely evaluate to unconfigured).
- `OPENWEATHER_BASE_URL`: Defaults to `https://api.openweathermap.org/data/2.5/weather`.
- `OPENWEATHER_TIMEOUT_SECONDS`: Defaults to `10.0`.
- `WEATHER_CACHE_TTL_SECONDS`: Defaults to `600` (10 minutes).
- `OVERPASS_API_URL`: Defaults to `https://overpass-api.de/api/interpreter`.
- `OVERPASS_TIMEOUT_SECONDS`: Defaults to `25.0`.
- `OVERPASS_USER_AGENT`: Academic prototype identification string (`SmartTouristSafetyAcademicPOC/0.6.0 (CSE473-BTech-Project)`).
- `FACILITIES_CACHE_TTL_SECONDS`: Defaults to `1800` (30 minutes).
- `FACILITIES_DEFAULT_RADIUS_METERS`: Defaults to `5000`.
- `FACILITIES_MAX_RADIUS_METERS`: Defaults to `10000` (hard upper search bound).

## 3. Security Notes

- `backend/.env` remains excluded by `.gitignore` and verified via `git check-ignore -v backend/.env`.
- Frontend `import.meta.env` and client bundles receive zero weather credentials; all OpenWeatherMap requests stay strictly server-side.
