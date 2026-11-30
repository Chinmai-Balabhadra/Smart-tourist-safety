import assert from "node:assert/strict";
import test from "node:test";

import {
  API_BASE_URL,
  fetchAdminUsers,
  fetchCurrentUser,
  fetchOwnProfile,
  loginUser,
  setUnauthorizedHandler,
  updateOwnProfile,
} from "../src/services/api.js";

function withMockedGlobals(fetchHandler, cookieString, fn) {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  globalThis.fetch = fetchHandler;
  globalThis.document = { cookie: cookieString };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = originalFetch;
      globalThis.document = originalDocument;
      setUnauthorizedHandler(null);
    });
}

test("standardized API base URL defaults to 127.0.0.1 and includes credentials", async () => {
  assert.equal(API_BASE_URL, "http://127.0.0.1:8000/api/v1");

  const capturedCalls = [];
  await withMockedGlobals(
    async (url, init) => {
      capturedCalls.push({ url, init });
      return new Response(JSON.stringify({ id: 1, role: "tourist" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    "",
    async () => {
      const meRes = await fetchCurrentUser();
      const profRes = await fetchOwnProfile();
      assert.equal(meRes.ok, true);
      assert.equal(profRes.ok, true);
    },
  );

  assert.equal(capturedCalls.length, 2);
  for (const call of capturedCalls) {
    assert.ok(call.url.startsWith("http://127.0.0.1:8000/api/v1/"));
    assert.equal(call.init.credentials, "include");
  }
});

test("HTTP 401 on protected endpoints clears stale auth state via unauthorized handler", async () => {
  let clearedCount = 0;
  setUnauthorizedHandler(() => {
    clearedCount += 1;
  });

  await withMockedGlobals(
    async (url) => {
      if (url.endsWith("/auth/login")) {
        return new Response(JSON.stringify({ detail: "Invalid email or password." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ detail: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    },
    "",
    async () => {
      // Login 401 must NOT trigger session-cleared handler
      const badLogin = await loginUser({ email: "a@example.com", password: "wrong" });
      assert.equal(badLogin.status, 401);
      assert.equal(clearedCount, 0);

      // Protected /users/me 401 clears stale authenticated state
      const profRes = await fetchOwnProfile();
      assert.equal(profRes.status, 401);
      assert.equal(clearedCount, 1);

      // Protected /admin/users 401 also clears stale authenticated state
      const adminRes = await fetchAdminUsers(1, 10);
      assert.equal(adminRes.status, 401);
      assert.equal(clearedCount, 2);

      // Restoring via /auth/me 401 clears stale authenticated state
      const meRes = await fetchCurrentUser();
      assert.equal(meRes.status, 401);
      assert.equal(clearedCount, 3);
    },
  );
});

test("state-changing PATCH /users/me attaches X-CSRF-Token cookie header and credentials", async () => {
  const captured = [];
  await withMockedGlobals(
    async (url, init) => {
      captured.push({ url, init });
      return new Response(JSON.stringify({ id: 7, full_name: "Updated Explorer" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    "sts_csrf_token=csrf_test_token_123",
    async () => {
      const res = await updateOwnProfile({ full_name: "Updated Explorer" });
      assert.equal(res.ok, true);
      assert.equal(res.data.full_name, "Updated Explorer");
    },
  );

  assert.equal(captured.length, 1);
  assert.equal(captured[0].url, "http://127.0.0.1:8000/api/v1/users/me");
  assert.equal(captured[0].init.method, "PATCH");
  assert.equal(captured[0].init.credentials, "include");
  assert.equal(captured[0].init.headers["X-CSRF-Token"], "csrf_test_token_123");
});
