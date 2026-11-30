from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import httpx

from app.core.config import Settings
from app.models.geofence import Geofence
from app.schemas.weather import WeatherCurrentResponse
from app.services.facilities_service import (
    FacilitiesService,
    build_overpass_query,
    compute_geodesic_distance_m,
)
from app.services.risk_assessment_service import (
    aggregate_overall_risk,
    evaluate_geofence_rules,
    evaluate_weather_rules,
)
from app.services.weather_service import WeatherService


class _FakeResponse:
    def __init__(self, status_code: int, payload=None):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


class _FakeHttpxClient:
    def __init__(self, handler):
        self._handler = handler

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def get(self, url, params=None, headers=None):
        return self._handler(url=url, params=params, headers=headers)

    def post(self, url, data=None, headers=None):
        return self._handler(url=url, data=data, headers=headers)


# ---------------- Weather Service Unit Tests ----------------


def test_openweather_configuration_detection_placeholders_vs_real():
    assert Settings(openweather_api_key="").is_openweather_configured is False
    assert Settings(openweather_api_key="CHANGE_ME_OPENWEATHER_KEY").is_openweather_configured is False
    assert Settings(openweather_api_key="your_openweather_api_key_here").is_openweather_configured is False
    assert Settings(openweather_api_key="   sample-placeholder   ").is_openweather_configured is False
    assert Settings(openweather_api_key="abcd1234efgh5678").is_openweather_configured is True


def test_weather_service_missing_key_returns_unavailable_cleanly():
    svc = WeatherService()
    with patch(
        "app.services.weather_service.get_settings",
        return_value=Settings(openweather_api_key="CHANGE_ME_OPENWEATHER_KEY"),
    ):
        resp = svc.get_current_weather(32.2432, 77.1892)
    assert resp.available is False
    assert resp.provider_status == "missing_key"
    assert "not configured" in (resp.detail or "").lower()


def test_weather_normalization_preserves_zero_values_and_extracts_fields():
    retrieved = datetime(2026, 4, 15, 10, 0, tzinfo=timezone.utc)
    payload = {
        "name": "Manali",
        "sys": {"country": "IN"},
        "dt": 1776247200,
        "visibility": 0,
        "clouds": {"all": 0},
        "main": {
            "temp": 0.0,
            "feels_like": -2.5,
            "temp_min": -1.0,
            "temp_max": 2.0,
            "humidity": 0,
            "pressure": 1012,
        },
        "wind": {"speed": 0.0, "deg": 0},
        "weather": [{"id": 800, "main": "Clear", "description": "clear sky", "icon": "01d"}],
        "rain": {"1h": 0.0},
    }
    res = WeatherService.normalize_owm_payload(payload, retrieved)
    assert res.available is True
    assert res.location_name == "Manali"
    assert res.country_code == "IN"
    assert res.temperature_c == 0.0
    assert res.visibility_m == 0
    assert res.wind_speed_ms == 0.0
    assert res.humidity_pct == 0
    assert res.cloud_pct == 0
    assert res.rain_1h_mm == 0.0
    assert res.weather_code == 800


def test_weather_caching_and_stale_fallback_on_429_500_401_and_timeout():
    svc = WeatherService()
    calls = {"count": 0}
    valid_payload = {
        "name": "New Delhi",
        "sys": {"country": "IN"},
        "dt": int(datetime.now(timezone.utc).timestamp()),
        "visibility": 6000,
        "main": {"temp": 29.0, "humidity": 50},
        "wind": {"speed": 3.0},
        "weather": [{"id": 800, "main": "Clear", "description": "clear sky"}],
    }

    def handler_ok(**kwargs):
        calls["count"] += 1
        return _FakeResponse(200, valid_payload)

    settings = Settings(openweather_api_key="real_test_key_1234", weather_cache_ttl_seconds=300)
    with (
        patch("app.services.weather_service.get_settings", return_value=settings),
        patch("app.services.weather_service.httpx.Client", return_value=_FakeHttpxClient(handler_ok)),
    ):
        first = svc.get_current_weather(28.6139, 77.2090)
        second = svc.get_current_weather(28.6141, 77.2091)  # rounds to same 2 decimals -> cached

    assert first.available is True
    assert first.cached is False
    assert second.cached is True
    assert calls["count"] == 1

    # Force bypass cache with HTTP 429 -> serves stale fallback instead of crashing
    def handler_429(**kwargs):
        return _FakeResponse(429, {"message": "rate limited"})

    with (
        patch("app.services.weather_service.get_settings", return_value=settings),
        patch("app.services.weather_service.httpx.Client", return_value=_FakeHttpxClient(handler_429)),
    ):
        stale = svc.get_current_weather(28.6139, 77.2090, bypass_cache=True)

    assert stale.available is True
    assert stale.stale is True
    assert stale.provider_status == "rate_limited"

    # Fresh service with 401 and TimeoutException -> unavailable cleanly
    fresh_svc = WeatherService()
    with (
        patch("app.services.weather_service.get_settings", return_value=settings),
        patch(
            "app.services.weather_service.httpx.Client",
            return_value=_FakeHttpxClient(lambda **kw: _FakeResponse(401, {})),
        ),
    ):
        unauth = fresh_svc.get_current_weather(18.92, 72.83)
    assert unauth.available is False
    assert unauth.provider_status == "unauthorized"

    def handler_timeout(**kwargs):
        raise httpx.ReadTimeout("timeout")

    with (
        patch("app.services.weather_service.get_settings", return_value=settings),
        patch("app.services.weather_service.httpx.Client", return_value=_FakeHttpxClient(handler_timeout)),
    ):
        timed = fresh_svc.get_current_weather(19.0, 73.0)
    assert timed.available is False
    assert timed.provider_status == "timeout"


# ---------------- Overpass Facilities Unit Tests ----------------


def test_overpass_query_builder_and_geodesic_distance():
    q = build_overpass_query(latitude=28.6139, longitude=77.2090, radius_m=5000, category="all")
    assert "amenity" in q
    assert "hospital" in q
    assert "police" in q
    # Bbox strategy: query must reference computed bounding box values, not around: syntax.
    assert "around:" not in q
    # Computed bbox for lat=28.6139, lon=77.2090, radius=5000 m:
    #   south=28.56893, north=28.65887, west=77.15778, east=77.26022
    assert "28.56893" in q   # south bound
    assert "28.65887" in q   # north bound
    assert "out center tags 80;" in q

    # ~1 km distance sanity check along meridian (~0.009 deg latitude ~ 1000 m)
    dist_m = compute_geodesic_distance_m(28.6139, 77.2090, 28.6229, 77.2090)
    assert 950.0 < dist_m < 1050.0


def test_overpass_parsing_dedup_sorting_and_empty_vs_error():
    elements = [
        {
            "type": "node",
            "id": 1001,
            "lat": 28.6200,
            "lon": 77.2100,
            "tags": {"amenity": "hospital", "name": "City Care Hospital"},
        },
        # Duplicate logical way at ~0m with extra phone tag -> should keep richer entry cleanly
        {
            "type": "way",
            "id": 2002,
            "center": {"lat": 28.62001, "lon": 77.21001},
            "tags": {
                "amenity": "hospital",
                "name": "City Care Hospital",
                "phone": "+91-11-12345678",
                "addr:city": "New Delhi",
            },
        },
        {
            "type": "relation",
            "id": 3003,
            "center": {"lat": 28.6150, "lon": 77.2092},
            "tags": {"amenity": "police", "name": "Connaught Place Police Station"},
        },
    ]

    parsed = FacilitiesService.parse_overpass_elements(
        elements=elements,
        search_lat=28.6139,
        search_lon=77.2090,
        category_filter="all",
    )
    assert len(parsed) == 2
    assert parsed[0].category == "police"
    assert parsed[0].distance_m < parsed[1].distance_m
    assert parsed[1].phone == "+91-11-12345678"

    svc = FacilitiesService(min_request_interval_s=0.0)
    with patch(
        "app.services.facilities_service.httpx.Client",
        return_value=_FakeHttpxClient(lambda **kw: _FakeResponse(200, {"elements": []})),
    ):
        empty_res = svc.search_nearby_facilities(latitude=28.6139, longitude=77.2090, radius_m=2000)
    assert empty_res.available is True
    assert empty_res.total_count == 0
    assert empty_res.items == []

    with patch(
        "app.services.facilities_service.httpx.Client",
        return_value=_FakeHttpxClient(lambda **kw: _FakeResponse(504, {})),
    ):
        err_res = svc.search_nearby_facilities(
            latitude=28.6139, longitude=77.2090, radius_m=2000, bypass_cache=True
        )
    assert err_res.available is False
    assert err_res.provider_status == "unavailable"


def test_overpass_circular_distance_filtering_excludes_bbox_corner_outliers():
    # ~1414m away (bbox corner of a 1000m search) should be filtered out when max_distance_m=1000
    elements = [
        {
            "type": "node",
            "id": 4001,
            "lat": 28.6150,
            "lon": 77.2090,
            "tags": {"amenity": "hospital", "name": "Inside Circle Hospital"},
        },
        {
            "type": "node",
            "id": 4002,
            "lat": 28.6229,
            "lon": 77.2192,
            "tags": {"amenity": "hospital", "name": "Corner Outlier Hospital"},
        },
    ]
    filtered = FacilitiesService.parse_overpass_elements(
        elements=elements,
        search_lat=28.6139,
        search_lon=77.2090,
        category_filter="all",
        max_distance_m=1000,
    )
    assert len(filtered) == 1
    assert filtered[0].name == "Inside Circle Hospital"
    assert filtered[0].distance_m <= 1000.0


def test_overpass_endpoint_fallback_and_runtime_config():
    from app.core.config import Settings

    default_cfg = Settings(
        DATABASE_PASSWORD="test",
        JWT_SECRET_KEY="a_very_secure_test_secret_key_over_32_bytes_long",
    )
    assert "maps.mail.ru" in default_cfg.overpass_api_url
    assert "https://overpass-api.de/api/interpreter" in default_cfg.overpass_fallback_urls_list
    assert default_cfg.overpass_timeout_seconds == 15.0
    assert default_cfg.facilities_demo_fallback_enabled is False

    called_urls: list[str] = []

    def _fallback_handler(*, url: str, **kwargs):
        called_urls.append(url)
        if "maps.mail.ru" in url:
            raise httpx.ConnectError("simulated primary transport failure")
        return _FakeResponse(
            200,
            {
                "elements": [
                    {
                        "type": "node",
                        "id": 5001,
                        "lat": 32.2449,
                        "lon": 77.1895,
                        "tags": {"amenity": "hospital", "name": "Mission Hospital Manali"},
                    }
                ]
            },
        )

    svc = FacilitiesService(min_request_interval_s=0.0)
    with patch(
        "app.services.facilities_service.httpx.Client",
        side_effect=lambda **kw: _FakeHttpxClient(_fallback_handler),
    ):
        res = svc.search_nearby_facilities(
            latitude=32.2432, longitude=77.1892, radius_m=5000, bypass_cache=True
        )

    assert res.available is True
    assert res.provider_status == "ok"
    assert res.is_demo_fallback is False
    assert res.total_count == 1
    assert res.items[0].name == "Mission Hospital Manali"
    # Primary retried once (2 calls), then fallback succeeded (1 call)
    assert len(called_urls) == 3
    assert "maps.mail.ru" in called_urls[0]
    assert "maps.mail.ru" in called_urls[1]
    assert "overpass-api.de" in called_urls[2]


def test_overpass_demo_fallback_is_explicitly_labelled_and_opt_in():
    svc = FacilitiesService(min_request_interval_s=0.0)
    with patch(
        "app.services.facilities_service.httpx.Client",
        side_effect=lambda **kw: _FakeHttpxClient(
            lambda **req_kw: (_ for _ in ()).throw(httpx.ConnectError("network down"))
        ),
    ):
        # Default opt-in=False must return available=False
        off_res = svc.search_nearby_facilities(
            latitude=32.2432, longitude=77.1892, radius_m=5000, bypass_cache=True
        )
        assert off_res.available is False
        assert off_res.is_demo_fallback is False

        # Explicit allow_demo_fallback=True must return clearly labelled offline demo data
        demo_res = svc.search_nearby_facilities(
            latitude=32.2432,
            longitude=77.1892,
            radius_m=5000,
            bypass_cache=True,
            allow_demo_fallback=True,
        )
        assert demo_res.available is True
        assert demo_res.is_demo_fallback is True
        assert demo_res.provider_status == "demo_fallback"
        assert demo_res.total_count >= 2
        assert all("[Demo Fallback]" in item.name for item in demo_res.items)
        assert "Not Live" in demo_res.attribution


# ---------------- Rule-Based Risk Engine Unit Tests ----------------


def test_rule_based_weather_boundaries_and_stale_handling():
    now = datetime(2026, 4, 15, 12, 0, tzinfo=timezone.utc)

    # Clear mild weather -> Low
    mild = WeatherCurrentResponse(
        available=True,
        provider_status="ok",
        temperature_c=24.0,
        wind_speed_ms=4.0,
        visibility_m=10000,
        weather_code=800,
        weather_condition="Clear",
        observed_at=now - timedelta(minutes=10),
        retrieved_at=now,
    )
    lvl, rules, missing, _ = evaluate_weather_rules(mild, now=now)
    assert lvl == "Low"
    assert rules == []
    assert missing == []

    # Moderate precipitation + elevated wind -> Moderate
    mod_wx = mild.model_copy(
        update={"wind_speed_ms": 11.5, "weather_code": 500, "weather_condition": "Rain"}
    )
    lvl_m, rules_m, _, _ = evaluate_weather_rules(mod_wx, now=now)
    assert lvl_m == "Moderate"
    assert {r.code for r in rules_m} >= {"WX_MOD_WIND", "WX_MOD_PRECIPITATION"}

    # High thunderstorm + freezing + visibility -> High
    high_wx = mild.model_copy(
        update={
            "temperature_c": -1.0,
            "wind_speed_ms": 16.0,
            "visibility_m": 300,
            "weather_code": 202,
            "weather_condition": "Thunderstorm",
        }
    )
    lvl_h, rules_h, _, _ = evaluate_weather_rules(high_wx, now=now)
    assert lvl_h == "High"
    assert {"WX_HIGH_THUNDERSTORM", "WX_HIGH_WIND", "WX_HIGH_VISIBILITY", "WX_HIGH_FREEZE"}.issubset(
        {r.code for r in rules_h}
    )

    # Stale (>1h) -> Unknown
    stale_wx = mild.model_copy(update={"observed_at": now - timedelta(hours=2)})
    lvl_s, rules_s, missing_s, _ = evaluate_weather_rules(stale_wx, now=now)
    assert lvl_s == "Unknown"
    assert rules_s[0].code == "WX_DATA_STALE"
    assert "Fresh weather observation" in missing_s


def test_rule_based_geofence_and_aggregation_precedence():
    gf_high = Geofence(
        id=1,
        name="Shimla Demo High Zone",
        description="Demo",
        geofence_type="circle",
        zone_category="restricted",
        severity="high",
        is_demo=True,
        is_active=True,
    )
    gf_mod = Geofence(
        id=2,
        name="Delhi Demo Caution Zone",
        description="Demo",
        geofence_type="circle",
        zone_category="caution",
        severity="moderate",
        is_demo=True,
        is_active=True,
    )

    g_lvl_h, g_rules_h, demo_h = evaluate_geofence_rules([gf_mod, gf_high])
    assert g_lvl_h == "High"
    assert demo_h is True
    assert any(r.code == "GF_HIGH_ZONE" and r.is_demo for r in g_rules_h)

    g_lvl_none, g_rules_none, demo_none = evaluate_geofence_rules([])
    assert g_lvl_none == "Low"
    assert g_rules_none == []
    assert demo_none is False

    # Precedence rules: High always dominates even if other source is Unknown
    assert aggregate_overall_risk("High", "Unknown") == "High"
    assert aggregate_overall_risk("Unknown", "High") == "High"
    assert aggregate_overall_risk("Low", "Unknown") == "Unknown"
    assert aggregate_overall_risk("Moderate", "Low") == "Moderate"
    assert aggregate_overall_risk("Low", "Low") == "Low"
