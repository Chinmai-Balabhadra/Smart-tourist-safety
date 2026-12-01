from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import get_current_active_user
from app.db.session import get_db
from app.models.geofence import Geofence
from app.models.geofence_event import GeofenceEvent
from app.models.hazard_sync_run import HazardSyncRun
from app.models.user import User
from app.schemas.geofence import (
    GeofenceEventListResponse,
    GeofenceEventPublic,
    GeofenceListResponse,
)
from app.services.geofence_service import list_geofences_public
from app.services.sachet_cap_service import sachet_cap_service


router = APIRouter(prefix="/geofences", tags=["Geofences & Events"])


class HazardSyncStatusPublic(BaseModel):
    source_dataset: str
    status: str
    fetched_count: int = 0
    inserted_count: int = 0
    updated_count: int = 0
    expired_count: int = 0
    rejected_count: int = 0
    detail: Optional[str] = None
    synced_at: Optional[datetime] = None
    auto_sync_enabled: bool = False
    auto_sync_active: bool = False
    sync_interval_seconds: int = 900
    last_successful_synced_at: Optional[datetime] = None
    next_scheduled_sync_at: Optional[datetime] = None
    source_available: Optional[bool] = None


def build_hazard_sync_status(
    db: Session,
    run: Optional[HazardSyncRun] = None,
) -> HazardSyncStatusPublic:
    """Assemble sync status with automatic scheduler metadata and last successful sync time."""
    settings = get_settings()
    scheduler = sachet_cap_service.get_scheduler_state()
    latest = run or (
        db.query(HazardSyncRun)
        .order_by(HazardSyncRun.synced_at.desc(), HazardSyncRun.id.desc())
        .first()
    )
    last_ok = (
        db.query(HazardSyncRun)
        .filter(HazardSyncRun.status == "ok")
        .order_by(HazardSyncRun.synced_at.desc(), HazardSyncRun.id.desc())
        .first()
    )
    last_ok_at = last_ok.synced_at if last_ok is not None else None
    auto_enabled = bool(settings.sachet_sync_enabled and settings.sachet_auto_sync_enabled)

    if latest is None:
        return HazardSyncStatusPublic(
            source_dataset="ndma_sachet_cap",
            status="never_synced",
            detail="No real-world hazard synchronization has been recorded yet.",
            auto_sync_enabled=auto_enabled,
            auto_sync_active=bool(scheduler.get("auto_sync_active")),
            sync_interval_seconds=settings.sachet_sync_interval_seconds,
            last_successful_synced_at=last_ok_at,
            next_scheduled_sync_at=scheduler.get("next_scheduled_sync_at"),
            source_available=None,
        )

    source_available: Optional[bool] = None
    if latest.status == "ok":
        source_available = True
    elif latest.status == "unavailable":
        source_available = False

    return HazardSyncStatusPublic(
        source_dataset=latest.source_dataset,
        status=latest.status,
        fetched_count=latest.fetched_count or 0,
        inserted_count=latest.inserted_count or 0,
        updated_count=latest.updated_count or 0,
        expired_count=latest.expired_count or 0,
        rejected_count=latest.rejected_count or 0,
        detail=latest.detail,
        synced_at=latest.synced_at,
        auto_sync_enabled=auto_enabled,
        auto_sync_active=bool(scheduler.get("auto_sync_active")),
        sync_interval_seconds=settings.sachet_sync_interval_seconds,
        last_successful_synced_at=last_ok_at,
        next_scheduled_sync_at=scheduler.get("next_scheduled_sync_at"),
        source_available=source_available,
    )


@router.get(
    "",
    response_model=GeofenceListResponse,
    summary="List active safety zones with optional spatial and category filters",
)
def list_active_geofences(
    lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    radius_m: float = Query(default=50000.0, ge=1000.0, le=500000.0),
    min_lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    min_lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    max_lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    max_lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    is_demo: Optional[bool] = Query(default=None),
    zone_category: Optional[str] = Query(default=None),
    include_expired: bool = Query(default=False),
    limit: int = Query(default=80, ge=1, le=200),
    _: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> GeofenceListResponse:
    """Return active safety zones filtered by destination spatial relevance and/or viewport."""
    has_point = lat is not None and lon is not None
    has_viewport = (
        min_lat is not None
        and min_lon is not None
        and max_lat is not None
        and max_lon is not None
        and min_lat < max_lat
        and min_lon < max_lon
    )
    # Never dump nationwide real-world zones on tourist queries without spatial coordinates or viewport
    if is_demo is not True and not has_point and not has_viewport:
        return GeofenceListResponse(items=[], total=0)

    items = list_geofences_public(
        db,
        active_only=True,
        is_demo=is_demo,
        zone_category=zone_category,
        lat=lat,
        lon=lon,
        radius_m=radius_m,
        min_lat=min_lat,
        min_lon=min_lon,
        max_lat=max_lat,
        max_lon=max_lon,
        include_expired=include_expired,
        limit=limit,
    )
    return GeofenceListResponse(items=items, total=len(items))


@router.get(
    "/sync-status",
    response_model=HazardSyncStatusPublic,
    summary="Get latest real-world hazard synchronization status",
)
def get_latest_sync_status(
    _: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> HazardSyncStatusPublic:
    return build_hazard_sync_status(db)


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
