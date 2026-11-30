from datetime import datetime, timezone
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
import jwt
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dependencies import (
    get_current_active_user,
    require_csrf,
    verify_trusted_origin,
)
from app.core.rate_limiter import login_rate_limiter
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    generate_csrf_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.auth_session import AuthenticationSession
from app.models.user import User
from app.services.geofence_service import stop_user_active_sessions
from app.services.websocket_manager import notification_ws_manager
from app.schemas.auth import (
    CsrfTokenResponse,
    LoginRequest,
    MessageResponse,
    TouristRegisterRequest,
    UserPublic,
)


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookies(response: Response, jwt_token: str, csrf_token: str) -> None:
    settings = get_settings()
    max_age = settings.access_token_expire_minutes * 60

    response.set_cookie(
        key=settings.auth_cookie_name,
        value=jwt_token,
        max_age=max_age,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path="/",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        max_age=max_age,
        httponly=False,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path="/",
    )


@router.get("/csrf", response_model=CsrfTokenResponse, summary="Issue CSRF token cookie")
def get_csrf_token(response: Response) -> CsrfTokenResponse:
    """Issue a fresh double-submit CSRF token cookie for state-changing requests."""
    settings = get_settings()
    token = generate_csrf_token()
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=token,
        max_age=settings.access_token_expire_minutes * 60,
        httponly=False,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path="/",
    )
    return CsrfTokenResponse(csrf_token=token)


@router.post(
    "/register",
    response_model=UserPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new tourist account",
)
def register_tourist(
    payload: TouristRegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> UserPublic:
    """Register a tourist account (public registration never creates admin users)."""
    verify_trusted_origin(request)

    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    new_user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role="tourist",
        is_active=True,
    )
    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Tourist registration DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to complete registration.",
        )

    return UserPublic.model_validate(new_user)


@router.post("/login", response_model=UserPublic, summary="Authenticate user and set session cookie")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> UserPublic:
    """Authenticate tourist or administrator and issue an HttpOnly JWT cookie."""
    verify_trusted_origin(request)

    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"{client_ip}:{payload.email}"
    allowed, retry_after = login_rate_limiter.check_rate_limit(rate_key)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.query(User).filter(User.email == payload.email).first()
    password_ok = verify_password(
        payload.password,
        user.password_hash if user is not None else DUMMY_PASSWORD_HASH,
    )

    if user is None or not password_ok:
        login_rate_limiter.record_failure(rate_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        login_rate_limiter.record_failure(rate_key)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive.",
        )

    login_rate_limiter.reset(rate_key)

    session_id = str(uuid.uuid4())
    jwt_token, expires_at = create_access_token(user_id=user.id, jti=session_id)
    csrf_token = generate_csrf_token()

    auth_session = AuthenticationSession(
        id=session_id,
        user_id=user.id,
        expires_at=expires_at,
    )
    try:
        db.add(auth_session)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Session creation DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to initialize login session.",
        )

    _set_auth_cookies(response, jwt_token, csrf_token)
    return UserPublic.model_validate(user)


@router.get("/me", response_model=UserPublic, summary="Get current authenticated user")
def get_me(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_active_user),
) -> UserPublic:
    """Restore authenticated user state from HttpOnly session cookie."""
    settings = get_settings()
    if not request.cookies.get(settings.csrf_cookie_name):
        response.set_cookie(
            key=settings.csrf_cookie_name,
            value=generate_csrf_token(),
            max_age=settings.access_token_expire_minutes * 60,
            httponly=False,
            secure=settings.auth_cookie_secure,
            samesite=settings.auth_cookie_samesite,
            path="/",
        )
    return UserPublic.model_validate(current_user)


@router.post("/logout", response_model=MessageResponse, summary="Revoke session and clear cookies")
def logout(
    request: Request,
    response: Response,
    _: None = Depends(require_csrf),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Revoke server-side session when present and clear authentication cookies."""
    settings = get_settings()
    token = request.cookies.get(settings.auth_cookie_name)

    if token:
        try:
            payload = jwt.decode(
                token,
                settings.jwt_secret_key,
                algorithms=[settings.jwt_algorithm],
                issuer=settings.jwt_issuer,
                audience=settings.jwt_audience,
                options={"verify_exp": False, "require": ["sub", "jti"]},
            )
            jti = str(payload["jti"])
            user_id = int(payload["sub"])
            auth_session = (
                db.query(AuthenticationSession)
                .filter(
                    AuthenticationSession.id == jti,
                    AuthenticationSession.user_id == user_id,
                )
                .first()
            )
            if auth_session is not None and auth_session.revoked_at is None:
                auth_session.revoked_at = datetime.now(timezone.utc)
            stop_user_active_sessions(db, user_id)
            db.commit()
            if notification_ws_manager._loop and not notification_ws_manager._loop.is_closed():
                import asyncio

                asyncio.run_coroutine_threadsafe(
                    notification_ws_manager.close_user_connections(user_id),
                    notification_ws_manager._loop,
                )
        except (jwt.PyJWTError, ValueError, KeyError, SQLAlchemyError):
            db.rollback()

    response.delete_cookie(key=settings.auth_cookie_name, path="/")
    response.delete_cookie(key=settings.csrf_cookie_name, path="/")
    return MessageResponse(message="Logged out successfully.")
