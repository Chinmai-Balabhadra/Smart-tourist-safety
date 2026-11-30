# Step 8.8 — Database Model & Sanitized Execution Logging

- **Model & Migration:** [agent_log.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/models/agent_log.py) (`agent_logs` table) and non-destructive Alembic migration `0007_add_agent_logs`.
- **Logging Service:** [agent_logging_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/agent_logging_service.py) persists `execution_id`, `user_id`, `selected_agents_json`, `executed_tools_json`, `tool_summaries_json`, `status`, `tool_call_count`, `duration_ms`, `model_id`, `location_mode`, and `error_category`.
- **Privacy Guarantee:** Never stores raw user prompts, raw LLM answers, precise GPS coordinates, private reasoning, or API keys.
