from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_active_user
from app.db.session import get_db
from app.models.geofence import Geofence
from app.models.geofence_event import GeofenceEvent
from app.models.user import User
from app.schemas.geofence import (
    GeofenceEventListResponse,
    GeofenceEventPublic,
    GeofenceListResponse,
)
from app.services.geofence_service import list_geofences_public


router = APIRouter(prefix="/geofences", tags=["Geofences & Events"])


@router.get(
    "",
    response_model=GeofenceListResponse,
    summary="List active demonstration geofences",
)
def list_active_geofences(
    _: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> GeofenceListResponse:
    """Return all currently active geofences for map visualization."""
    items = list_geofences_public(db, active_only=True)
    return GeofenceListResponse(items=items, total=len(items))


@router.get(
    "/events",
    response_model=GeofenceEventListResponse,
    summary="List personal geofence entry/exit events",
)
def list_own_geofence_events(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=50),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> GeofenceEventListResponse:
    """Return bounded, paginated geofence transition history for the authenticated tourist."""
    base_query = (
        db.query(GeofenceEvent, Geofence)
        .join(Geofence, GeofenceEvent.geofence_id == Geofence.id)
        .filter(GeofenceEvent.user_id == current_user.id)
    )
    total = base_query.count()
    offset = (page - 1) * page_size
    rows = (
        base_query.order_by(GeofenceEvent.created_at.desc(), GeofenceEvent.id.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    items = [
        GeofenceEventPublic(
            event_id=evt.id,
            geofence_id=gf.id,
            geofence_name=gf.name,
            zone_category=gf.zone_category,
            severity=gf.severity,
            is_demo=gf.is_demo,
            event_type=evt.event_type,
            mode=evt.mode,
            accuracy_m=evt.accuracy_m,
            created_at=evt.created_at,
        )
        for evt, gf in rows
    ]
    return GeofenceEventListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )
