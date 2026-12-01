from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.nominatim_service import NominatimService


def test_search_destinations_rejects_short_query():
    svc = NominatimService()
    res = svc.search_destinations("a")
    assert res.available is False
    assert res.results == []
    assert "at least 2 characters" in (res.detail or "")


def test_search_destinations_parses_india_results_and_caches():
    svc = NominatimService()
    mock_payload = [
        {
            "name": "Shimla",
            "display_name": "Shimla, Himachal Pradesh, India",
            "lat": "31.1048",
            "lon": "77.1734",
            "type": "city",
            "osm_type": "relation",
            "osm_id": 12345,
            "address": {
                "city": "Shimla",
                "state_district": "Shimla",
                "state": "Himachal Pradesh",
                "country": "India",
            },
        }
    ]
    mock_resp = MagicMock()
    mock_resp.json.return_value = mock_payload
    mock_resp.raise_for_status.return_value = None

    with patch("app.services.nominatim_service.httpx.Client") as mock_client_cls:
        mock_client = mock_client_cls.return_value.__enter__.return_value
        mock_client.get.return_value = mock_resp

        first = svc.search_destinations("Shimla")
        assert first.available is True
        assert first.cached is False
        assert len(first.results) == 1
        assert first.results[0].short_name == "Shimla, Himachal Pradesh"
        assert first.results[0].latitude == 31.1048
        assert first.results[0].longitude == 77.1734

        # Verify countrycodes=in was passed
        _, kwargs = mock_client.get.call_args
        assert kwargs["params"]["countrycodes"] == "in"

        # Second identical query should hit cache without another HTTP call
        second = svc.search_destinations("  shimla  ")
        assert second.available is True
        assert second.cached is True
        assert mock_client.get.call_count == 1


def test_search_destinations_handles_throttling():
    svc = NominatimService()
    mock_resp = MagicMock()
    mock_resp.json.return_value = []
    mock_resp.raise_for_status.return_value = None

    with patch("app.services.nominatim_service.httpx.Client") as mock_client_cls:
        mock_client = mock_client_cls.return_value.__enter__.return_value
        mock_client.get.return_value = mock_resp

        svc.search_destinations("Hyderabad")
        throttled = svc.search_destinations("Kochi")
        assert throttled.available is False
        assert "throttled" in (throttled.detail or "").lower()


def test_search_destinations_endpoint_requires_auth():
    client = TestClient(app)
    resp = client.get("/api/v1/location/search-destinations?q=Bengaluru")
    assert resp.status_code == 401
