import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_active_user, require_csrf
from app.db.session import get_db
from app.models.incident import Incident
from app.models.user import User
from app.schemas.incident import (
    IncidentCategory,
    IncidentHistoryPublic,
    IncidentListResponse,
    IncidentPublic,
    IncidentStatus,
    SOSReportRequest,
    StandardIncidentCreateRequest,
)
from app.services.incident_service import (
    create_incident_idempotent,
    serialize_history_entries,
    serialize_incident,
)
from app.services.notification_service import notify_admins_new_incident


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/incidents", tags=["SOS & Incidents"])


@router.post(
    "/sos",
    response_model=IncidentPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Submit an explicitly confirmed internal SOS incident",
)
def submit_sos_incident(
    payload: SOSReportRequest,
    response: Response,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> IncidentPublic:
    """Create an idempotent internal SOS incident without calling external dispatch services."""
    effective_title = payload.title if payload.title and len(payload.title) >= 3 else f"SOS: {payload.category}"
    try:
        incident, replayed = create_incident_idempotent(
            db,
            user=current_user,
            report_mode="sos",
            category=payload.category,
            title=effective_title,
            description=payload.description or "Urgent tourist SOS demonstration trigger.",
            latitude=payload.latitude,
            longitude=payload.longitude,
            accuracy_m=payload.accuracy_m,
            location_label=payload.location_label,
            location_source=payload.location_source,
            is_demo=payload.is_demo,
            idempotency_key=payload.idempotency_key,
        )
    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("SOS creation DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to persist SOS incident.",
        )

    if replayed:
        response.status_code = status.HTTP_200_OK
    else:
        notify_admins_new_incident(db, incident=incident)
    return serialize_incident(db, incident, include_history=True, idempotent_replay=replayed)


@router.post(
    "",
    response_model=IncidentPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a detailed non-SOS tourist incident report",
)
def submit_standard_incident(
    payload: StandardIncidentCreateRequest,
    response: Response,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> IncidentPublic:
    """Create an idempotent standard tourist incident with optional consented location snapshot."""
    try:
        incident, replayed = create_incident_idempotent(
            db,
            user=current_user,
            report_mode="standard",
            category=payload.category,
            title=payload.title,
            description=payload.description,
            latitude=payload.latitude,
            longitude=payload.longitude,
            accuracy_m=payload.accuracy_m,
            location_label=payload.location_label,
            location_source=payload.location_source,
            is_demo=payload.is_demo,
            idempotency_key=payload.idempotency_key,
        )
    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Incident creation DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to submit incident report.",
        )

    if replayed:
        response.status_code = status.HTTP_200_OK
    else:
        notify_admins_new_incident(db, incident=incident)
    return serialize_incident(db, incident, include_history=True, idempotent_replay=replayed)


@router.get(
    "",
    response_model=IncidentListResponse,
    summary="List authenticated tourist's own incident reports",
)
def list_own_incidents(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    status_filter: Optional[IncidentStatus] = Query(default=None, alias="status"),
    category: Optional[IncidentCategory] = Query(default=None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> IncidentListResponse:
    query = db.query(Incident).filter(Incident.user_id == current_user.id)
    if status_filter is not None:
        query = query.filter(Incident.status == status_filter)
    if category is not None:
        query = query.filter(Incident.category == category)

    total = query.count()
    offset = (page - 1) * page_size
    rows = (
        query.order_by(Incident.created_at.desc(), Incident.id.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )
    items = [serialize_incident(db, row) for row in rows]
    return IncidentListResponse(items=items, total=total, page=page, page_size=page_size)


def _get_owned_incident_or_403_404(db: Session, incident_id: int, user_id: int) -> Incident:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )
    if incident.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this incident.",
        )
    return incident


@router.get(
    "/{incident_id}",
    response_model=IncidentPublic,
    summary="Get details and status timeline of own incident",
)
def get_own_incident_detail(
    incident_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> IncidentPublic:
    incident = _get_owned_incident_or_403_404(db, incident_id, current_user.id)
    return serialize_incident(db, incident, include_history=True)


@router.get(
    "/{incident_id}/history",
    response_model=list[IncidentHistoryPublic],
    summary="Get chronological status history for own incident",
)
def get_own_incident_history(
    incident_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> list[IncidentHistoryPublic]:
    incident = _get_owned_incident_or_403_404(db, incident_id, current_user.id)
    return serialize_history_entries(db, incident.id)
