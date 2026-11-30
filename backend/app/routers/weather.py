from fastapi import APIRouter, Depends, Query

from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.schemas.weather import WeatherCurrentResponse
from app.services.weather_service import weather_service


router = APIRouter(prefix="/weather", tags=["Weather"])


@router.get(
    "/current",
    response_model=WeatherCurrentResponse,
    summary="Fetch current metric weather conditions via OpenWeatherMap",
)
def get_current_weather(
    latitude: float = Query(..., ge=-90.0, le=90.0),
    longitude: float = Query(..., ge=-180.0, le=180.0),
    refresh: bool = Query(default=False),
    _: User = Depends(get_current_active_user),
) -> WeatherCurrentResponse:
    """Return cached or live metric weather conditions with graceful fallback."""
    return weather_service.get_current_weather(
        latitude,
        longitude,
        bypass_cache=refresh,
    )
