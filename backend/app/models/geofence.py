from datetime import datetime
from typing import Optional

from geoalchemy2 import Geometry
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Geofence(Base):
    """PostGIS-backed circular and polygon demonstration geofences (SRID 4326)."""

    __tablename__ = "geofences"
    __table_args__ = (
        CheckConstraint(
            "geofence_type IN ('circle', 'polygon')",
            name="valid_geofence_type",
        ),
        CheckConstraint(
            "zone_category IN ('demonstration', 'caution', 'restricted', 'advisory', 'permit_required', 'other')",
            name="valid_geofence_category",
        ),
        CheckConstraint(
            "severity IN ('low', 'moderate', 'high')",
            name="valid_geofence_severity",
        ),
        CheckConstraint(
            "("
            "  geofence_type = 'circle' AND center_geom IS NOT NULL "
            "  AND radius_m IS NOT NULL AND radius_m > 0 AND radius_m <= 50000 "
            "  AND polygon_geom IS NULL"
            ") OR ("
            "  geofence_type = 'polygon' AND polygon_geom IS NOT NULL "
            "  AND center_geom IS NULL AND radius_m IS NULL"
            ")",
            name="valid_geofence_geometry_fields",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        server_default=text("''"),
    )
    zone_category: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        server_default=text("'demonstration'"),
    )
    severity: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        server_default=text("'moderate'"),
    )
    geofence_type: Mapped[str] = mapped_column(String(20), nullable=False)
    center_geom: Mapped[Optional[object]] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=True,
    )
    radius_m: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    polygon_geom: Mapped[Optional[object]] = mapped_column(
        Geometry(geometry_type="POLYGON", srid=4326, spatial_index=True),
        nullable=True,
    )
    destination_label: Mapped[Optional[str]] = mapped_column(
        String(120),
        nullable=True,
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("true"),
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("true"),
        index=True,
    )
    source_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    source_url: Mapped[Optional[str]] = mapped_column(String(400), nullable=True)
    source_dataset: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    source_record_id: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    hazard_type: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    source_severity: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    source_urgency: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    source_certainty: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    source_status: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    restriction_type: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    applicability: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_references: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_timestamp: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    effective_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    is_derived: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    is_historical: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    created_by: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    events = relationship("GeofenceEvent", back_populates="geofence")
    memberships = relationship(
        "LocationSessionMembership",
        back_populates="geofence",
        cascade="all, delete-orphan",
    )
