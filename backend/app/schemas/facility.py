from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel


FacilityCategoryFilter = Literal["all", "hospital", "police"]
FacilityCategory = Literal["hospital", "police"]


class FacilityItem(BaseModel):
    """Normalized OpenStreetMap hospital or police station discovered via Overpass API."""

    osm_type: str
    osm_id: int
    name: str
    category: FacilityCategory
    latitude: float
    longitude: float
    distance_m: float
    address: Optional[str] = None
    phone: Optional[str] = None
    opening_hours: Optional[str] = None
    website: Optional[str] = None
    emergency_tag: Optional[str] = None
    osm_url: str
    attribution: str = "Data © OpenStreetMap contributors, ODbL 1.0 (Overpass API)"


class NearbyFacilitiesResponse(BaseModel):
    """Bounded nearby emergency facilities discovery response."""

    available: bool
    cached: bool = False
    stale: bool = False
    is_demo_fallback: bool = False
    provider_status: str
    search_latitude: float
    search_longitude: float
    radius_m: int
    category: FacilityCategoryFilter
    total_count: int
    items: List[FacilityItem]
    retrieved_at: Optional[datetime] = None
    distance_notice: str = (
        "Approximate straight-line geodesic distance only — not driving distance, "
        "travel time, or verified real-time facility availability."
    )
    attribution: str = "Data © OpenStreetMap contributors, ODbL 1.0 (Overpass API)"
    detail: Optional[str] = None
