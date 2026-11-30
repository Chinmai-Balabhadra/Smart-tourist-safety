# Module 5 — Step 5.6: GPS and Location Snapshot Integration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Supported Location Provenance Modes

1. **Live GPS (`live_gps`):** Attaches a consented browser coordinate snapshot (`location_consent_given=True`) with optional accuracy and stale-reading (>5 min) warning/confirmation. Never silently triggers background tracking.
2. **Simulation (`simulation`):** Attaches current Module 4 simulation coordinates clearly labeled `simulation` (`is_demo=True`), never represented as actual GPS.
3. **Manual Coordinates (`manual_coordinates`) or Manual Description (`manual_text`):** Supports explicit coordinate entry (`[-90, 90]`, `[-180, 180]`) or textual landmarks.
4. **No Location (`none`):** Allows incident creation without coordinates, displaying `"Location Not Provided"`.

## 2. Snapshot Isolation from Module 4 Sessions

- Incident location snapshots persist on `incidents` independently of `location_sessions`. Stopping Module 4 monitoring clears `location_sessions.latest_geom` without deleting an already submitted incident's authorized snapshot (`test_sos_variants_idempotency_snapshot_isolation_and_ownership`).
