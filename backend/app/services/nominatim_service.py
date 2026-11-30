from collections import OrderedDict
import logging
from threading import Lock
import time
from typing import Any, Dict, Optional, Tuple

import httpx

from app.core.config import get_settings
from app.schemas.location import ReverseGeocodeResponse


logger = logging.getLogger(__name__)
OSM_ATTRIBUTION = "Data © OpenStreetMap contributors, ODbL 1.0 (Nominatim)"


class NominatimService:
    """
    Throttled, cached, non-PII reverse geocoding client backed by public Nominatim.

    Academic prototype safeguards:
    - Sends only rounded/raw coordinates (no user IDs, emails, cookies, or tokens).
    - Respects >= 1.1s minimum interval between outbound HTTP requests.
    - Falls back gracefully if throttled, disabled, timed out, or unreachable.
    """

    def __init__(self, cache_ttl_seconds: int = 1800, max_cache_entries: int = 500) -> None:
        self.cache_ttl_seconds = cache_ttl_seconds
        self.max_cache_entries = max_cache_entries
        self._cache: OrderedDict[Tuple[float, float], Tuple[float, ReverseGeocodeResponse]] = OrderedDict()
        self._last_request_monotonic: float = 0.0
        self._lock = Lock()

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()
            self._last_request_monotonic = 0.0

    @staticmethod
    def _extract_address_fields(payload: Dict[str, Any], latitude: float, longitude: float) -> ReverseGeocodeResponse:
        address = payload.get("address") if isinstance(payload.get("address"), dict) else {}
        locality = (
            address.get("suburb")
            or address.get("neighbourhood")
            or address.get("village")
            or address.get("hamlet")
            or address.get("quarter")
        )
        city = (
            address.get("city")
            or address.get("town")
            or address.get("state_district")
            or address.get("county")
        )
        state = address.get("state")
        country = address.get("country")

        compact_parts = [part for part in (locality, city, state, country) if isinstance(part, str) and part.strip()]
        display_name = payload.get("display_name")
        label = (
            ", ".join(compact_parts)
            if compact_parts
            else (
                display_name.strip()
                if isinstance(display_name, str) and display_name.strip()
                else f"{latitude:.5f}, {longitude:.5f}"
            )
        )
        return ReverseGeocodeResponse(
            available=True,
            label=label,
            locality=locality,
            city=city,
            state=state,
            country=country,
            attribution=OSM_ATTRIBUTION,
            cached=False,
            detail=None,
        )

    def reverse_geocode(self, latitude: float, longitude: float) -> ReverseGeocodeResponse:
        settings = get_settings()
        cache_key = (round(latitude, 3), round(longitude, 3))
        now = time.monotonic()

        with self._lock:
            cached_entry = self._cache.get(cache_key)
            if cached_entry is not None:
                expires_at, cached_response = cached_entry
                if expires_at > now:
                    self._cache.move_to_end(cache_key)
                    return cached_response.model_copy(update={"cached": True})
                self._cache.pop(cache_key, None)

            if not settings.nominatim_enabled:
                return ReverseGeocodeResponse(
                    available=False,
                    label=f"{latitude:.5f}, {longitude:.5f}",
                    attribution=OSM_ATTRIBUTION,
                    cached=False,
                    detail="External reverse geocoding is disabled by configuration.",
                )

            elapsed = now - self._last_request_monotonic
            if self._last_request_monotonic > 0.0 and elapsed < settings.nominatim_min_interval_seconds:
                return ReverseGeocodeResponse(
                    available=False,
                    label=f"{latitude:.5f}, {longitude:.5f}",
                    attribution=OSM_ATTRIBUTION,
                    cached=False,
                    detail="Reverse geocoding temporarily throttled to comply with Nominatim rate limits. Retry shortly.",
                )
            self._last_request_monotonic = now

        base_url = settings.nominatim_base_url.rstrip("/")
        try:
            with httpx.Client(
                timeout=settings.nominatim_timeout_seconds,
                headers={"User-Agent": settings.nominatim_user_agent, "Accept": "application/json"},
            ) as client:
                response = client.get(
                    f"{base_url}/reverse",
                    params={
                        "lat": f"{latitude:.6f}",
                        "lon": f"{longitude:.6f}",
                        "format": "jsonv2",
                        "addressdetails": 1,
                        "zoom": 16,
                    },
                )
                response.raise_for_status()
                payload = response.json()
        except httpx.TimeoutException:
            return ReverseGeocodeResponse(
                available=False,
                label=f"{latitude:.5f}, {longitude:.5f}",
                attribution=OSM_ATTRIBUTION,
                cached=False,
                detail="External reverse geocoding timed out; coordinates and local geofencing remain active.",
            )
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Nominatim lookup failed (%s)", type(exc).__name__)
            return ReverseGeocodeResponse(
                available=False,
                label=f"{latitude:.5f}, {longitude:.5f}",
                attribution=OSM_ATTRIBUTION,
                cached=False,
                detail="External reverse geocoding unavailable; coordinates and local geofencing remain active.",
            )

        if not isinstance(payload, dict) or payload.get("error"):
            return ReverseGeocodeResponse(
                available=False,
                label=f"{latitude:.5f}, {longitude:.5f}",
                attribution=OSM_ATTRIBUTION,
                cached=False,
                detail="No address metadata returned for these coordinates.",
            )

        parsed = self._extract_address_fields(payload, latitude, longitude)
        with self._lock:
            if len(self._cache) >= self.max_cache_entries:
                self._cache.popitem(last=False)
            self._cache[cache_key] = (time.monotonic() + self.cache_ttl_seconds, parsed)

        return parsed


nominatim_service = NominatimService()
