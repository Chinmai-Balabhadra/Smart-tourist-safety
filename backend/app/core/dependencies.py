from datetime import datetime, timezone
import secrets
from urllib.parse import urlparse

from fastapi import Depends, HTTPException, Request, status
import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.auth_session import AuthenticationSession
from app.models.user import User


def _extract_origin(header_value: str) -> str:
    parsed = urlparse(header_value)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}".lower()
    return ""


def verify_trusted_origin(request: Request) -> None:
    """Reject state-changing requests from untrusted Origin or Referer headers."""
    settings = get_settings()
    allowed = {origin.rstrip("/").lower() for origin in settings.cors_origins_list}

    origin_header = request.headers.get("origin")
    if origin_header:
        normalized = origin_header.rstrip("/").lower()
        if normalized not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Untrusted request origin.",
            )
        return

    referer_header = request.headers.get("referer")
    if referer_header:
        ref_origin = _extract_origin(referer_header)
        if not ref_origin or ref_origin not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Untrusted request referer.",
            )


def require_csrf(request: Request) -> None:
    """Enforce trusted Origin validation and double-submit CSRF token validation."""
    verify_trusted_origin(request)
    settings = get_settings()
    cookie_token = request.cookies.get(settings.csrf_cookie_name)
    header_token = request.headers.get("X-CSRF-Token")
    if not cookie_token or not header_token or not secrets.compare_digest(cookie_token, header_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed.",
        )


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Authenticate request from HttpOnly JWT cookie and active server-side session."""
    settings = get_settings()
    token = request.cookies.get(settings.auth_cookie_name)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
        jti = str(payload["jti"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        )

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
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session is invalid, expired, or revoked.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user no longer exists.",
        )

    request.state.auth_session_id = auth_session.id
    return user


def get_current_active_user(current_user: User = Depends(get_current_user)) -> User:
    """Verify the authenticated user account is currently active."""
    if not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive.",
        )
    return current_user


def require_tourist(current_user: User = Depends(get_current_active_user)) -> User:
    """Restrict access to active tourist accounts."""
    if current_user.role != "tourist":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tourist role required.",
        )
    return current_user


def require_admin(current_user: User = Depends(get_current_active_user)) -> User:
    """Restrict access to active administrator accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return current_user
