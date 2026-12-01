# Step 11.6 — Real-World Geofence Alerts & Notifications

- **Strict Real-vs-Demo Isolation:** `evaluate_position_against_geofences` in [geofence_service.py](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473-v1/backend/app/services/geofence_service.py) filters `Geofence.is_demo == (session_obj.mode == "simulation")` and excludes expired (`expires_at <= now`), future (`effective_at > now`), and cancelled (`source_status IN ('Cancelled', 'Expired')`) zones.
- **No Movement Alerts on Search/Map Click:** Searching a destination or clicking a map point updates `LocationContext` for informational map/weather/facility/AI lookups only; it never submits a GPS movement fix to `evaluate_position_against_geofences`.
- **Consented Foreground GPS Only:** Live GPS monitoring requires explicit user consent, respects the `150 m` accuracy threshold (`uncertain_boundary`), prevents duplicate entry alerts via `location_session_memberships`, and stops cleanly on `Stop Monitoring` or logout.
- **Notifications:** Reuses `notification_service.py` and WebSocket delivery without auto-submitting SOS reports.
