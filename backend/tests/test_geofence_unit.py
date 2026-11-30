from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
import httpx
from pydantic import ValidationError
import pytest

from app.core.config import get_settings
from app.main import app
from app.schemas.geofence import GeofenceCreateRequest, LatLonPoint
from app.schemas.location import LocationSessionStartRequest, ReverseGeocodeRequest
from app.services.geofence_service import to_postgis_point_wkt, to_postgis_polygon_wkt
from app.services.nominatim_service import NominatimService


def test_wkt_conversion_maintains_explicit_lon_lat_ordering():
    wkt_pt = to_postgis_point_wkt(28.6315, 77.2167)
    assert wkt_pt == "SRID=4326;POINT(77.21670000 28.63150000)"

    wkt_poly = to_postgis_polygon_wkt(
        [
            LatLonPoint(latitude=28.61, longitude=77.22),
            LatLonPoint(latitude=28.62, longitude=77.22),
            LatLonPoint(latitude=28.62, longitude=77.23),
        ]
    )
    assert wkt_poly.startswith("SRID=4326;POLYGON((")
    # Ring closes back onto first [lon, lat] vertex
    assert wkt_poly.endswith("77.22000000 28.61000000))")


def test_geofence_and_location_schema_rejects_invalid_inputs():
    with pytest.raises(ValidationError):
        LatLonPoint(latitude=95.0, longitude=77.0)

    with pytest.raises(ValidationError):
        LatLonPoint(latitude=28.0, longitude=-185.0)

    with pytest.raises(ValidationError):
        GeofenceCreateRequest(
            name="Bad Radius",
            geofence_type="circle",
            center=LatLonPoint(latitude=28.6, longitude=77.2),
            radius_m=-50.0,
        )

    with pytest.raises(ValidationError):
        GeofenceCreateRequest(
            name="Too Few Vertices",
            geofence_type="polygon",
            polygon_vertices=[
                LatLonPoint(latitude=28.6, longitude=77.2),
                LatLonPoint(latitude=28.61, longitude=77.21),
            ],
        )

    with pytest.raises(ValidationError):
        LocationSessionStartRequest(mode="live", consent_granted=False)

    with pytest.raises(ValidationError):
        ReverseGeocodeRequest(latitude=28.6, longitude=77.2, consent_granted=False)


def test_nominatim_service_success_caching_throttling_and_error_fallbacks():
    service = NominatimService(cache_ttl_seconds=60, max_cache_entries=10)
    service.clear_cache()

    fake_resp = MagicMock()
    fake_resp.raise_for_status.return_value = None
    fake_resp.json.return_value = {
        "display_name": "Mall Road, Manali, Kullu, Himachal Pradesh, India",
        "address": {
            "suburb": "Mall Road",
            "town": "Manali",
            "state": "Himachal Pradesh",
            "country": "India",
        },
    }

    mock_client = MagicMock()
    mock_client.get.return_value = fake_resp
    mock_cm = MagicMock()
    mock_cm.__enter__.return_value = mock_client

    with patch("app.services.nominatim_service.httpx.Client", return_value=mock_cm):
        first = service.reverse_geocode(32.2432, 77.1892)
        assert first.available is True
        assert first.cached is False
        assert first.locality == "Mall Road"
        assert first.city == "Manali"
        assert first.state == "Himachal Pradesh"
        assert first.country == "India"
        assert "OpenStreetMap" in first.attribution

        # Ensure zero PII sent in outbound params
        _, kwargs = mock_client.get.call_args
        assert set(kwargs["params"].keys()) == {"lat", "lon", "format", "addressdetails", "zoom"}

        # Same rounded bucket hits cache cleanly
        second = service.reverse_geocode(32.24321, 77.18921)
        assert second.available is True
        assert second.cached is True
        assert mock_client.get.call_count == 1

    # Immediate call to a new coordinate within min_interval triggers conservative throttle
    throttled = service.reverse_geocode(28.6315, 77.2167)
    assert throttled.available is False
    assert "throttled" in (throttled.detail or "").lower()

    # Timeout fallback on fresh service
    timeout_service = NominatimService()
    timeout_client = MagicMock()
    timeout_client.get.side_effect = httpx.TimeoutException("timed out")
    timeout_cm = MagicMock()
    timeout_cm.__enter__.return_value = timeout_client

    with patch("app.services.nominatim_service.httpx.Client", return_value=timeout_cm):
        timed_out = timeout_service.reverse_geocode(31.224, 75.7708)
        assert timed_out.available is False
        assert "timed out" in (timed_out.detail or "").lower()


def test_module4_endpoints_require_auth_and_csrf():
    client = TestClient(app)

    assert client.get("/api/v1/geofences").status_code == 401
    assert client.get("/api/v1/geofences/events").status_code == 401
    assert client.get("/api/v1/location/sessions/current").status_code == 401
    assert client.get("/api/v1/admin/geofences").status_code == 401

    client.get("/api/v1/auth/csrf")
    csrf_val = client.cookies.get(get_settings().csrf_cookie_name)
    res = client.post(
        "/api/v1/location/sessions",
        headers={"Origin": "http://127.0.0.1:5173", "X-CSRF-Token": csrf_val},
        json={"mode": "simulation", "consent_granted": False},
    )
    assert res.status_code == 401
