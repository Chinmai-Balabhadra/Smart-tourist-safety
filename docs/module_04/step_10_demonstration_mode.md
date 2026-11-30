# Module 4 — Step 4.10: Demonstration and Simulation Mode

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Idempotent Synthetic Seed Data (`backend/scripts/seed_demo_geofences.py`)

- Seeds **6 synthetic demonstration geofences** across **3 Indian destinations** (each having 1 circular + 1 polygon zone, labeled `is_demo=True`):
  - **Manali:** `[DEMO] Manali Mall Road Advisory Circle` (`circle`, 350 m) & `[DEMO] Beas Riverbank Caution Zone (Manali)` (`polygon`)
  - **New Delhi:** `[DEMO] Connaught Place Inner Circle Zone` (`circle`, 400 m) & `[DEMO] India Gate Promenade Advisory Zone` (`polygon`)
  - **Phagwara:** `[DEMO] Phagwara Town Transit Demo Circle` (`circle`, 450 m) & `[DEMO] University Gate Corridor Zone (Phagwara)` (`polygon`)
- Verified idempotent execution: Run 1 `inserted=6, skipped=0`; Run 2 `inserted=0, skipped=6`. Preserves existing user accounts and administrator-created zones.

## 2. Simulation Controls & Isolation (`TouristMapPage.jsx`)

- Displays a persistent `SIMULATION MODE — DEMONSTRATION DATA` banner whenever simulation mode is active.
- Supports destination switching (`Manali`, `New Delhi`, `Phagwara`), deterministic preset buttons (`Move Outside Zones`, `Move Inside Circular Geofence`, `Move Inside Polygon Geofence`), manual lat/lon form, click-on-map coordinate updates, and `Reset Session`.
- Switching between `Live GPS` and `Simulation` automatically clears `watchPosition`, stops the previous backend session (`stop_user_active_sessions`), and starts an isolated session so simulation and live events remain strictly separated. Simulated coordinates are never substituted silently for failed GPS fixes.
