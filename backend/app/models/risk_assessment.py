from datetime import datetime
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class RiskAssessment(Base):
    """
    Explicitly triggered rule-based safety assessment snapshots.

    Stores only summarized location provenance (no continuous coordinate trails).
    """

    __tablename__ = "risk_assessments"
    __table_args__ = (
        CheckConstraint(
            "overall_risk_level IN ('Low', 'Moderate', 'High', 'Unknown')",
            name="valid_overall_risk_level",
        ),
        CheckConstraint(
            "weather_risk_level IN ('Low', 'Moderate', 'High', 'Unknown')",
            name="valid_weather_risk_level",
        ),
        CheckConstraint(
            "geofence_risk_level IN ('Low', 'Moderate', 'High', 'Unknown')",
            name="valid_geofence_risk_level",
        ),
        CheckConstraint(
            "location_source IN ('live_gps', 'simulation', 'manual_coordinates', 'none')",
            name="valid_risk_location_source",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    location_session_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("location_sessions.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    location_source: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        server_default=text("'none'"),
    )
    destination_label: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    overall_risk_level: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    weather_risk_level: Mapped[str] = mapped_column(String(20), nullable=False)
    geofence_risk_level: Mapped[str] = mapped_column(String(20), nullable=False)
    triggered_rules_json: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        server_default=text("'[]'"),
    )
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    data_availability_json: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        server_default=text("'{}'"),
    )
    weather_observed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        server_default=text("true"),
    )
    rule_set_version: Mapped[str] = mapped_column(String(20), nullable=False)
    assessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        index=True,
    )

    user = relationship("User", foreign_keys=[user_id])
