import uuid

from fastapi.testclient import TestClient
import pytest

from app.core.config import get_settings
from app.core.rate_limiter import login_rate_limiter
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models.auth_session import AuthenticationSession
from app.models.user import User


ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:5173"}



@pytest.fixture()
def tracked_emails():
    """Track test-created email addresses and delete only those records after each test."""
    emails = []
    login_rate_limiter.clear_all()
    yield emails
    login_rate_limiter.clear_all()
    if emails:
        db = SessionLocal()
        try:
            db.query(User).filter(User.email.in_(emails)).delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()


def _unique_email(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


def test_tourist_registration_login_profile_and_logout_lifecycle(tracked_emails):
    email = _unique_email("tourist")
    tracked_emails.append(email)
    password = "TouristStrongPassword!2026"
    settings = get_settings()

    client = TestClient(app)

    # 1. Public registration succeeds as tourist and never returns password_hash
    reg_res = client.post(
        "/api/v1/auth/register",
        headers=ORIGIN_HEADERS,
        json={
            "full_name": "Aarav Sharma",
            "email": email,
            "password": password,
        },
    )
    assert reg_res.status_code == 201
    reg_body = reg_res.json()
    assert reg_body["email"] == email
    assert reg_body["role"] == "tourist"
    assert reg_body["is_active"] is True
    assert "password_hash" not in reg_body

    # Privilege injection rejected
    priv_res = client.post(
        "/api/v1/auth/register",
        headers=ORIGIN_HEADERS,
        json={
            "full_name": "Escalation Attempt",
            "email": _unique_email("priv"),
            "password": password,
            "role": "admin",
        },
    )
    assert priv_res.status_code == 422

    # Duplicate email conflict
    dup_res = client.post(
        "/api/v1/auth/register",
        headers=ORIGIN_HEADERS,
        json={
            "full_name": "Duplicate User",
            "email": email.upper(),
            "password": password,
        },
    )
    assert dup_res.status_code == 409

    # Verify Argon2id hash persisted in DB
    db = SessionLocal()
    try:
        db_user = db.query(User).filter(User.email == email).first()
        assert db_user is not None
        assert db_user.password_hash.startswith("$argon2id$")
    finally:
        db.close()

    # 2. Login sets HttpOnly JWT cookie and CSRF cookie and creates server-side session
    login_res = client.post(
        "/api/v1/auth/login",
        headers=ORIGIN_HEADERS,
        json={"email": email, "password": password},
    )
    assert login_res.status_code == 200
    assert settings.auth_cookie_name in client.cookies
    assert settings.csrf_cookie_name in client.cookies
    set_cookie_headers = login_res.headers.get_list("set-cookie")
    auth_set_cookie = [h for h in set_cookie_headers if h.startswith(f"{settings.auth_cookie_name}=")]
    csrf_set_cookie = [h for h in set_cookie_headers if h.startswith(f"{settings.csrf_cookie_name}=")]
    assert len(auth_set_cookie) == 1
    assert len(csrf_set_cookie) == 1
    assert "httponly" in auth_set_cookie[0].lower()
    assert "path=/" in auth_set_cookie[0].lower()
    assert "samesite=lax" in auth_set_cookie[0].lower()
    assert "path=/" in csrf_set_cookie[0].lower()
    assert "samesite=lax" in csrf_set_cookie[0].lower()

    captured_jwt_cookie = client.cookies.get(settings.auth_cookie_name)
    csrf_token = client.cookies.get(settings.csrf_cookie_name)

    # 3. Session restoration via /auth/me
    me_res = client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["email"] == email
    assert me_res.json()["role"] == "tourist"

    # 4. Profile GET and PATCH
    prof_get = client.get("/api/v1/users/me")
    assert prof_get.status_code == 200
    assert prof_get.json()["full_name"] == "Aarav Sharma"

    # Missing CSRF rejected
    prof_patch_no_csrf = client.patch(
        "/api/v1/users/me",
        headers=ORIGIN_HEADERS,
        json={"full_name": "Blocked Update"},
    )
    assert prof_patch_no_csrf.status_code == 403

    # Valid CSRF updates allowed field
    prof_patch = client.patch(
        "/api/v1/users/me",
        headers={**ORIGIN_HEADERS, "X-CSRF-Token": csrf_token},
        json={"full_name": "Aarav K. Sharma"},
    )
    assert prof_patch.status_code == 200
    assert prof_patch.json()["full_name"] == "Aarav K. Sharma"

    # 5. Tourist forbidden from /admin/users
    admin_forbidden = client.get("/api/v1/admin/users")
    assert admin_forbidden.status_code == 403

    # 6. Logout revokes session in PostgreSQL and invalidates replayed JWT cookie
    logout_res = client.post(
        "/api/v1/auth/logout",
        headers={**ORIGIN_HEADERS, "X-CSRF-Token": csrf_token},
    )
    assert logout_res.status_code == 200

    assert client.get("/api/v1/auth/me").status_code == 401

    # Replay captured JWT cookie manually -> must still be rejected due to revoked session
    replay_client = TestClient(app)
    replay_client.cookies.set(settings.auth_cookie_name, captured_jwt_cookie)
    assert replay_client.get("/api/v1/auth/me").status_code == 401

    db = SessionLocal()
    try:
        user_row = db.query(User).filter(User.email == email).first()
        sessions = (
            db.query(AuthenticationSession)
            .filter(AuthenticationSession.user_id == user_row.id)
            .all()
        )
        assert len(sessions) == 1
        assert sessions[0].revoked_at is not None
    finally:
        db.close()


def test_login_rate_limiting_and_inactive_user_rejected(tracked_emails):
    email = _unique_email("ratelimit")
    inactive_email = _unique_email("inactive")
    tracked_emails.extend([email, inactive_email])
    password = "ValidRateLimitPassword!2026"

    db = SessionLocal()
    try:
        db.add(
            User(
                full_name="Rate Limit User",
                email=email,
                password_hash=hash_password(password),
                role="tourist",
                is_active=True,
            )
        )
        db.add(
            User(
                full_name="Inactive User",
                email=inactive_email,
                password_hash=hash_password(password),
                role="tourist",
                is_active=False,
            )
        )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)

    for _ in range(5):
        bad = client.post(
            "/api/v1/auth/login",
            headers=ORIGIN_HEADERS,
            json={"email": email, "password": "WrongPassword!2026"},
        )
        assert bad.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        headers=ORIGIN_HEADERS,
        json={"email": email, "password": password},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers

    inactive_login = client.post(
        "/api/v1/auth/login",
        headers=ORIGIN_HEADERS,
        json={"email": inactive_email, "password": password},
    )
    assert inactive_login.status_code == 403


def test_admin_rbac_lists_users_without_sensitive_fields(tracked_emails):
    admin_email = _unique_email("admin")
    tourist_email = _unique_email("member")
    tracked_emails.extend([admin_email, tourist_email])
    password = "AdminStrongPassword!2026"

    db = SessionLocal()
    try:
        db.add(
            User(
                full_name="Academic Admin",
                email=admin_email,
                password_hash=hash_password(password),
                role="admin",
                is_active=True,
            )
        )
        db.add(
            User(
                full_name="Registered Tourist",
                email=tourist_email,
                password_hash=hash_password(password),
                role="tourist",
                is_active=True,
            )
        )
        db.commit()
    finally:
        db.close()

    client = TestClient(app)
    login_res = client.post(
        "/api/v1/auth/login",
        headers=ORIGIN_HEADERS,
        json={"email": admin_email, "password": password},
    )
    assert login_res.status_code == 200
    assert login_res.json()["role"] == "admin"

    users_res = client.get("/api/v1/admin/users?page=1&page_size=20")
    assert users_res.status_code == 200
    body = users_res.json()
    assert body["page"] == 1
    assert body["page_size"] == 20
    assert body["total"] >= 2

    emails_returned = {u["email"] for u in body["items"]}
    assert admin_email in emails_returned
    assert tourist_email in emails_returned
    for item in body["items"]:
        assert "password_hash" not in item
