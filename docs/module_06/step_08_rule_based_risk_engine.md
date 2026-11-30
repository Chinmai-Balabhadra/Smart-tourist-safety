# Step 6.8 — Deterministic Rule-Based Risk Engine

## 1. Engine Architecture

Implemented explainable, deterministic rules (`RULE_SET_VERSION = "v1.0-academic"`) in [risk_assessment_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/risk_assessment_service.py):

- **Weather Rules (`evaluate_weather_rules`)**:
  - Evaluates Thunderstorm codes (`200..232`) -> `High` (`WX_HIGH_THUNDERSTORM`).
  - Wind speed: `>= 15.0 m/s` -> `High` (`WX_HIGH_WIND`), `10.0–14.9 m/s` -> `Moderate` (`WX_MOD_WIND`).
  - Visibility: `< 500 m` -> `High` (`WX_HIGH_VISIBILITY`), `500–1999 m` -> `Moderate` (`WX_MOD_VISIBILITY`).
  - Temperature extremes: `>= 42.0 °C` -> `High` (`WX_HIGH_HEAT`), `<= 0.0 °C` -> `High` (`WX_HIGH_FREEZE`), `35.0–41.9 °C` -> `Moderate` (`WX_MOD_HEAT`), `0.1–5.0 °C` -> `Moderate` (`WX_MOD_COLD`).
  - Non-thunderstorm precipitation -> `Moderate` (`WX_MOD_PRECIPITATION`).
  - Outages or observations older than `MAX_WEATHER_OBSERVATION_AGE_S` (1 hour) -> `Unknown` (`WX_DATA_UNAVAILABLE`, `WX_DATA_STALE`) with explicit missing inputs list.
- **Geofence Rules (`evaluate_geofence_rules`)**:
  - Uses PostGIS spatial query `query_active_geofences_containing_point` in [geofence_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/geofence_service.py) over active geofences (`severity`: high/moderate/low -> `GF_HIGH_ZONE`, `GF_MOD_ZONE`, `GF_LOW_ZONE`), preserving `is_demo` provenance.
- **Aggregation Precedence (`aggregate_overall_risk`)**:
  1. Any `High` -> `High` (critical risk is never masked by a missing secondary source).
  2. Otherwise, any `Unknown` -> `Unknown`.
  3. Otherwise, any `Moderate` -> `Moderate`.
  4. Both `Low` -> `Low`.

No machine-learning models, opaque scores, LLMs, or external AI dependencies are used in Module 6.
