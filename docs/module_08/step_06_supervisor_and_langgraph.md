# Step 8.6 — Supervisor & LangGraph Orchestration

- `Supervisor` calls `gemini-3.5-flash-lite` with `response_mime_type="application/json"` and `SupervisorRoutePlan` schema to select 1–3 specialized agents.
- If Gemini is unconfigured or rate-limited, `_deterministic_fallback_route()` provides bounded fallback routing and sets `partial_result=True`.
- Conditional edges (`after_guardrail`, `route_next_agent`) enforce bounded transitions, deadlines, and iteration limits.
