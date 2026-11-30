# Step 7.12 — Safety Guardrails

Implemented in [guardrail_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/guardrail_service.py):

- **Input screening:** Rejects empty (< 3 chars) or overly long (> 1000 chars) inputs (`invalid_input`), prompt injection / instruction-override attempts (`blocked_guardrail`), internal secret/config exfiltration attempts (`blocked_guardrail`), and unrelated out-of-scope tasks (`out_of_scope`).
- **Emergency handling:** Detects immediate emergency queries and prepends the verified Indian emergency helpline (`112`) while clarifying that the AI assistant cannot dispatch emergency services and reminding users of the independent SOS feature.
- **Output screening:** Strips fabricated `[S#]` citations and redacts any secret-like patterns (`AIza...`, `GEMINI_API_KEY=...`).
- **Privacy & scope:** Never sends live GPS coordinates, user credentials, or incident records to Gemini, and never modifies SOS or incident records.
