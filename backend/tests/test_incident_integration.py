from concurrent.futures import ThreadPoolExecutor
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text

from app.core.rate_limiter import login_rate_limiter
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models.incident import Incident, IncidentHistory
from app.models.user import User
from app.services.incident_service import create_incident_idempotent


ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:5173"}


@pytest.fixture()
def tracked_incident_users():
    """Create disposable test users and delete only their cascading records after each test."""
    emails = []
    login_rate_limiter.clear_all()
    yield emails
    login_rate_limiter.clear_all()
    if emails:
        db = SessionLocal()
        try:
            db.query(User).filter(User.email.in_(emails)).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()


def _create_and_login(tracked_emails, role: str):
    email = f"m5_{role}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Module5StrongPassword!2026"
    tracked_emails.append(email)

    db = SessionLocal()
    try:
        user = User(
            full_name=f"M5 {role.title()}",
            email=email,
            password_hash=hash_password(password),
            role=role,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id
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
    return client, {**ORIGIN_HEADERS, "X-CSRF-Token": csrf}, user_id


def test_sos_variants_idempotency_snapshot_isolation_and_ownership(tracked_incident_users):
    t1_client, t1_headers, t1_id = _create_and_login(tracked_incident_users, "tourist")
    t2_client, t2_headers, _ = _create_and_login(tracked_incident_users, "tourist")

    # 1. Start Module 4 session, attach live GPS snapshot to SOS, then stop Module 4 session
    loc_sess = t1_client.post(
        "/api/v1/location/sessions",
        headers=t1_headers,
        json={"mode": "live", "consent_granted": True},
    )
    assert loc_sess.status_code == 201
    loc_id = loc_sess.json()["id"]

    t1_client.post(
        f"/api/v1/location/sessions/{loc_id}/position",
        headers=t1_headers,
        json={"latitude": 32.2432, "longitude": 77.1892, "accuracy_m": 18.0},
    )

    sos_key = f"sos-live-{uuid.uuid4().hex[:8]}"
    sos_payload = {
        "confirmed": True,
        "category": "Medical Emergency",
        "description": "High fever during demonstration trek.",
        "latitude": 32.2432,
        "longitude": 77.1892,
        "accuracy_m": 18.0,
        "location_source": "live_gps",
        "location_consent_given": True,
        "idempotency_key": sos_key,
    }
    sos_res = t1_client.post("/api/v1/incidents/sos", headers=t1_headers, json=sos_payload)
    assert sos_res.status_code == 201
    sos_body = sos_res.json()
    assert sos_body["incident_ref"].startswith("STS-")
    assert sos_body["status"] == "Reported"
    assert sos_body["priority"] == "Critical"
    assert sos_body["location_source"] == "live_gps"
    assert sos_body["idempotent_replay"] is False
    assert "112" in sos_body["official_emergency_notice"]

    # Duplicate retry with exact same key & payload returns original incident idempotently
    replay_res = t1_client.post("/api/v1/incidents/sos", headers=t1_headers, json=sos_payload)
    assert replay_res.status_code == 200
    assert replay_res.json()["id"] == sos_body["id"]
    assert replay_res.json()["incident_ref"] == sos_body["incident_ref"]
    assert replay_res.json()["idempotent_replay"] is True

    # Conflicting payload with same key returns HTTP 409
    conflict_payload = {**sos_payload, "description": "Changed emergency text."}
    assert (
        t1_client.post(
            "/api/v1/incidents/sos", headers=t1_headers, json=conflict_payload
        ).status_code
        == 409
    )

    # Stop Module 4 session -> must NOT erase already submitted incident's coordinate snapshot
    t1_client.post(f"/api/v1/location/sessions/{loc_id}/stop", headers=t1_headers)
    detail_after_stop = t1_client.get(f"/api/v1/incidents/{sos_body['id']}")
    assert detail_after_stop.status_code == 200
    assert detail_after_stop.json()["latitude"] == pytest.approx(32.2432, abs=1e-5)

    # 2. Simulated, manual coordinates, manual text, and no-location submissions
    sim_res = t1_client.post(
        "/api/v1/incidents/sos",
        headers=t1_headers,
        json={
            "confirmed": True,
            "category": "Natural Disaster",
            "latitude": 28.6130,
            "longitude": 77.2300,
            "location_source": "simulation",
            "idempotency_key": f"sos-sim-{uuid.uuid4().hex[:8]}",
        },
    )
    assert sim_res.status_code == 201
    assert sim_res.json()["location_source"] == "simulation"
    assert sim_res.json()["is_demo"] is True

    none_res = t1_client.post(
        "/api/v1/incidents",
        headers=t1_headers,
        json={
            "category": "Theft or Lost Property",
            "title": "Lost backpack near transit stop",
            "description": "Reported without GPS access enabled.",
            "location_source": "none",
            "idempotency_key": f"rpt-none-{uuid.uuid4().hex[:8]}",
        },
    )
    assert none_res.status_code == 201
    assert none_res.json()["priority"] == "Low"
    assert none_res.json()["location_source"] == "none"
    assert none_res.json()["location_label"] == "Location Not Provided"

    manual_txt_res = t1_client.post(
        "/api/v1/incidents",
        headers=t1_headers,
        json={
            "category": "Lost or Stranded Tourist",
            "title": "Missed last bus at hill station",
            "description": "Waiting near main bus stand.",
            "location_source": "manual_text",
            "location_label": "Old Manali Bus Stand",
            "idempotency_key": f"rpt-txt-{uuid.uuid4().hex[:8]}",
        },
    )
    assert manual_txt_res.status_code == 201
    assert manual_txt_res.json()["priority"] == "Moderate"
    assert manual_txt_res.json()["location_label"] == "Old Manali Bus Stand"

    # 3. Ownership isolation: Tourist 2 cannot read Tourist 1's incident or history
    assert t2_client.get(f"/api/v1/incidents/{sos_body['id']}").status_code == 403
    assert t2_client.get(f"/api/v1/incidents/{sos_body['id']}/history").status_code == 403
    assert t2_client.get("/api/v1/incidents").json()["total"] == 0
    assert t1_client.get("/api/v1/incidents").json()["total"] == 4

    # Verify SRID 4326 location_geom populated in PostGIS for live_gps incident
    db = SessionLocal()
    try:
        geom_srid = db.execute(
            text("SELECT ST_SRID(location_geom) FROM incidents WHERE id = :id"),
            {"id": sos_body["id"]},
        ).scalar_one()
        assert geom_srid == 4326
    finally:
        db.close()


def test_concurrent_idempotent_submission_creates_single_incident(tracked_incident_users):
    _, _, user_id = _create_and_login(tracked_incident_users, "tourist")
    shared_key = f"concurrent-{uuid.uuid4().hex[:10]}"

    def _worker():
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.id == user_id).first()
            inc, replay = create_incident_idempotent(
                db,
                user=u,
                report_mode="sos",
                category="Other Emergency",
                title="Concurrent SOS Check",
                description="Testing thread-safe uniqueness constraint.",
                latitude=None,
                longitude=None,
                accuracy_m=None,
                location_label=None,
                location_source="none",
                is_demo=True,
                idempotency_key=shared_key,
            )
            return inc.id, replay
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: _worker(), range(4)))

    unique_ids = {inc_id for inc_id, _ in results}
    assert len(unique_ids) == 1

    db = SessionLocal()
    try:
        row_count = (
            db.query(Incident)
            .filter(Incident.user_id == user_id, Incident.idempotency_key == shared_key)
            .count()
        )
        assert row_count == 1
    finally:
        db.close()


def test_admin_incident_lifecycle_filtering_priority_summary_and_history(
    tracked_incident_users,
):
    tourist_client, tourist_headers, _ = _create_and_login(tracked_incident_users, "tourist")
    admin_client, admin_headers, _ = _create_and_login(tracked_incident_users, "admin")

    # Tourist blocked from all admin incident endpoints
    assert tourist_client.get("/api/v1/admin/incidents").status_code == 403
    assert tourist_client.get("/api/v1/admin/incidents/summary").status_code == 403

    # Create incident
    created = tourist_client.post(
        "/api/v1/incidents/sos",
        headers=tourist_headers,
        json={
            "confirmed": True,
            "category": "Accident or Injury",
            "title": "Minor slip on trail",
            "description": "Ankle sprain during demonstration walk.",
            "latitude": 31.1048,
            "longitude": 77.1734,
            "location_source": "manual_coordinates",
            "idempotency_key": f"sos-life-{uuid.uuid4().hex[:8]}",
        },
    ).json()
    inc_id = created["id"]
    inc_ref = created["incident_ref"]

    # Summary before review reflects Reported & Critical
    sum_before = admin_client.get("/api/v1/admin/incidents/summary").json()
    assert sum_before["total"] >= 1
    assert sum_before["reported"] >= 1
    assert sum_before["critical_priority"] >= 1

    # Search by incident_ref and filter by status/category/priority
    list_res = admin_client.get(
        f"/api/v1/admin/incidents?search={inc_ref}&status=Reported&category=Accident%20or%20Injury&priority=Critical"
    )
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["incident_ref"] == inc_ref

    # Invalid transitions rejected cleanly
    assert (
        admin_client.patch(
            f"/api/v1/admin/incidents/{inc_id}/status",
            headers=admin_headers,
            json={"new_status": "Resolved"},
        ).status_code
        == 422
    )
    assert (
        admin_client.patch(
            f"/api/v1/admin/incidents/{inc_id}/status",
            headers=admin_headers,
            json={"new_status": "Reported"},
        ).status_code
        == 409
    )

    # Priority override works without duplicating history rows
    pri_res = admin_client.patch(
        f"/api/v1/admin/incidents/{inc_id}/priority",
        headers=admin_headers,
        json={"priority": "High", "note": "Assessed non-life-threatening sprain."},
    )
    assert pri_res.status_code == 200
    assert pri_res.json()["priority"] == "High"

    # Full valid status progression: Reported -> Acknowledged -> In Progress -> Resolved
    ack = admin_client.patch(
        f"/api/v1/admin/incidents/{inc_id}/status",
        headers=admin_headers,
        json={"new_status": "Acknowledged", "note": "Admin reviewing incident."},
    )
    assert ack.status_code == 200
    assert ack.json()["status"] == "Acknowledged"

    prog = admin_client.patch(
        f"/api/v1/admin/incidents/{inc_id}/status",
        headers=admin_headers,
        json={"new_status": "In Progress", "note": "Demo response instructions posted."},
    )
    assert prog.status_code == 200
    assert prog.json()["status"] == "In Progress"

    resv = admin_client.patch(
        f"/api/v1/admin/incidents/{inc_id}/status",
        headers=admin_headers,
        json={"new_status": "Resolved", "note": "Incident marked resolved cleanly."},
    )
    assert resv.status_code == 200
    assert resv.json()["status"] == "Resolved"
    assert resv.json()["resolved_at"] is not None

    # Tourist views complete timeline & latest admin note
    tourist_view = tourist_client.get(f"/api/v1/incidents/{inc_id}").json()
    assert tourist_view["status"] == "Resolved"
    assert tourist_view["latest_admin_note"] == "Incident marked resolved cleanly."
    timeline = [h["new_status"] for h in tourist_view["history"]]
    assert timeline == ["Reported", "Acknowledged", "In Progress", "Resolved"]

    # Confirm existing Module 1-4 records remain preserved
    db = SessionLocal()
    try:
        hist_count = db.query(IncidentHistory).filter(IncidentHistory.incident_id == inc_id).count()
        assert hist_count == 4
    finally:
        db.close()
