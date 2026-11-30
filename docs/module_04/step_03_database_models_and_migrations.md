# Module 4 — Step 4.3: Database Models and Alembic Migration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. ORM Models (`backend/app/models/`)

1. **`geofences` (`geofence.py` — `Geofence`)**:
   - Supports `circle` (`center_geom` `Geometry(POINT, 4326)`, `radius_m` bounded `(0, 50000]`, `polygon_geom IS NULL`) and `polygon` (`polygon_geom` `Geometry(POLYGON, 4326)`, `center_geom IS NULL`, `radius_m IS NULL`), enforced by database `CheckConstraint`s and GIST spatial indexes (`idx_geofences_center_geom`, `idx_geofences_polygon_geom`).
   - Categorized by `zone_category` (`demonstration`, `caution`, `restricted`, `advisory`) and `severity` (`low`, `moderate`, `high`), with `is_demo`, `is_active`, `destination_label`, `created_by`, `created_at`, `updated_at`.
2. **`location_sessions` (`location_session.py` — `LocationSession`)**:
   - Tracks consent-based `live` or `simulation` sessions (`UUID` primary key `id`, `user_id`, `mode`, `consent_granted`, `latest_geom` `Geometry(POINT, 4326)` with GIST index, `latest_accuracy_m`, `latest_position_at`, `started_at`, `last_updated_at`, `ended_at`, `is_active`).
   - **Privacy Retention Design:** Stores only the latest session fix while active (no historical coordinate breadcrumbs). Explicit `/stop`, mode switching, and `/auth/logout` set `is_active=False` and clear `latest_geom = NULL` and `latest_accuracy_m = NULL`.
3. **`location_session_memberships` (`location_session.py` — `LocationSessionMembership`)**:
   - Supporting per-session, per-geofence state table (`UniqueConstraint(location_session_id, geofence_id)`) tracking `is_inside`, `consecutive_outside_count` (live GPS hysteresis), `entered_at`, and `updated_at`. Enables independent overlapping-zone evaluation and transaction-safe state transitions.
4. **`geofence_events` (`geofence_event.py` — `GeofenceEvent`)**:
   - Stores discrete `entry` / `exit` events (`id`, `user_id`, `location_session_id`, `geofence_id` with `ON DELETE RESTRICT`, `event_type`, `mode`, optional `accuracy_m`, `created_at`). No precise event coordinates are stored.

## 2. Migration Verification

- Revision: `0003_add_geofences_location` (`backend/alembic/versions/0003_add_geofences_location_add_geofences_location_sessions_events.py`), revising `0002_add_auth_sessions`.
- `alembic upgrade head` -> `0003_add_geofences_location (head)`.
- `alembic check` -> `No new upgrade operations detected.`
- `test_live_alembic_schema_and_users_table_consistency` passed verifying all tables while preserving existing `users` (`1` active `admin`, `1` active `tourist`).
