# Step 11.4 — Database Migration & Idempotent Ingestion

- **Alembic Migration:** `backend/alembic/versions/0009_add_geofence_provenance.py` (`head`: `0009_add_geofence_provenance`, down revision: `0008_add_notifications`).
- **Added Provenance & Lifecycle Columns on `geofences`:**
  - `source_name`, `source_url`, `source_dataset`, `source_record_id`, `hazard_type`
  - `source_severity`, `source_urgency`, `source_certainty`, `source_status`
  - `restriction_type`, `applicability`, `instructions`, `source_references`
  - `data_timestamp`, `effective_at`, `expires_at` (indexed), `last_synced_at`
  - `is_derived` (`false`), `is_historical` (`false`)
  - Expanded `valid_geofence_category` constraint to include `'permit_required'` and `'other'`.
  - Partial unique index `uq_geofences_source_record` on `(source_dataset, source_record_id)` for idempotent upserts.
- **Sync Audit Table:** `hazard_sync_runs` records every sync run (`status`, `fetched_count`, `inserted_count`, `updated_count`, `expired_count`, `rejected_count`, `detail`, `synced_at`).
- **Existing Records Preserved:** All `8` synthetic demo geofences remain intact and isolated (`is_demo=True`).
- **CLI Ingestion:** `backend/scripts/ingest_hazard_datasets.py` supports `--sync-sachet`, `--geojson`, `--csv`, and `--dry-run`.
