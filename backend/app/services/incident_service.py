from datetime import datetime, timezone
import hashlib
import json
import secrets
from typing import Dict, List, Optional, Set, Tuple

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.incident import Incident, IncidentHistory
from app.models.user import User
from app.schemas.incident import (
    AdminIncidentSummaryResponse,
    IncidentHistoryPublic,
    IncidentPublic,
    IncidentReporterSummary,
)
from app.services.geofence_service import to_postgis_point_wkt


CATEGORY_DEFAULT_PRIORITY: Dict[str, str] = {
    "Medical Emergency": "High",
    "Natural Disaster": "High",
    "Accident or Injury": "High",
    "Personal Safety Concern": "High",
    "Lost or Stranded Tourist": "Moderate",
    "Other Emergency": "Moderate",
    "Theft or Lost Property": "Low",
}

ALLOWED_STATUS_TRANSITIONS: Dict[str, Set[str]] = {
    "Reported": {"Acknowledged"},
    "Acknowledged": {"In Progress"},
    "In Progress": {"Resolved"},
    "Resolved": set(),
}


def determine_default_priority(report_mode: str, category: str) -> str:
    """Deterministic priority rule without AI/LLM inference."""
    if report_mode == "sos":
        return "Critical"
    return CATEGORY_DEFAULT_PRIORITY.get(category, "Moderate")


def generate_incident_ref() -> str:
    """Generate a public incident reference such as STS-20261130-A7F3C2D1."""
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    random_suffix = secrets.token_hex(4).upper()
    return f"STS-{date_part}-{random_suffix}"


def compute_request_fingerprint(
    *,
    report_mode: str,
    category: str,
    title: str,
    description: str,
    latitude: Optional[float],
    longitude: Optional[float],
    accuracy_m: Optional[float],
    location_label: Optional[str],
    location_source: str,
) -> str:
    payload = {
        "report_mode": report_mode,
        "category": category,
        "title": title,
        "description": description,
        "latitude": round(latitude, 7) if latitude is not None else None,
        "longitude": round(longitude, 7) if longitude is not None else None,
        "accuracy_m": round(accuracy_m, 2) if accuracy_m is not None else None,
        "location_label": location_label,
        "location_source": location_source,
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def serialize_history_entries(db: Session, incident_id: int) -> List[IncidentHistoryPublic]:
    rows = (
        db.query(IncidentHistory, User)
        .outerjoin(User, IncidentHistory.actor_user_id == User.id)
        .filter(IncidentHistory.incident_id == incident_id)
        .order_by(IncidentHistory.created_at.asc(), IncidentHistory.id.asc())
        .all()
    )
    return [
        IncidentHistoryPublic(
            id=hist.id,
            incident_id=hist.incident_id,
            previous_status=hist.previous_status,
            new_status=hist.new_status,
            actor_user_id=hist.actor_user_id,
            actor_name=actor.full_name if actor else None,
            actor_role=actor.role if actor else None,
            note=hist.note,
            created_at=hist.created_at,
        )
        for hist, actor in rows
    ]


def serialize_incident(
    db: Session,
    incident: Incident,
    *,
    include_reporter: bool = False,
    include_history: bool = False,
    idempotent_replay: bool = False,
) -> IncidentPublic:
    reporter_summary = None
    if include_reporter and incident.reporter is not None:
        reporter_summary = IncidentReporterSummary.model_validate(incident.reporter)

    history_items = serialize_history_entries(db, incident.id) if include_history else None

    return IncidentPublic(
        id=incident.id,
        incident_ref=incident.incident_ref,
        user_id=incident.user_id,
        report_mode=incident.report_mode,
        category=incident.category,
        title=incident.title,
        description=incident.description,
        priority=incident.priority,
        status=incident.status,
        latitude=incident.latitude,
        longitude=incident.longitude,
        accuracy_m=incident.accuracy_m,
        location_label=incident.location_label,
        location_source=incident.location_source,
        is_demo=incident.is_demo,
        idempotency_key=incident.idempotency_key,
        latest_admin_note=incident.latest_admin_note,
        created_at=incident.created_at,
        updated_at=incident.updated_at,
        resolved_at=incident.resolved_at,
        idempotent_replay=idempotent_replay,
        reporter=reporter_summary,
        history=history_items,
    )


def create_incident_idempotent(
    db: Session,
    *,
    user: User,
    report_mode: str,
    category: str,
    title: str,
    description: str,
    latitude: Optional[float],
    longitude: Optional[float],
    accuracy_m: Optional[float],
    location_label: Optional[str],
    location_source: str,
    is_demo: bool,
    idempotency_key: str,
) -> Tuple[Incident, bool]:
    """
    Create an incident and its initial 'Reported' history row inside one transaction.

    If (user_id, idempotency_key) already exists:
    - Matching fingerprint -> returns (existing_incident, True)
    - Different fingerprint -> raises HTTP 409 Conflict
    """
    fingerprint = compute_request_fingerprint(
        report_mode=report_mode,
        category=category,
        title=title,
        description=description,
        latitude=latitude,
        longitude=longitude,
        accuracy_m=accuracy_m,
        location_label=location_label,
        location_source=location_source,
    )

    def _lookup_existing() -> Optional[Incident]:
        return (
            db.query(Incident)
            .filter(
                Incident.user_id == user.id,
                Incident.idempotency_key == idempotency_key,
            )
            .first()
        )

    existing = _lookup_existing()
    if existing is not None:
        if existing.request_fingerprint != fingerprint:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Idempotency key already used for a different incident payload.",
            )
        return existing, True

    location_geom = (
        to_postgis_point_wkt(latitude, longitude)
        if latitude is not None and longitude is not None
        else None
    )
    default_priority = determine_default_priority(report_mode, category)
    effective_is_demo = True if location_source == "simulation" else bool(is_demo)
    effective_label = (
        location_label
        if location_label is not None
        else ("Location Not Provided" if location_source == "none" else None)
    )

    incident = Incident(
        incident_ref=generate_incident_ref(),
        user_id=user.id,
        report_mode=report_mode,
        category=category,
        title=title,
        description=description,
        priority=default_priority,
        status="Reported",
        latitude=latitude,
        longitude=longitude,
        location_geom=location_geom,
        accuracy_m=accuracy_m,
        location_label=effective_label,
        location_source=location_source,
        is_demo=effective_is_demo,
        idempotency_key=idempotency_key,
        request_fingerprint=fingerprint,
    )

    try:
        db.add(incident)
        db.flush()
        initial_note = (
            "SOS academic demonstration report submitted."
            if report_mode == "sos"
            else "Standard incident report submitted."
        )
        db.add(
            IncidentHistory(
                incident_id=incident.id,
                previous_status=None,
                new_status="Reported",
                actor_user_id=user.id,
                note=initial_note,
            )
        )
        db.commit()
        db.refresh(incident)
        return incident, False
    except IntegrityError:
        db.rollback()
        existing_after_race = _lookup_existing()
        if existing_after_race is not None:
            if existing_after_race.request_fingerprint != fingerprint:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency key already used for a different incident payload.",
                )
            return existing_after_race, True
        raise


def transition_incident_status(
    db: Session,
    *,
    incident_id: int,
    new_status: str,
    admin_user: User,
    note: Optional[str],
) -> Incident:
    """Lock incident row, validate normal progression, update status & append history."""
    incident = (
        db.query(Incident)
        .filter(Incident.id == incident_id)
        .with_for_update()
        .first()
    )
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )

    current_status = incident.status
    if new_status == current_status:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Incident is already in status '{current_status}'.",
        )

    allowed_next = ALLOWED_STATUS_TRANSITIONS.get(current_status, set())
    if new_status not in allowed_next:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Invalid status transition from '{current_status}' to '{new_status}'. "
                "Follow progression: Reported -> Acknowledged -> In Progress -> Resolved."
            ),
        )

    now = datetime.now(timezone.utc)
    incident.status = new_status
    incident.updated_at = now
    if new_status == "Resolved":
        incident.resolved_at = now
    if note:
        incident.latest_admin_note = note

    db.add(incident)
    db.add(
        IncidentHistory(
            incident_id=incident.id,
            previous_status=current_status,
            new_status=new_status,
            actor_user_id=admin_user.id,
            note=note,
        )
    )
    db.commit()
    db.refresh(incident)
    return incident


def update_incident_priority(
    db: Session,
    *,
    incident_id: int,
    priority: str,
    note: Optional[str],
) -> Incident:
    """Lock incident row and update administrator-assigned priority without duplicate status entries."""
    incident = (
        db.query(Incident)
        .filter(Incident.id == incident_id)
        .with_for_update()
        .first()
    )
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )

    incident.priority = priority
    incident.updated_at = datetime.now(timezone.utc)
    if note:
        incident.latest_admin_note = note

    db.add(incident)
    db.commit()
    db.refresh(incident)
    return incident


def compute_admin_incident_summary(db: Session) -> AdminIncidentSummaryResponse:
    """Return actual PostgreSQL counts across statuses and Critical priority."""
    status_counts = dict(
        db.query(Incident.status, func.count(Incident.id)).group_by(Incident.status).all()
    )
    total = sum(status_counts.values())
    critical_priority = (
        db.query(func.count(Incident.id))
        .filter(Incident.priority == "Critical")
        .scalar()
        or 0
    )
    reported = int(status_counts.get("Reported", 0))
    acknowledged = int(status_counts.get("Acknowledged", 0))
    in_progress = int(status_counts.get("In Progress", 0))
    resolved = int(status_counts.get("Resolved", 0))

    return AdminIncidentSummaryResponse(
        total=int(total),
        reported=reported,
        acknowledged=acknowledged,
        in_progress=in_progress,
        resolved=resolved,
        critical_priority=int(critical_priority),
        open_unacknowledged=reported,
    )
