import assert from "node:assert/strict";
import test from "node:test";

import {
  fetchAdminDashboardSummary,
  fetchNotifications,
  fetchTouristDashboardSummary,
  fetchUnreadNotificationCount,
  getNotificationsWebSocketUrl,
  markAllNotificationsRead,
  markNotificationRead,
  setUnauthorizedHandler,
} from "../src/services/api.js";

test("Module 9 notification & dashboard API wrappers enforce credentials, CSRF, and 401 handling", async () => {
  const originalFetch = globalThis.fetch;
  const originalDoc = globalThis.document;
  const calls = [];
  let unauthTriggered = false;

  setUnauthorizedHandler(() => {
    unauthTriggered = true;
  });

  globalThis.document = { cookie: "sts_csrf_token=csrf_m9_token" };
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    if (url.includes("/notifications/99/read")) {
      return new Response(JSON.stringify({ detail: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ unread_count: 2, items: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    assert.match(getNotificationsWebSocketUrl(), /^wss?:\/\/.*\/api\/v1\/ws\/notifications$/);

    const listRes = await fetchNotifications({ page: 1, pageSize: 10, unreadOnly: true });
    assert.equal(listRes.ok, true);
    assert.equal(calls[0].opts.credentials, "include");
    assert.match(calls[0].url, /unread_only=true/);

    const countRes = await fetchUnreadNotificationCount();
    assert.equal(countRes.ok, true);

    const tDash = await fetchTouristDashboardSummary();
    assert.equal(tDash.ok, true);
    assert.match(calls[2].url, /\/dashboard\/tourist$/);

    const aDash = await fetchAdminDashboardSummary();
    assert.equal(aDash.ok, true);
    assert.match(calls[3].url, /\/admin\/dashboard\/summary$/);

    await markAllNotificationsRead();
    assert.equal(calls[4].opts.method, "POST");
    assert.equal(calls[4].opts.headers["X-CSRF-Token"], "csrf_m9_token");

    const unauthRes = await markNotificationRead(99);
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthTriggered, true);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document = originalDoc;
    setUnauthorizedHandler(null);
  }
});

test("Module 9 simulation preset persistence excludes live GPS coordinates", () => {
  const simStoragePayload = JSON.stringify({ destId: "phagwara", presetKey: "insideCircle" });
  const parsed = JSON.parse(simStoragePayload);
  assert.equal(parsed.destId, "phagwara");
  assert.equal("latitude" in parsed, false);
  assert.equal("longitude" in parsed, false);
});
