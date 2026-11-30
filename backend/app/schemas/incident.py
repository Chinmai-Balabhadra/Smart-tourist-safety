from datetime import datetime
import math
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


IncidentCategory = Literal[
    "Medical Emergency",
    "Accident or Injury",
    "Lost or Stranded Tourist",
    "Personal Safety Concern",
    "Theft or Lost Property",
    "Natural Disaster",
    "Other Emergency",
]

IncidentPriority = Literal["Low", "Moderate", "High", "Critical"]
IncidentStatus = Literal["Reported", "Acknowledged", "In Progress", "Resolved"]
LocationSource = Literal[
    "live_gps",
    "simulation",
    "manual_coordinates",
    "manual_text",
    "none",
]

OFFICIAL_EMERGENCY_NOTICE = (
    "Academic demonstration record only. Does not dispatch police, ambulance, or real "
    "emergency services. For real emergencies in India, dial 112."
)


class _IncidentLocationFieldsMixin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    accuracy_m: Optional[float] = Field(default=None, ge=0.0, le=100000.0)
    location_label: Optional[str] = Field(default=None, max_length=255)
    location_source: LocationSource = "none"
    location_consent_given: bool = False
    stale_confirmed: bool = False
    is_demo: bool = True
    idempotency_key: str = Field(
        ...,
        min_length=8,
        max_length=128,
        pattern=r"^[A-Za-z0-9._:-]+$",
    )

    @field_validator("latitude", "longitude", "accuracy_m")
    @classmethod
    def check_finite_numbers(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and not math.isfinite(value):
            raise ValueError("Location numeric fields must be finite.")
        return value

    @field_validator("location_label")
    @classmethod
    def clean_location_label(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None

    @model_validator(mode="after")
    def validate_location_provenance(self) -> "_IncidentLocationFieldsMixin":
        has_lat = self.latitude is not None
        has_lon = self.longitude is not None
        if has_lat != has_lon:
            raise ValueError("Latitude and longitude must be provided together as a pair.")

        if self.location_source in ("live_gps", "simulation", "manual_coordinates"):
            if not (has_lat and has_lon):
                raise ValueError(
                    f"location_source='{self.location_source}' requires both latitude and longitude."
                )
            if self.location_source == "live_gps" and not self.location_consent_given:
                raise ValueError(
                    "Explicit user consent is required to attach live GPS coordinates to an incident."
                )
        elif self.location_source == "manual_text":
            if has_lat or has_lon:
                raise ValueError(
                    "location_source='manual_text' must not include numeric coordinates."
                )
            if not self.location_label or len(self.location_label) < 2:
                raise ValueError(
                    "Provide a location description (at least 2 characters) for manual_text location."
                )
        elif self.location_source == "none":
            if has_lat or has_lon:
                raise ValueError("location_source='none' cannot include coordinates.")
        return self


class SOSReportRequest(_IncidentLocationFieldsMixin):
    """Explicitly confirmed quick SOS submission schema."""

    confirmed: bool
    category: IncidentCategory = "Other Emergency"
    title: Optional[str] = Field(default=None, max_length=200)
    description: str = Field(default="", max_length=2000)

    @field_validator("confirmed")
    @classmethod
    def must_be_confirmed(cls, value: bool) -> bool:
        if not value:
            raise ValueError("SOS submission must be explicitly confirmed.")
        return value

    @field_validator("title", "description")
    @classmethod
    def strip_strings(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value is not None else None


class StandardIncidentCreateRequest(_IncidentLocationFieldsMixin):
    """Detailed non-SOS tourist incident submission schema."""

    category: IncidentCategory
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5, max_length=2000)

    @field_validator("title", "description")
    @classmethod
    def clean_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty whitespace.")
        return cleaned


class AdminIncidentStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    new_status: IncidentStatus
    note: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class AdminIncidentPriorityUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    priority: IncidentPriority
    note: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("note")
    @classmethod
    def clean_priority_note(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class IncidentReporterSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: str


class IncidentHistoryPublic(BaseModel):
    id: int
    incident_id: int
    previous_status: Optional[str] = None
    new_status: str
    actor_user_id: Optional[int] = None
    actor_name: Optional[str] = None
    actor_role: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime


class IncidentPublic(BaseModel):
    id: int
    incident_ref: str
    user_id: int
    report_mode: str
    category: str
    title: str
    description: str
    priority: str
    status: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    accuracy_m: Optional[float] = None
    location_label: Optional[str] = None
    location_source: str
    is_demo: bool
    idempotency_key: str
    latest_admin_note: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None
    idempotent_replay: bool = False
    official_emergency_notice: str = OFFICIAL_EMERGENCY_NOTICE
    reporter: Optional[IncidentReporterSummary] = None
    history: Optional[List[IncidentHistoryPublic]] = None


class IncidentListResponse(BaseModel):
    items: List[IncidentPublic]
    total: int
    page: int
    page_size: int


class AdminIncidentSummaryResponse(BaseModel):
    total: int
    reported: int
    acknowledged: int
    in_progress: int
    resolved: int
    critical_priority: int
    open_unacknowledged: int
