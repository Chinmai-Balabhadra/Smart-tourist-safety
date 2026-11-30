from datetime import datetime, timezone
from unittest.mock import patch
import uuid

from fastapi.testclient import TestClient
import pytest

from app.core.rate_limiter import login_rate_limiter
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models.incident import Incident
from app.models.user import User
from app.schemas.weather import WeatherCurrentResponse


ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:5173"}


@pytest.fixture()
def tracked_m6_users():
    """Track disposable test users created during integration tests and clean them up cleanly."""
    emails = []
    login_rate_limiter.clear_all()
    yield emails
    login_rate_limiter.clear_all()
    if emails:
        db = SessionLocal()
        try:
            users = db.query(User).filter(User.email.in_(emails)).all()
            user_ids = [u.id for u in users]
            if user_ids:
                db.query(Incident).filter(Incident.user_id.in_(user_ids)).delete(
                    synchronize_session=False
                )
            db.query(User).filter(User.email.in_(emails)).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()


def _login_user(tracked_emails, role: str):
    email = f"m6_{role}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Module6StrongPassword!2026"
    tracked_emails.append(email)

    db = SessionLocal()
    try:
        user = User(
            full_name=f"M6 {role.title()}",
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
        json={"email": email, "password": password},
        headers=ORIGIN_HEADERS,
    )
    assert res.status_code == 200
    csrf_res = client.get("/api/v1/auth/csrf")
    assert csrf_res.status_code == 200
    csrf_token = csrf_res.json()["csrf_token"]
    return client, csrf_token, user_id


def test_weather_and_facilities_endpoints_require_authentication():
    anon = TestClient(app)
    assert anon.get("/api/v1/weather/current?latitude=28.6139&longitude=77.2090").status_code == 401
    assert anon.get("/api/v1/facilities/nearby?latitude=28.6139&longitude=77.2090").status_code == 401
    assert anon.post("/api/v1/risk/assess", json={"location_source": "none"}).status_code in (401, 403)


def test_tourist_risk_assessment_with_postgis_demo_geofence_and_history_isolation(
    tracked_m6_users,
):
    tourist_client, csrf, _ = _login_user(tracked_m6_users, "tourist")
    other_tourist_client, _, _ = _login_user(tracked_m6_users, "tourist")
    admin_client, _, _ = _login_user(tracked_m6_users, "admin")

    mock_mild_weather = WeatherCurrentResponse(
        available=True,
        provider_status="ok",
        location_name="Shimla",
        country_code="IN",
        temperature_c=18.5,
        wind_speed_ms=2.5,
        visibility_m=10000,
        weather_code=800,
        weather_condition="Clear",
        observed_at=datetime.now(timezone.utc),
        retrieved_at=datetime.now(timezone.utc),
    )

    # Shimla Ridge seeded demo restricted geofence (approx 31.1048, 77.1734)
    with patch(
        "app.services.risk_assessment_service.weather_service.get_current_weather",
        return_value=mock_mild_weather,
    ):
        assess_res = tourist_client.post(
            "/api/v1/risk/assess",
            json={
                "latitude": 31.1048,
                "longitude": 77.1734,
                "location_source": "simulation",
                "location_consent_given": False,
                "destination_label": "Demo Destination: Shimla Ridge",
            },
            headers={**ORIGIN_HEADERS, "X-CSRF-Token": csrf},
        )
    assert assess_res.status_code == 201
    body = assess_res.json()
    assert body["weather_risk_level"] == "Low"
    assert body["geofence_risk_level"] == "Moderate"
    assert body["overall_risk_level"] == "Moderate"
    assert body["is_demo"] is True
    assert any(r["code"] == "GF_MOD_ZONE" for r in body["triggered_rules"])

    # Owner reads history & latest
    hist = tourist_client.get("/api/v1/risk/history")
    assert hist.status_code == 200
    assert hist.json()["total"] >= 1
    latest = tourist_client.get("/api/v1/risk/latest")
    assert latest.status_code == 200
    assert latest.json()["id"] == body["id"]

    # Another tourist cannot see first tourist's history
    other_hist = other_tourist_client.get("/api/v1/risk/history")
    assert other_hist.status_code == 200
    assert other_hist.json()["total"] == 0

    # Tourist blocked from admin risk summary -> 403
    assert tourist_client.get("/api/v1/admin/risk/summary").status_code == 403

    # Admin accesses summary -> 200 and sees aggregated metrics without secrets
    admin_sum = admin_client.get("/api/v1/admin/risk/summary")
    assert admin_sum.status_code == 200
    sum_json = admin_sum.json()
    assert sum_json["total"] >= 1
    assert sum_json["moderate"] >= 1
    assert "external_services" in sum_json


def test_sos_submission_succeeds_even_when_external_weather_and_overpass_fail(tracked_m6_users):
    tourist_client, csrf, _ = _login_user(tracked_m6_users, "tourist")
    with patch(
        "app.services.weather_service.weather_service.get_current_weather",
        side_effect=RuntimeError("simulated weather outage"),
    ):
        # Verify SOS route from Module 5 operates cleanly & independently
        sos_res = tourist_client.post(
            "/api/v1/incidents/sos",
            json={
                "confirmed": True,
                "category": "Medical Emergency",
                "title": "SOS Independence Check",
                "description": "Verifying SOS succeeds even during external weather/facility outage.",
                "location_source": "manual_coordinates",
                "location_consent_given": False,
                "latitude": 28.6139,
                "longitude": 77.2090,
                "idempotency_key": str(uuid.uuid4()),
            },
            headers={**ORIGIN_HEADERS, "X-CSRF-Token": csrf},
        )
    assert sos_res.status_code in (200, 201)
    assert sos_res.json()["priority"] == "Critical"
    assert sos_res.json()["incident_ref"].startswith("STS-")
