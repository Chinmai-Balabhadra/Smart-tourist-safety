# Step 6.3 — Backend OpenWeatherMap Current Weather Service

## 1. Implementation

Implemented `WeatherService` and singleton `weather_service` in [weather_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/weather_service.py) alongside Pydantic response contract `WeatherCurrentResponse` in [weather.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/schemas/weather.py).

## 2. Key Capabilities

- Uses `httpx.Client` with configured `OPENWEATHER_TIMEOUT_SECONDS` and query parameters (`lat`, `lon`, `appid`, `units=metric`).
- Preserves zero values accurately (`0.0 °C`, `0 m` visibility, `0.0 m/s` wind, `0%` humidity/clouds) using explicit `is not None` numeric converters.
- Maintains a thread-safe LRU-bounded in-memory cache keyed by coordinates rounded to 2 decimal places (`~1.1 km`) with configurable TTL (`WEATHER_CACHE_TTL_SECONDS`, default 10 minutes).
- Implements bounded retry (maximum 2 attempts on timeouts/5xx) and stale-cache fallback (`max_stale_grace_seconds = 3600`), flagging fallback responses with `stale=True`, `cached=True`, and the upstream reason.
- Never logs `appid`, query URLs containing secrets, or raw exception traces exposing credentials.
