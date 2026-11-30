import assert from "node:assert/strict";
import test from "node:test";

import {
  AGENT_STARTER_QUESTIONS,
  ASSISTANT_MODES,
  formatAgentLabel,
} from "../src/utils/assistant.js";
import {
  fetchAdminAgentLogs,
  fetchAdminAgentSummary,
  fetchAgentsStatus,
  fetchAgentTools,
  sendAgentChat,
  setUnauthorizedHandler,
} from "../src/services/api.js";

test("Module 8 assistant mode options, starter questions, and agent labels work cleanly", () => {
  assert.equal(ASSISTANT_MODES.length, 2);
  assert.equal(ASSISTANT_MODES[0].value, "rag");
  assert.equal(ASSISTANT_MODES[1].value, "agent");
  assert.equal(AGENT_STARTER_QUESTIONS.length, 6);
  assert.equal(formatAgentLabel("safety_agent"), "Safety Agent");
  assert.equal(formatAgentLabel("knowledge_agent"), "Knowledge Agent");
  assert.equal(formatAgentLabel("incident_support_agent"), "Incident Support Agent");
});

test("Module 8 agent API calls enforce credentials, CSRF headers, and 401 unauthorized clearing", async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const calls = [];
  let unauthorizedTriggered = false;

  globalThis.document = { cookie: "sts_csrf_token=m8-csrf-token" };
  setUnauthorizedHandler(() => {
    unauthorizedTriggered = true;
  });

  try {
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, init });
      if (url.endsWith("/agents/status")) {
        return new Response(JSON.stringify({ langgraph_ready: true }), { status: 200 });
      }
      if (url.endsWith("/agents/tools")) {
        return new Response(JSON.stringify({ total_tools: 8, tools: [] }), { status: 200 });
      }
      if (url.includes("/admin/agents/logs")) {
        return new Response(JSON.stringify({ detail: "Auth required" }), { status: 401 });
      }
      if (url.endsWith("/admin/agents/summary")) {
        return new Response(JSON.stringify({ total_executions: 3 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          execution_id: "AGT-123456",
          answer: "Current weather is Clear (15°C).",
          status: "ok",
          selected_agents: ["safety_agent"],
          tool_summaries: [
            { tool_name: "get_weather", agent_name: "safety_agent", status: "ok", summary: "OK" },
          ],
          partial_result: false,
          is_emergency: false,
        }),
        { status: 200 },
      );
    };

    const st = await fetchAgentsStatus();
    assert.equal(st.ok, true);

    const tl = await fetchAgentTools();
    assert.equal(tl.ok, true);

    const chat = await sendAgentChat({
      question: "What is the current weather at my selected location?",
      history: [],
      location_context: {
        latitude: 32.2432,
        longitude: 77.1892,
        location_source: "simulation",
        is_demo: true,
      },
    });
    assert.equal(chat.ok, true);
    assert.equal(chat.data.execution_id, "AGT-123456");

    const chatCall = calls.find((c) => c.url.endsWith("/agents/chat"));
    assert.equal(chatCall.init.credentials, "include");
    assert.equal(chatCall.init.headers["X-CSRF-Token"], "m8-csrf-token");

    const sum = await fetchAdminAgentSummary();
    assert.equal(sum.ok, true);

    const logs = await fetchAdminAgentLogs({ page: 1, pageSize: 5 });
    assert.equal(logs.status, 401);
    assert.equal(unauthorizedTriggered, true);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
    setUnauthorizedHandler(null);
  }
});
