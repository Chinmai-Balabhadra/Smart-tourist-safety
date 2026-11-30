# Step 8.2 — Multi-Agent Architecture

```mermaid
flowchart TD
    U[Authenticated Tourist] --> G[Guardrail Node]
    G -->|Blocked / Out-of-Scope| E1[End]
    G -->|Direct 112 Inquiry| D112[Deterministic 112 Node] --> E1
    G -->|Allowed| S[Supervisor Agent - Gemini Structured Output]
    S --> R{Route Next Agent}
    R -->|safety_agent| SA[Safety Agent - ReAct Loop] --> R
    R -->|knowledge_agent| KA[Knowledge Agent - ReAct Loop] --> R
    R -->|incident_support_agent| IA[Incident Support Agent - ReAct Loop] --> R
    R -->|All Done / Budget Reached| SY[Synthesizer & Citation Validator] --> E2[Persist Sanitized agent_logs & Return]
```

Implemented in [multi_agent_service.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/services/multi_agent_service.py) using `langgraph.graph.StateGraph`.
