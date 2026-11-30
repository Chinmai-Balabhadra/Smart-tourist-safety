from functools import lru_cache
import json
from pathlib import Path
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Centralized application settings loaded from environment variables."""

    app_name: str = Field(
        default="Smart Tourist Safety Monitoring & Incident Response System",
        alias="APP_NAME",
    )
    app_version: str = Field(default="0.2.0", alias="APP_VERSION")
    app_env: str = Field(default="development", alias="APP_ENV")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    db_host: str = Field(default="localhost", alias="DB_HOST")
    db_port: int = Field(default=5432, alias="DB_PORT")
    db_name: str = Field(default="smart_tourist_safety", alias="DB_NAME")
    db_user: str = Field(default="smart_tourist_app", alias="DB_USER")
    db_password: str = Field(default="", alias="DB_PASSWORD")

    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        alias="CORS_ORIGINS",
    )

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    @field_validator("db_port")
    @classmethod
    def validate_db_port(cls, value: int) -> int:
        if not 1 <= value <= 65535:
            raise ValueError("DB_PORT must be between 1 and 65535")
        return value

    @property
    def cors_origins_list(self) -> List[str]:
        raw = self.cors_origins.strip()
        if not raw:
            return ["http://localhost:5173", "http://127.0.0.1:5173"]
        if raw.startswith("["):
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(origin).strip() for origin in parsed if str(origin).strip()]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]

    @property
    def database_url(self) -> URL:
        """Build a safe SQLAlchemy URL handling special characters in passwords."""
        return URL.create(
            drivername="postgresql+psycopg",
            username=self.db_user,
            password=self.db_password,
            host=self.db_host,
            port=self.db_port,
            database=self.db_name,
        )

    @property
    def database_url_str(self) -> str:
        return self.database_url.render_as_string(hide_password=False)


@lru_cache
def get_settings() -> Settings:
    return Settings()
