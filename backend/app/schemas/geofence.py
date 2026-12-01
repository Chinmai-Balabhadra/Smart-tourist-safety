from datetime import datetime
import math
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class LatLonPoint(BaseModel):
    """Explicit latitude/longitude point (EPSG:4326 WGS84)."""

    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)

    @field_validator("latitude", "longitude")
    @classmethod
    def check_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Coordinate values must be finite numbers.")
        return float(value)


class GeofenceCreateRequest(BaseModel):
    """Administrator payload for creating circular or polygon geofences."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=3, max_length=150)
    description: str = Field(default="", max_length=1000)
    zone_category: Literal[
        "demonstration", "caution", "restricted", "advisory", "permit_required", "other"
    ] = "demonstration"
    severity: Literal["low", "moderate", "high"] = "moderate"
    geofence_type: Literal["circle", "polygon"]
    center: Optional[LatLonPoint] = None
    radius_m: Optional[float] = Field(default=None, gt=0.0, le=50000.0)
    polygon_vertices: Optional[List[LatLonPoint]] = None
    destination_label: Optional[str] = Field(default=None, max_length=120)
    is_demo: bool = True
    is_active: bool = True

    @field_validator("name", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        if len(value.strip()) < 3:
            raise ValueError("Geofence name must be at least 3 characters.")
        return value.strip()

    @field_validator("radius_m")
    @classmethod
    def validate_radius(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and (not math.isfinite(value) or value < 1.0 or value > 50000.0):
            raise ValueError("Circular geofence radius_m must be between 1 and 50000 metres.")
        return value

    @model_validator(mode="after")
    def validate_geometry_requirements(self) -> "GeofenceCreateRequest":
        if self.geofence_type == "circle":
            if self.center is None or self.radius_m is None:
                raise ValueError("Circular geofences require both center and radius_m.")
            if self.polygon_vertices is not None:
                raise ValueError("Circular geofences must not include polygon_vertices.")
        elif self.geofence_type == "polygon":
            if not self.polygon_vertices or len(self.polygon_vertices) < 3:
                raise ValueError("Polygon geofences require at least 3 vertices.")
            if self.center is not None or self.radius_m is not None:
                raise ValueError("Polygon geofences must not include center or radius_m.")
        return self


class GeofenceUpdateRequest(BaseModel):
    """Administrator payload for updating permitted geofence attributes."""

    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=3, max_length=150)
    description: Optional[str] = Field(default=None, max_length=1000)
    zone_category: Optional[
        Literal["demonstration", "caution", "restricted", "advisory", "permit_required", "other"]
    ] = None
    severity: Optional[Literal["low", "moderate", "high"]] = None
    radius_m: Optional[float] = Field(default=None, gt=0.0, le=50000.0)
    destination_label: Optional[str] = Field(default=None, max_length=120)
    is_active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Geofence name must be at least 3 characters.")
        return cleaned


class GeofencePublic(BaseModel):
    """Public/admin representation with both Leaflet-friendly lat/lon and GeoJSON."""

    id: int
    name: str
    description: str
    zone_category: str
    severity: str
    geofence_type: str
    center: Optional[LatLonPoint] = None
    radius_m: Optional[float] = None
    polygon_vertices: Optional[List[LatLonPoint]] = None
    geojson_geometry: Dict[str, Any]
    destination_label: Optional[str] = None
    is_demo: bool
    is_active: bool
    source_name: Optional[str] = None
    source_url: Optional[str] = None
    source_dataset: Optional[str] = None
    source_record_id: Optional[str] = None
    hazard_type: Optional[str] = None
    source_severity: Optional[str] = None
    source_urgency: Optional[str] = None
    source_certainty: Optional[str] = None
    source_status: Optional[str] = None
    restriction_type: Optional[str] = None
    applicability: Optional[str] = None
    instructions: Optional[str] = None
    source_references: Optional[str] = None
    data_timestamp: Optional[datetime] = None
    effective_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    last_synced_at: Optional[datetime] = None
    is_derived: bool = False
    is_historical: bool = False
    contains_point: Optional[bool] = None
    distance_m: Optional[float] = None
    relevance: Optional[Literal["contains", "nearby", "viewport"]] = None
    created_by: Optional[int] = None
    created_at: datetime
    updated_at: datetime


class GeofenceListResponse(BaseModel):
    items: List[GeofencePublic]
    total: int


class GeofenceEventPublic(BaseModel):
    event_id: int
    geofence_id: int
    geofence_name: str
    zone_category: str
    severity: str
    is_demo: bool
    event_type: str
    mode: str
    accuracy_m: Optional[float] = None
    created_at: datetime


class GeofenceEventListResponse(BaseModel):
    items: List[GeofenceEventPublic]
    total: int
    page: int
    page_size: int
