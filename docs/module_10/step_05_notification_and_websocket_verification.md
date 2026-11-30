# Step 10.5 — WebSocket & Notification Lifecycle Verification

All core notification & WebSocket behaviors are verified in [test_notifications_and_dashboards.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/tests/test_notifications_and_dashboards.py) and [module9_notifications_dashboards.test.mjs](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/tests/module9_notifications_dashboards.test.mjs):

- **WebSocket Security:** Rejects unauthenticated cookies (`WebSocketDisconnect`), rejects untrusted `Origin` headers, accepts trusted `http://127.0.0.1:5173` with active `AuthenticationSession`, supports `ping`/`pong` + session re-validation, and closes user connections on logout.
- **Persistence & Ownership:** Enforces `recipient_user_id == current_user.id` (`404` cross-user), deduplicates via `uq_notifications_recipient_dedup`, persists read state across refreshes, and returns authoritative `unread_count` on `PATCH /read` (including repeated reads) and `POST /read-all`.
- **Event Integration:** Geofence `entry`/`exit`, SOS submission (`incident_reported` to active admins), and admin status updates (`incident_acknowledged`/`incident_updated`/`incident_resolved` to owner) execute safely without ever failing or duplicating committed SOS records.
- **Reconnection & Polling Fallback:** Bounded exponential backoff (`1s`–`30s`), REST recovery on reconnect, ID-deduplicated toasts, and `20s` polling fallback when WebSocket is disconnected.
- **Academic Scope:** Single-process in-memory `NotificationWebSocketManager` retained (no Redis/Kafka).
