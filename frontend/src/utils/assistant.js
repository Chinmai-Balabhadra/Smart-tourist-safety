export const ASSISTANT_MODES = [
  { value: "rag", label: "Knowledge Assistant (Module 7 RAG)" },
  { value: "agent", label: "Agentic Assistant (Module 8 Multi-Agent)" },
];

export const AGENT_STARTER_QUESTIONS = [
  "What is the current weather at my selected location?",
  "Check the weather, geofences and risk level at my selected location.",
  "Find hospitals and police stations near my selected location.",
  "Check my current weather and risk, explain cold weather precautions, and find nearby hospitals.",
  "What is the status of my reported incident?",
  "What is the emergency number in India?",
];

export function formatAgentLabel(agentName) {
  const labels = {
    supervisor_agent: "Supervisor Agent",
    safety_agent: "Safety Agent",
    knowledge_agent: "Knowledge Agent",
    incident_support_agent: "Incident Support Agent",
  };
  return labels[agentName] || String(agentName || "Agent");
}

export const STARTER_SAFETY_QUESTIONS = [
  "What should I do during a landslide?",
  "How can I stay safe while travelling in cold weather?",
  "What precautions should I take during a flood?",
  "What is the emergency number in India?",
  "What should I do during an earthquake?",
  "How can I prepare for a trekking trip?",
];

export const MAX_CHAT_QUESTION_CHARS = 1000;

export function validateChatQuestion(rawQuestion) {
  const cleaned = String(rawQuestion || "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < 3) {
    return { valid: false, cleaned, error: "Please enter a question (at least 3 characters)." };
  }
  if (cleaned.length > MAX_CHAT_QUESTION_CHARS) {
    return {
      valid: false,
      cleaned,
      error: `Question exceeds maximum length of ${MAX_CHAT_QUESTION_CHARS} characters.`,
    };
  }
  return { valid: true, cleaned, error: "" };
}

export function buildBoundedHistory(messages, maxTurns = 4) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .filter((m) => !m.isWelcome)
    .slice(-maxTurns)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 900),
    }));
}

export function getAssistantStatusMeta(statusData) {
  if (!statusData) {
    return {
      label: "Checking AI Assistant...",
      badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      ready: false,
    };
  }
  if (statusData.faiss_ready && statusData.gemini_configured) {
    return {
      label: "Gemini + FAISS RAG Ready",
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
      ready: true,
    };
  }
  if (statusData.faiss_ready && !statusData.gemini_configured) {
    return {
      label: "Knowledge Base Ready (Gemini Unconfigured)",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      ready: false,
    };
  }
  return {
    label: "Knowledge Base Unavailable",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    ready: false,
  };
}
