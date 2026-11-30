from collections.abc import Generator
import logging
from typing import Optional, Tuple

from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


logger = logging.getLogger(__name__)
settings = get_settings()

engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    future=True,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    class_=Session,
)


def get_db() -> Generator[Session, None, None]:
    """Yield a managed SQLAlchemy session and ensure safe cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> Tuple[bool, bool, Optional[str]]:
    """
    Execute a lightweight database connectivity check and verify PostGIS status.

    Returns:
        (db_connected, postgis_enabled, postgis_version)
    """
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            row = conn.execute(
                text("SELECT extversion FROM pg_extension WHERE extname = 'postgis'")
            ).first()
            if row:
                return True, True, str(row[0])
            return True, False, None
    except SQLAlchemyError as exc:
        logger.warning("Database readiness check failed (%s)", type(exc).__name__)
        return False, False, None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Unexpected database check error (%s)", type(exc).__name__)
        return False, False, None
