import asyncio
import logging
from threading import Lock
from typing import Any, Dict, Optional, Set

from fastapi import WebSocket


logger = logging.getLogger(__name__)


class NotificationWebSocketManager:
    """Single-process in-memory WebSocket connection registry keyed by authenticated user_id."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._connections: Dict[int, Set[WebSocket]] = {}
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        self._loop = asyncio.get_running_loop()
        await websocket.accept()
        with self._lock:
            self._connections.setdefault(user_id, set()).add(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        with self._lock:
            sockets = self._connections.get(user_id)
            if not sockets:
                return
            sockets.discard(websocket)
            if not sockets:
                self._connections.pop(user_id, None)

    def active_connection_count(self, user_id: Optional[int] = None) -> int:
        with self._lock:
            if user_id is not None:
                return len(self._connections.get(user_id, ()))
            return sum(len(s) for s in self._connections.values())

    async def broadcast_to_user(self, user_id: int, payload: Dict[str, Any]) -> None:
        with self._lock:
            sockets = list(self._connections.get(user_id, ()))
        if not sockets:
            return
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)

    async def close_user_connections(self, user_id: int, code: int = 1000, reason: str = "Logged out") -> None:
        with self._lock:
            sockets = list(self._connections.pop(user_id, set()))
        for ws in sockets:
            try:
                await ws.close(code=code, reason=reason)
            except Exception:
                pass

    def broadcast_to_user_sync(self, user_id: int, payload: Dict[str, Any]) -> None:
        """Thread-safe helper allowing synchronous FastAPI endpoints to push WS events after DB commit."""
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        try:
            running = asyncio.get_running_loop()
            if running is loop:
                loop.create_task(self.broadcast_to_user(user_id, payload))
                return
        except RuntimeError:
            pass
        try:
            asyncio.run_coroutine_threadsafe(self.broadcast_to_user(user_id, payload), loop)
        except Exception as exc:
            logger.debug("WebSocket sync dispatch skipped (%s)", type(exc).__name__)


notification_ws_manager = NotificationWebSocketManager()
