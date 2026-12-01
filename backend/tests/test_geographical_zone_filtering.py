from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from sqlalchemy import text

from app.db.session import SessionLocal
from app.models.geofence import Geofence
from app.routers.geofences import list_active_geofences
from app.services.geofence_service import (
    list_geofences_public,
    query_active_geofences_containing_point,
    to_postgis_polygon_wkt,
)
from app.schemas.geofence import LatLonPoint


def _make_square_polygon_wkt(center_lat: float, center_lon: float, half_deg: float) -> str:
    pts = [
        LatLonPoint(latitude=center_lat - half_deg, longitude=center_lon - half_deg),
        LatLonPoint(latitude=center_lat - half_deg, longitude=center_lon + half_deg),
        LatLonPoint(latitude=center_lat + half_deg, longitude=center_lon + half_deg),
        LatLonPoint(latitude=center_lat + half_deg, longitude=center_lon - half_deg),
    ]
    return to_postgis_polygon_wkt(pts)


def test_ludhiana_excludes_maharashtra_puducherry_tamil_nadu():
    db = SessionLocal()
    try:
        items = list_geofences_public(
            db,
            active_only=True,
            is_demo=False,
            lat=30.9010,
            lon=75.8573,
            radius_m=50000.0,
            limit=60,
        )
        names = " | ".join(item.name.lower() for item in items)
        assert "maharashtra" not in names
        assert "puducherry" not in names
        assert "tamil nadu" not in names
        for item in items:
            assert item.is_demo is False
            assert item.relevance in ("contains", "nearby")
    finally:
        db.close()


def test_tourist_endpoint_never_dumps_nationwide_without_spatial_params():
    db = SessionLocal()
    try:
        res_real = list_active_geofences(
            lat=None,
            lon=None,
            radius_m=50000.0,
            min_lat=None,
            min_lon=None,
            max_lat=None,
            max_lon=None,
            is_demo=False,
            zone_category=None,
            include_expired=False,
            limit=80,
            _=SimpleNamespace(id=1),
            db=db,
        )
        assert res_real.total == 0
        assert res_real.items == []

        res_demo = list_active_geofences(
            lat=None,
            lon=None,
            radius_m=50000.0,
            min_lat=None,
            min_lon=None,
            max_lat=None,
            max_lon=None,
            is_demo=True,
            zone_category=None,
            include_expired=False,
            limit=80,
            _=SimpleNamespace(id=1),
            db=db,
        )
        assert res_demo.total >= 1
        assert all(item.is_demo is True for item in res_demo.items)
    finally:
        db.close()


def test_containment_nearby_viewport_and_lifecycle_isolation():
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    created_ids = []
    try:
        # Large district-like polygon centered at (25.0, 78.0) ~ +/-0.2 deg (~22km half-width)
        poly_wkt = _make_square_polygon_wkt(25.0, 78.0, 0.2)
        active_gf = Geofence(
            name="__TEST_ACTIVE_DISTRICT_POLY__",
            description="Test active district polygon",
            zone_category="caution",
            severity="moderate",
            geofence_type="polygon",
            polygon_geom=poly_wkt,
            is_demo=False,
            is_active=True,
            source_status="Actual",
            effective_at=now - timedelta(hours=1),
            expires_at=now + timedelta(hours=4),
        )
        expired_gf = Geofence(
            name="__TEST_EXPIRED_POLY__",
            description="Test expired polygon",
            zone_category="caution",
            severity="high",
            geofence_type="polygon",
            polygon_geom=poly_wkt,
            is_demo=False,
            is_active=True,
            source_status="Actual",
            effective_at=now - timedelta(hours=5),
            expires_at=now - timedelta(minutes=5),
        )
        cancelled_gf = Geofence(
            name="__TEST_CANCELLED_POLY__",
            description="Test cancelled polygon",
            zone_category="caution",
            severity="high",
            geofence_type="polygon",
            polygon_geom=poly_wkt,
            is_demo=False,
            is_active=True,
            source_status="Cancelled",
            effective_at=now - timedelta(hours=1),
            expires_at=now + timedelta(hours=4),
        )
        future_gf = Geofence(
            name="__TEST_FUTURE_POLY__",
            description="Test future polygon",
            zone_category="advisory",
            severity="low",
            geofence_type="polygon",
            polygon_geom=poly_wkt,
            is_demo=False,
            is_active=True,
            source_status="Actual",
            effective_at=now + timedelta(hours=2),
            expires_at=now + timedelta(hours=6),
        )
        demo_gf = Geofence(
            name="__TEST_DEMO_POLY__",
            description="Test demo polygon",
            zone_category="restricted",
            severity="high",
            geofence_type="polygon",
            polygon_geom=poly_wkt,
            is_demo=True,
            is_active=True,
        )
        db.add_all([active_gf, expired_gf, cancelled_gf, future_gf, demo_gf])
        db.flush()
        created_ids = [active_gf.id, expired_gf.id, cancelled_gf.id, future_gf.id, demo_gf.id]

        # 1. Point inside polygon (25.15, 78.15)
        inside_items = list_geofences_public(
            db,
            active_only=True,
            is_demo=False,
            lat=25.15,
            lon=78.15,
            radius_m=50000.0,
        )
        inside_test = [i for i in inside_items if i.id in created_ids]
        assert len(inside_test) == 1
        assert inside_test[0].id == active_gf.id
        assert inside_test[0].contains_point is True
        assert inside_test[0].relevance == "contains"
        assert inside_test[0].distance_m == 0.0

        # 2. Point outside polygon but within 50 km (25.30, 78.00 -> ~11km north of boundary)
        nearby_items = list_geofences_public(
            db,
            active_only=True,
            is_demo=False,
            lat=25.30,
            lon=78.00,
            radius_m=50000.0,
        )
        nearby_test = [i for i in nearby_items if i.id in created_ids]
        assert len(nearby_test) == 1
        assert nearby_test[0].id == active_gf.id
        assert nearby_test[0].contains_point is False
        assert nearby_test[0].relevance == "nearby"
        assert nearby_test[0].distance_m is not None and nearby_test[0].distance_m > 5000.0

        # 3. Point far away (26.5, 78.0 -> ~144km away), outside 50km, WITH viewport covering polygon
        vp_items = list_geofences_public(
            db,
            active_only=True,
            is_demo=False,
            lat=26.5,
            lon=78.0,
            radius_m=50000.0,
            min_lat=24.5,
            min_lon=77.5,
            max_lat=27.0,
            max_lon=78.5,
        )
        vp_test = [i for i in vp_items if i.id in created_ids]
        assert len(vp_test) == 1
        assert vp_test[0].contains_point is False
        assert vp_test[0].relevance == "viewport"

        # 4. Containment helper isolates real vs demo
        real_containing = query_active_geofences_containing_point(db, 25.0, 78.0, is_demo=False)
        assert [z.id for z in real_containing if z.id in created_ids] == [active_gf.id]
        demo_containing = query_active_geofences_containing_point(db, 25.0, 78.0, is_demo=True)
        assert [z.id for z in demo_containing if z.id in created_ids] == [demo_gf.id]
    finally:
        db.rollback()
        db.close()
