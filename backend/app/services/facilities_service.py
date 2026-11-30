from collections import OrderedDict
from datetime import datetime, timezone
import logging
import math
from threading import Lock
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import get_settings
from app.schemas.facility import (
    FacilityCategory,
    FacilityCategoryFilter,
    FacilityItem,
    NearbyFacilitiesResponse,
)


logger = logging.getLogger(__name__)
OVERPASS_ATTRIBUTION = "Data © OpenStreetMap contributors, ODbL 1.0 (Overpass API)"
EARTH_RADIUS_M = 6371000.0


def compute_geodesic_distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Straight-line WGS84 spherical Haversine distance in metres."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lam = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(EARTH_RADIUS_M * c, 1)


def _compute_bbox(
    latitude: float, longitude: float, radius_m: int
) -> Tuple[float, float, float, float]:
    """Return (south, west, north, east) bounding box for a given radius in metres."""
    delta_lat = math.degrees(radius_m / EARTH_RADIUS_M)
    delta_lon = math.degrees(radius_m / (EARTH_RADIUS_M * math.cos(math.radians(latitude))))
    south = latitude - delta_lat
    north = latitude + delta_lat
    west = longitude - delta_lon
    east = longitude + delta_lon
    return south, west, north, east


def build_overpass_query(
    *,
    latitude: float,
    longitude: float,
    radius_m: int,
    category: FacilityCategoryFilter,
    timeout_seconds: int = 25,
) -> str:
    """Build a bounding-box Overpass QL query for nearby hospitals and/or police.

    Uses bbox rather than ``around:`` because several public Overpass mirrors
    return HTTP 504 for expensive radius queries but respond reliably to bbox
    queries of equivalent or larger coverage.
    """
    if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
        raise ValueError("Coordinates out of WGS84 range.")
    if radius_m < 100 or radius_m > 10000:
        raise ValueError("Search radius_m must be between 100 and 10000 metres.")

    south, west, north, east = _compute_bbox(latitude, longitude, radius_m)
    bbox = f"{south:.5f},{west:.5f},{north:.5f},{east:.5f}"

    filters: List[str] = []
    if category in ("all", "hospital"):
        filters.extend(
            [
                f'  node["amenity"="hospital"]({bbox});',
                f'  way["amenity"="hospital"]({bbox});',
                f'  relation["amenity"="hospital"]({bbox});',
                f'  node["healthcare"="hospital"]({bbox});',
                f'  way["healthcare"="hospital"]({bbox});',
            ]
        )
    if category in ("all", "police"):
        filters.extend(
            [
                f'  node["amenity"="police"]({bbox});',
                f'  way["amenity"="police"]({bbox});',
                f'  relation["amenity"="police"]({bbox});',
            ]
        )

    union_body = "\n".join(filters)
    return f"[out:json][timeout:{int(timeout_seconds)}];\n(\n{union_body}\n);\nout center tags 80;"


def _extract_address(tags: Dict[str, Any]) -> Optional[str]:
    full = tags.get("addr:full")
    if isinstance(full, str) and full.strip():
        return full.strip()

    parts = [
        tags.get(k)
        for k in (
            "addr:housenumber",
            "addr:street",
            "addr:suburb",
            "addr:city",
            "addr:state",
            "addr:postcode",
        )
        if isinstance(tags.get(k), str) and tags.get(k).strip()
    ]
    return ", ".join(p.strip() for p in parts) if parts else None


def _tag_str(tags: Dict[str, Any], *keys: str) -> Optional[str]:
    for key in keys:
        val = tags.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


class FacilitiesService:
    """Bounded, cached, throttled OpenStreetMap Overpass API facility discovery service."""

    def __init__(self, max_cache_entries: int = 200, min_request_interval_s: float = 1.2) -> None:
        self.max_cache_entries = max_cache_entries
        self.min_request_interval_s = min_request_interval_s
        self._cache: OrderedDict[
            Tuple[float, float, int, str],
            Tuple[float, List[FacilityItem], datetime],
        ] = OrderedDict()
        self._last_request_mono: float = 0.0
        self._lock = Lock()

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()
            self._last_request_mono = 0.0

    @staticmethod
    def parse_overpass_elements(
        *,
        elements: List[Dict[str, Any]],
        search_lat: float,
        search_lon: float,
        category_filter: FacilityCategoryFilter,
    ) -> List[FacilityItem]:
        seen_osm: set[Tuple[str, int]] = set()
        dedup_by_name_loc: Dict[Tuple[str, str, float, float], FacilityItem] = {}
        unnamed_items: List[FacilityItem] = []

        for el in elements:
            if not isinstance(el, dict):
                continue
            osm_type = el.get("type")
            osm_id = el.get("id")
            if osm_type not in ("node", "way", "relation") or not isinstance(osm_id, int):
                continue
            if (osm_type, osm_id) in seen_osm:
                continue

            if osm_type == "node":
                lat = el.get("lat")
                lon = el.get("lon")
            else:
                center = el.get("center")
                if not isinstance(center, dict):
                    continue
                lat = center.get("lat")
                lon = center.get("lon")

            if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
                continue

            tags = el.get("tags") if isinstance(el.get("tags"), dict) else {}
            amenity = tags.get("amenity")
            healthcare = tags.get("healthcare")

            if amenity == "police":
                cat: FacilityCategory = "police"
            elif amenity == "hospital" or healthcare == "hospital":
                cat = "hospital"
            else:
                continue

            if category_filter != "all" and cat != category_filter:
                continue

            seen_osm.add((osm_type, osm_id))
            raw_name = _tag_str(tags, "name", "name:en", "official_name")
            default_label = (
                "Unnamed Hospital (OSM)" if cat == "hospital" else "Unnamed Police Station (OSM)"
            )
            display_name = raw_name or default_label

            item = FacilityItem(
                osm_type=osm_type,
                osm_id=osm_id,
                name=display_name,
                category=cat,
                latitude=float(lat),
                longitude=float(lon),
                distance_m=compute_geodesic_distance_m(search_lat, search_lon, float(lat), float(lon)),
                address=_extract_address(tags),
                phone=_tag_str(tags, "contact:phone", "phone"),
                opening_hours=_tag_str(tags, "opening_hours"),
                website=_tag_str(tags, "contact:website", "website"),
                emergency_tag=_tag_str(tags, "emergency"),
                osm_url=f"https://www.openstreetmap.org/{osm_type}/{osm_id}",
                attribution=OVERPASS_ATTRIBUTION,
            )

            if raw_name:
                # Conservative deduplication only when identical category, exact normalized name,
                # and within ~11 m coordinate grid share the same logical facility.
                dedup_key = (
                    cat,
                    raw_name.lower(),
                    round(float(lat), 4),
                    round(float(lon), 4),
                )
                existing = dedup_by_name_loc.get(dedup_key)
                if existing is None:
                    dedup_by_name_loc[dedup_key] = item
                else:
                    existing_score = sum(
                        1 for f in (existing.phone, existing.address, existing.website, existing.opening_hours) if f
                    )
                    new_score = sum(
                        1 for f in (item.phone, item.address, item.website, item.opening_hours) if f
                    )
                    if new_score > existing_score:
                        dedup_by_name_loc[dedup_key] = item
            else:
                unnamed_items.append(item)

        combined = list(dedup_by_name_loc.values()) + unnamed_items
        combined.sort(key=lambda x: x.distance_m)
        return combined

    @staticmethod
    def _apply_category_limit(
        items: List[FacilityItem],
        category: FacilityCategoryFilter,
        limit: int,
    ) -> List[FacilityItem]:
        if category in ("hospital", "police"):
            return items[:limit]
        hospitals = [f for f in items if f.category == "hospital"][:limit]
        police = [f for f in items if f.category == "police"][:limit]
        merged = hospitals + police
        merged.sort(key=lambda x: x.distance_m)
        return merged

    def search_nearby_facilities(
        self,
        *,
        latitude: float,
        longitude: float,
        radius_m: int,
        category: FacilityCategoryFilter = "all",
        limit: int = 10,
        bypass_cache: bool = False,
    ) -> NearbyFacilitiesResponse:
        settings = get_settings()
        clamped_radius = min(max(100, int(radius_m)), settings.facilities_max_radius_meters)
        cache_key = (round(latitude, 3), round(longitude, 3), clamped_radius, category)
        now_mono = time.monotonic()

        with self._lock:
            cached = self._cache.get(cache_key)
            if cached is not None:
                expires_at, cached_items, retrieved_at = cached
                if not bypass_cache and now_mono < expires_at:
                    self._cache.move_to_end(cache_key)
                    bounded = self._apply_category_limit(cached_items, category, limit)
                    return NearbyFacilitiesResponse(
                        available=True,
                        cached=True,
                        provider_status="ok",
                        search_latitude=latitude,
                        search_longitude=longitude,
                        radius_m=clamped_radius,
                        category=category,
                        total_count=len(bounded),
                        items=bounded,
                        retrieved_at=retrieved_at,
                        attribution=OVERPASS_ATTRIBUTION,
                    )
                self._cache.pop(cache_key, None)

            elapsed = now_mono - self._last_request_mono
            if self._last_request_mono > 0.0 and elapsed < self.min_request_interval_s:
                return NearbyFacilitiesResponse(
                    available=False,
                    cached=False,
                    provider_status="rate_limited",
                    search_latitude=latitude,
                    search_longitude=longitude,
                    radius_m=clamped_radius,
                    category=category,
                    total_count=0,
                    items=[],
                    retrieved_at=datetime.now(timezone.utc),
                    attribution=OVERPASS_ATTRIBUTION,
                    detail="Overpass queries are throttled cleanly; retry shortly.",
                )
            self._last_request_mono = now_mono

        query_str = build_overpass_query(
            latitude=latitude,
            longitude=longitude,
            radius_m=clamped_radius,
            category=category,
            timeout_seconds=int(settings.overpass_timeout_seconds),
        )

        # Build an ordered list of endpoints to try.  Primary URL comes first;
        # fallback URLs (comma-separated in OVERPASS_FALLBACK_URLS) follow.
        endpoints: List[str] = [settings.overpass_api_url] + settings.overpass_fallback_urls_list
        # De-duplicate while preserving order (avoid hammering the same host twice).
        seen_ep: set = set()
        unique_endpoints: List[str] = []
        for ep in endpoints:
            ep = ep.strip()
            if ep and ep not in seen_ep:
                seen_ep.add(ep)
                unique_endpoints.append(ep)

        last_status = "unavailable"
        last_detail = "Emergency facility lookup provider is currently unavailable."

        for endpoint_url in unique_endpoints:
            try:
                with httpx.Client(
                    timeout=settings.overpass_timeout_seconds,
                    headers={
                        "User-Agent": settings.overpass_user_agent,
                        "Accept": "application/json",
                    },
                ) as client:
                    resp = client.post(endpoint_url, data={"data": query_str})

                if resp.status_code == 200:
                    data = resp.json()
                    elements = data.get("elements") if isinstance(data, dict) else None
                    if not isinstance(elements, list):
                        logger.warning("Overpass endpoint %s returned unexpected body", endpoint_url)
                        last_status = "invalid_response"
                        last_detail = "Overpass provider returned an unexpected response."
                        continue  # try next endpoint

                    parsed_items = self.parse_overpass_elements(
                        elements=elements,
                        search_lat=latitude,
                        search_lon=longitude,
                        category_filter=category,
                    )
                    retrieved_at = datetime.now(timezone.utc)
                    with self._lock:
                        if len(self._cache) >= self.max_cache_entries:
                            self._cache.popitem(last=False)
                        self._cache[cache_key] = (
                            time.monotonic() + settings.facilities_cache_ttl_seconds,
                            parsed_items,
                            retrieved_at,
                        )
                    bounded = self._apply_category_limit(parsed_items, category, limit)
                    logger.info(
                        "Overpass query succeeded via %s — %d elements parsed",
                        endpoint_url,
                        len(parsed_items),
                    )
                    return NearbyFacilitiesResponse(
                        available=True,
                        cached=False,
                        provider_status="ok",
                        search_latitude=latitude,
                        search_longitude=longitude,
                        radius_m=clamped_radius,
                        category=category,
                        total_count=len(bounded),
                        items=bounded,
                        retrieved_at=retrieved_at,
                        attribution=OVERPASS_ATTRIBUTION,
                    )

                if resp.status_code == 429:
                    logger.warning("Overpass rate-limited at %s", endpoint_url)
                    last_status = "rate_limited"
                    last_detail = "Overpass public API rate limit reached; try again shortly."
                    continue  # try next endpoint

                logger.warning("Overpass HTTP status=%s at %s", resp.status_code, endpoint_url)
                last_detail = f"Overpass provider returned HTTP {resp.status_code}."
                last_status = "unavailable"
                if resp.status_code < 500:
                    break  # 4xx client error — no point retrying other mirrors with the same query

            except httpx.TimeoutException:
                logger.warning("Overpass timeout at %s", endpoint_url)
                last_status = "timeout"
                last_detail = "Overpass request timed out; increase cache reuse or try again."
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning("Overpass transport/parse error at %s (%s)", endpoint_url, type(exc).__name__)
                last_status = "unavailable"
                last_detail = "Unable to connect to Overpass API."

        return NearbyFacilitiesResponse(
            available=False,
            cached=False,
            provider_status=last_status,
            search_latitude=latitude,
            search_longitude=longitude,
            radius_m=clamped_radius,
            category=category,
            total_count=0,
            items=[],
            retrieved_at=datetime.now(timezone.utc),
            attribution=OVERPASS_ATTRIBUTION,
            detail=last_detail,
        )


facilities_service = FacilitiesService()
