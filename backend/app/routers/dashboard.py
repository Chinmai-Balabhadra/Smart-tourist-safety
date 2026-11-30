from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import get_current_active_user, get_db, require_admin
from app.models.geofence import Geofence
from app.models.geofence_event import GeofenceEvent
from app.models.incident import Incident
from app.models.knowledge_document import KnowledgeDocument
from app.models.location_session import LocationSession
from app.models.notification import Notification
from app.models.risk_assessment import RiskAssessment
from app.models.user import User
from app.services.agent_logging_service import compute_admin_agent_summary
from app.services.geofence_service import session_to_public
from app.services.notification_service import get_unread_count
from app.services.vector_store_service import vector_store_service


router = APIRouter(tags=["Dashboards"])


@router.get(
    "/dashboard/tourist",
    summary="Unified DB-backed tourist dashboard summary (read-only, no external API calls)",
)
def get_tourist_dashboard_summary(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    active_session = db.scalar(
        select(LocationSession)
        .where(LocationSession.user_id == current_user.id, LocationSession.is_active.is_(True))
        .order_by(desc(LocationSession.id))
        .limit(1)
    )
    latest_risk = db.scalar(
        select(RiskAssessment)
        .where(RiskAssessment.user_id == current_user.id)
        .order_by(desc(RiskAssessment.assessed_at), desc(RiskAssessment.id))
        .limit(1)
    )
    active_geofences_count = int(
        db.scalar(select(func.count(Geofence.id)).where(Geofence.is_active.is_(True))) or 0
    )
    active_incidents_count = int(
        db.scalar(
            select(func.count(Incident.id)).where(
                Incident.user_id == current_user.id,
                Incident.status.in_(("Reported", "Acknowledged", "In Progress")),
            )
        )
        or 0
    )
    recent_incidents = list(
        db.scalars(
            select(Incident)
            .where(Incident.user_id == current_user.id)
            .order_by(desc(Incident.created_at), desc(Incident.id))
            .limit(4)
        )
    )
    recent_geofence_rows = db.execute(
        select(GeofenceEvent, Geofence.name, Geofence.severity, Geofence.is_demo)
        .join(Geofence, Geofence.id == GeofenceEvent.geofence_id)
        .where(GeofenceEvent.user_id == current_user.id)
        .order_by(desc(GeofenceEvent.created_at), desc(GeofenceEvent.id))
        .limit(5)
    ).all()
    recent_notifications = list(
        db.scalars(
            select(Notification)
            .where(Notification.recipient_user_id == current_user.id)
            .order_by(desc(Notification.created_at), desc(Notification.id))
            .limit(5)
        )
    )
    unread_count = get_unread_count(db, current_user.id)

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "location_session": (
            session_to_public(db, active_session).model_dump(mode="json")
            if active_session is not None
            else None
        ),
        "latest_risk": (
            {
                "id": latest_risk.id,
                "overall_risk_level": latest_risk.overall_risk_level,
                "weather_risk_level": latest_risk.weather_risk_level,
                "geofence_risk_level": latest_risk.geofence_risk_level,
                "weather_observed_at": (
                    latest_risk.weather_observed_at.isoformat()
                    if latest_risk.weather_observed_at
                    else None
                ),
                "explanation": latest_risk.explanation,
                "destination_label": latest_risk.destination_label,
                "location_source": latest_risk.location_source,
                "is_demo": latest_risk.is_demo,
                "assessed_at": latest_risk.assessed_at.isoformat() if latest_risk.assessed_at else None,
            }
            if latest_risk is not None
            else None
        ),
        "counts": {
            "active_demo_geofences": active_geofences_count,
            "active_incidents": active_incidents_count,
            "unread_notifications": unread_count,
        },
        "recent_incidents": [
            {
                "id": inc.id,
                "incident_ref": inc.incident_ref,
                "title": inc.title,
                "category": inc.category,
                "priority": inc.priority,
                "status": inc.status,
                "is_sos": inc.report_mode == "sos",
                "is_demo": inc.is_demo,
                "created_at": inc.created_at.isoformat() if inc.created_at else None,
                "updated_at": inc.updated_at.isoformat() if inc.updated_at else None,
            }
            for inc in recent_incidents
        ],
        "recent_geofence_events": [
            {
                "id": ev.id,
                "geofence_id": ev.geofence_id,
                "geofence_name": g_name,
                "severity": g_sev,
                "is_demo": g_demo,
                "event_type": ev.event_type,
                "created_at": ev.created_at.isoformat() if ev.created_at else None,
            }
            for ev, g_name, g_sev, g_demo in recent_geofence_rows
        ],
        "recent_notifications": [
            {
                "id": n.id,
                "notification_type": n.notification_type,
                "severity": n.severity,
                "title": n.title,
                "message": n.message,
                "is_demo": n.is_demo,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in recent_notifications
        ],
    }


@router.get(
    "/admin/dashboard/summary",
    summary="Unified DB-backed administrator dashboard summary (read-only)",
)
def get_admin_dashboard_summary(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    settings = get_settings()
    total_users = int(db.scalar(select(func.count(User.id))) or 0)
    active_geofences = int(
        db.scalar(select(func.count(Geofence.id)).where(Geofence.is_active.is_(True))) or 0
    )
    total_incidents = int(db.scalar(select(func.count(Incident.id))) or 0)
    open_incidents = int(
        db.scalar(
            select(func.count(Incident.id)).where(
                Incident.status.in_(("Reported", "Acknowledged", "In Progress"))
            )
        )
        or 0
    )
    resolved_incidents = int(
        db.scalar(select(func.count(Incident.id)).where(Incident.status == "Resolved")) or 0
    )
    total_risk_assessments = int(db.scalar(select(func.count(RiskAssessment.id))) or 0)
    kb_docs = int(db.scalar(select(func.count(KnowledgeDocument.id))) or 0)
    vs_status = vector_store_service.status()
    agent_summary = compute_admin_agent_summary(db)
    unread_admin_notifications = get_unread_count(db, admin_user.id)

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "metrics": {
            "total_users": total_users,
            "active_geofences": active_geofences,
            "total_incidents": total_incidents,
            "open_incidents": open_incidents,
            "resolved_incidents": resolved_incidents,
            "total_risk_assessments": total_risk_assessments,
            "unread_notifications": unread_admin_notifications,
            "agent_executions": agent_summary,
        },
        "knowledge_base": {
            "document_count": kb_docs,
            "total_chunks": int(vs_status.get("total_chunks") or 0),
            "faiss_ready": bool(vs_status.get("ready")),
            "embedding_model": settings.rag_embedding_model,
        },
        "provider_configuration": {
            "gemini_configured": settings.is_gemini_configured,
            "openweather_configured": settings.is_openweather_configured,
            "overpass_api_url": settings.overpass_api_url,
            "note": "Configuration flags reflect server settings only, not confirmed live provider uptime.",
        },
    }
