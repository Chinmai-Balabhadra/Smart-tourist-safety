from fastapi import APIRouter, Depends, Query

from app.core.config import get_settings
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.schemas.facility import FacilityCategoryFilter, NearbyFacilitiesResponse
from app.services.facilities_service import facilities_service


router = APIRouter(prefix="/facilities", tags=["Emergency Facilities"])


@router.get(
    "/nearby",
    response_model=NearbyFacilitiesResponse,
    summary="Discover nearby hospitals and police stations via OpenStreetMap Overpass API",
)
def get_nearby_facilities(
    latitude: float = Query(..., ge=-90.0, le=90.0),
    longitude: float = Query(..., ge=-180.0, le=180.0),
    radius_m: int = Query(default=5000, ge=100, le=10000),
    category: FacilityCategoryFilter = Query(default="all"),
    limit: int = Query(default=10, ge=1, le=20),
    refresh: bool = Query(default=False),
    allow_demo_fallback: bool = Query(default=False),
    _: User = Depends(get_current_active_user),
) -> NearbyFacilitiesResponse:
    """Return bounded, straight-line sorted nearby hospitals and/or police stations."""
    settings = get_settings()
    bounded_radius = min(radius_m, settings.facilities_max_radius_meters)
    return facilities_service.search_nearby_facilities(
        latitude=latitude,
        longitude=longitude,
        radius_m=bounded_radius,
        category=category,
        limit=limit,
        bypass_cache=refresh,
        allow_demo_fallback=allow_demo_fallback,
    )
