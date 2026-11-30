# Step 8.4 — LangChain Tool Registry (8 Read-Only Tools)

Implemented in [agent_tools.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/agent_tools.py):
1. `get_location`: Authorized location from active DB `LocationSession` or validated client context (never exposes raw lat/lon to Gemini).
2. `get_weather`: Reuses `weather_service.get_current_weather`.
3. `find_hospitals`: Reuses `facilities_service.search_nearby_facilities(category="hospital")` with disclaimer.
4. `find_police_stations`: Reuses `facilities_service.search_nearby_facilities(category="police")`.
5. `check_geofence`: Pure read-only PostGIS `query_active_geofences_containing_point`.
6. `get_risk_level`: Pure read-only `evaluate_risk_read_only` (never writes to `risk_assessments`).
7. `search_knowledge_base`: Reuses Module 7 `rag_service.retrieve`.
8. `get_incident_status`: Queries `Incident` filtered strictly by `Incident.user_id == ctx.user_id`.
