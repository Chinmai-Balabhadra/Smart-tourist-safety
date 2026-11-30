# Module 2 — Step 2.5: PostgreSQL Database Setup

**Objective:** Provision the local `smart_tourist_safety` UTF-8 database and dedicated non-superuser role `smart_tourist_app`, and verify live application authentication without exposing credentials.

---

## Work Performed

1. Locally provisioned database `smart_tourist_safety` (host `localhost`, port `5432`, encoding `UTF-8`) and dedicated role `smart_tourist_app` using PostgreSQL 17.12 and pgAdmin 4.
2. Verified role permissions: `Login: true`, `Superuser: false` (`rolsuper = false`), schema `public` usage (`true`), and schema `public` creation (`true`).
3. Configured `backend/.env` locally (ignored by `.gitignore`) with `smart_tourist_app` credentials.
4. Verified live SQLAlchemy + Psycopg 3 authentication and `URL.create()` special-character password handling (`tests/test_config.py`).

---

## Sanitized Configuration Summary

- `DB_HOST=localhost`
- `DB_PORT=5432`
- `DB_NAME=smart_tourist_safety`
- `DB_USER=smart_tourist_app`
- `DB_PASSWORD=[REDACTED — stored locally in ignored backend/.env]`

---

## Commands Executed & Actual Verification Results

1. Live SQLAlchemy/Psycopg query via `smart_tourist_app`:
   - `SELECT current_user, current_database()` → `('smart_tourist_app', 'smart_tourist_safety')`
2. Pytest `test_live_role_is_non_superuser_and_connected_to_project_db`:
   - Confirmed `current_user == 'smart_tourist_app'`, `current_database() == 'smart_tourist_safety'`, and `rolsuper == False` (`PASS`).
3. Pytest `test_special_characters_in_db_password_handled_safely`:
   - Confirmed `URL.create` preserves special characters (`@:/#?&%+=!`) without corrupting URL parsing (`PASS`).

---

## Files Created or Modified

- `backend/.env` (local ignored file; not tracked by Git)
- `backend/tests/test_config.py`, `backend/tests/test_database_integration.py`
- `docs/module_02/step_05_postgresql_database_setup.md`

---

## Errors Encountered & Outstanding Limitations

- None for PostgreSQL role/database connectivity.
- **Completion Status:** `COMPLETED`
