import asyncio
from contextlib import asynccontextmanager
import logging
import threading

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.logging_config import configure_logging
from app.services.embedding_service import embedding_service
from app.services.vector_store_service import vector_store_service
from app.services.websocket_manager import notification_ws_manager
from app.routers.admin import router as admin_router
from app.routers.admin_agents import router as admin_agents_router
from app.routers.admin_geofences import router as admin_geofences_router
from app.routers.admin_incidents import router as admin_incidents_router
from app.routers.admin_knowledge import router as admin_knowledge_router
from app.routers.admin_risk import router as admin_risk_router
from app.routers.agents import router as agents_router
from app.routers.assistant import router as assistant_router
from app.routers.auth import router as auth_router
from app.routers.dashboard import router as dashboard_router
from app.routers.facilities import router as facilities_router
from app.routers.geofences import router as geofences_router
from app.routers.health import router as health_router
from app.routers.incidents import router as incidents_router
from app.routers.location import router as location_router
from app.routers.notifications import router as notifications_router
from app.routers.risk import router as risk_router
from app.routers.users import router as users_router
from app.routers.weather import router as weather_router


settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger(__name__)

def _preload_rag_background() -> None:
    try:
        vs_status = vector_store_service.status()
        if vs_status.get("ready"):
            vector_store_service.load()
            embedding_service._ensure_loaded()
    except Exception as exc:
        logger.warning("RAG preload skipped at startup (%s)", type(exc).__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Capture event loop for WebSocket delivery and warm RAG index/model in background."""
    notification_ws_manager.set_loop(asyncio.get_running_loop())
    threading.Thread(target=_preload_rag_background, name="rag-preload", daemon=True).start()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Academic Proof-of-Concept API for Smart Tourist Safety Monitoring & "
        "Incident Response System Using AI and Geo-Fencing."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return safe JSON errors with trusted CORS headers without exposing internal traces."""
    logger.error("Unhandled server error on %s (%s)", request.url.path, type(exc).__name__)
    headers = {}
    origin = (request.headers.get("origin") or "").rstrip("/")
    allowed = {o.rstrip("/") for o in settings.cors_origins_list}
    if origin and origin in allowed:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred."},
        headers=headers,
    )


app.include_router(health_router, prefix="/api/v1", tags=["Health"])
app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
app.include_router(location_router, prefix="/api/v1")
app.include_router(geofences_router, prefix="/api/v1")
app.include_router(admin_geofences_router, prefix="/api/v1")
app.include_router(incidents_router, prefix="/api/v1")
app.include_router(admin_incidents_router, prefix="/api/v1")
app.include_router(weather_router, prefix="/api/v1")
app.include_router(facilities_router, prefix="/api/v1")
app.include_router(risk_router, prefix="/api/v1")
app.include_router(admin_risk_router, prefix="/api/v1")
app.include_router(assistant_router, prefix="/api/v1")
app.include_router(admin_knowledge_router, prefix="/api/v1")
app.include_router(agents_router, prefix="/api/v1")
app.include_router(admin_agents_router, prefix="/api/v1")
app.include_router(notifications_router, prefix="/api/v1")
app.include_router(dashboard_router, prefix="/api/v1")
