from fastapi.testclient import TestClient
import pytest
from sqlalchemy import inspect, text

from app.core.config import get_settings
from app.db.session import engine
from app.main import app


settings = get_settings()
DB_CONFIGURED = bool(
    settings.db_password and settings.db_password != "CHANGE_ME_LOCAL_STRONG_PASSWORD"
)

pytestmark = pytest.mark.skipif(
    not DB_CONFIGURED,
    reason="Local backend/.env DB_PASSWORD is not configured yet.",
)


def test_live_role_is_non_superuser_and_connected_to_project_db():
    with engine.connect() as conn:
        row = conn.execute(
            text(
                "SELECT current_user AS role_name, current_database() AS db_name, "
                "r.rolsuper AS is_super "
                "FROM pg_roles r WHERE r.rolname = current_user"
            )
        ).mappings().one()
        assert row["role_name"] == "smart_tourist_app"
        assert row["db_name"] == "smart_tourist_safety"
        assert row["is_super"] is False


def test_live_database_health_and_postgis():
    client = TestClient(app)
    res = client.get("/api/v1/health/db")
    assert res.status_code == 200
    payload = res.json()
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"
    assert payload["postgis_available"] is True
    assert payload["postgis_version"] is not None


def test_live_postgis_circular_and_polygon_spatial_operations():
    with engine.connect() as conn:
        pt = conn.execute(
            text(
                "SELECT ST_SRID(g) AS srid, ST_X(g) AS lon, ST_Y(g) AS lat "
                "FROM (SELECT ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326) AS g) q"
            )
        ).mappings().one()
        assert pt["srid"] == 4326
        assert pt["lon"] == pytest.approx(77.2090)
        assert pt["lat"] == pytest.approx(28.6139)

        dist = conn.execute(
            text(
                "SELECT ST_Distance("
                "ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326)::geography, "
                "ST_SetSRID(ST_MakePoint(77.2100, 28.6139), 4326)::geography"
                ") AS meters"
            )
        ).scalar_one()
        assert 80.0 < float(dist) < 120.0

        # Circular geofence (ST_DWithin): inside, outside, and boundary tolerance
        inside_circle = conn.execute(
            text(
                "SELECT ST_DWithin("
                "ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326)::geography, "
                "ST_SetSRID(ST_MakePoint(77.2100, 28.6139), 4326)::geography, "
                "500.0)"
            )
        ).scalar_one()
        outside_circle = conn.execute(
            text(
                "SELECT ST_DWithin("
                "ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326)::geography, "
                "ST_SetSRID(ST_MakePoint(77.2500, 28.6139), 4326)::geography, "
                "500.0)"
            )
        ).scalar_one()
        boundary_circle = conn.execute(
            text(
                "SELECT ST_DWithin(c, p, ST_Distance(c, p) + 1e-6) "
                "FROM (SELECT "
                "ST_SetSRID(ST_MakePoint(77.2090, 28.6139), 4326)::geography AS c, "
                "ST_SetSRID(ST_MakePoint(77.2100, 28.6139), 4326)::geography AS p"
                ") q"
            )
        ).scalar_one()
        assert inside_circle is True
        assert outside_circle is False
        assert boundary_circle is True

        # Polygon geofence: ST_Covers includes boundary; ST_Contains on geometry excludes boundary
        poly_wkt = "SRID=4326;POLYGON((77.20 28.60, 77.22 28.60, 77.22 28.62, 77.20 28.62, 77.20 28.60))"
        inside_poly = conn.execute(
            text(
                "SELECT ST_Covers(ST_GeographyFromText(:poly), "
                "ST_SetSRID(ST_MakePoint(77.21, 28.61), 4326)::geography)"
            ),
            {"poly": poly_wkt},
        ).scalar_one()
        boundary_poly = conn.execute(
            text(
                "SELECT ST_Covers(ST_GeographyFromText(:poly), "
                "ST_SetSRID(ST_MakePoint(77.20, 28.61), 4326)::geography)"
            ),
            {"poly": poly_wkt},
        ).scalar_one()
        contains_boundary = conn.execute(
            text(
                "SELECT ST_Contains(ST_GeomFromEWKT(:poly), "
                "ST_SetSRID(ST_MakePoint(77.20, 28.61), 4326))"
            ),
            {"poly": poly_wkt},
        ).scalar_one()
        outside_poly = conn.execute(
            text(
                "SELECT ST_Covers(ST_GeographyFromText(:poly), "
                "ST_SetSRID(ST_MakePoint(77.25, 28.65), 4326)::geography)"
            ),
            {"poly": poly_wkt},
        ).scalar_one()
        assert inside_poly is True
        assert boundary_poly is True
        assert contains_boundary is False
        assert outside_poly is False


def test_live_alembic_schema_and_users_table_consistency():
    inspector = inspect(engine)
    tables = set(inspector.get_table_names(schema="public"))
    assert "users" in tables
    assert "authentication_sessions" in tables
    assert "geofences" in tables
    assert "location_sessions" in tables
    assert "location_session_memberships" in tables
    assert "geofence_events" in tables
    assert "incidents" in tables
    assert "incident_history" in tables
    assert "risk_assessments" in tables
    assert "alembic_version" in tables

    risk_columns = {
        col["name"] for col in inspector.get_columns("risk_assessments", schema="public")
    }
    assert risk_columns == {
        "id",
        "user_id",
        "location_session_id",
        "location_source",
        "destination_label",
        "overall_risk_level",
        "weather_risk_level",
        "geofence_risk_level",
        "triggered_rules_json",
        "explanation",
        "data_availability_json",
        "weather_observed_at",
        "is_demo",
        "rule_set_version",
        "assessed_at",
    }

    columns = {col["name"] for col in inspector.get_columns("users", schema="public")}
    assert columns == {
        "id",
        "email",
        "full_name",
        "password_hash",
        "role",
        "is_active",
        "created_at",
        "updated_at",
    }

    session_columns = {
        col["name"]
        for col in inspector.get_columns("authentication_sessions", schema="public")
    }
    assert session_columns == {
        "id",
        "user_id",
        "created_at",
        "expires_at",
        "revoked_at",
    }
