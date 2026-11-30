# Module 2 — Step 2.7: SQLAlchemy and Alembic Configuration

**Objective:** Configure SQLAlchemy 2.x + Psycopg 3 and Alembic migrations, implement the foundational `users` table, apply the initial migration, and verify schema consistency.

---

## Work Performed

1. Configured `app/db/base.py` (`DeclarativeBase` with naming conventions) and `app/db/session.py` (`engine`, `SessionLocal`, `get_db()`, `check_database_health()`).
2. Implemented `app/models/user.py` (`users` table matching Module 1 SRS: `id`, `email` unique/indexed, `full_name`, `password_hash`, `role` checked in `('tourist', 'admin')`, `is_active`, `created_at`).
3. Configured `backend/alembic.ini`, `backend/alembic/env.py`, and initial migration `20261130_0001_create_users_table.py`.
4. Added `include_object` filter in `alembic/env.py` excluding PostGIS extension system tables (`spatial_ref_sys`, `geometry_columns`, `geography_columns`, `raster_columns`, `raster_overviews`).
5. Executed `alembic upgrade head`, `alembic current`, and `alembic check` using the `smart_tourist_app` role.

---

## Database Tables Status (Module 1 Architecture Alignment)

- **Implemented in Module 2:** `users` (plus Alembic's `alembic_version` tracking table).
- **Deferred to Future Modules:** `location_sessions`, `geofences`, `geofence_events` (Module 4); `incidents`, `incident_history` (Module 5); `risk_assessments` (Module 6); `knowledge_documents` (Module 7); `agent_logs` (Module 8); `notifications` (Module 9).

---

## Commands Executed & Actual Results

1. `backend\.venv\Scripts\python.exe -m alembic upgrade head` → `Running upgrade  -> 0001_create_users, Create initial users table`
2. `backend\.venv\Scripts\python.exe -m alembic current` → `0001_create_users (head)`
3. `backend\.venv\Scripts\python.exe -m alembic check` → `No new upgrade operations detected.`
4. Pytest `test_live_alembic_schema_and_users_table_consistency` → Verified `users` and `alembic_version` exist with exact expected columns (`PASS`).

---

## Errors Encountered & Corrections Applied

- **PostGIS `spatial_ref_sys` Drift in `alembic check`:** Initial `alembic check` detected PostGIS's built-in `spatial_ref_sys` table as an unmodeled table (`remove_table`). Resolved by adding `POSTGIS_SYSTEM_TABLES` filtering via `include_object` in `backend/alembic/env.py`, after which `alembic check` passed cleanly.

---

## Outstanding Limitations & Status

- Destructive downgrade tests were intentionally not run against the main database.
- **Completion Status:** `COMPLETED`
