# Step 8.7 — ReAct Execution Workflow & Limits

Configured in [config.py](file:///C:/Users/ASUS/OneDrive\Desktop\Project-473\backend\app\core\config.py):
- `AGENT_MAX_TOOL_CALLS=6`
- `AGENT_MAX_ITERATIONS_PER_AGENT=3`
- `AGENT_MAX_AGENTS_PER_REQUEST=3`
- `AGENT_MAX_LLM_CALLS=6`
- `AGENT_PER_TOOL_TIMEOUT_SECONDS=15.0`
- `AGENT_OVERALL_DEADLINE_SECONDS=40.0` (aligned with `45000 ms` frontend timeout)
- `AGENT_RATE_LIMIT_MAX_REQUESTS=10` per `60s` per user
- In-request duplicate tool-call prevention (`duplicate_cache`)
