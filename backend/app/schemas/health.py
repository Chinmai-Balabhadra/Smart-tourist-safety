from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    environment: str
    timestamp: datetime


class DatabaseHealthResponse(BaseModel):
    status: str
    database: str
    postgis_available: bool
    postgis_version: Optional[str] = None
    detail: Optional[str] = None
    timestamp: datetime
