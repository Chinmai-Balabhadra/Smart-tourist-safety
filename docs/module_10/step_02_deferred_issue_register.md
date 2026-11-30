# Step 10.2 — Consolidated Deferred-Issue Register (Modules 1–9)

1. **Repeated `[DEMO]` Prefixes (Module 9):** Resolved by stripping duplicate `[DEMO]` from zone names in `notify_geofence_events` and checking existing prefix in UI (`9e38df0`).
2. **Unread Counter Sync (`11 -> 9`, Module 9):** Resolved by returning authoritative `unread_count` from `PATCH /api/v1/notifications/{id}/read` and removing optimistic `prev - 1` (`9e38df0`).
3. **Stale Admin Incident Metrics After SOS (Module 9):** Resolved via debounced DB-only refresh in `AdminDashboardPage.jsx` on incoming `incident_reported` notifications (`9e38df0`).
4. **Historical vs Current Location Risk (Module 9):** Resolved in `TouristDashboardPage.jsx` by displaying saved destination/timestamp/provenance and flagging unassessed current selections as `Unknown` (`9e38df0`).
5. **Partial-Result Banner When All 5 Tools Succeeded (Module 8):** Resolved in `_run_react_agent` so redundant phrasing turns hitting `llm_budget_exceeded` do not force `partial` when all required tools returned `ok` (`9e38df0`).
6. **Medical Grounding on Cold-Weather Alcohol Guidance (Module 8):** Resolved via explicit physiological grounding instructions in `gemini_service.py` and `multi_agent_service.py` (`9e38df0`).
7. **21/22 Required Tool Coverage in Mocked Eval (Module 8):** Resolved and expanded to `28/28 (100.0%)` (`e3a78e6`).
8. **External-Provider & Academic-Scope Limitations (Accepted):** Intermittent Overpass 504/ConnectError; Gemini free-tier quota limits; non-blocking `sentence-transformers` `FutureWarning`; single-process WebSocket registry; foreground-only browser GPS; no real emergency dispatch.
