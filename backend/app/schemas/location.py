from datetime import datetime
import math
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.geofence import GeofenceEventPublic


class LocationSessionStartRequest(BaseModel):
    """Start or reset a consented live GPS or simulation session."""

    model_config = ConfigDict(extra="forbid")

    mode: Literal["live", "simulation"]
    consent_granted: bool = False

    @model_validator(mode="after")
    def validate_consent(self) -> "LocationSessionStartRequest":
        if self.mode == "live" and not self.consent_granted:
            raise ValueError("Explicit location consent is required to start live GPS monitoring.")
        return self


class LocationSessionPublic(BaseModel):
    id: str
    mode: str
    consent_granted: bool
    is_active: bool
    latest_latitude: Optional[float] = None
    latest_longitude: Optional[float] = None
    latest_accuracy_m: Optional[float] = None
    latest_position_at: Optional[datetime] = None
    started_at: datetime
    last_updated_at: datetime
    ended_at: Optional[datetime] = None


class PositionUpdateRequest(BaseModel):
    """Submitted GPS or simulated coordinate point for geofence evaluation."""

    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    accuracy_m: Optional[float] = Field(default=None, ge=0.0, le=100000.0)
    client_timestamp: Optional[datetime] = None

    @field_validator("latitude", "longitude")
    @classmethod
    def check_coord_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Coordinates must be finite numbers.")
        return float(value)

    @field_validator("accuracy_m")
    @classmethod
    def check_accuracy_finite(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and not math.isfinite(value):
            raise ValueError("Accuracy must be a finite number.")
        return value


class ActiveGeofenceMatch(BaseModel):
    id: int
    name: str
    zone_category: str
    severity: str
    geofence_type: str
    is_demo: bool
    destination_label: Optional[str] = None
    distance_m: float


class PositionUpdateResponse(BaseModel):
    session: LocationSessionPublic
    active_geofences: List[ActiveGeofenceMatch]
    events_created: List[GeofenceEventPublic]
    uncertain_boundary: bool
    ignored_stale: bool
    status_note: str


class ReverseGeocodeRequest(BaseModel):
    """Consented coordinate lookup via external Nominatim API."""

    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    consent_granted: bool = False

    @model_validator(mode="after")
    def validate_consent(self) -> "ReverseGeocodeRequest":
        if not self.consent_granted:
            raise ValueError(
                "User consent is required before sending coordinates to the external Nominatim service."
            )
        return self


class ReverseGeocodeResponse(BaseModel):
    available: bool
    label: str
    locality: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    attribution: str
    cached: bool = False
    detail: Optional[str] = None


class DestinationSearchResult(BaseModel):
    display_name: str
    short_name: str
    city: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    place_type: Optional[str] = None
    latitude: float
    longitude: float
    osm_type: Optional[str] = None
    osm_id: Optional[int] = None


class DestinationSearchResponse(BaseModel):
    available: bool
    query: str
    results: List[DestinationSearchResult] = Field(default_factory=list)
    attribution: str
    cached: bool = False
    detail: Optional[str] = None
