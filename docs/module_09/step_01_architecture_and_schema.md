# Step 9.1 — Module 9 Architecture, Schema & Integration

## 1. Starting Baseline
- **Git Branch & Commits:** `main` at `b80102d` (Module 8 closure) and `210e018` (Module 8 implementation), clean working tree.
- **Alembic Head (Start -> End):** `0007_add_agent_logs` -> `0008_add_notifications`.
- **Automated Baseline (Start):** `76` backend tests passing, `24` frontend tests passing, Vite production build passing.

## 2. Persistent Notification Schema (`0008_add_notifications`)
Table `notifications` ([notification.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/models/notification.py)):
- `id`, `recipient_user_id` (FK `users.id ON DELETE CASCADE`), `notification_type` (`geofence_entry`, `geofence_exit`, `incident_reported`, `incident_acknowledged`, `incident_updated`, `incident_resolved`), `severity` (`info`, `warning`, `critical`), `title`, `message`, `related_entity_type`, `related_entity_id`, `is_demo`, `is_read`, `deduplication_key`, `created_at`, `read_at`.
- Constraints & Indexes: `uq_notifications_recipient_dedup` (`recipient_user_id`, `deduplication_key`) prevents duplicate notifications on retries/replays; `ix_notifications_recipient_read_created` optimizes unread counts and paginated history.

## 3. Notification REST, Dashboard & WebSocket APIs
- `GET /api/v1/notifications` (paginated, `unread_only` filter)
- `GET /api/v1/notifications/unread-count`
- `PATCH /api/v1/notifications/{notification_id}/read` (CSRF-protected, strict `recipient_user_id` ownership check)
- `POST /api/v1/notifications/read-all` (CSRF-protected)
- `WS /api/v1/ws/notifications` (Origin-validated, `HttpOnly` JWT cookie + active PostgreSQL `AuthenticationSession` verified, multi-tab registry in [websocket_manager.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/websocket_manager.py), closed on logout).
- `GET /api/v1/dashboard/tourist` and `GET /api/v1/admin/dashboard/summary` (strictly DB-backed; zero Gemini/Overpass/OpenWeather calls on dashboard refresh).

## 4. Event Integration & Read-Only AI Preservation
- **Geofencing** ([location.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/location.py)): Committed `entry`/`exit` transitions create `geofence_entry`/`geofence_exit` notifications prefixed `[DEMO]` when `is_demo=True`, deduplicated by `geofence_event:{id}`.
- **SOS & Incidents** ([incidents.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/incidents.py), [admin_incidents.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/admin_incidents.py)): Committed SOS/standard reports notify active administrators (`incident_reported`); admin status transitions notify the incident owner (`incident_acknowledged`, `incident_updated`, `incident_resolved`) in isolated error-safe blocks so notification errors never break or duplicate SOS commits.
- **AI Agents:** All 8 LangChain tools remain strictly read-only and never emit notifications.

## 5. Unified Location Context, UI/UX & Responsive Design
- Centralized [LocationContext.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/context/LocationContext.jsx) shares explicit simulation presets (`sts_sim_preset_v1` in `sessionStorage` — **never** storing live GPS coordinates) and consented live GPS across Tourist Dashboard, Interactive Map, Safety Page, Agentic Assistant, and SOS reporting, clearing state on `Clear Location`, logout, and `401`.
- [NotificationContext.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/context/NotificationContext.jsx), [NotificationBell.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/components/NotificationBell.jsx), and [NotificationToast.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/components/NotificationToast.jsx) implement WebSocket delivery with bounded exponential reconnect backoff (`1s`–`30s`), REST recovery after reconnect, 20s polling fallback, and ID-based toast deduplication.
- Redesigned [TouristDashboardPage.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/pages/TouristDashboardPage.jsx) and tabbed [AdminDashboardPage.jsx](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/frontend/src/pages/AdminDashboardPage.jsx) with deep navy (`bg-slate-900`) navigation, teal primary actions, red reserved for SOS/critical alerts, neutral gray for `Unknown`/missing data, and responsive Tailwind grids across `360px`–`1440px`.
