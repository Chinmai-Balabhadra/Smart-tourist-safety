from datetime import datetime, timezone
import json
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import Boolean, Float, and_, case, cast, func, or_, select, text
from sqlalchemy.orm import Session

from app.models.geofence import Geofence
from app.models.geofence_event import GeofenceEvent
from app.models.location_session import LocationSession, LocationSessionMembership
from app.schemas.geofence import (
    GeofenceEventPublic,
    GeofencePublic,
    LatLonPoint,
)
from app.schemas.location import ActiveGeofenceMatch, LocationSessionPublic


# Documented geofence evaluation thresholds (Module 4)
CIRCULAR_BOUNDARY_TOLERANCE_M = 0.01
POOR_GPS_ACCURACY_THRESHOLD_M = 150.0
LIVE_EXIT_CONFIRMATION_COUNT = 2
MIN_POLYGON_AREA_SQ_M = 10.0


def to_postgis_point_wkt(latitude: float, longitude: float) -> str:
    """Convert WGS84 (lat, lon) to PostGIS EWKT POINT(lon lat) with SRID 4326."""
    return f"SRID=4326;POINT({longitude:.8f} {latitude:.8f})"


def to_postgis_polygon_wkt(vertices: List[LatLonPoint]) -> str:
    """Convert ordered (lat, lon) vertices into a closed PostGIS EWKT POLYGON."""
    if len(vertices) < 3:
        raise ValueError("Polygon geofences require at least 3 vertices.")

    coords = [(v.longitude, v.latitude) for v in vertices]
    distinct = {(round(lon, 7), round(lat, 7)) for lon, lat in coords}
    if len(distinct) < 3:
        raise ValueError("Polygon must contain at least 3 distinct vertices.")

    if coords[0] != coords[-1]:
        coords.append(coords[0])

    ring_text = ", ".join(f"{lon:.8f} {lat:.8f}" for lon, lat in coords)
    return f"SRID=4326;POLYGON(({ring_text}))"


def validate_polygon_wkt_in_postgis(db: Session, polygon_wkt: str) -> None:
    """Verify via PostGIS ST_IsValid and ST_Area that polygon geometry is valid and non-degenerate."""
    row = db.execute(
        text(
            "SELECT ST_IsValid(g), ST_IsValidReason(g), ST_Area(g::geography) "
            "FROM (SELECT ST_GeomFromEWKT(:wkt) AS g) q"
        ),
        {"wkt": polygon_wkt},
    ).first()

    if row is None or not bool(row[0]):
        reason = row[1] if row is not None and row[1] else "Invalid polygon geometry."
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid polygon geometry: {reason}",
        )

    area_m2 = float(row[2] or 0.0)
    if area_m2 < MIN_POLYGON_AREA_SQ_M:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Polygon area is too small or degenerate (minimum 10 sq metres required).",
        )


def serialize_geofence_row(
    geofence: Geofence,
    center_geojson: Optional[str],
    polygon_geojson: Optional[str],
    *,
    contains_point: Optional[bool] = None,
    distance_m: Optional[float] = None,
    relevance: Optional[str] = None,
) -> GeofencePublic:
    """Serialize a Geofence ORM row + PostGIS GeoJSON string into Leaflet + GeoJSON schema."""
    if geofence.geofence_type == "circle" and center_geojson:
        geom_obj = json.loads(center_geojson)
        lon, lat = geom_obj["coordinates"]
        center = LatLonPoint(latitude=float(lat), longitude=float(lon))
        polygon_vertices = None
    elif geofence.geofence_type == "polygon" and polygon_geojson:
        geom_obj = json.loads(polygon_geojson)
        ring = geom_obj["coordinates"][0]
        raw_vertices = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
        polygon_vertices = [
            LatLonPoint(latitude=float(pt[1]), longitude=float(pt[0])) for pt in raw_vertices
        ]
        center = None
    else:
        geom_obj = {"type": "Point", "coordinates": [0.0, 0.0]}
        center = None
        polygon_vertices = None

    return GeofencePublic(
        id=geofence.id,
        name=geofence.name,
        description=geofence.description,
        zone_category=geofence.zone_category,
        severity=geofence.severity,
        geofence_type=geofence.geofence_type,
        center=center,
        radius_m=geofence.radius_m,
        polygon_vertices=polygon_vertices,
        geojson_geometry=geom_obj,
        destination_label=geofence.destination_label,
        is_demo=geofence.is_demo,
        is_active=geofence.is_active,
        source_name=geofence.source_name,
        source_url=geofence.source_url,
        source_dataset=geofence.source_dataset,
        source_record_id=geofence.source_record_id,
        hazard_type=geofence.hazard_type,
        source_severity=geofence.source_severity,
        source_urgency=geofence.source_urgency,
        source_certainty=geofence.source_certainty,
        source_status=geofence.source_status,
        restriction_type=geofence.restriction_type,
        applicability=geofence.applicability,
        instructions=geofence.instructions,
        source_references=geofence.source_references,
        data_timestamp=geofence.data_timestamp,
        effective_at=geofence.effective_at,
        expires_at=geofence.expires_at,
        last_synced_at=geofence.last_synced_at,
        is_derived=geofence.is_derived,
        is_historical=geofence.is_historical,
        contains_point=contains_point,
        distance_m=round(float(distance_m), 1) if distance_m is not None else None,
        relevance=relevance,
        created_by=geofence.created_by,
        created_at=geofence.created_at,
        updated_at=geofence.updated_at,
    )


def _active_lifecycle_filters(now: datetime):
    return (
        or_(Geofence.expires_at.is_(None), Geofence.expires_at > now),
        or_(Geofence.effective_at.is_(None), Geofence.effective_at <= now),
        or_(Geofence.source_status.is_(None), Geofence.source_status.notin_(["Cancelled", "Expired"])),
    )


def get_geofence_public_by_id(db: Session, geofence_id: int) -> Optional[GeofencePublic]:
    stmt = select(
        Geofence,
        func.ST_AsGeoJSON(Geofence.center_geom),
        func.ST_AsGeoJSON(Geofence.polygon_geom),
    ).where(Geofence.id == geofence_id)
    row = db.execute(stmt).first()
    if row is None:
        return None
    return serialize_geofence_row(row[0], row[1], row[2])


def list_geofences_public(
    db: Session,
    *,
    active_only: Optional[bool] = None,
    geofence_type: Optional[str] = None,
    is_demo: Optional[bool] = None,
    zone_category: Optional[str] = None,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    radius_m: float = 50000.0,
    min_lat: Optional[float] = None,
    min_lon: Optional[float] = None,
    max_lat: Optional[float] = None,
    max_lon: Optional[float] = None,
    include_expired: bool = False,
    limit: Optional[int] = None,
) -> List[GeofencePublic]:
    has_point = lat is not None and lon is not None
    has_viewport = (
        min_lat is not None
        and min_lon is not None
        and max_lat is not None
        and max_lon is not None
        and min_lat < max_lat
        and min_lon < max_lon
    )

    center_geog = text("center_geom::geography")
    polygon_geog = text("polygon_geom::geography")

    if has_point:
        point_geog = func.ST_GeographyFromText(to_postgis_point_wkt(float(lat), float(lon)))
        contains_expr = case(
            (
                Geofence.geofence_type == "circle",
                func.ST_DWithin(
                    center_geog,
                    point_geog,
                    Geofence.radius_m + CIRCULAR_BOUNDARY_TOLERANCE_M,
                ),
            ),
            else_=func.ST_Covers(polygon_geog, point_geog),
        )
        distance_expr = case(
            (
                Geofence.geofence_type == "circle",
                func.greatest(0.0, func.ST_Distance(center_geog, point_geog) - Geofence.radius_m),
            ),
            else_=func.ST_Distance(polygon_geog, point_geog),
        )
        nearby_expr = case(
            (
                Geofence.geofence_type == "circle",
                func.ST_DWithin(center_geog, point_geog, Geofence.radius_m + float(radius_m)),
            ),
            else_=func.ST_DWithin(polygon_geog, point_geog, float(radius_m)),
        )
    else:
        contains_expr = cast(text("NULL"), Boolean)
        distance_expr = cast(text("NULL"), Float)
        nearby_expr = None

    if has_viewport:
        envelope_geom = func.ST_MakeEnvelope(
            float(min_lon),
            float(min_lat),
            float(max_lon),
            float(max_lat),
            4326,
        )
        envelope_geog = text(
            f"ST_MakeEnvelope({float(min_lon):.8f}, {float(min_lat):.8f}, "
            f"{float(max_lon):.8f}, {float(max_lat):.8f}, 4326)::geography"
        )
        viewport_expr = case(
            (
                Geofence.geofence_type == "circle",
                func.ST_DWithin(center_geog, envelope_geog, Geofence.radius_m),
            ),
            else_=func.ST_Intersects(Geofence.polygon_geom, envelope_geom),
        )
    else:
        viewport_expr = None

    stmt = select(
        Geofence,
        func.ST_AsGeoJSON(Geofence.center_geom),
        func.ST_AsGeoJSON(Geofence.polygon_geom),
        contains_expr,
        distance_expr,
        nearby_expr if nearby_expr is not None else cast(text("NULL"), Boolean),
    )
    if active_only is True:
        stmt = stmt.where(Geofence.is_active.is_(True))
    elif active_only is False:
        stmt = stmt.where(Geofence.is_active.is_(False))
    if geofence_type in ("circle", "polygon"):
        stmt = stmt.where(Geofence.geofence_type == geofence_type)
    if is_demo is not None:
        stmt = stmt.where(Geofence.is_demo.is_(is_demo))
    if zone_category:
        stmt = stmt.where(Geofence.zone_category == zone_category)
    if not include_expired:
        now = datetime.now(timezone.utc)
        stmt = stmt.where(*_active_lifecycle_filters(now))

    if nearby_expr is not None and viewport_expr is not None:
        stmt = stmt.where(or_(nearby_expr, viewport_expr))
    elif nearby_expr is not None:
        stmt = stmt.where(nearby_expr)
    elif viewport_expr is not None:
        stmt = stmt.where(viewport_expr)

    if has_point:
        stmt = stmt.order_by(contains_expr.desc(), distance_expr.asc(), Geofence.id.asc())
    else:
        stmt = stmt.order_by(Geofence.id.asc())

    if limit is not None and limit > 0:
        stmt = stmt.limit(int(limit))
    rows = db.execute(stmt).all()

    results: List[GeofencePublic] = []
    for gf, c_json, p_json, is_inside, dist_m, is_nearby in rows:
        relevance: Optional[str] = None
        if has_point:
            if bool(is_inside):
                relevance = "contains"
            elif bool(is_nearby):
                relevance = "nearby"
            else:
                relevance = "viewport"
        elif has_viewport:
            relevance = "viewport"
        results.append(
            serialize_geofence_row(
                gf,
                c_json,
                p_json,
                contains_point=bool(is_inside) if has_point else None,
                distance_m=float(dist_m) if dist_m is not None else None,
                relevance=relevance,
            )
        )
    return results


def session_to_public(db: Session, session_obj: LocationSession) -> LocationSessionPublic:
    coords = db.execute(
        select(
            func.ST_Y(LocationSession.latest_geom),
            func.ST_X(LocationSession.latest_geom),
        ).where(LocationSession.id == session_obj.id)
    ).first()
    lat = float(coords[0]) if coords is not None and coords[0] is not None else None
    lon = float(coords[1]) if coords is not None and coords[1] is not None else None

    return LocationSessionPublic(
        id=session_obj.id,
        mode=session_obj.mode,
        consent_granted=session_obj.consent_granted,
        is_active=session_obj.is_active,
        latest_latitude=lat,
        latest_longitude=lon,
        latest_accuracy_m=session_obj.latest_accuracy_m,
        latest_position_at=session_obj.latest_position_at,
        started_at=session_obj.started_at,
        last_updated_at=session_obj.last_updated_at,
        ended_at=session_obj.ended_at,
    )


def get_current_active_geofences_for_session(
    db: Session, session_id: str
) -> List[ActiveGeofenceMatch]:
    rows = db.execute(
        select(Geofence)
        .join(
            LocationSessionMembership,
            LocationSessionMembership.geofence_id == Geofence.id,
        )
        .where(
            LocationSessionMembership.location_session_id == session_id,
            LocationSessionMembership.is_inside.is_(True),
            Geofence.is_active.is_(True),
        )
        .order_by(Geofence.id.asc())
    ).scalars().all()

    return [
        ActiveGeofenceMatch(
            id=gf.id,
            name=gf.name,
            zone_category=gf.zone_category,
            severity=gf.severity,
            geofence_type=gf.geofence_type,
            is_demo=gf.is_demo,
            destination_label=gf.destination_label,
            distance_m=0.0,
        )
        for gf in rows
    ]


def query_active_geofences_containing_point(
    db: Session,
    latitude: float,
    longitude: float,
    *,
    is_demo: Optional[bool] = None,
) -> List[Geofence]:
    """Read-only PostGIS lookup returning active geofences containing (lat, lon)."""
    point_wkt = to_postgis_point_wkt(latitude, longitude)
    point_geog = func.ST_GeographyFromText(point_wkt)
    center_geog = text("center_geom::geography")
    polygon_geog = text("polygon_geom::geography")

    inside_expr = case(
        (
            Geofence.geofence_type == "circle",
            func.ST_DWithin(
                center_geog,
                point_geog,
                Geofence.radius_m + CIRCULAR_BOUNDARY_TOLERANCE_M,
            ),
        ),
        else_=func.ST_Covers(polygon_geog, point_geog),
    )
    now = datetime.now(timezone.utc)
    stmt = select(Geofence).where(
        Geofence.is_active.is_(True),
        *_active_lifecycle_filters(now),
        inside_expr,
    )
    if is_demo is not None:
        stmt = stmt.where(Geofence.is_demo.is_(is_demo))
    rows = db.execute(stmt.order_by(Geofence.id.asc())).scalars().all()
    return list(rows)


def stop_user_active_sessions(db: Session, user_id: int) -> int:
    """Stop all active location sessions for a user and clear stored coordinates."""
    now = datetime.now(timezone.utc)
    sessions = (
        db.query(LocationSession)
        .filter(LocationSession.user_id == user_id, LocationSession.is_active.is_(True))
        .all()
    )
    for sess in sessions:
        sess.is_active = False
        sess.ended_at = now
        sess.last_updated_at = now
        sess.latest_geom = None
        sess.latest_accuracy_m = None
    return len(sessions)


def evaluate_position_against_geofences(
    db: Session,
    *,
    session_obj: LocationSession,
    latitude: float,
    longitude: float,
    accuracy_m: Optional[float],
    client_timestamp: Optional[datetime],
) -> Tuple[List[ActiveGeofenceMatch], List[GeofenceEventPublic], bool, bool, str]:
    """
    Transactionally evaluate a point against active PostGIS geofences and emit entry/exit events.

    Returns:
        (active_geofences, events_created, uncertain_boundary, ignored_stale, status_note)
    """
    now = datetime.now(timezone.utc)
    if client_timestamp is not None:
        normalized_ts = (
            client_timestamp.replace(tzinfo=timezone.utc)
            if client_timestamp.tzinfo is None
            else client_timestamp.astimezone(timezone.utc)
        )
        if session_obj.latest_position_at is not None and normalized_ts < session_obj.latest_position_at:
            active_now = get_current_active_geofences_for_session(db, session_obj.id)
            return (
                active_now,
                [],
                False,
                True,
                "Ignored stale/out-of-order location reading earlier than last recorded fix.",
            )
        effective_pos_at = normalized_ts
    else:
        effective_pos_at = now

    point_wkt = to_postgis_point_wkt(latitude, longitude)
    point_geog = func.ST_GeographyFromText(point_wkt)
    center_geog = text("center_geom::geography")
    polygon_geog = text("polygon_geom::geography")

    inside_expr = case(
        (
            Geofence.geofence_type == "circle",
            func.ST_DWithin(
                center_geog,
                point_geog,
                Geofence.radius_m + CIRCULAR_BOUNDARY_TOLERANCE_M,
            ),
        ),
        else_=func.ST_Covers(polygon_geog, point_geog),
    )
    distance_expr = case(
        (
            Geofence.geofence_type == "circle",
            func.greatest(
                0.0,
                func.ST_Distance(center_geog, point_geog) - Geofence.radius_m,
            ),
        ),
        else_=func.ST_Distance(polygon_geog, point_geog),
    )

    is_sim = session_obj.mode == "simulation"
    eval_rows = db.execute(
        select(
            Geofence,
            cast(inside_expr, Boolean).label("is_inside"),
            cast(distance_expr, Float).label("distance_m"),
        )
        .where(
            Geofence.is_active.is_(True),
            Geofence.is_demo.is_(is_sim),
            *_active_lifecycle_filters(now),
        )
        .order_by(Geofence.id.asc())
    ).all()

    uncertain_boundary = bool(
        session_obj.mode == "live"
        and accuracy_m is not None
        and accuracy_m > POOR_GPS_ACCURACY_THRESHOLD_M
    )

    # Update session latest location (latest fix only, never raw trail history)
    session_obj.latest_geom = point_wkt
    session_obj.latest_accuracy_m = accuracy_m
    session_obj.latest_position_at = effective_pos_at
    session_obj.last_updated_at = now

    existing_memberships: Dict[int, LocationSessionMembership] = {
        m.geofence_id: m
        for m in db.query(LocationSessionMembership)
        .filter(LocationSessionMembership.location_session_id == session_obj.id)
        .all()
    }

    events_created: List[GeofenceEventPublic] = []
    active_matches: List[ActiveGeofenceMatch] = []

    for geofence, raw_inside, raw_dist in eval_rows:
        is_inside = bool(raw_inside)
        distance_m = float(raw_dist or 0.0)
        membership = existing_memberships.get(geofence.id)

        if membership is None:
            membership = LocationSessionMembership(
                location_session_id=session_obj.id,
                geofence_id=geofence.id,
                is_inside=False,
                consecutive_outside_count=0,
            )
            db.add(membership)

        previously_inside = bool(membership.is_inside)

        if is_inside:
            membership.consecutive_outside_count = 0
            if not previously_inside:
                # Suppress boundary entry if live GPS accuracy is severely degraded (> 150 m)
                if not uncertain_boundary:
                    membership.is_inside = True
                    membership.entered_at = now
                    evt = GeofenceEvent(
                        user_id=session_obj.user_id,
                        location_session_id=session_obj.id,
                        geofence_id=geofence.id,
                        event_type="entry",
                        mode=session_obj.mode,
                        accuracy_m=accuracy_m,
                    )
                    db.add(evt)
                    db.flush()
                    events_created.append(
                        GeofenceEventPublic(
                            event_id=evt.id,
                            geofence_id=geofence.id,
                            geofence_name=geofence.name,
                            zone_category=geofence.zone_category,
                            severity=geofence.severity,
                            is_demo=geofence.is_demo,
                            event_type="entry",
                            mode=session_obj.mode,
                            accuracy_m=accuracy_m,
                            created_at=evt.created_at,
                        )
                    )
        else:
            if previously_inside:
                if session_obj.mode == "live" and uncertain_boundary:
                    # Do not emit boundary exit during degraded GPS accuracy readings
                    pass
                elif session_obj.mode == "live":
                    membership.consecutive_outside_count += 1
                    if membership.consecutive_outside_count >= LIVE_EXIT_CONFIRMATION_COUNT:
                        membership.is_inside = False
                        membership.consecutive_outside_count = 0
                        evt = GeofenceEvent(
                            user_id=session_obj.user_id,
                            location_session_id=session_obj.id,
                            geofence_id=geofence.id,
                            event_type="exit",
                            mode=session_obj.mode,
                            accuracy_m=accuracy_m,
                        )
                        db.add(evt)
                        db.flush()
                        events_created.append(
                            GeofenceEventPublic(
                                event_id=evt.id,
                                geofence_id=geofence.id,
                                geofence_name=geofence.name,
                                zone_category=geofence.zone_category,
                                severity=geofence.severity,
                                is_demo=geofence.is_demo,
                                event_type="exit",
                                mode=session_obj.mode,
                                accuracy_m=accuracy_m,
                                created_at=evt.created_at,
                            )
                        )
                else:
                    # Simulation mode transitions deterministically on the first outside fix
                    membership.is_inside = False
                    membership.consecutive_outside_count = 0
                    evt = GeofenceEvent(
                        user_id=session_obj.user_id,
                        location_session_id=session_obj.id,
                        geofence_id=geofence.id,
                        event_type="exit",
                        mode=session_obj.mode,
                        accuracy_m=accuracy_m,
                    )
                    db.add(evt)
                    db.flush()
                    events_created.append(
                        GeofenceEventPublic(
                            event_id=evt.id,
                            geofence_id=geofence.id,
                            geofence_name=geofence.name,
                            zone_category=geofence.zone_category,
                            severity=geofence.severity,
                            is_demo=geofence.is_demo,
                            event_type="exit",
                            mode=session_obj.mode,
                            accuracy_m=accuracy_m,
                            created_at=evt.created_at,
                        )
                    )
            else:
                membership.consecutive_outside_count = 0

        if membership.is_inside:
            active_matches.append(
                ActiveGeofenceMatch(
                    id=geofence.id,
                    name=geofence.name,
                    zone_category=geofence.zone_category,
                    severity=geofence.severity,
                    geofence_type=geofence.geofence_type,
                    is_demo=geofence.is_demo,
                    destination_label=geofence.destination_label,
                    distance_m=distance_m,
                )
            )

    if uncertain_boundary:
        status_note = (
            "GPS accuracy exceeds 150 m; boundary transitions held to prevent jitter-induced false alerts."
        )
    elif active_matches:
        status_note = f"Inside {len(active_matches)} active demonstration geofence(s)."
    else:
        status_note = (
            "Outside configured demonstration geofences (being outside zones does not guarantee physical safety)."
        )

    return active_matches, events_created, uncertain_boundary, False, status_note
