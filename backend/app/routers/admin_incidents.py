import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import require_admin, require_csrf
from app.db.session import get_db
from app.models.incident import Incident
from app.models.user import User
from app.schemas.incident import (
    AdminIncidentPriorityUpdateRequest,
    AdminIncidentStatusUpdateRequest,
    AdminIncidentSummaryResponse,
    IncidentCategory,
    IncidentHistoryPublic,
    IncidentListResponse,
    IncidentPriority,
    IncidentPublic,
    IncidentStatus,
)
from app.services.incident_service import (
    compute_admin_incident_summary,
    serialize_history_entries,
    serialize_incident,
    transition_incident_status,
    update_incident_priority,
)
from app.services.notification_service import notify_tourist_incident_update


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin/incidents", tags=["Administration — Incidents"])


@router.get(
    "/summary",
    response_model=AdminIncidentSummaryResponse,
    summary="Get database-backed incident status & priority summary counts (admin only)",
)
def admin_incident_summary(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminIncidentSummaryResponse:
    return compute_admin_incident_summary(db)


@router.get(
    "",
    response_model=IncidentListResponse,
    summary="List, filter, search, and paginate all incidents (admin only)",
)
def admin_list_incidents(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    category: Optional[IncidentCategory] = Query(default=None),
    status_filter: Optional[IncidentStatus] = Query(default=None, alias="status"),
    priority: Optional[IncidentPriority] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=100),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> IncidentListResponse:
    query = db.query(Incident).options(joinedload(Incident.reporter))
    if category is not None:
        query = query.filter(Incident.category == category)
    if status_filter is not None:
        query = query.filter(Incident.status == status_filter)
    if priority is not None:
        query = query.filter(Incident.priority == priority)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Incident.incident_ref.ilike(term),
                Incident.title.ilike(term),
            )
        )

    total = query.count()
    offset = (page - 1) * page_size
    rows = (
        query.order_by(Incident.created_at.desc(), Incident.id.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )
    items = [serialize_incident(db, row, include_reporter=True) for row in rows]
    return IncidentListResponse(items=items, total=total, page=page, page_size=page_size)


@router.get(
    "/{incident_id}",
    response_model=IncidentPublic,
    summary="Retrieve full incident details and audit history (admin only)",
)
def admin_get_incident_detail(
    incident_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> IncidentPublic:
    incident = (
        db.query(Incident)
        .options(joinedload(Incident.reporter))
        .filter(Incident.id == incident_id)
        .first()
    )
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )
    return serialize_incident(db, incident, include_reporter=True, include_history=True)


@router.patch(
    "/{incident_id}/status",
    response_model=IncidentPublic,
    summary="Advance incident status along valid lifecycle progression (admin only)",
)
def admin_update_incident_status(
    incident_id: int,
    payload: AdminIncidentStatusUpdateRequest,
    _csrf: None = Depends(require_csrf),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> IncidentPublic:
    try:
        incident = transition_incident_status(
            db,
            incident_id=incident_id,
            new_status=payload.new_status,
            admin_user=admin_user,
            note=payload.note,
        )
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Admin status update DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update incident status.",
        )

    latest_hist = incident.history[-1] if incident.history else None
    prev_status = latest_hist.previous_status if latest_hist else "Reported"
    notify_tourist_incident_update(
        db,
        incident=incident,
        previous_status=prev_status,
        new_status=incident.status,
        history_id=latest_hist.id if latest_hist else None,
    )
    return serialize_incident(db, incident, include_reporter=True, include_history=True)


@router.patch(
    "/{incident_id}/priority",
    response_model=IncidentPublic,
    summary="Adjust incident priority assessment (admin only)",
)
def admin_update_incident_priority(
    incident_id: int,
    payload: AdminIncidentPriorityUpdateRequest,
    _csrf: None = Depends(require_csrf),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> IncidentPublic:
    try:
        incident = update_incident_priority(
            db,
            incident_id=incident_id,
            priority=payload.priority,
            note=payload.note,
        )
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Admin priority update DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update incident priority.",
        )

    return serialize_incident(db, incident, include_reporter=True, include_history=True)


@router.get(
    "/{incident_id}/history",
    response_model=list[IncidentHistoryPublic],
    summary="Get chronological audit history for any incident (admin only)",
)
def admin_get_incident_history(
    incident_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[IncidentHistoryPublic]:
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )
    return serialize_history_entries(db, incident.id)
