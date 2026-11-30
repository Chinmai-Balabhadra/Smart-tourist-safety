from datetime import datetime, timezone

from fastapi import APIRouter, Response, status

from app.core.config import get_settings
from app.db.session import check_database_health
from app.schemas.health import DatabaseHealthResponse, HealthResponse


router = APIRouter()


@router.get("/health", response_model=HealthResponse, summary="Application health check")
def health_check() -> HealthResponse:
    """Verify the FastAPI application is running and responsive."""
    settings = get_settings()
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(timezone.utc),
    )


@router.get(
    "/health/db",
    response_model=DatabaseHealthResponse,
    summary="Database readiness check",
)
def database_health_check(response: Response) -> DatabaseHealthResponse:
    """Execute a lightweight PostgreSQL query and check PostGIS extension status."""
    db_ok, postgis_ok, postgis_version = check_database_health()
    now = datetime.now(timezone.utc)

    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return DatabaseHealthResponse(
            status="unavailable",
            database="unavailable",
            postgis_available=False,
            postgis_version=None,
            detail="Database connection check failed",
            timestamp=now,
        )

    return DatabaseHealthResponse(
        status="ok",
        database="connected",
        postgis_available=postgis_ok,
        postgis_version=postgis_version,
        detail=None if postgis_ok else "PostgreSQL connected; PostGIS extension not enabled",
        timestamp=now,
    )
