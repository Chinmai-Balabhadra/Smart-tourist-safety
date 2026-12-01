from datetime import datetime, timezone
import logging
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_active_user, require_csrf
from app.db.session import get_db
from app.models.geofence import Geofence
from app.models.geofence_event import GeofenceEvent
from app.models.location_session import LocationSession
from app.models.user import User
from app.services.notification_service import notify_geofence_events
from app.schemas.location import (
    ActiveGeofenceMatch,
    DestinationSearchResponse,
    LocationSessionPublic,
    LocationSessionStartRequest,
    PositionUpdateRequest,
    PositionUpdateResponse,
    ReverseGeocodeRequest,
    ReverseGeocodeResponse,
)
from app.services.geofence_service import (
    evaluate_position_against_geofences,
    get_current_active_geofences_for_session,
    session_to_public,
    stop_user_active_sessions,
)
from app.services.nominatim_service import nominatim_service


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/location", tags=["Location & Monitoring"])


class CurrentLocationSessionResponse(BaseModel):
    session: Optional[LocationSessionPublic] = None
    active_geofences: list[ActiveGeofenceMatch] = []


@router.post(
    "/sessions",
    response_model=LocationSessionPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Start a consented live GPS or simulation location session",
)
def start_location_session(
    payload: LocationSessionStartRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> LocationSessionPublic:
    """Start a fresh location session after stopping any prior active session for this user."""
    now = datetime.now(timezone.utc)
    try:
        stop_user_active_sessions(db, current_user.id)
        session_obj = LocationSession(
            id=str(uuid.uuid4()),
            user_id=current_user.id,
            mode=payload.mode,
            consent_granted=payload.consent_granted,
            is_active=True,
            started_at=now,
            last_updated_at=now,
        )
        db.add(session_obj)
        db.commit()
        db.refresh(session_obj)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Failed to start location session (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to start location session.",
        )
    return session_to_public(db, session_obj)


@router.get(
    "/sessions/current",
    response_model=CurrentLocationSessionResponse,
    summary="Get the authenticated user's active location session",
)
def get_current_location_session(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> CurrentLocationSessionResponse:
    """Return the active location session and active geofence memberships for the user."""
    session_obj = (
        db.query(LocationSession)
        .filter(
            LocationSession.user_id == current_user.id,
            LocationSession.is_active.is_(True),
        )
        .order_by(LocationSession.started_at.desc())
        .first()
    )
    if session_obj is None:
        return CurrentLocationSessionResponse(session=None, active_geofences=[])

    return CurrentLocationSessionResponse(
        session=session_to_public(db, session_obj),
        active_geofences=get_current_active_geofences_for_session(db, session_obj.id),
    )


def _load_owned_session(
    db: Session,
    *,
    session_id: str,
    user_id: int,
    for_update: bool = False,
) -> LocationSession:
    query = db.query(LocationSession).filter(LocationSession.id == session_id)
    if for_update:
        query = query.with_for_update()
    session_obj = query.first()
    if session_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Location session not found.",
        )
    if session_obj.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this location session.",
        )
    return session_obj


@router.post(
    "/sessions/{session_id}/position",
    response_model=PositionUpdateResponse,
    summary="Submit a coordinate fix and evaluate PostGIS geofences",
)
def update_session_position(
    session_id: str,
    payload: PositionUpdateRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> PositionUpdateResponse:
    """Evaluate position against active PostGIS geofences and emit discrete transitions."""
    try:
        session_obj = _load_owned_session(
            db,
            session_id=session_id,
            user_id=current_user.id,
            for_update=True,
        )
        if not session_obj.is_active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Location session has already stopped. Start a new session to continue.",
            )

        active_matches, events_created, uncertain_boundary, ignored_stale, status_note = (
            evaluate_position_against_geofences(
                db,
                session_obj=session_obj,
                latitude=payload.latitude,
                longitude=payload.longitude,
                accuracy_m=payload.accuracy_m,
                client_timestamp=payload.client_timestamp,
            )
        )
        db.commit()
        db.refresh(session_obj)
        if events_created:
            ev_ids = [e.event_id for e in events_created]
            ev_rows = db.query(GeofenceEvent).filter(GeofenceEvent.id.in_(ev_ids)).all()
            gf_ids = {e.geofence_id for e in ev_rows}
            gf_rows = db.query(Geofence).filter(Geofence.id.in_(gf_ids)).all() if gf_ids else []
            gf_map = {g.id: (g.name, g.severity, g.is_demo) for g in gf_rows}
            notify_geofence_events(
                db,
                user_id=current_user.id,
                events=ev_rows,
                geofence_names=gf_map,
            )
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Geofence evaluation DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to evaluate location update.",
        )

    return PositionUpdateResponse(
        session=session_to_public(db, session_obj),
        active_geofences=active_matches,
        events_created=events_created,
        uncertain_boundary=uncertain_boundary,
        ignored_stale=ignored_stale,
        status_note=status_note,
    )


@router.post(
    "/sessions/{session_id}/stop",
    response_model=LocationSessionPublic,
    summary="Stop monitoring and clear latest stored coordinates",
)
def stop_location_session(
    session_id: str,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> LocationSessionPublic:
    """Explicitly stop an active location session and clear stored latest coordinates."""
    now = datetime.now(timezone.utc)
    try:
        session_obj = _load_owned_session(
            db,
            session_id=session_id,
            user_id=current_user.id,
            for_update=True,
        )
        session_obj.is_active = False
        session_obj.ended_at = session_obj.ended_at or now
        session_obj.last_updated_at = now
        session_obj.latest_geom = None
        session_obj.latest_accuracy_m = None
        db.commit()
        db.refresh(session_obj)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Failed to stop location session (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to stop location session.",
        )

    return session_to_public(db, session_obj)


@router.get(
    "/search-destinations",
    response_model=DestinationSearchResponse,
    summary="Search real-world destinations across India via Nominatim",
)
def search_destinations(
    q: str = Query(..., min_length=2, max_length=120),
    limit: int = Query(default=6, ge=1, le=10),
    current_user: User = Depends(get_current_active_user),
) -> DestinationSearchResponse:
    """Explicit destination search across India via throttled, cached Nominatim."""
    del current_user  # Authenticated user check enforced; no user identifiers forwarded externally.
    return nominatim_service.search_destinations(query=q, limit=limit, country_codes="in")


@router.post(
    "/reverse-geocode",
    response_model=ReverseGeocodeResponse,
    summary="Resolve consented coordinates into an approximate place label via Nominatim",
)
def reverse_geocode_coordinates(
    payload: ReverseGeocodeRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
) -> ReverseGeocodeResponse:
    """Resolve coordinates via external OpenStreetMap Nominatim with consent, throttling, and caching."""
    del current_user  # Authenticated user check enforced; no user identifiers forwarded externally.
    return nominatim_service.reverse_geocode(payload.latitude, payload.longitude)
