from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class GeofenceEvent(Base):
    """
    Discrete geofence entry/exit events without storing precise event coordinates.
    """

    __tablename__ = "geofence_events"
    __table_args__ = (
        CheckConstraint("event_type IN ('entry', 'exit')", name="valid_event_type"),
        CheckConstraint("mode IN ('live', 'simulation')", name="valid_event_mode"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    location_session_id: Mapped[str] = mapped_column(
        ForeignKey("location_sessions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    geofence_id: Mapped[int] = mapped_column(
        ForeignKey("geofences.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(10), nullable=False)
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    accuracy_m: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        index=True,
    )

    location_session = relationship("LocationSession", back_populates="events")
    geofence = relationship("Geofence", back_populates="events")
