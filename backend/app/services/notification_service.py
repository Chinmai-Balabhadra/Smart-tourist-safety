from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import desc, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.geofence_event import GeofenceEvent
from app.models.incident import Incident
from app.models.notification import Notification
from app.models.user import User
from app.services.websocket_manager import notification_ws_manager


logger = logging.getLogger(__name__)


def _serialize_notification(n: Notification) -> Dict[str, Any]:
    return {
        "id": n.id,
        "recipient_user_id": n.recipient_user_id,
        "notification_type": n.notification_type,
        "severity": n.severity,
        "title": n.title,
        "message": n.message,
        "related_entity_type": n.related_entity_type,
        "related_entity_id": n.related_entity_id,
        "is_demo": n.is_demo,
        "is_read": n.is_read,
        "created_at": n.created_at.isoformat() if n.created_at else None,
        "read_at": n.read_at.isoformat() if n.read_at else None,
    }


def create_notification(
    db: Session,
    *,
    recipient_user_id: int,
    notification_type: str,
    severity: str,
    title: str,
    message: str,
    related_entity_type: Optional[str] = None,
    related_entity_id: Optional[int] = None,
    is_demo: bool = False,
    deduplication_key: Optional[str] = None,
    broadcast: bool = True,
) -> Tuple[Notification, bool]:
    """Persist a notification idempotently, then broadcast over WebSocket if newly created."""
    if deduplication_key:
        existing = db.scalar(
            select(Notification).where(
                Notification.recipient_user_id == recipient_user_id,
                Notification.deduplication_key == deduplication_key,
            )
        )
        if existing is not None:
            return existing, False

    row = Notification(
        recipient_user_id=recipient_user_id,
        notification_type=notification_type,
        severity=severity,
        title=title[:160],
        message=message,
        related_entity_type=related_entity_type,
        related_entity_id=related_entity_id,
        is_demo=is_demo,
        is_read=False,
        deduplication_key=deduplication_key[:160] if deduplication_key else None,
    )
    try:
        with db.begin_nested():
            db.add(row)
            db.flush()
    except IntegrityError:
        if deduplication_key:
            existing = db.scalar(
                select(Notification).where(
                    Notification.recipient_user_id == recipient_user_id,
                    Notification.deduplication_key == deduplication_key,
                )
            )
            if existing is not None:
                return existing, False
        raise

    db.commit()
    db.refresh(row)

    if broadcast:
        unread = get_unread_count(db, recipient_user_id)
        notification_ws_manager.broadcast_to_user_sync(
            recipient_user_id,
            {
                "event": "notification.created",
                "notification": _serialize_notification(row),
                "unread_count": unread,
            },
        )
    return row, True


def get_unread_count(db: Session, user_id: int) -> int:
    return int(
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.recipient_user_id == user_id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )


def list_notifications_paginated(
    db: Session,
    *,
    user_id: int,
    page: int = 1,
    page_size: int = 20,
    unread_only: bool = False,
) -> Tuple[List[Notification], int, int]:
    stmt = select(Notification).where(Notification.recipient_user_id == user_id)
    count_stmt = select(func.count(Notification.id)).where(Notification.recipient_user_id == user_id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
        count_stmt = count_stmt.where(Notification.is_read.is_(False))

    total = int(db.scalar(count_stmt) or 0)
    unread_count = get_unread_count(db, user_id)
    items = list(
        db.scalars(
            stmt.order_by(desc(Notification.created_at), desc(Notification.id))
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total, unread_count


def mark_notification_read(
    db: Session,
    *,
    notification_id: int,
    user_id: int,
) -> Optional[Notification]:
    row = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.recipient_user_id == user_id,
        )
    )
    if row is None:
        return None
    if not row.is_read:
        row.is_read = True
        row.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(row)
        unread = get_unread_count(db, user_id)
        notification_ws_manager.broadcast_to_user_sync(
            user_id,
            {"event": "notification.read", "notification_id": row.id, "unread_count": unread},
        )
    return row


def mark_all_notifications_read(db: Session, *, user_id: int) -> Tuple[int, int]:
    now = datetime.now(timezone.utc)
    res = db.execute(
        update(Notification)
        .where(Notification.recipient_user_id == user_id, Notification.is_read.is_(False))
        .values(is_read=True, read_at=now)
    )
    db.commit()
    updated = int(res.rowcount or 0)
    notification_ws_manager.broadcast_to_user_sync(
        user_id,
        {"event": "notification.read_all", "unread_count": 0},
    )
    return updated, 0


def notify_geofence_events(
    db: Session,
    *,
    user_id: int,
    events: List[GeofenceEvent],
    geofence_names: Dict[int, Tuple[str, str, bool]],
) -> List[Notification]:
    """Create persistent notifications for newly committed geofence entry/exit transitions."""
    created: List[Notification] = []
    for ev in events:
        zone_name, zone_severity, is_demo = geofence_names.get(
            ev.geofence_id, ("Demonstration Zone", "moderate", True)
        )
        clean_zone_name = zone_name.removeprefix("[DEMO]").strip()
        prefix = "[DEMO] " if is_demo else ""
        if ev.event_type == "entry":
            ntype = "geofence_entry"
            sev = "critical" if zone_severity == "high" else "warning"
            title = f"{prefix}Entered {clean_zone_name}"
            msg = (
                f"{'Demonstration alert: ' if is_demo else ''}Entered {clean_zone_name} "
                f"({zone_severity} severity). Follow local safety advisories."
            )
        else:
            ntype = "geofence_exit"
            sev = "info"
            title = f"{prefix}Exited {clean_zone_name}"
            msg = f"{'Demonstration alert: ' if is_demo else ''}Exited {clean_zone_name}."

        try:
            row, was_new = create_notification(
                db,
                recipient_user_id=user_id,
                notification_type=ntype,
                severity=sev,
                title=title,
                message=msg,
                related_entity_type="geofence_event",
                related_entity_id=ev.id,
                is_demo=is_demo,
                deduplication_key=f"geofence_event:{ev.id}",
            )
            if was_new:
                created.append(row)
        except Exception as exc:
            logger.warning("Geofence notification failed for event=%s (%s)", ev.id, type(exc).__name__)
    return created


def notify_admins_new_incident(db: Session, *, incident: Incident) -> None:
    """Notify active administrators when a new SOS/incident is committed."""
    try:
        admin_ids = list(
            db.scalars(
                select(User.id).where(User.role == "admin", User.is_active.is_(True))
            )
        )
        is_sos = getattr(incident, "report_mode", None) == "sos"
        sev = "critical" if incident.priority in ("High", "Critical") or is_sos else "warning"
        prefix = "[DEMO] " if incident.is_demo else ""
        kind = "SOS Alert" if is_sos else "Incident Report"
        title = f"{prefix}New {kind}: {incident.incident_ref}"
        msg = (
            f"{kind} ({incident.category}, priority={incident.priority}) submitted. "
            f"Title: {incident.title}"
        )
        for admin_id in admin_ids:
            create_notification(
                db,
                recipient_user_id=admin_id,
                notification_type="incident_reported",
                severity=sev,
                title=title,
                message=msg,
                related_entity_type="incident",
                related_entity_id=incident.id,
                is_demo=incident.is_demo,
                deduplication_key=f"incident_reported:{incident.id}:admin:{admin_id}",
            )
    except Exception as exc:
        logger.warning("Admin incident notification failed (%s)", type(exc).__name__)


def notify_tourist_incident_update(
    db: Session,
    *,
    incident: Incident,
    previous_status: str,
    new_status: str,
    history_id: Optional[int] = None,
) -> None:
    """Notify incident owner when an admin acknowledges, updates, or resolves an incident."""
    try:
        if new_status == "Acknowledged":
            ntype = "incident_acknowledged"
            sev = "info"
            title = f"Incident {incident.incident_ref} Acknowledged"
        elif new_status == "Resolved":
            ntype = "incident_resolved"
            sev = "info"
            title = f"Incident {incident.incident_ref} Resolved"
        else:
            ntype = "incident_updated"
            sev = "warning" if new_status == "In Progress" else "info"
            title = f"Incident {incident.incident_ref} Updated ({new_status})"

        msg = (
            f"Your report '{incident.title}' status changed from "
            f"{previous_status.replace('_', ' ')} to {new_status.replace('_', ' ')}."
        )
        dedup_suffix = f"h{history_id}" if history_id is not None else f"{previous_status}:{new_status}"
        create_notification(
            db,
            recipient_user_id=incident.user_id,
            notification_type=ntype,
            severity=sev,
            title=title,
            message=msg,
            related_entity_type="incident",
            related_entity_id=incident.id,
            is_demo=incident.is_demo,
            deduplication_key=f"incident_status:{incident.id}:{dedup_suffix}",
        )
    except Exception as exc:
        logger.warning("Tourist incident status notification failed (%s)", type(exc).__name__)
