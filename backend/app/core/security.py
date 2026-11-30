from datetime import datetime, timedelta, timezone
import secrets
from typing import Any, Dict, Optional, Tuple

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import get_settings


password_hasher = PasswordHash((Argon2Hasher(),))
# Pre-computed dummy Argon2id hash used to equalize unknown-email login timing.
DUMMY_PASSWORD_HASH = password_hasher.hash("dummy-timing-equalization-value-123456")

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128


def validate_password_policy(password: str) -> str:
    """Validate password length without silently truncating or stripping spaces."""
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise ValueError(f"Password must not exceed {MAX_PASSWORD_LENGTH} characters.")
    return password


def hash_password(password: str) -> str:
    """Hash a validated password using Argon2id."""
    validate_password_policy(password)
    return password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    if not plain_password or not password_hash or len(plain_password) > MAX_PASSWORD_LENGTH:
        return False
    try:
        return password_hasher.verify(plain_password, password_hash)
    except Exception:  # noqa: BLE001
        return False


def create_access_token(
    user_id: int,
    jti: str,
    expires_delta: Optional[timedelta] = None,
) -> Tuple[str, datetime]:
    """Create a signed HS256 JWT with standard claims and session jti."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    ttl = expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    expires_at = now + ttl

    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "jti": jti,
        "iat": now,
        "exp": expires_at,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, expires_at


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decode and strictly validate JWT signature, algorithm, claims, issuer, and audience."""
    settings = get_settings()
    return jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
        options={"require": ["sub", "jti", "iat", "exp", "iss", "aud"]},
    )


def generate_csrf_token() -> str:
    """Generate a cryptographically secure random CSRF token."""
    return secrets.token_urlsafe(32)
