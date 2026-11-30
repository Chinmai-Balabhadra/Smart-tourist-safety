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
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Incident(Base):
    """
    Internal SOS and standard incident reports for the academic prototype.

    Stores optional consented coordinate snapshots independently of Module 4
    location_sessions, enforces user-scoped idempotency, and never triggers
    real-world emergency dispatch.
    """

    __tablename__ = "incidents"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "idempotency_key",
            name="uq_incidents_user_idempotency_key",
        ),
        CheckConstraint(
            "report_mode IN ('sos', 'standard')",
            name="valid_incident_report_mode",
        ),
        CheckConstraint(
            "priority IN ('Low', 'Moderate', 'High', 'Critical')",
            name="valid_incident_priority",
        ),
        CheckConstraint(
            "status IN ('Reported', 'Acknowledged', 'In Progress', 'Resolved')",
            name="valid_incident_status",
        ),
        CheckConstraint(
            "location_source IN ('live_gps', 'simulation', 'manual_coordinates', 'manual_text', 'none')",
            name="valid_incident_location_source",
        ),
        CheckConstraint(
            "("
            "  latitude IS NULL AND longitude IS NULL AND location_geom IS NULL"
            ") OR ("
            "  latitude IS NOT NULL AND longitude IS NOT NULL AND location_geom IS NOT NULL "
            "  AND latitude >= -90 AND latitude <= 90 "
            "  AND longitude >= -180 AND longitude <= 180"
            ")",
            name="valid_incident_coordinates_pair",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    incident_ref: Mapped[str] = mapped_column(
        String(32),
        unique=True,
        index=True,
        nullable=False,
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    report_mode: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        server_default=text("'standard'"),
    )
    category: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        server_default=text("''"),
    )
    priority: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        server_default=text("'Reported'"),
        index=True,
    )
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    location_geom: Mapped[Optional[object]] = mapped_column(
        Geometry(geometry_type="POINT", srid=4326, spatial_index=True),
        nullable=True,
    )
    accuracy_m: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    location_label: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    location_source: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        server_default=text("'none'"),
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("true"),
    )
    idempotency_key: Mapped[str] = mapped_column(String(128), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    latest_admin_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        index=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
    resolved_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    reporter = relationship("User", foreign_keys=[user_id])
    history = relationship(
        "IncidentHistory",
        back_populates="incident",
        cascade="all, delete-orphan",
        order_by="IncidentHistory.created_at.asc(), IncidentHistory.id.asc()",
    )


class IncidentHistory(Base):
    """Append-only audit trail for incident creation and manual administrator updates."""

    __tablename__ = "incident_history"
    __table_args__ = (
        CheckConstraint(
            "new_status IN ('Reported', 'Acknowledged', 'In Progress', 'Resolved')",
            name="valid_history_new_status",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    incident_id: Mapped[int] = mapped_column(
        ForeignKey("incidents.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    previous_status: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    new_status: Mapped[str] = mapped_column(String(20), nullable=False)
    actor_user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        index=True,
    )

    incident = relationship("Incident", back_populates="history")
    actor = relationship("User", foreign_keys=[actor_user_id])
