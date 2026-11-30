from functools import lru_cache
import json
from pathlib import Path
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL


BACKEND_DIR = Path(__file__).resolve().parents[2]
KNOWN_PLACEHOLDER_SECRETS = {
    "",
    "secret",
    "changeme",
    "change_me",
    "your-secret-key",
    "replace_with_at_least_32_byte_cryptographic_random_secret",
}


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
        default="http://127.0.0.1:5173",
        alias="CORS_ORIGINS",
    )

    jwt_secret_key: str = Field(default="", alias="JWT_SECRET_KEY")
    jwt_algorithm: str = Field(default="HS256", alias="JWT_ALGORITHM")
    jwt_issuer: str = Field(default="smart-tourist-safety-api", alias="JWT_ISSUER")
    jwt_audience: str = Field(default="smart-tourist-safety-web", alias="JWT_AUDIENCE")
    access_token_expire_minutes: int = Field(default=30, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    auth_cookie_name: str = Field(default="sts_access_token", alias="AUTH_COOKIE_NAME")
    csrf_cookie_name: str = Field(default="sts_csrf_token", alias="CSRF_COOKIE_NAME")
    auth_cookie_secure: bool = Field(default=False, alias="AUTH_COOKIE_SECURE")
    auth_cookie_samesite: str = Field(default="lax", alias="AUTH_COOKIE_SAMESITE")

    nominatim_enabled: bool = Field(default=True, alias="NOMINATIM_ENABLED")
    nominatim_base_url: str = Field(
        default="https://nominatim.openstreetmap.org",
        alias="NOMINATIM_BASE_URL",
    )
    nominatim_user_agent: str = Field(
        default="SmartTouristSafetyAcademicPOC/0.4.0 (CSE473-BTech-Project)",
        alias="NOMINATIM_USER_AGENT",
    )
    nominatim_timeout_seconds: float = Field(default=5.0, alias="NOMINATIM_TIMEOUT_SECONDS")
    nominatim_min_interval_seconds: float = Field(
        default=1.1,
        alias="NOMINATIM_MIN_INTERVAL_SECONDS",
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

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_jwt_secret_key(cls, value: str) -> str:
        stripped = value.strip()
        if stripped.lower() in KNOWN_PLACEHOLDER_SECRETS or "replace_with" in stripped.lower():
            raise ValueError("JWT_SECRET_KEY must be set to a strong non-placeholder secret")
        if len(stripped) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters (256 bits)")
        return stripped

    @field_validator("jwt_algorithm")
    @classmethod
    def validate_jwt_algorithm(cls, value: str) -> str:
        if value != "HS256":
            raise ValueError("JWT_ALGORITHM must be HS256")
        return value

    @field_validator("access_token_expire_minutes")
    @classmethod
    def validate_expire_minutes(cls, value: int) -> int:
        if not 1 <= value <= 1440:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be between 1 and 1440")
        return value

    @field_validator("auth_cookie_samesite")
    @classmethod
    def validate_samesite(cls, value: str) -> str:
        lowered = value.strip().lower()
        if lowered not in {"lax", "strict", "none"}:
            raise ValueError("AUTH_COOKIE_SAMESITE must be lax, strict, or none")
        return lowered

    @property
    def cors_origins_list(self) -> List[str]:
        raw = self.cors_origins.strip()
        if not raw:
            return ["http://127.0.0.1:5173"]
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
