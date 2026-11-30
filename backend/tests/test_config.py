import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_special_characters_in_db_password_handled_safely():
    special_pw = "p@ss:w/o#r?d&%+=1!"
    cfg = Settings(
        _env_file=None,
        db_user="smart_tourist_app",
        db_password=special_pw,
        db_host="localhost",
        db_port=5432,
        db_name="smart_tourist_safety",
        jwt_secret_key="test-only-non-prod-secret-key-at-least-32-chars",
    )
    url = cfg.database_url
    assert url.drivername == "postgresql+psycopg"
    assert url.username == "smart_tourist_app"
    assert url.password == special_pw
    assert url.host == "localhost"
    assert url.port == 5432
    assert url.database == "smart_tourist_safety"
    rendered = url.render_as_string(hide_password=True)
    assert special_pw not in rendered
    assert "***" in rendered


@pytest.mark.parametrize(
    "bad_secret",
    [
        "",
        "short-secret",
        "changeme",
        "replace_with_at_least_32_byte_cryptographic_random_secret",
        "replace_with_dummy_value_over_32_characters_long",
    ],
)
def test_invalid_or_placeholder_jwt_secret_rejected(bad_secret: str):
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            db_user="smart_tourist_app",
            db_password="test-only-db-password",
            db_host="localhost",
            db_port=5432,
            db_name="smart_tourist_safety",
            jwt_secret_key=bad_secret,
        )
