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
