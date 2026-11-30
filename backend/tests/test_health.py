from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_health_endpoint_returns_ok():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["version"] == "0.2.0"
    assert "app_name" in payload
    assert "timestamp" in payload


def test_openapi_and_docs_accessible():
    docs_res = client.get("/docs")
    assert docs_res.status_code == 200

    schema_res = client.get("/openapi.json")
    assert schema_res.status_code == 200
    paths = schema_res.json().get("paths", {})
    assert "/api/v1/health" in paths
    assert "/api/v1/health/db" in paths


def test_health_db_reports_unavailable_when_db_down():
    with patch("app.routers.health.check_database_health", return_value=(False, False, None)):
        response = client.get("/api/v1/health/db")

    assert response.status_code == 503
    payload = response.json()
    assert payload["status"] == "unavailable"
    assert payload["database"] == "unavailable"
    assert payload["postgis_available"] is False
    assert "postgresql://" not in str(payload).lower()


def test_health_db_reports_connected_when_mocked_ok():
    with patch("app.routers.health.check_database_health", return_value=(True, True, "3.6.2")):
        response = client.get("/api/v1/health/db")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"
    assert payload["postgis_available"] is True
    assert payload["postgis_version"] == "3.6.2"


def test_health_endpoints_expose_exact_contract_fields_for_frontend():
    app_res = client.get("/api/v1/health")
    assert app_res.status_code == 200
    assert set(app_res.json().keys()) == {
        "status",
        "app_name",
        "version",
        "environment",
        "timestamp",
    }

    with patch("app.routers.health.check_database_health", return_value=(True, True, "3.6.2")):
        db_res = client.get("/api/v1/health/db")

    assert db_res.status_code == 200
    assert set(db_res.json().keys()) == {
        "status",
        "database",
        "postgis_available",
        "postgis_version",
        "detail",
        "timestamp",
    }
