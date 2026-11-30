from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class WeatherCurrentResponse(BaseModel):
    """Normalized metric OpenWeatherMap current conditions response."""

    available: bool
    stale: bool = False
    cached: bool = False
    provider_status: str
    location_name: Optional[str] = None
    country_code: Optional[str] = None
    temperature_c: Optional[float] = None
    feels_like_c: Optional[float] = None
    temp_min_c: Optional[float] = None
    temp_max_c: Optional[float] = None
    humidity_pct: Optional[int] = None
    pressure_hpa: Optional[int] = None
    weather_condition: Optional[str] = None
    weather_description: Optional[str] = None
    weather_code: Optional[int] = None
    weather_icon: Optional[str] = None
    wind_speed_ms: Optional[float] = None
    wind_deg: Optional[int] = None
    visibility_m: Optional[int] = None
    cloud_pct: Optional[int] = None
    rain_1h_mm: Optional[float] = None
    snow_1h_mm: Optional[float] = None
    observed_at: Optional[datetime] = None
    retrieved_at: Optional[datetime] = None
    attribution: str = "Weather data © OpenWeatherMap (Current Weather API 2.5)"
    detail: Optional[str] = None
