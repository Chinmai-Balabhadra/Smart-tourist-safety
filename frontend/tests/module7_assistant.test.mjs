import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";

import {
  buildBoundedHistory,
  getAssistantStatusMeta,
  STARTER_SAFETY_QUESTIONS,
  validateChatQuestion,
} from "../src/utils/assistant.js";
import {
  fetchAdminKnowledgeSummary,
  fetchAssistantKnowledgeBase,
  fetchAssistantStatus,
  sendAssistantChat,
  setUnauthorizedHandler,
} from "../src/services/api.js";

test("assistant question validation, starter prompts, and bounded history work cleanly", () => {
  assert.equal(STARTER_SAFETY_QUESTIONS.length, 6);

  assert.equal(validateChatQuestion("ab").valid, false);
  assert.equal(validateChatQuestion("x".repeat(1001)).valid, false);
  assert.equal(validateChatQuestion("What should I do during a landslide?").valid, true);

  const msgs = [
    { role: "assistant", content: "Welcome", isWelcome: true },
    { role: "user", content: "Q1" },
    { role: "assistant", content: "A1" },
    { role: "user", content: "Q2" },
    { role: "assistant", content: "A2" },
    { role: "user", content: "Q3" },
  ];
  const bounded = buildBoundedHistory(msgs, 4);
  assert.equal(bounded.length, 4);
  assert.equal(bounded[0].content, "A1");
  assert.equal(bounded[3].content, "Q3");

  assert.equal(getAssistantStatusMeta(null).ready, false);
  assert.equal(
    getAssistantStatusMeta({ faiss_ready: true, gemini_configured: true }).ready,
    true,
  );
  assert.equal(
    getAssistantStatusMeta({ faiss_ready: true, gemini_configured: false }).ready,
    false,
  );
});

test("Module 7 API calls enforce credentials, CSRF headers, and 401 unauthorized clearing", async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const calls = [];
  let unauthorizedTriggered = false;

  globalThis.document = { cookie: "sts_csrf_token=m7-csrf-token" };
  setUnauthorizedHandler(() => {
    unauthorizedTriggered = true;
  });

  try {
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, init });
      if (url.endsWith("/assistant/status")) {
        return new Response(JSON.stringify({ faiss_ready: true }), { status: 200 });
      }
      if (url.endsWith("/assistant/knowledge-base")) {
        return new Response(JSON.stringify({ documents: [] }), { status: 200 });
      }
      if (url.endsWith("/admin/knowledge-base/summary")) {
        return new Response(JSON.stringify({ detail: "Auth required" }), { status: 401 });
      }
      return new Response(JSON.stringify({ answer: "Ok", status: "ok" }), { status: 200 });
    };

    const st = await fetchAssistantStatus();
    assert.equal(st.ok, true);

    const kb = await fetchAssistantKnowledgeBase();
    assert.equal(kb.ok, true);

    const chat = await sendAssistantChat({
      question: "What should I do during a flood?",
      history: [],
    });
    assert.equal(chat.ok, true);
    const chatCall = calls.find((c) => c.url.endsWith("/assistant/chat"));
    assert.equal(chatCall.init.credentials, "include");
    assert.equal(chatCall.init.headers["X-CSRF-Token"], "m7-csrf-token");

    const adm = await fetchAdminKnowledgeSummary();
    assert.equal(adm.status, 401);
    assert.equal(unauthorizedTriggered, true);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
    setUnauthorizedHandler(null);
  }
});

test("Markdown rendering formats headings/lists safely and blocks XSS/unsafe links", () => {
  const md = [
    "## Landslide Precautions",
    "",
    "- **Evacuate** immediately [S1]",
    "- *Stay alert* for cracks",
    "- [Unsafe Link](javascript:alert(1))",
    "- <script>alert('xss')</script>",
  ].join("\n");

  const safeUrlTransform = (url) => {
    try {
      const p = new URL(url);
      return p.protocol === "http:" || p.protocol === "https:" ? p.href : "";
    } catch {
      return "";
    }
  };

  const html = renderToStaticMarkup(
    React.createElement(ReactMarkdown, { urlTransform: safeUrlTransform }, md),
  );
  assert.match(html, /<h2>Landslide Precautions<\/h2>/);
  assert.match(html, /<strong>Evacuate<\/strong>/);
  assert.match(html, /<em>Stay alert<\/em>/);
  assert.match(html, /\[S1\]/);
  assert.doesNotMatch(html, /javascript:alert/);
  assert.doesNotMatch(html, /<script>/);
});
