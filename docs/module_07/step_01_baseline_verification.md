# Step 7.1 — Baseline Verification

- **Git baseline:** Branch `main`, commit `648f1df` (`docs(module-06): finalize manual verification and module closure`), clean working tree.
- **Python & venv:** Python `3.12.10` in `backend/.venv`.
- **PostgreSQL & PostGIS:** PostgreSQL `17.12` on `x86_64-windows`, PostGIS `3.6 USE_GEOS=1 USE_PROJ=1 USE_STATS=1`.
- **Alembic revision:** `0005_add_risk_assessments (head)` (`alembic check` -> `No new upgrade operations detected.`).
- **Database table counts (preserved):** `users=2`, `geofences=8`, `incidents=0`, `risk_assessments=1`.
- **Baseline tests:** Backend `52 passed, 1 warning in 11.21s`; Frontend `19 passed`; Production build `120 modules transformed`, `✓ built in 4.92s`.
- **Gemini API key:** Verified present and non-placeholder in `backend/.env` without exposing secret values.
