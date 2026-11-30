from datetime import datetime
import math
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


RiskLevel = Literal["Low", "Moderate", "High", "Unknown"]
RiskLocationSource = Literal["live_gps", "simulation", "manual_coordinates", "none"]

RISK_DISCLAIMER = (
    "This assessment is generated using illustrative academic rules and available data. "
    "It is not an official safety advisory or a guarantee of safety."
)


class RiskAssessRequest(BaseModel):
    """Explicit tourist trigger to evaluate and store a rule-based safety snapshot."""

    model_config = ConfigDict(extra="forbid")

    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    location_source: RiskLocationSource = "none"
    location_consent_given: bool = False
    location_session_id: Optional[str] = Field(default=None, max_length=36)
    destination_label: Optional[str] = Field(default=None, max_length=150)
    bypass_weather_cache: bool = False

    @field_validator("latitude", "longitude")
    @classmethod
    def check_finite(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and not math.isfinite(value):
            raise ValueError("Coordinates must be finite numbers.")
        return value

    @model_validator(mode="after")
    def validate_location_fields(self) -> "RiskAssessRequest":
        has_lat = self.latitude is not None
        has_lon = self.longitude is not None
        if has_lat != has_lon:
            raise ValueError("Latitude and longitude must be provided together.")
        if self.location_source in ("live_gps", "simulation", "manual_coordinates"):
            if not (has_lat and has_lon):
                raise ValueError(
                    f"location_source='{self.location_source}' requires both latitude and longitude."
                )
            if self.location_source == "live_gps" and not self.location_consent_given:
                raise ValueError(
                    "Explicit user consent is required to assess live GPS coordinates externally."
                )
        elif self.location_source == "none" and (has_lat or has_lon):
            raise ValueError("location_source='none' must not include coordinates.")
        return self


class TriggeredRuleItem(BaseModel):
    code: str
    source: Literal["weather", "geofence", "data_availability"]
    severity: RiskLevel
    is_demo: bool = False
    summary: str


class RiskAssessmentPublic(BaseModel):
    id: int
    user_id: int
    location_session_id: Optional[str] = None
    location_source: str
    destination_label: Optional[str] = None
    overall_risk_level: RiskLevel
    weather_risk_level: RiskLevel
    geofence_risk_level: RiskLevel
    triggered_rules: List[TriggeredRuleItem]
    explanation: str
    missing_information: List[str]
    data_availability: Dict[str, Any]
    data_freshness: str
    weather_observed_at: Optional[datetime] = None
    is_demo: bool
    rule_set_version: str
    assessed_at: datetime
    general_precautions: List[str]
    disclaimer: str = RISK_DISCLAIMER
    user_name: Optional[str] = None


class RiskAssessmentListResponse(BaseModel):
    items: List[RiskAssessmentPublic]
    total: int
    page: int
    page_size: int


class ExternalServicesStatus(BaseModel):
    openweather_configured: bool
    overpass_configured: bool
    nominatim_enabled: bool


class AdminRiskSummaryResponse(BaseModel):
    total: int
    low: int
    moderate: int
    high: int
    unknown: int
    demo_assessments: int
    live_gps_assessments: int
    recent_assessments: List[RiskAssessmentPublic]
    external_services: ExternalServicesStatus
