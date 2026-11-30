# Step 8.5 — Specialized Agents & Allowlists

Strict per-agent tool allowlists (`AGENT_TOOL_ALLOWLIST`):
- `safety_agent`: `get_location`, `get_weather`, `check_geofence`, `get_risk_level`
- `knowledge_agent`: `search_knowledge_base`
- `incident_support_agent`: `get_location`, `find_hospitals`, `find_police_stations`, `get_incident_status`

Cross-agent or unlisted tool calls are blocked at the `ToolExecutionService` layer before execution.
