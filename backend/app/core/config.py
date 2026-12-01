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

    openweather_api_key: str = Field(default="", alias="OPENWEATHER_API_KEY")
    openweather_base_url: str = Field(
        default="https://api.openweathermap.org/data/2.5/weather",
        alias="OPENWEATHER_BASE_URL",
    )
    openweather_timeout_seconds: float = Field(default=10.0, alias="OPENWEATHER_TIMEOUT_SECONDS")
    weather_cache_ttl_seconds: int = Field(default=600, alias="WEATHER_CACHE_TTL_SECONDS")

    overpass_api_url: str = Field(
        default="https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        alias="OVERPASS_API_URL",
    )
    overpass_timeout_seconds: float = Field(default=15.0, alias="OVERPASS_TIMEOUT_SECONDS")
    overpass_user_agent: str = Field(
        default="SmartTouristSafetyAcademicPOC/0.6.0 (CSE473-BTech-Project)",
        alias="OVERPASS_USER_AGENT",
    )
    overpass_fallback_urls: str = Field(
        default="https://overpass-api.de/api/interpreter",
        alias="OVERPASS_FALLBACK_URLS",
        description=(
            "Comma-separated list of Overpass API endpoints tried in order when the primary fails. "
            "Set to empty string to disable fallback."
        ),
    )
    facilities_demo_fallback_enabled: bool = Field(
        default=False,
        alias="FACILITIES_DEMO_FALLBACK_ENABLED",
        description=(
            "Optional offline demonstration facility dataset fallback when all live Overpass "
            "providers are unreachable. Clearly labelled as offline demo data."
        ),
    )

    @property
    def overpass_fallback_urls_list(self) -> list[str]:
        """Return the fallback URL list split from the comma-separated string."""
        return [u.strip() for u in self.overpass_fallback_urls.split(",") if u.strip()]
    facilities_cache_ttl_seconds: int = Field(default=900, alias="FACILITIES_CACHE_TTL_SECONDS")
    facilities_default_radius_meters: int = Field(
        default=5000,
        alias="FACILITIES_DEFAULT_RADIUS_METERS",
    )
    facilities_max_radius_meters: int = Field(
        default=10000,
        alias="FACILITIES_MAX_RADIUS_METERS",
    )

    # Module 11: NDMA Sachet CAP real-world alert synchronization
    sachet_rss_url: str = Field(
        default="https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml",
        alias="SACHET_RSS_URL",
    )
    sachet_sync_enabled: bool = Field(default=True, alias="SACHET_SYNC_ENABLED")
    sachet_auto_sync_enabled: bool = Field(default=True, alias="SACHET_AUTO_SYNC_ENABLED")
    sachet_sync_interval_seconds: int = Field(default=900, alias="SACHET_SYNC_INTERVAL_SECONDS")
    sachet_request_timeout_seconds: float = Field(default=12.0, alias="SACHET_REQUEST_TIMEOUT_SECONDS")
    sachet_max_alerts_per_sync: int = Field(default=20, alias="SACHET_MAX_ALERTS_PER_SYNC")

    # Module 7 — Gemini AI & RAG Configuration
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")
    gemini_timeout_seconds: float = Field(default=20.0, alias="GEMINI_TIMEOUT_SECONDS")
    gemini_max_output_tokens: int = Field(default=650, alias="GEMINI_MAX_OUTPUT_TOKENS")
    gemini_temperature: float = Field(default=0.2, alias="GEMINI_TEMPERATURE")
    rag_top_k: int = Field(default=4, alias="RAG_TOP_K")
    rag_chunk_size: int = Field(default=200, alias="RAG_CHUNK_SIZE")
    rag_chunk_overlap: int = Field(default=35, alias="RAG_CHUNK_OVERLAP")
    rag_embedding_model: str = Field(
        default="sentence-transformers/all-MiniLM-L6-v2",
        alias="RAG_EMBEDDING_MODEL",
    )
    rag_similarity_threshold: float = Field(default=0.42, alias="RAG_SIMILARITY_THRESHOLD")
    assistant_rate_limit_max_requests: int = Field(
        default=12,
        alias="ASSISTANT_RATE_LIMIT_MAX_REQUESTS",
    )
    assistant_rate_limit_window_seconds: int = Field(
        default=60,
        alias="ASSISTANT_RATE_LIMIT_WINDOW_SECONDS",
    )

    # Module 8 — ReAct & Multi-Agent System Limits
    agent_max_tool_calls: int = Field(default=6, alias="AGENT_MAX_TOOL_CALLS")
    agent_max_iterations_per_agent: int = Field(default=3, alias="AGENT_MAX_ITERATIONS_PER_AGENT")
    agent_max_agents_per_request: int = Field(default=3, alias="AGENT_MAX_AGENTS_PER_REQUEST")
    agent_max_llm_calls: int = Field(default=6, alias="AGENT_MAX_LLM_CALLS")
    agent_per_tool_timeout_seconds: float = Field(default=15.0, alias="AGENT_PER_TOOL_TIMEOUT_SECONDS")
    agent_overall_deadline_seconds: float = Field(default=40.0, alias="AGENT_OVERALL_DEADLINE_SECONDS")
    agent_rate_limit_max_requests: int = Field(default=10, alias="AGENT_RATE_LIMIT_MAX_REQUESTS")
    agent_rate_limit_window_seconds: int = Field(default=60, alias="AGENT_RATE_LIMIT_WINDOW_SECONDS")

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
    def is_openweather_configured(self) -> bool:
        stripped = self.openweather_api_key.strip()
        upper = stripped.upper()
        return bool(
            stripped
            and "DEFERRED" not in upper
            and "REPLACE" not in upper
            and "CHANGE_ME" not in upper
            and "YOUR_" not in upper
            and "PLACEHOLDER" not in upper
        )

    @property
    def is_gemini_configured(self) -> bool:
        stripped = self.gemini_api_key.strip()
        upper = stripped.upper()
        return bool(
            stripped
            and len(stripped) >= 16
            and "DEFERRED" not in upper
            and "REPLACE" not in upper
            and "CHANGE_ME" not in upper
            and "YOUR_" not in upper
            and "PLACEHOLDER" not in upper
        )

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
