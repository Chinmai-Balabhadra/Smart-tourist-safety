from collections import OrderedDict
from datetime import datetime, timezone
import logging
import math
import re
from threading import Event, Lock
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
DEMO_FALLBACK_ATTRIBUTION = (
    "Offline Academic Demonstration Dataset (Live Overpass API Unavailable — Not Live Data)"
)
EARTH_RADIUS_M = 6371000.0

# Clearly labelled offline demonstration landmarks for academic POC continuity
# when all live Overpass mirrors are unreachable and demo fallback is enabled.
_DEMO_FACILITIES: Tuple[Dict[str, Any], ...] = (
    # Manali demonstration region
    {
        "osm_type": "node",
        "osm_id": -900101,
        "name": "[Demo Fallback] Lady Willingdon Hospital, Manali",
        "category": "hospital",
        "latitude": 32.2451,
        "longitude": 77.1889,
        "address": "Circuit House Road, Manali, Himachal Pradesh 175131",
    },
    {
        "osm_type": "node",
        "osm_id": -900102,
        "name": "[Demo Fallback] Mission Hospital, Manali",
        "category": "hospital",
        "latitude": 32.2449,
        "longitude": 77.1895,
        "address": "Model Town, Manali, Himachal Pradesh 175131",
    },
    {
        "osm_type": "node",
        "osm_id": -900103,
        "name": "[Demo Fallback] Police Station Manali",
        "category": "police",
        "latitude": 32.2392,
        "longitude": 77.1828,
        "address": "Mall Road / Aleo Link, Manali, Himachal Pradesh 175131",
    },
    # New Delhi demonstration region
    {
        "osm_type": "node",
        "osm_id": -900201,
        "name": "[Demo Fallback] Dr. Ram Manohar Lohia Hospital",
        "category": "hospital",
        "latitude": 28.6258,
        "longitude": 77.2022,
        "address": "Baba Kharak Singh Marg, New Delhi 110001",
    },
    {
        "osm_type": "node",
        "osm_id": -900202,
        "name": "[Demo Fallback] Guru Harkrishan Polyclinic Bangla Sahib",
        "category": "hospital",
        "latitude": 28.6263,
        "longitude": 77.2089,
        "address": "Bangla Sahib Marg, Connaught Place, New Delhi 110001",
    },
    {
        "osm_type": "node",
        "osm_id": -900203,
        "name": "[Demo Fallback] Connaught Place Police Station",
        "category": "police",
        "latitude": 28.6328,
        "longitude": 77.2197,
        "address": "Baba Kharak Singh Marg, Connaught Place, New Delhi 110001",
    },
    # Shimla demonstration region
    {
        "osm_type": "node",
        "osm_id": -900301,
        "name": "[Demo Fallback] Indira Gandhi Medical College (IGMC) Hospital",
        "category": "hospital",
        "latitude": 31.1066,
        "longitude": 77.1818,
        "address": "Lakkar Bazar, Shimla, Himachal Pradesh 171001",
    },
    {
        "osm_type": "node",
        "osm_id": -900302,
        "name": "[Demo Fallback] Sadar Police Station, Shimla",
        "category": "police",
        "latitude": 31.1038,
        "longitude": 77.1715,
        "address": "The Mall, Shimla, Himachal Pradesh 171001",
    },
)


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
                f'  nwr["amenity"="hospital"]({bbox});',
                f'  nwr["healthcare"="hospital"]({bbox});',
            ]
        )
    if category in ("all", "police"):
        filters.append(f'  nwr["amenity"="police"]({bbox});')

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


def _normalize_facility_name(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def _facility_metadata_score(item: FacilityItem) -> Tuple[int, bool, int]:
    populated = sum(
        1
        for f in (
            item.phone,
            item.address,
            item.website,
            item.opening_hours,
            item.emergency_tag,
        )
        if f
    )
    return (populated, " " in item.name, len(item.name))


def _are_duplicate_facilities(a: FacilityItem, b: FacilityItem) -> bool:
    if a.category != b.category:
        return False
    norm_a = _normalize_facility_name(a.name)
    norm_b = _normalize_facility_name(b.name)
    if not norm_a or not norm_b:
        return False
    dist_m = compute_geodesic_distance_m(a.latitude, a.longitude, b.latitude, b.longitude)
    if dist_m > 250.0:
        return False
    if norm_a == norm_b:
        return True
    shorter, longer = (norm_a, norm_b) if len(norm_a) <= len(norm_b) else (norm_b, norm_a)
    if len(shorter) >= 8 and shorter in longer and (len(longer) - len(shorter)) <= 20:
        return True
    return False


def _merge_facility_pair(existing: FacilityItem, candidate: FacilityItem) -> FacilityItem:
    if _facility_metadata_score(candidate) > _facility_metadata_score(existing):
        primary, secondary = candidate, existing
    else:
        primary, secondary = existing, candidate

    updates: Dict[str, Any] = {}
    for field_name in ("address", "phone", "opening_hours", "website", "emergency_tag"):
        if not getattr(primary, field_name) and getattr(secondary, field_name):
            updates[field_name] = getattr(secondary, field_name)
    if primary.distance_m > secondary.distance_m:
        updates["distance_m"] = secondary.distance_m
    return primary.model_copy(update=updates) if updates else primary


class FacilitiesService:
    """Bounded, cached, throttled OpenStreetMap Overpass API facility discovery service."""

    def __init__(self, max_cache_entries: int = 200, min_request_interval_s: float = 1.1) -> None:
        self.max_cache_entries = max_cache_entries
        self.min_request_interval_s = min_request_interval_s
        self._cache: OrderedDict[
            Tuple[float, float, int, str],
            Tuple[float, List[FacilityItem], datetime],
        ] = OrderedDict()
        self._inflight: Dict[Tuple[float, float, int, str], Dict[str, Any]] = {}
        self._last_request_mono: float = 0.0
        self._lock = Lock()
        self._http_client: Optional[httpx.Client] = None

    def _get_http_client(self, headers: Dict[str, str]) -> httpx.Client:
        with self._lock:
            if self._http_client is None or self._http_client.is_closed:
                self._http_client = httpx.Client(
                    limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
                    headers=headers,
                )
            return self._http_client

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()
            self._inflight.clear()
            self._last_request_mono = 0.0
            if self._http_client is not None and not self._http_client.is_closed:
                self._http_client.close()
                self._http_client = None

    @staticmethod
    def parse_overpass_elements(
        *,
        elements: List[Dict[str, Any]],
        search_lat: float,
        search_lon: float,
        category_filter: FacilityCategoryFilter,
        max_distance_m: Optional[int] = None,
    ) -> List[FacilityItem]:
        seen_osm: set[Tuple[str, int]] = set()
        named_items: List[FacilityItem] = []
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
            distance_m = compute_geodesic_distance_m(search_lat, search_lon, float(lat), float(lon))
            if max_distance_m is not None and distance_m > float(max_distance_m):
                continue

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
                distance_m=distance_m,
                address=_extract_address(tags),
                phone=_tag_str(tags, "contact:phone", "phone"),
                opening_hours=_tag_str(tags, "opening_hours"),
                website=_tag_str(tags, "contact:website", "website"),
                emergency_tag=_tag_str(tags, "emergency"),
                osm_url=f"https://www.openstreetmap.org/{osm_type}/{osm_id}",
                attribution=OVERPASS_ATTRIBUTION,
            )

            if raw_name:
                # Conservative deduplication: merge only when same category, compatible normalized
                # name (exact match or shared core stem such as "civilhospital" vs
                # "Civil Hospital Phagwara"), and within 250 m campus proximity.
                matched_idx: Optional[int] = None
                for idx, existing in enumerate(named_items):
                    if _are_duplicate_facilities(existing, item):
                        matched_idx = idx
                        break
                if matched_idx is None:
                    named_items.append(item)
                else:
                    named_items[matched_idx] = _merge_facility_pair(named_items[matched_idx], item)
            else:
                unnamed_items.append(item)

        combined = named_items + unnamed_items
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

    @staticmethod
    def _build_demo_fallback_items(
        *,
        latitude: float,
        longitude: float,
        radius_m: int,
        category: FacilityCategoryFilter,
        limit: int,
    ) -> List[FacilityItem]:
        """Return clearly labelled offline demonstration facilities within circular radius_m."""
        matches: List[FacilityItem] = []
        for entry in _DEMO_FACILITIES:
            cat: FacilityCategory = entry["category"]
            if category != "all" and cat != category:
                continue
            dist_m = compute_geodesic_distance_m(
                latitude, longitude, float(entry["latitude"]), float(entry["longitude"])
            )
            if dist_m > float(radius_m):
                continue
            matches.append(
                FacilityItem(
                    osm_type=entry["osm_type"],
                    osm_id=int(entry["osm_id"]),
                    name=entry["name"],
                    category=cat,
                    latitude=float(entry["latitude"]),
                    longitude=float(entry["longitude"]),
                    distance_m=dist_m,
                    address=entry.get("address"),
                    osm_url="https://www.openstreetmap.org/",
                    attribution=DEMO_FALLBACK_ATTRIBUTION,
                )
            )
        matches.sort(key=lambda x: x.distance_m)
        return FacilitiesService._apply_category_limit(matches, category, limit)

    def search_nearby_facilities(
        self,
        *,
        latitude: float,
        longitude: float,
        radius_m: int,
        category: FacilityCategoryFilter = "all",
        limit: int = 10,
        bypass_cache: bool = False,
        allow_demo_fallback: bool = False,
        timeout_seconds: Optional[float] = None,
    ) -> NearbyFacilitiesResponse:
        settings = get_settings()
        clamped_radius = min(max(100, int(radius_m)), settings.facilities_max_radius_meters)
        cache_key = (round(latitude, 3), round(longitude, 3), clamped_radius, category)
        now_mono = time.monotonic()

        stale_entry: Optional[Tuple[List[FacilityItem], datetime]] = None
        inflight_entry: Optional[Dict[str, Any]] = None
        is_leader = False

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
                        stale=False,
                        is_demo_fallback=False,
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
                stale_entry = (cached_items, retrieved_at)

            # Deduplicate identical concurrent requests
            existing_entry = self._inflight.get(cache_key)
            if existing_entry is not None:
                inflight_entry = existing_entry
            else:
                inflight_entry = {"event": Event(), "result": None}
                self._inflight[cache_key] = inflight_entry
                is_leader = True

        if not is_leader and inflight_entry is not None:
            inflight_entry["event"].wait(timeout=22.0)
            shared_res = inflight_entry.get("result")
            if shared_res is not None:
                bounded = self._apply_category_limit(shared_res.items, category, limit)
                return shared_res.model_copy(
                    update={"items": bounded, "total_count": len(bounded)}
                )

        try:
            with self._lock:
                now_mono = time.monotonic()
                elapsed = now_mono - self._last_request_mono
                if self._last_request_mono > 0.0 and elapsed < self.min_request_interval_s:
                    wait_s = self.min_request_interval_s - elapsed
                else:
                    wait_s = 0.0
                self._last_request_mono = now_mono + wait_s

            if wait_s > 0.0 and wait_s <= 1.2:
                time.sleep(wait_s)

            query_timeout_s = max(8, min(15, int(settings.overpass_timeout_seconds)))
            query_str = build_overpass_query(
                latitude=latitude,
                longitude=longitude,
                radius_m=clamped_radius,
                category=category,
                timeout_seconds=query_timeout_s,
            )

            endpoints: List[str] = [settings.overpass_api_url] + settings.overpass_fallback_urls_list
            seen_ep: set = set()
            unique_endpoints: List[str] = []
            for ep in endpoints:
                ep = ep.strip()
                if ep and ep not in seen_ep:
                    seen_ep.add(ep)
                    unique_endpoints.append(ep)

            if timeout_seconds is not None:
                overall_budget_s = max(2.0, float(timeout_seconds))
            else:
                overall_budget_s = max(float(settings.overpass_timeout_seconds), 20.0)
            deadline_mono = time.monotonic() + overall_budget_s

            client = self._get_http_client(
                {
                    "User-Agent": settings.overpass_user_agent,
                    "Accept": "application/json",
                }
            )

            last_status = "unavailable"
            user_friendly_unavailable = (
                "Nearby hospitals and police stations are temporarily unavailable. Please try again."
            )

            for idx, endpoint_url in enumerate(unique_endpoints):
                remaining_s = deadline_mono - time.monotonic()
                if remaining_s < 1.0:
                    logger.warning("Overpass overall deadline reached before %s", endpoint_url)
                    last_status = "timeout"
                    break

                remaining_endpoints = max(1, len(unique_endpoints) - idx)
                # Allocate a fair share of the remaining deadline to this endpoint so primary cannot starve fallback
                per_endpoint_s = min(9.0, max(1.2, remaining_s / remaining_endpoints))
                max_attempts = 2 if idx == 0 else 1

                for attempt in range(max_attempts):
                    attempt_remaining_s = min(per_endpoint_s, deadline_mono - time.monotonic())
                    if attempt_remaining_s < 1.0:
                        last_status = "timeout"
                        break

                    request_timeout = httpx.Timeout(
                        attempt_remaining_s,
                        connect=min(4.0, attempt_remaining_s),
                    )
                    try:
                        resp = client.post(
                            endpoint_url,
                            data={"data": query_str},
                            timeout=request_timeout,
                        )

                        if resp.status_code == 200:
                            data = resp.json()
                            elements = data.get("elements") if isinstance(data, dict) else None
                            if not isinstance(elements, list):
                                logger.warning(
                                    "Overpass endpoint %s returned unexpected JSON structure",
                                    endpoint_url,
                                )
                                last_status = "invalid_response"
                                break

                            parsed_items = self.parse_overpass_elements(
                                elements=elements,
                                search_lat=latitude,
                                search_lon=longitude,
                                category_filter=category,
                                max_distance_m=clamped_radius,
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
                                "Overpass query succeeded via %s — %d elements within %dm",
                                endpoint_url,
                                len(parsed_items),
                                clamped_radius,
                            )
                            res_obj = NearbyFacilitiesResponse(
                                available=True,
                                cached=False,
                                stale=False,
                                is_demo_fallback=False,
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
                            if inflight_entry is not None:
                                inflight_entry["result"] = res_obj
                            return res_obj

                        if resp.status_code == 429:
                            retry_after_raw = resp.headers.get("Retry-After", "")
                            logger.warning("Overpass rate-limited (429) at %s", endpoint_url)
                            last_status = "rate_limited"
                            try:
                                retry_after_s = float(retry_after_raw)
                            except (TypeError, ValueError):
                                retry_after_s = 0.0
                            if (
                                attempt + 1 < max_attempts
                                and 0.0 < retry_after_s <= 2.0
                                and (deadline_mono - time.monotonic()) > (retry_after_s + 1.5)
                            ):
                                time.sleep(retry_after_s)
                                continue
                            break

                        logger.warning("Overpass HTTP status=%s at %s", resp.status_code, endpoint_url)
                        last_status = "unavailable"
                        if resp.status_code < 500:
                            res_obj = NearbyFacilitiesResponse(
                                available=False,
                                cached=False,
                                stale=False,
                                is_demo_fallback=False,
                                provider_status=last_status,
                                search_latitude=latitude,
                                search_longitude=longitude,
                                radius_m=clamped_radius,
                                category=category,
                                total_count=0,
                                items=[],
                                retrieved_at=datetime.now(timezone.utc),
                                attribution=OVERPASS_ATTRIBUTION,
                                detail=user_friendly_unavailable,
                            )
                            if inflight_entry is not None:
                                inflight_entry["result"] = res_obj
                            return res_obj
                        break

                    except httpx.TimeoutException:
                        logger.warning(
                            "Overpass timeout at %s (attempt %d/%d)",
                            endpoint_url,
                            attempt + 1,
                            max_attempts,
                        )
                        last_status = "timeout"
                        break
                    except (httpx.HTTPError, ValueError) as exc:
                        logger.warning(
                            "Overpass transport/parse error at %s attempt=%s (%s)",
                            endpoint_url,
                            attempt + 1,
                            type(exc).__name__,
                        )
                        last_status = "unavailable"
                        if attempt + 1 < max_attempts:
                            backoff_s = 0.4 * (2 ** attempt)
                            if (deadline_mono - time.monotonic()) > (backoff_s + 1.2):
                                time.sleep(backoff_s)

            # Serve previously cached data for this exact coordinate & radius if live mirrors failed
            if stale_entry is not None:
                stale_items, stale_retrieved_at = stale_entry
                age_min = max(
                    1,
                    int((datetime.now(timezone.utc) - stale_retrieved_at).total_seconds() // 60),
                )
                bounded = self._apply_category_limit(stale_items, category, limit)
                res_obj = NearbyFacilitiesResponse(
                    available=True,
                    cached=True,
                    stale=True,
                    is_demo_fallback=False,
                    provider_status="stale_cache",
                    search_latitude=latitude,
                    search_longitude=longitude,
                    radius_m=clamped_radius,
                    category=category,
                    total_count=len(bounded),
                    items=bounded,
                    retrieved_at=stale_retrieved_at,
                    attribution=OVERPASS_ATTRIBUTION,
                    detail=f"Showing cached results from {age_min} min ago because live lookup is temporarily unavailable.",
                )
                if inflight_entry is not None:
                    inflight_entry["result"] = res_obj
                return res_obj

            if allow_demo_fallback or settings.facilities_demo_fallback_enabled:
                demo_items = self._build_demo_fallback_items(
                    latitude=latitude,
                    longitude=longitude,
                    radius_m=clamped_radius,
                    category=category,
                    limit=limit,
                )
                if demo_items:
                    logger.info(
                        "Serving %d offline demo fallback facilities for (%.4f, %.4f)",
                        len(demo_items),
                        latitude,
                        longitude,
                    )
                    res_obj = NearbyFacilitiesResponse(
                        available=True,
                        cached=False,
                        stale=False,
                        is_demo_fallback=True,
                        provider_status="demo_fallback",
                        search_latitude=latitude,
                        search_longitude=longitude,
                        radius_m=clamped_radius,
                        category=category,
                        total_count=len(demo_items),
                        items=demo_items,
                        retrieved_at=datetime.now(timezone.utc),
                        attribution=DEMO_FALLBACK_ATTRIBUTION,
                        detail=(
                            "Live OpenStreetMap lookup is unavailable; showing clearly labelled "
                            "academic demonstration facilities."
                        ),
                    )
                    if inflight_entry is not None:
                        inflight_entry["result"] = res_obj
                    return res_obj

            res_obj = NearbyFacilitiesResponse(
                available=False,
                cached=False,
                stale=False,
                is_demo_fallback=False,
                provider_status=last_status,
                search_latitude=latitude,
                search_longitude=longitude,
                radius_m=clamped_radius,
                category=category,
                total_count=0,
                items=[],
                retrieved_at=datetime.now(timezone.utc),
                attribution=OVERPASS_ATTRIBUTION,
                detail=user_friendly_unavailable,
            )
            if inflight_entry is not None:
                inflight_entry["result"] = res_obj
            return res_obj
        finally:
            if is_leader:
                with self._lock:
                    entry = self._inflight.pop(cache_key, None)
                if entry is not None:
                    entry["event"].set()


facilities_service = FacilitiesService()
