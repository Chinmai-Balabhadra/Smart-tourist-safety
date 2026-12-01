from datetime import datetime, timezone
import logging
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin, require_csrf
from app.db.session import get_db
from app.models.geofence import Geofence
from app.models.hazard_sync_run import HazardSyncRun
from app.models.user import User
from app.routers.geofences import HazardSyncStatusPublic, build_hazard_sync_status
from app.schemas.geofence import (
    GeofenceCreateRequest,
    GeofenceListResponse,
    GeofencePublic,
    GeofenceUpdateRequest,
)
from app.services.geofence_service import (
    get_geofence_public_by_id,
    list_geofences_public,
    to_postgis_point_wkt,
    to_postgis_polygon_wkt,
    validate_polygon_wkt_in_postgis,
)
from app.services.sachet_cap_service import sachet_cap_service


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin/geofences", tags=["Administration — Geofences"])


@router.get(
    "",
    response_model=GeofenceListResponse,
    summary="List all geofences with optional filters (administrator only)",
)
def admin_list_geofences(
    active_only: Optional[bool] = Query(default=None),
    geofence_type: Optional[Literal["circle", "polygon"]] = Query(default=None),
    is_demo: Optional[bool] = Query(default=None),
    include_expired: bool = Query(default=True),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GeofenceListResponse:
    """List circular and polygon geofences for administrator management."""
    items = list_geofences_public(
        db,
        active_only=active_only,
        geofence_type=geofence_type,
        is_demo=is_demo,
        include_expired=include_expired,
    )
    return GeofenceListResponse(items=items, total=len(items))


@router.post(
    "/sync-sachet",
    response_model=HazardSyncStatusPublic,
    summary="Trigger manual NDMA Sachet CAP v1.2 synchronization (administrator only)",
)
def admin_sync_sachet(
    _csrf: None = Depends(require_csrf),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> HazardSyncStatusPublic:
    run = sachet_cap_service.sync_live_alerts(db, force=True)
    return build_hazard_sync_status(db, run=run)


@router.post(
    "",
    response_model=GeofencePublic,
    status_code=status.HTTP_201_CREATED,
    summary="Create a circular or polygon geofence (administrator only)",
)
def admin_create_geofence(
    payload: GeofenceCreateRequest,
    _: None = Depends(require_csrf),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GeofencePublic:
    """Validate and persist a PostGIS circular or polygon geofence."""
    center_wkt = None
    polygon_wkt = None

    if payload.geofence_type == "circle":
        assert payload.center is not None
        center_wkt = to_postgis_point_wkt(payload.center.latitude, payload.center.longitude)
    else:
        assert payload.polygon_vertices is not None
        try:
            polygon_wkt = to_postgis_polygon_wkt(payload.polygon_vertices)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            )
        validate_polygon_wkt_in_postgis(db, polygon_wkt)

    geofence = Geofence(
        name=payload.name,
        description=payload.description,
        zone_category=payload.zone_category,
        severity=payload.severity,
        geofence_type=payload.geofence_type,
        center_geom=center_wkt,
        radius_m=payload.radius_m if payload.geofence_type == "circle" else None,
        polygon_geom=polygon_wkt,
        destination_label=payload.destination_label,
        is_demo=payload.is_demo,
        is_active=payload.is_active,
        source_name=None if payload.is_demo else "Administrator Manual Entry (Unverified)",
        hazard_type=None if payload.is_demo else "manual_admin_zone",
        created_by=admin_user.id,
    )
    try:
        db.add(geofence)
        db.commit()
        db.refresh(geofence)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Geofence create DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create geofence.",
        )

    created = get_geofence_public_by_id(db, geofence.id)
    assert created is not None
    return created


@router.get(
    "/{geofence_id}",
    response_model=GeofencePublic,
    summary="Inspect a specific geofence (administrator only)",
)
def admin_get_geofence(
    geofence_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GeofencePublic:
    item = get_geofence_public_by_id(db, geofence_id)
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Geofence not found.",
        )
    return item


@router.patch(
    "/{geofence_id}",
    response_model=GeofencePublic,
    summary="Update or activate/deactivate a geofence (administrator only)",
)
def admin_update_geofence(
    geofence_id: int,
    payload: GeofenceUpdateRequest,
    _csrf: None = Depends(require_csrf),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> GeofencePublic:
    """
    Update geofence metadata, circular radius, or active status.

    Note: Editing or deactivating a zone never generates artificial physical entry/exit events.
    """
    geofence = db.query(Geofence).filter(Geofence.id == geofence_id).first()
    if geofence is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Geofence not found.",
        )

    if geofence.source_dataset and (
        payload.name is not None
        or payload.description is not None
        or payload.zone_category is not None
        or payload.severity is not None
        or payload.radius_m is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Official source-synchronized safety zones cannot be manually edited; only active status can be toggled.",
        )

    if payload.radius_m is not None and geofence.geofence_type != "circle":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="radius_m can only be updated for circular geofences.",
        )

    if payload.name is not None:
        geofence.name = payload.name
    if payload.description is not None:
        geofence.description = payload.description
    if payload.zone_category is not None:
        geofence.zone_category = payload.zone_category
    if payload.severity is not None:
        geofence.severity = payload.severity
    if payload.radius_m is not None:
        geofence.radius_m = payload.radius_m
    if payload.destination_label is not None:
        geofence.destination_label = payload.destination_label
    if payload.is_active is not None:
        geofence.is_active = payload.is_active
    geofence.updated_at = datetime.now(timezone.utc)

    try:
        db.add(geofence)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Geofence update DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update geofence.",
        )

    updated = get_geofence_public_by_id(db, geofence.id)
    assert updated is not None
    return updated
