import re
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.dependencies import get_current_active_user, require_csrf
from app.db.session import get_db
from app.main import app
from app.models.user import User
from app.schemas.incident import SOSReportRequest, StandardIncidentCreateRequest
from app.services.incident_service import determine_default_priority, generate_incident_ref


def test_deterministic_priority_defaults_and_ref_format():
    assert determine_default_priority("sos", "Theft or Lost Property") == "Critical"
    assert determine_default_priority("standard", "Medical Emergency") == "High"
    assert determine_default_priority("standard", "Natural Disaster") == "High"
    assert determine_default_priority("standard", "Lost or Stranded Tourist") == "Moderate"
    assert determine_default_priority("standard", "Theft or Lost Property") == "Low"

    ref = generate_incident_ref()
    assert re.match(r"^STS-\d{8}-[0-9A-F]{8}$", ref)


def test_incident_schemas_reject_invalid_inputs_and_consent_violations():
    # Unconfirmed SOS rejected
    with pytest.raises(ValidationError):
        SOSReportRequest(confirmed=False, idempotency_key="sos-key-123456")

    # Invalid category rejected
    with pytest.raises(ValidationError):
        SOSReportRequest(
            confirmed=True,
            category="Unknown Category",
            idempotency_key="sos-key-123456",
        )

    # Unpaired latitude without longitude rejected
    with pytest.raises(ValidationError):
        SOSReportRequest(
            confirmed=True,
            latitude=28.6139,
            location_source="manual_coordinates",
            idempotency_key="sos-key-123456",
        )

    # Out-of-bounds coordinates rejected
    with pytest.raises(ValidationError):
        SOSReportRequest(
            confirmed=True,
            latitude=95.0,
            longitude=77.2,
            location_source="manual_coordinates",
            idempotency_key="sos-key-123456",
        )

    # live_gps requires explicit consent
    with pytest.raises(ValidationError):
        SOSReportRequest(
            confirmed=True,
            latitude=28.6139,
            longitude=77.2090,
            location_source="live_gps",
            location_consent_given=False,
            idempotency_key="sos-key-123456",
        )

    # manual_text cannot include coordinates and needs text
    with pytest.raises(ValidationError):
        StandardIncidentCreateRequest(
            category="Personal Safety Concern",
            title="Valid Title",
            description="Valid incident description text.",
            location_source="manual_text",
            location_label="x",
            idempotency_key="rpt-key-123456",
        )

    # Short title rejected
    with pytest.raises(ValidationError):
        StandardIncidentCreateRequest(
            category="Personal Safety Concern",
            title="ab",
            description="Valid incident description text.",
            idempotency_key="rpt-key-123456",
        )


def test_module5_endpoints_require_auth_and_csrf():
    client = TestClient(app)

    assert client.get("/api/v1/incidents").status_code == 401
    assert client.get("/api/v1/incidents/1").status_code == 401
    assert client.get("/api/v1/admin/incidents").status_code == 401
    assert client.get("/api/v1/admin/incidents/summary").status_code == 401

    client.get("/api/v1/auth/csrf")
    csrf_val = client.cookies.get(get_settings().csrf_cookie_name)

    assert (
        client.post(
            "/api/v1/incidents/sos",
            headers={"Origin": "http://127.0.0.1:5173", "X-CSRF-Token": csrf_val},
            json={"confirmed": True, "idempotency_key": "sos-unauth-1234"},
        ).status_code
        == 401
    )

    # Missing CSRF rejected
    assert (
        client.post(
            "/api/v1/incidents/sos",
            headers={"Origin": "http://127.0.0.1:5173"},
            json={"confirmed": True, "idempotency_key": "sos-no-csrf-1234"},
        ).status_code
        == 403
    )


def test_incident_db_failure_rolls_back_transaction_safely():
    fake_user = User(id=999, email="mock@example.com", full_name="Mock Tourist", password_hash="x", role="tourist", is_active=True)
    mock_db = MagicMock()
    mock_db.query.return_value.filter.return_value.first.return_value = None
    mock_db.commit.side_effect = SQLAlchemyError("simulated commit failure")

    app.dependency_overrides[get_current_active_user] = lambda: fake_user
    app.dependency_overrides[require_csrf] = lambda: None
    app.dependency_overrides[get_db] = lambda: mock_db

    try:
        client = TestClient(app)
        res = client.post(
            "/api/v1/incidents/sos",
            headers={"Origin": "http://127.0.0.1:5173"},
            json={
                "confirmed": True,
                "category": "Medical Emergency",
                "location_source": "none",
                "idempotency_key": "sos-rollback-test-1234",
            },
        )
        assert res.status_code == 500
        assert res.json()["detail"] == "Unable to persist SOS incident."
        mock_db.rollback.assert_called()
    finally:
        app.dependency_overrides.clear()
