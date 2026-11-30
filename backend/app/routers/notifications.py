from datetime import datetime, timezone
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import get_current_active_user, get_db, require_csrf
from app.core.security import decode_access_token
from app.db.session import SessionLocal
from app.models.auth_session import AuthenticationSession
from app.models.user import User
from app.schemas.notification import (
    MarkAllReadResponse,
    NotificationItemResponse,
    NotificationListResponse,
    NotificationReadResponse,
    UnreadCountResponse,
)
from app.services.notification_service import (
    get_unread_count,
    list_notifications_paginated,
    mark_all_notifications_read,
    mark_notification_read,
)
from app.services.websocket_manager import notification_ws_manager


logger = logging.getLogger(__name__)

router = APIRouter(tags=["Notifications"])


@router.get(
    "/notifications",
    response_model=NotificationListResponse,
    summary="List paginated notifications for the authenticated user",
)
def list_my_notifications(
    page: int = Query(default=1, ge=1, le=500),
    page_size: int = Query(default=20, ge=1, le=50),
    unread_only: bool = Query(default=False),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> NotificationListResponse:
    items, total, unread_count = list_notifications_paginated(
        db,
        user_id=current_user.id,
        page=page,
        page_size=page_size,
        unread_only=unread_only,
    )
    return NotificationListResponse(
        items=[NotificationItemResponse.model_validate(i) for i in items],
        total=total,
        unread_count=unread_count,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/notifications/unread-count",
    response_model=UnreadCountResponse,
    summary="Get unread notification count for the authenticated user",
)
def get_my_unread_count(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> UnreadCountResponse:
    return UnreadCountResponse(unread_count=get_unread_count(db, current_user.id))


@router.patch(
    "/notifications/{notification_id}/read",
    response_model=NotificationReadResponse,
    summary="Mark a single owned notification as read",
)
def mark_one_notification_read(
    notification_id: int,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> NotificationReadResponse:
    row = mark_notification_read(db, notification_id=notification_id, user_id=current_user.id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )
    unread = get_unread_count(db, current_user.id)
    payload = NotificationItemResponse.model_validate(row).model_dump()
    payload["unread_count"] = unread
    return NotificationReadResponse(**payload)


@router.post(
    "/notifications/read-all",
    response_model=MarkAllReadResponse,
    summary="Mark all notifications for the authenticated user as read",
)
def mark_all_my_notifications_read(
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> MarkAllReadResponse:
    updated, remaining = mark_all_notifications_read(db, user_id=current_user.id)
    return MarkAllReadResponse(updated_count=updated, unread_count=remaining)


def _authenticate_websocket(websocket: WebSocket) -> tuple[int, str, int]:
    """Validate Origin header, HttpOnly JWT cookie, and active DB session for WebSocket."""
    settings = get_settings()
    allowed_origins = {o.rstrip("/").lower() for o in settings.cors_origins_list}
    origin = (websocket.headers.get("origin") or "").rstrip("/").lower()
    if not origin or origin not in allowed_origins:
        raise PermissionError("Untrusted WebSocket origin.")

    token = websocket.cookies.get(settings.auth_cookie_name)
    if not token:
        raise PermissionError("Authentication cookie missing.")

    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
        jti = str(payload["jti"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError) as exc:
        raise PermissionError("Invalid authentication token.") from exc

    db = SessionLocal()
    try:
        auth_session = (
            db.query(AuthenticationSession)
            .filter(
                AuthenticationSession.id == jti,
                AuthenticationSession.user_id == user_id,
            )
            .first()
        )
        now = datetime.now(timezone.utc)
        if (
            auth_session is None
            or auth_session.revoked_at is not None
            or auth_session.expires_at <= now
        ):
            raise PermissionError("Session expired or revoked.")
        user = db.query(User).filter(User.id == user_id).first()
        if user is None or not user.is_active:
            raise PermissionError("User inactive or missing.")
        unread = get_unread_count(db, user.id)
        return user.id, jti, unread
    finally:
        db.close()


def _is_ws_session_still_valid(user_id: int, jti: str) -> bool:
    db = SessionLocal()
    try:
        auth_session = (
            db.query(AuthenticationSession)
            .filter(
                AuthenticationSession.id == jti,
                AuthenticationSession.user_id == user_id,
            )
            .first()
        )
        now = datetime.now(timezone.utc)
        return bool(
            auth_session is not None
            and auth_session.revoked_at is None
            and auth_session.expires_at > now
        )
    finally:
        db.close()


@router.websocket("/ws/notifications")
async def websocket_notifications(websocket: WebSocket) -> None:
    """Authenticated user-scoped WebSocket channel for real-time notification delivery."""
    try:
        user_id, jti, unread = _authenticate_websocket(websocket)
    except PermissionError:
        await websocket.close(code=1008, reason="Unauthorized")
        return
    except Exception:
        await websocket.close(code=1011, reason="Internal error")
        return

    await notification_ws_manager.connect(user_id, websocket)
    try:
        await websocket.send_json({"event": "connected", "unread_count": unread})
        while True:
            msg = await websocket.receive_text()
            if not _is_ws_session_still_valid(user_id, jti):
                await websocket.close(code=1008, reason="Session revoked")
                break
            if msg == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        notification_ws_manager.disconnect(user_id, websocket)
