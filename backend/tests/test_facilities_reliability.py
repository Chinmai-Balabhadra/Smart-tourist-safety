from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch
import time

import httpx

from app.services.facilities_service import FacilitiesService, build_overpass_query


def _make_overpass_response(elements):
    resp = MagicMock()
    resp.status_code = 200
    resp.json.return_value = {"elements": elements}
    resp.headers = {}
    return resp


def test_build_overpass_query_uses_nwr_for_radii():
    for radius in (2000, 5000, 10000):
        q = build_overpass_query(
            latitude=17.3850,
            longitude=78.4867,
            radius_m=radius,
            category="all",
            timeout_seconds=12,
        )
        assert 'nwr["amenity"="hospital"]' in q
        assert 'nwr["healthcare"="hospital"]' in q
        assert 'nwr["amenity"="police"]' in q


def test_primary_timeout_falls_back_to_secondary_endpoint():
    svc = FacilitiesService(min_request_interval_s=0.0)
    hyderabad_hospital = {
        "type": "node",
        "id": 1001,
        "lat": 17.3860,
        "lon": 78.4870,
        "tags": {"amenity": "hospital", "name": "Osmania General Hospital"},
    }

    call_urls = []

    def fake_post(url, data=None, timeout=None):
        call_urls.append(url)
        if len(call_urls) == 1:
            raise httpx.TimeoutException("Primary Overpass timed out")
        return _make_overpass_response([hyderabad_hospital])

    with patch.object(svc, "_get_http_client") as mock_get_client:
        mock_client = MagicMock()
        mock_client.post.side_effect = fake_post
        mock_get_client.return_value = mock_client

        res = svc.search_nearby_facilities(
            latitude=17.3850,
            longitude=78.4867,
            radius_m=5000,
            category="all",
        )

    assert res.available is True
    assert res.total_count == 1
    assert res.items[0].name == "Osmania General Hospital"
    assert len(call_urls) == 2


def test_caching_and_stale_cache_fallback_for_chennai():
    svc = FacilitiesService(min_request_interval_s=0.0)
    chennai_police = {
        "type": "node",
        "id": 2001,
        "lat": 13.0830,
        "lon": 80.2710,
        "tags": {"amenity": "police", "name": "Chennai Central Police Station"},
    }

    with patch.object(svc, "_get_http_client") as mock_get_client:
        mock_client = MagicMock()
        mock_client.post.return_value = _make_overpass_response([chennai_police])
        mock_get_client.return_value = mock_client

        first = svc.search_nearby_facilities(
            latitude=13.0827,
            longitude=80.2707,
            radius_m=2000,
            category="all",
        )
        assert first.available is True
        assert first.cached is False

        # Second call hits fresh cache (no extra HTTP call)
        second = svc.search_nearby_facilities(
            latitude=13.0827,
            longitude=80.2707,
            radius_m=2000,
            category="all",
        )
        assert second.available is True
        assert second.cached is True
        assert second.stale is False
        assert mock_client.post.call_count == 1

        # Expire cache manually and simulate complete provider outage -> stale cache served
        key = next(iter(svc._cache.keys()))
        _, items, _ = svc._cache[key]
        old_time = datetime.now(timezone.utc) - timedelta(minutes=20)
        svc._cache[key] = (time.monotonic() - 10.0, items, old_time)
        mock_client.post.side_effect = httpx.TimeoutException("All mirrors down")

        stale_res = svc.search_nearby_facilities(
            latitude=13.0827,
            longitude=80.2707,
            radius_m=2000,
            category="all",
        )
        assert stale_res.available is True
        assert stale_res.cached is True
        assert stale_res.stale is True
        assert "cached results" in (stale_res.detail or "").lower()


def test_concurrent_request_deduplication_for_miyapur():
    svc = FacilitiesService(min_request_interval_s=0.0)
    miyapur_hospital = {
        "type": "node",
        "id": 3001,
        "lat": 17.4970,
        "lon": 78.3570,
        "tags": {"amenity": "hospital", "name": "Miyapur Area Hospital"},
    }

    def slow_post(url, data=None, timeout=None):
        time.sleep(0.15)
        return _make_overpass_response([miyapur_hospital])

    with patch.object(svc, "_get_http_client") as mock_get_client:
        mock_client = MagicMock()
        mock_client.post.side_effect = slow_post
        mock_get_client.return_value = mock_client

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(
                svc.search_nearby_facilities,
                latitude=17.4968,
                longitude=78.3568,
                radius_m=5000,
                category="all",
            )
            f2 = pool.submit(
                svc.search_nearby_facilities,
                latitude=17.4968,
                longitude=78.3568,
                radius_m=5000,
                category="all",
            )
            r1, r2 = f1.result(), f2.result()

        assert r1.available is True
        assert r2.available is True
        assert r1.items[0].name == "Miyapur Area Hospital"
        assert r2.items[0].name == "Miyapur Area Hospital"
        assert mock_client.post.call_count == 1


def test_complete_provider_failure_returns_friendly_message():
    svc = FacilitiesService(min_request_interval_s=0.0)
    with patch.object(svc, "_get_http_client") as mock_get_client:
        mock_client = MagicMock()
        mock_client.post.side_effect = httpx.ConnectError("Network unreachable")
        mock_get_client.return_value = mock_client

        res = svc.search_nearby_facilities(
            latitude=17.3850,
            longitude=78.4867,
            radius_m=10000,
            category="all",
        )

    assert res.available is False
    assert res.items == []
    assert res.detail == "Nearby hospitals and police stations are temporarily unavailable. Please try again."
    assert "budget exhausted" not in (res.detail or "").lower()
