from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import pytest

from app.core.rate_limiter import login_rate_limiter
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models.geofence import Geofence
from app.models.user import User
from scripts.seed_demo_geofences import SEED_DEMO_GEOFENCES, seed_demo_geofences


ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:5173"}


@pytest.fixture()
def tracked_records():
    """Create isolated tracking buckets and delete only records created by the test."""
    emails = []
    geofence_ids = []
    login_rate_limiter.clear_all()
    yield {"emails": emails, "geofence_ids": geofence_ids}
    login_rate_limiter.clear_all()
    db = SessionLocal()
    try:
        if emails:
            # Cascades location_sessions, memberships, and geofence_events belonging to test users
            db.query(User).filter(User.email.in_(emails)).delete(synchronize_session=False)
        if geofence_ids:
            db.query(Geofence).filter(Geofence.id.in_(geofence_ids)).delete(
                synchronize_session=False
            )
        db.commit()
    finally:
        db.close()


def _create_and_login_user(tracked_records, role: str):
    email = f"m4_{role}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Module4StrongPassword!2026"
    tracked_records["emails"].append(email)

    db = SessionLocal()
    try:
        db.add(
            User(
                full_name=f"M4 {role.title()}",
                email=email,
                password_hash=hash_password(password),
                role=role,
                is_active=True,
            )
        )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)
    res = client.post(
        "/api/v1/auth/login",
        headers=ORIGIN_HEADERS,
        json={"email": email, "password": password},
    )
    assert res.status_code == 200
    csrf = client.cookies.get("sts_csrf_token")
    assert csrf
    headers = {**ORIGIN_HEADERS, "X-CSRF-Token": csrf}
    return client, headers


def test_seed_demo_geofences_is_idempotent():
    db = SessionLocal()
    try:
        first = seed_demo_geofences(db)
        second = seed_demo_geofences(db)
        assert second["inserted"] == 0
        assert second["skipped"] == len(SEED_DEMO_GEOFENCES)
        assert first["total_seed_definitions"] == 6
    finally:
        db.close()


def test_admin_geofence_crud_validation_and_rbac(tracked_records):
    tourist_client, tourist_headers = _create_and_login_user(tracked_records, "tourist")
    admin_client, admin_headers = _create_and_login_user(tracked_records, "admin")

    # Tourist blocked from all admin geofence endpoints
    assert tourist_client.get("/api/v1/admin/geofences").status_code == 403
    assert (
        tourist_client.post(
            "/api/v1/admin/geofences",
            headers=tourist_headers,
            json={
                "name": "Unauthorized Zone",
                "geofence_type": "circle",
                "center": {"latitude": 28.6, "longitude": 77.2},
                "radius_m": 200,
            },
        ).status_code
        == 403
    )

    # Admin self-intersecting bowtie polygon rejected by PostGIS ST_IsValid
    bad_poly = admin_client.post(
        "/api/v1/admin/geofences",
        headers=admin_headers,
        json={
            "name": "Self Intersecting Bowtie",
            "geofence_type": "polygon",
            "polygon_vertices": [
                {"latitude": 28.700, "longitude": 77.300},
                {"latitude": 28.710, "longitude": 77.310},
                {"latitude": 28.710, "longitude": 77.300},
                {"latitude": 28.700, "longitude": 77.310},
            ],
        },
    )
    assert bad_poly.status_code == 422

    # Create valid circular geofence
    c_res = admin_client.post(
        "/api/v1/admin/geofences",
        headers=admin_headers,
        json={
            "name": f"Test Circle {uuid.uuid4().hex[:6]}",
            "description": "Integration test circle",
            "zone_category": "caution",
            "severity": "moderate",
            "geofence_type": "circle",
            "center": {"latitude": 26.9124, "longitude": 75.7873},
            "radius_m": 300.0,
            "is_demo": True,
        },
    )
    assert c_res.status_code == 201
    circle_gf = c_res.json()
    tracked_records["geofence_ids"].append(circle_gf["id"])
    assert circle_gf["geojson_geometry"]["type"] == "Point"
    assert circle_gf["geojson_geometry"]["coordinates"][0] == pytest.approx(75.7873, abs=1e-5)

    # Create valid polygon geofence (overlapping same area)
    p_res = admin_client.post(
        "/api/v1/admin/geofences",
        headers=admin_headers,
        json={
            "name": f"Test Polygon {uuid.uuid4().hex[:6]}",
            "description": "Integration test polygon",
            "zone_category": "restricted",
            "severity": "high",
            "geofence_type": "polygon",
            "polygon_vertices": [
                {"latitude": 26.9100, "longitude": 75.7850},
                {"latitude": 26.9150, "longitude": 75.7850},
                {"latitude": 26.9150, "longitude": 75.7900},
                {"latitude": 26.9100, "longitude": 75.7900},
            ],
            "is_demo": True,
        },
    )
    assert p_res.status_code == 201
    poly_gf = p_res.json()
    tracked_records["geofence_ids"].append(poly_gf["id"])
    assert poly_gf["geojson_geometry"]["type"] == "Polygon"

    # Update & deactivate circle without emitting fake events
    patch_res = admin_client.patch(
        f"/api/v1/admin/geofences/{circle_gf['id']}",
        headers=admin_headers,
        json={"radius_m": 325.0, "is_active": False},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["is_active"] is False
    assert patch_res.json()["radius_m"] == 325.0

    # Active tourist geofence list excludes deactivated zone
    active_list = tourist_client.get("/api/v1/geofences").json()["items"]
    active_ids = {gf["id"] for gf in active_list}
    assert circle_gf["id"] not in active_ids
    assert poly_gf["id"] in active_ids


def test_simulation_and_live_geofence_transitions_hysteresis_ownership_and_cleanup(
    tracked_records,
):
    admin_client, admin_headers = _create_and_login_user(tracked_records, "admin")
    tourist_client, tourist_headers = _create_and_login_user(tracked_records, "tourist")
    other_client, other_headers = _create_and_login_user(tracked_records, "tourist")

    # Create overlapping circle + polygon in an isolated test region (Jaipur area)
    c_gf = admin_client.post(
        "/api/v1/admin/geofences",
        headers=admin_headers,
        json={
            "name": f"Overlap Circle {uuid.uuid4().hex[:6]}",
            "geofence_type": "circle",
            "zone_category": "caution",
            "severity": "moderate",
            "center": {"latitude": 26.8000, "longitude": 75.8000},
            "radius_m": 300.0,
        },
    ).json()
    p_gf = admin_client.post(
        "/api/v1/admin/geofences",
        headers=admin_headers,
        json={
            "name": f"Overlap Polygon {uuid.uuid4().hex[:6]}",
            "geofence_type": "polygon",
            "zone_category": "restricted",
            "severity": "high",
            "polygon_vertices": [
                {"latitude": 26.7980, "longitude": 75.7980},
                {"latitude": 26.8020, "longitude": 75.7980},
                {"latitude": 26.8020, "longitude": 75.8020},
                {"latitude": 26.7980, "longitude": 75.8020},
            ],
        },
    ).json()
    tracked_records["geofence_ids"].extend([c_gf["id"], p_gf["id"]])

    # 1. Start simulation session
    sim_sess = tourist_client.post(
        "/api/v1/location/sessions",
        headers=tourist_headers,
        json={"mode": "simulation", "consent_granted": False},
    )
    assert sim_sess.status_code == 201
    sim_id = sim_sess.json()["id"]

    # Ownership check: another tourist cannot post or stop this session
    assert (
        other_client.post(
            f"/api/v1/location/sessions/{sim_id}/position",
            headers=other_headers,
            json={"latitude": 26.8000, "longitude": 75.8000},
        ).status_code
        == 403
    )

    t0 = datetime.now(timezone.utc)
    # 2. Move outside -> no events
    r_out = tourist_client.post(
        f"/api/v1/location/sessions/{sim_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.7500, "longitude": 75.7500, "client_timestamp": t0.isoformat()},
    )
    assert r_out.status_code == 200
    assert r_out.json()["events_created"] == []
    assert r_out.json()["active_geofences"] == []

    # 3. Move inside both overlapping zones -> 2 independent entry events
    t1 = t0 + timedelta(seconds=10)
    r_in = tourist_client.post(
        f"/api/v1/location/sessions/{sim_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.8000, "longitude": 75.8000, "client_timestamp": t1.isoformat()},
    )
    assert r_in.status_code == 200
    assert len(r_in.json()["active_geofences"]) == 2
    assert {e["event_type"] for e in r_in.json()["events_created"]} == {"entry"}
    assert len(r_in.json()["events_created"]) == 2

    # 4. Inside -> inside repeated update -> zero duplicate entries
    t2 = t1 + timedelta(seconds=10)
    r_repeat = tourist_client.post(
        f"/api/v1/location/sessions/{sim_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.8001, "longitude": 75.8001, "client_timestamp": t2.isoformat()},
    )
    assert r_repeat.status_code == 200
    assert r_repeat.json()["events_created"] == []

    # 5. Out-of-order stale timestamp earlier than t2 -> ignored safely
    r_stale = tourist_client.post(
        f"/api/v1/location/sessions/{sim_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.7500, "longitude": 75.7500, "client_timestamp": t0.isoformat()},
    )
    assert r_stale.status_code == 200
    assert r_stale.json()["ignored_stale"] is True
    assert r_stale.json()["events_created"] == []

    # 6. Move outside -> 2 deterministic simulation exit events
    t3 = t2 + timedelta(seconds=10)
    r_exit = tourist_client.post(
        f"/api/v1/location/sessions/{sim_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.7500, "longitude": 75.7500, "client_timestamp": t3.isoformat()},
    )
    assert r_exit.status_code == 200
    assert r_exit.json()["active_geofences"] == []
    assert {e["event_type"] for e in r_exit.json()["events_created"]} == {"exit"}
    assert len(r_exit.json()["events_created"]) == 2

    # 7. Switch to live mode -> stops simulation session and enforces 2-reading exit hysteresis + accuracy guard
    live_sess = tourist_client.post(
        "/api/v1/location/sessions",
        headers=tourist_headers,
        json={"mode": "live", "consent_granted": True},
    )
    assert live_sess.status_code == 201
    live_id = live_sess.json()["id"]
    assert (
        tourist_client.post(
            f"/api/v1/location/sessions/{sim_id}/position",
            headers=tourist_headers,
            json={"latitude": 26.8000, "longitude": 75.8000},
        ).status_code
        == 409
    )

    # First live GPS point with good accuracy inside -> entry
    r_live_in = tourist_client.post(
        f"/api/v1/location/sessions/{live_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.8000, "longitude": 75.8000, "accuracy_m": 15.0},
    )
    assert len(r_live_in.json()["events_created"]) == 2

    # Poor accuracy (>150m) outside reading holds exit & flags uncertain_boundary
    r_poor = tourist_client.post(
        f"/api/v1/location/sessions/{live_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.7500, "longitude": 75.7500, "accuracy_m": 250.0},
    )
    assert r_poor.json()["uncertain_boundary"] is True
    assert r_poor.json()["events_created"] == []

    # 1st accurate outside reading -> hysteresis holds exit
    r_out1 = tourist_client.post(
        f"/api/v1/location/sessions/{live_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.7500, "longitude": 75.7500, "accuracy_m": 12.0},
    )
    assert r_out1.json()["events_created"] == []

    # 2nd consecutive accurate outside reading -> confirms exit
    r_out2 = tourist_client.post(
        f"/api/v1/location/sessions/{live_id}/position",
        headers=tourist_headers,
        json={"latitude": 26.7500, "longitude": 75.7500, "accuracy_m": 12.0},
    )
    assert len(r_out2.json()["events_created"]) == 2

    # 8. Stop monitoring clears latest coordinates
    stop_res = tourist_client.post(
        f"/api/v1/location/sessions/{live_id}/stop",
        headers=tourist_headers,
    )
    assert stop_res.status_code == 200
    assert stop_res.json()["is_active"] is False
    assert stop_res.json()["latest_latitude"] is None
    assert stop_res.json()["latest_longitude"] is None

    # 9. Verify event history belongs to this tourist and never includes coordinates
    events_res = tourist_client.get("/api/v1/geofences/events?page=1&page_size=20")
    assert events_res.status_code == 200
    items = events_res.json()["items"]
    assert len(items) == 8
    for item in items:
        assert "latitude" not in item
        assert "longitude" not in item
