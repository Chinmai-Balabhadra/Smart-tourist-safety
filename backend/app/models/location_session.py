from datetime import datetime
from typing import Optional

from geoalchemy2 import Geometry
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class LocationSession(Base):
    """
    Active or stopped tourist location session (live GPS or simulation mode).

    Privacy minimization: stores only the latest coordinates while active (never raw
    coordinate trails) and clears latest geometry when stopped.
    """

    __tablename__ = "location_sessions"
    __table_args__ = (
        CheckConstraint("mode IN ('live', 'simulation')", name="valid_location_mode"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    consent_granted: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("false"),
    )
    latest_geom: Mapped[Optional[object]] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=True,
    )
    latest_accuracy_m: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    latest_position_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    last_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    ended_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("true"),
        index=True,
    )

    memberships = relationship(
        "LocationSessionMembership",
        back_populates="location_session",
        cascade="all, delete-orphan",
    )
    events = relationship(
        "GeofenceEvent",
        back_populates="location_session",
        cascade="all, delete-orphan",
    )


class LocationSessionMembership(Base):
    """Per-session, per-geofence membership and boundary hysteresis state."""

    __tablename__ = "location_session_memberships"
    __table_args__ = (
        UniqueConstraint(
            "location_session_id",
            "geofence_id",
            name="uq_session_geofence_membership",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    location_session_id: Mapped[str] = mapped_column(
        ForeignKey("location_sessions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    geofence_id: Mapped[int] = mapped_column(
        ForeignKey("geofences.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    is_inside: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("false"),
    )
    consecutive_outside_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("0"),
    )
    entered_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    location_session = relationship("LocationSession", back_populates="memberships")
    geofence = relationship("Geofence", back_populates="memberships")
