import assert from "node:assert/strict";
import test from "node:test";

import {
  API_BASE_URL,
  fetchBackendHealth,
  fetchDatabaseHealth,
} from "../src/services/api.js";
import {
  mapBackendHealthResponse,
  mapDatabaseHealthResponse,
} from "../src/utils/healthStatus.js";

function withMockedFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

test("maps valid FastAPI /health and /health/db responses without undefined", async () => {
  await withMockedFetch(
    async (url) => {
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({
            status: "ok",
            app_name: "Smart Tourist Safety Monitoring & Incident Response System",
            version: "0.2.0",
            environment: "development",
            timestamp: "2026-11-30T12:10:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/health/db")) {
        return new Response(
          JSON.stringify({
            status: "ok",
            database: "connected",
            postgis_available: true,
            postgis_version: "3.6.2",
            detail: null,
            timestamp: "2026-11-30T12:10:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
    async () => {
      const [backendRes, dbRes] = await Promise.all([
        fetchBackendHealth(),
        fetchDatabaseHealth(),
      ]);
      const backendCard = mapBackendHealthResponse(backendRes, API_BASE_URL);
      const dbCard = mapDatabaseHealthResponse(dbRes);

      assert.equal(backendCard.badgeTone, "connected");
      assert.equal(backendCard.statusLabel, "Backend connected");
      assert.match(
        backendCard.detail,
        /Smart Tourist Safety Monitoring & Incident Response System \(v0\.2\.0\)/,
      );
      assert.match(backendCard.meta, /Environment: development/);
      assert.match(backendCard.meta, /Checked at /);
      assert.doesNotMatch(`${backendCard.detail} ${backendCard.meta}`, /undefined/);

      assert.equal(dbCard.badgeTone, "connected");
      assert.equal(dbCard.statusLabel, "Database connected");
      assert.equal(dbCard.detail, "PostgreSQL connected. PostGIS 3.6.2 active.");
      assert.doesNotMatch(dbCard.meta, /PostGIS full:/);
      assert.doesNotMatch(`${dbCard.detail} ${dbCard.meta}`, /undefined/);
    },
  );
});

test("displays optional postgis_full_version only when backend provides it", () => {
  const withFull = mapDatabaseHealthResponse({
    ok: true,
    status: 200,
    data: {
      status: "ok",
      database: "connected",
      postgis_available: true,
      postgis_version: "3.6.2",
      postgis_full_version: 'POSTGIS="3.6.2"',
      detail: null,
      timestamp: "2026-11-30T12:10:00Z",
    },
  });
  assert.equal(withFull.badgeTone, "connected");
  assert.match(withFull.meta, /PostGIS full: POSTGIS="3\.6\.2"/);

  const withoutFull = mapDatabaseHealthResponse({
    ok: true,
    status: 200,
    data: {
      status: "ok",
      database: "connected",
      postgis_available: true,
      postgis_version: "3.6.2",
      detail: null,
      timestamp: "2026-11-30T12:10:00Z",
    },
  });
  assert.doesNotMatch(withoutFull.meta, /PostGIS full:/);
});

test("handles unavailable, warning, malformed, and recovery states without false greens", async () => {
  const unavailableBackend = mapBackendHealthResponse(
    { ok: false, status: 0, data: null, error: "Network error" },
    API_BASE_URL,
  );
  assert.equal(unavailableBackend.badgeTone, "unavailable");
  assert.equal(unavailableBackend.statusLabel, "Backend unavailable");
  assert.equal(unavailableBackend.detail, "Network error");

  const malformedOk = mapBackendHealthResponse(
    { ok: true, status: 200, data: { status: "ok" } },
    API_BASE_URL,
  );
  assert.equal(malformedOk.badgeTone, "unavailable");
  assert.doesNotMatch(`${malformedOk.detail} ${malformedOk.meta}`, /undefined/);

  const unavailableDb = mapDatabaseHealthResponse({
    ok: false,
    status: 503,
    data: {
      status: "unavailable",
      database: "unavailable",
      postgis_available: false,
      detail: "Database connection check failed",
    },
  });
  assert.equal(unavailableDb.badgeTone, "unavailable");
  assert.equal(unavailableDb.statusLabel, "Database unavailable");
  assert.equal(unavailableDb.detail, "Database connection check failed");
  assert.equal(unavailableDb.meta, "HTTP 503");

  const missingPostgis = mapDatabaseHealthResponse({
    ok: true,
    status: 200,
    data: {
      status: "ok",
      database: "connected",
      postgis_available: false,
      postgis_version: null,
      detail: "PostgreSQL connected; PostGIS extension not enabled",
      timestamp: "2026-11-30T12:10:00Z",
    },
  });
  assert.equal(missingPostgis.badgeTone, "warning");
  assert.equal(missingPostgis.statusLabel, "PostGIS unavailable");

  // Network outage -> recovery flow via fetchBackendHealth
  let attempt = 0;
  await withMockedFetch(
    async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(
        JSON.stringify({
          status: "ok",
          app_name: "Smart Tourist Safety Monitoring & Incident Response System",
          version: "0.2.0",
          environment: "development",
          timestamp: "2026-11-30T12:11:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
    async () => {
      const outageCard = mapBackendHealthResponse(
        await fetchBackendHealth(),
        API_BASE_URL,
      );
      assert.equal(outageCard.badgeTone, "unavailable");

      const recoveredCard = mapBackendHealthResponse(
        await fetchBackendHealth(),
        API_BASE_URL,
      );
      assert.equal(recoveredCard.badgeTone, "connected");
      assert.match(recoveredCard.meta, /Environment: development/);
    },
  );
});
