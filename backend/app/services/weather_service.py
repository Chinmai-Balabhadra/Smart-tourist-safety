from collections import OrderedDict
from datetime import datetime, timezone
import logging
from threading import Lock
import time
from typing import Any, Dict, Optional, Tuple

import httpx

from app.core.config import get_settings
from app.schemas.weather import WeatherCurrentResponse


logger = logging.getLogger(__name__)
OWM_ATTRIBUTION = "Weather data © OpenWeatherMap (Current Weather API 2.5)"


def _to_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _to_int(val: Any) -> Optional[int]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(round(float(val)))
    except (TypeError, ValueError):
        return None


class WeatherService:
    """
    Backend OpenWeatherMap Current Weather 2.5 client with caching, retries, and stale fallback.

    Security note: API keys are read strictly from Settings and never logged or returned.
    """

    def __init__(self, max_cache_entries: int = 300, max_stale_grace_seconds: int = 3600) -> None:
        self.max_cache_entries = max_cache_entries
        self.max_stale_grace_seconds = max_stale_grace_seconds
        # key: (round(lat, 2), round(lon, 2)) -> (expires_monotonic, stale_until_monotonic, response)
        self._cache: OrderedDict[Tuple[float, float], Tuple[float, float, WeatherCurrentResponse]] = (
            OrderedDict()
        )
        self._lock = Lock()

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()

    @staticmethod
    def normalize_owm_payload(payload: Dict[str, Any], retrieved_at: datetime) -> WeatherCurrentResponse:
        if not isinstance(payload, dict) or not isinstance(payload.get("main"), dict):
            return WeatherCurrentResponse(
                available=False,
                provider_status="invalid_response",
                retrieved_at=retrieved_at,
                attribution=OWM_ATTRIBUTION,
                detail="Weather provider returned an unexpected payload structure.",
            )

        main_block = payload["main"]
        wind_block = payload.get("wind") if isinstance(payload.get("wind"), dict) else {}
        clouds_block = payload.get("clouds") if isinstance(payload.get("clouds"), dict) else {}
        rain_block = payload.get("rain") if isinstance(payload.get("rain"), dict) else {}
        snow_block = payload.get("snow") if isinstance(payload.get("snow"), dict) else {}
        sys_block = payload.get("sys") if isinstance(payload.get("sys"), dict) else {}
        weather_list = payload.get("weather") if isinstance(payload.get("weather"), list) else []
        first_weather = weather_list[0] if weather_list and isinstance(weather_list[0], dict) else {}

        raw_dt = _to_int(payload.get("dt"))
        observed_at = (
            datetime.fromtimestamp(raw_dt, tz=timezone.utc) if raw_dt is not None else None
        )

        raw_name = payload.get("name")
        location_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
        raw_country = sys_block.get("country")
        country_code = (
            raw_country.strip() if isinstance(raw_country, str) and raw_country.strip() else None
        )

        return WeatherCurrentResponse(
            available=True,
            stale=False,
            cached=False,
            provider_status="ok",
            location_name=location_name,
            country_code=country_code,
            temperature_c=_to_float(main_block.get("temp")),
            feels_like_c=_to_float(main_block.get("feels_like")),
            temp_min_c=_to_float(main_block.get("temp_min")),
            temp_max_c=_to_float(main_block.get("temp_max")),
            humidity_pct=_to_int(main_block.get("humidity")),
            pressure_hpa=_to_int(main_block.get("pressure")),
            weather_condition=(
                first_weather.get("main") if isinstance(first_weather.get("main"), str) else None
            ),
            weather_description=(
                first_weather.get("description")
                if isinstance(first_weather.get("description"), str)
                else None
            ),
            weather_code=_to_int(first_weather.get("id")),
            weather_icon=(
                first_weather.get("icon") if isinstance(first_weather.get("icon"), str) else None
            ),
            wind_speed_ms=_to_float(wind_block.get("speed")),
            wind_deg=_to_int(wind_block.get("deg")),
            visibility_m=_to_int(payload.get("visibility")),
            cloud_pct=_to_int(clouds_block.get("all")),
            rain_1h_mm=_to_float(rain_block.get("1h") if "1h" in rain_block else rain_block.get("3h")),
            snow_1h_mm=_to_float(snow_block.get("1h") if "1h" in snow_block else snow_block.get("3h")),
            observed_at=observed_at,
            retrieved_at=retrieved_at,
            attribution=OWM_ATTRIBUTION,
            detail=None,
        )

    def _stale_or_error(
        self,
        stale_candidate: Optional[WeatherCurrentResponse],
        provider_status: str,
        detail: str,
    ) -> WeatherCurrentResponse:
        if stale_candidate is not None:
            return stale_candidate.model_copy(
                update={
                    "available": True,
                    "stale": True,
                    "cached": True,
                    "provider_status": provider_status,
                    "detail": f"Showing stale cached weather ({detail}).",
                }
            )
        return WeatherCurrentResponse(
            available=False,
            stale=False,
            cached=False,
            provider_status=provider_status,
            retrieved_at=datetime.now(timezone.utc),
            attribution=OWM_ATTRIBUTION,
            detail=detail,
        )

    def get_current_weather(
        self,
        latitude: float,
        longitude: float,
        *,
        bypass_cache: bool = False,
    ) -> WeatherCurrentResponse:
        settings = get_settings()
        cache_key = (round(latitude, 2), round(longitude, 2))
        now_mono = time.monotonic()
        stale_candidate: Optional[WeatherCurrentResponse] = None

        with self._lock:
            entry = self._cache.get(cache_key)
            if entry is not None:
                expires_at, stale_until, cached_resp = entry
                if not bypass_cache and now_mono < expires_at:
                    self._cache.move_to_end(cache_key)
                    return cached_resp.model_copy(update={"cached": True, "stale": False})
                if now_mono < stale_until:
                    stale_candidate = cached_resp
                else:
                    self._cache.pop(cache_key, None)

        if not settings.is_openweather_configured:
            return self._stale_or_error(
                stale_candidate,
                "missing_key",
                "OpenWeatherMap API key is not configured.",
            )

        last_status = "unavailable"
        last_detail = "Weather provider unavailable."

        # Bounded retry (max 2 attempts total) for transient timeouts/5xx; never log URL or appid
        for attempt in range(2):
            try:
                with httpx.Client(timeout=settings.openweather_timeout_seconds) as client:
                    resp = client.get(
                        settings.openweather_base_url,
                        params={
                            "lat": f"{latitude:.6f}",
                            "lon": f"{longitude:.6f}",
                            "appid": settings.openweather_api_key.strip(),
                            "units": "metric",
                        },
                    )
                if resp.status_code == 200:
                    payload = resp.json()
                    normalized = self.normalize_owm_payload(payload, datetime.now(timezone.utc))
                    if not normalized.available:
                        return self._stale_or_error(
                            stale_candidate,
                            normalized.provider_status,
                            normalized.detail or "Invalid weather response.",
                        )
                    with self._lock:
                        if len(self._cache) >= self.max_cache_entries:
                            self._cache.popitem(last=False)
                        now_save = time.monotonic()
                        self._cache[cache_key] = (
                            now_save + settings.weather_cache_ttl_seconds,
                            now_save + settings.weather_cache_ttl_seconds + self.max_stale_grace_seconds,
                            normalized,
                        )
                    return normalized

                if resp.status_code == 401:
                    logger.warning("OpenWeatherMap HTTP 401 unauthorized/inactive key")
                    return self._stale_or_error(
                        stale_candidate,
                        "unauthorized",
                        "OpenWeatherMap API key was rejected or is awaiting activation.",
                    )
                if resp.status_code == 429:
                    logger.warning("OpenWeatherMap HTTP 429 rate limited")
                    return self._stale_or_error(
                        stale_candidate,
                        "rate_limited",
                        "OpenWeatherMap rate limit reached; try again shortly.",
                    )

                logger.warning("OpenWeatherMap unexpected HTTP status=%s", resp.status_code)
                last_status = "unavailable"
                last_detail = f"Weather provider returned HTTP {resp.status_code}."
                if resp.status_code < 500:
                    break
            except httpx.TimeoutException:
                logger.warning("OpenWeatherMap request timeout (attempt=%s)", attempt + 1)
                last_status = "timeout"
                last_detail = "Weather provider request timed out."
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning("OpenWeatherMap transport/parse error (%s)", type(exc).__name__)
                last_status = "unavailable"
                last_detail = "Unable to connect to weather provider."

            if attempt == 0:
                time.sleep(0.25)

        return self._stale_or_error(stale_candidate, last_status, last_detail)


weather_service = WeatherService()
