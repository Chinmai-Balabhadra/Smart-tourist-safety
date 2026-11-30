from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import jwt
import pytest
from pydantic import ValidationError

from app.core.config import get_settings
from app.core.rate_limiter import InMemoryLoginRateLimiter, login_rate_limiter
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    validate_password_policy,
    verify_password,
)
from app.main import app
from app.schemas.auth import TouristRegisterRequest, UserProfileUpdateRequest


def test_argon2id_hashing_and_password_policy():
    raw_password = "StrongAcademicPassword!2026"
    hashed = hash_password(raw_password)

    assert hashed.startswith("$argon2id$")
    assert verify_password(raw_password, hashed) is True
    assert verify_password("WrongPassword!2026", hashed) is False
    assert verify_password("x" * 129, hashed) is False

    with pytest.raises(ValueError, match="at least 12"):
        validate_password_policy("short123")

    with pytest.raises(ValueError, match="must not exceed 128"):
        validate_password_policy("a" * 129)


def test_jwt_create_decode_and_reject_invalid_tokens():
    settings = get_settings()
    token, expires_at = create_access_token(user_id=42, jti="session-abc-123")
    assert expires_at > datetime.now(timezone.utc)

    decoded = decode_access_token(token)
    assert decoded["sub"] == "42"
    assert decoded["jti"] == "session-abc-123"
    assert decoded["iss"] == settings.jwt_issuer
    assert decoded["aud"] == settings.jwt_audience

    expired_token, _ = create_access_token(
        user_id=42,
        jti="expired-session",
        expires_delta=timedelta(seconds=-5),
    )
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(expired_token)

    wrong_secret_token = jwt.encode(
        {
            "sub": "42",
            "jti": "session-abc-123",
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
        },
        "completely-different-secret-key-at-least-32-chars",
        algorithm="HS256",
    )
    with pytest.raises(jwt.InvalidSignatureError):
        decode_access_token(wrong_secret_token)

    wrong_alg_token = jwt.encode(
        {
            "sub": "42",
            "jti": "wrong-alg",
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
        },
        settings.jwt_secret_key,
        algorithm="HS512",
    )
    with pytest.raises(jwt.InvalidAlgorithmError):
        decode_access_token(wrong_alg_token)


def test_login_rate_limiter_blocks_and_evicts():
    limiter = InMemoryLoginRateLimiter(max_attempts=3, window_seconds=60, max_tracked_keys=2)

    assert limiter.check_rate_limit("ip1:user@example.com") == (True, 0)
    limiter.record_failure("ip1:user@example.com")
    limiter.record_failure("ip1:user@example.com")
    assert limiter.check_rate_limit("ip1:user@example.com")[0] is True

    limiter.record_failure("ip1:user@example.com")
    allowed, retry_after = limiter.check_rate_limit("ip1:user@example.com")
    assert allowed is False
    assert retry_after >= 1

    limiter.reset("ip1:user@example.com")
    assert limiter.check_rate_limit("ip1:user@example.com") == (True, 0)

    # Bounded LRU eviction check
    limiter.record_failure("key1")
    limiter.record_failure("key2")
    limiter.record_failure("key3")
    assert "key1" not in limiter._attempts
    assert "key3" in limiter._attempts


def test_registration_and_profile_schemas_forbid_privilege_fields():
    with pytest.raises(ValidationError):
        TouristRegisterRequest(
            full_name="Test Tourist",
            email="tourist@example.com",
            password="ValidPassword123!",
            role="admin",
        )

    with pytest.raises(ValidationError):
        TouristRegisterRequest(
            full_name="   ",
            email="tourist@example.com",
            password="ValidPassword123!",
        )

    with pytest.raises(ValidationError):
        UserProfileUpdateRequest(full_name="Valid Name", role="admin")

    req = TouristRegisterRequest(
        full_name="  Alice Explorer  ",
        email="Alice.Explorer@Example.COM",
        password="ValidPassword123!",
    )
    assert req.full_name == "Alice Explorer"
    assert req.email == "alice.explorer@example.com"


def test_csrf_cookie_and_untrusted_origin_rejected():
    login_rate_limiter.clear_all()
    client = TestClient(app)

    csrf_res = client.get("/api/v1/auth/csrf")
    assert csrf_res.status_code == 200
    assert "csrf_token" in csrf_res.json()
    assert get_settings().csrf_cookie_name in csrf_res.cookies

    # Untrusted Origin rejected on state-changing routes
    bad_register = client.post(
        "/api/v1/auth/register",
        headers={"Origin": "http://evil.attacker.local"},
        json={
            "full_name": "Evil Test",
            "email": "evil@example.com",
            "password": "ValidPassword123!",
        },
    )
    assert bad_register.status_code == 403

    # Mismatched localhost origin rejected when standardized to 127.0.0.1
    localhost_register = client.post(
        "/api/v1/auth/register",
        headers={"Origin": "http://localhost:5173"},
        json={
            "full_name": "Localhost Origin Attempt",
            "email": "localhost_mismatch@example.com",
            "password": "ValidPassword123!",
        },
    )
    assert localhost_register.status_code == 403

    # Missing CSRF token rejected on CSRF-protected POST/PATCH
    bad_logout = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://127.0.0.1:5173"},
    )
    assert bad_logout.status_code == 403


def test_protected_endpoints_fail_closed_when_unauthenticated():
    client = TestClient(app)

    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/users/me").status_code == 401
    assert client.get("/api/v1/admin/users").status_code == 401

    client.get("/api/v1/auth/csrf")
    csrf_val = client.cookies.get(get_settings().csrf_cookie_name)
    patch_res = client.patch(
        "/api/v1/users/me",
        headers={"Origin": "http://127.0.0.1:5173", "X-CSRF-Token": csrf_val},
        json={"full_name": "Unauthorized User"},
    )
    assert patch_res.status_code == 401
