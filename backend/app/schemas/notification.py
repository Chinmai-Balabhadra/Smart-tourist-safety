from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict


NotificationType = Literal[
    "geofence_entry",
    "geofence_exit",
    "incident_reported",
    "incident_acknowledged",
    "incident_updated",
    "incident_resolved",
]
NotificationSeverity = Literal["info", "warning", "critical"]


class NotificationItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    recipient_user_id: int
    notification_type: str
    severity: str
    title: str
    message: str
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    is_demo: bool
    is_read: bool
    created_at: datetime
    read_at: Optional[datetime] = None


class NotificationReadResponse(NotificationItemResponse):
    unread_count: int


class NotificationListResponse(BaseModel):
    items: List[NotificationItemResponse]
    total: int
    unread_count: int
    page: int
    page_size: int


class UnreadCountResponse(BaseModel):
    unread_count: int


class MarkAllReadResponse(BaseModel):
    updated_count: int
    unread_count: int
