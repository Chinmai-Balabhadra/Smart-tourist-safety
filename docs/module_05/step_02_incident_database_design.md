# Module 5 — Step 5.2: Incident Database Design

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Table 1: `incidents`

- **Identity & References:** `id` (`Integer` PK), `incident_ref` (`String(32)`, unique, indexed, format `STS-YYYYMMDD-XXXXXXXX`).
- **Ownership & Idempotency:** `user_id` (`ForeignKey("users.id", ondelete="CASCADE")`), `idempotency_key` (`String(128)`), `request_fingerprint` (`String(64)` SHA-256), enforced with `UniqueConstraint("user_id", "idempotency_key", name="uq_incidents_user_idempotency_key")`.
- **Classification & State:** `report_mode` (`sos` | `standard`), `category`, `title`, `description`, `priority` (`Low` | `Moderate` | `High` | `Critical`), `status` (`Reported` | `Acknowledged` | `In Progress` | `Resolved`), `latest_admin_note`, `is_demo`.
- **Optional Location Snapshot & Provenance:** `latitude`, `longitude`, `location_geom` (`Geometry(POINT, 4326)` with GIST index `idx_incidents_location_geom`), `accuracy_m`, `location_label`, `location_source` (`live_gps` | `simulation` | `manual_coordinates` | `manual_text` | `none`), paired coordinate check constraint (`valid_incident_coordinates_pair`).
- **Timestamps (UTC):** `created_at`, `updated_at`, `resolved_at`.

## 2. Table 2: `incident_history`

- Append-only status audit table: `id`, `incident_id` (`ForeignKey("incidents.id", ondelete="CASCADE")`), `previous_status`, `new_status`, `actor_user_id` (`ForeignKey("users.id", ondelete="SET NULL")`), `note`, and timezone-aware `created_at`.
