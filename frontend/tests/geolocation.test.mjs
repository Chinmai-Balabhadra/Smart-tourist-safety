import assert from "node:assert/strict";
import test from "node:test";

import {
  createAdminGeofence,
  fetchActiveGeofences,
  fetchMyGeofenceEvents,
  setUnauthorizedHandler,
  startLocationSession,
  stopLocationSession,
  submitSessionPosition,
} from "../src/services/api.js";
import {
  checkGeolocationSupport,
  clearLocationWatcher,
  DEMO_DESTINATIONS,
  getGeofenceStyle,
  isPoorAccuracy,
  mapGeolocationError,
  shouldThrottlePositionSend,
  validateAdminGeofenceInput,
} from "../src/utils/geolocation.js";

test("geolocation support, permissions, error mapping, and watcher cleanup", () => {
  assert.equal(checkGeolocationSupport({}, null).supported, false);
  assert.equal(
    checkGeolocationSupport(
      { geolocation: { getCurrentPosition: () => {} } },
      { isSecureContext: false, location: { hostname: "192.168.1.50" } },
    ).secureContext,
    false,
  );
  assert.equal(
    checkGeolocationSupport(
      { geolocation: { getCurrentPosition: () => {} } },
      { isSecureContext: false, location: { hostname: "127.0.0.1" } },
    ).secureContext,
    true,
  );

  assert.match(mapGeolocationError({ code: 1 }), /permission was denied/i);
  assert.match(mapGeolocationError({ code: 2 }), /unavailable/i);
  assert.match(mapGeolocationError({ code: 3 }), /timed out/i);

  let clearedId = null;
  const result = clearLocationWatcher(42, {
    geolocation: {
      clearWatch(id) {
        clearedId = id;
      },
    },
  });
  assert.equal(clearedId, 42);
  assert.equal(result, null);
});

test("throttling, accuracy checks, demo destinations, and geofence styling", () => {
  assert.equal(shouldThrottlePositionSend(0, 1000), false);
  assert.equal(shouldThrottlePositionSend(1000, 3000, 5000), true);
  assert.equal(shouldThrottlePositionSend(1000, 7000, 5000), false);

  assert.equal(isPoorAccuracy(180), true);
  assert.equal(isPoorAccuracy(25), false);

  assert.equal(DEMO_DESTINATIONS.length >= 3, true);
  const names = DEMO_DESTINATIONS.map((d) => d.id);
  assert.deepEqual(names, ["manali", "new_delhi", "phagwara"]);

  const restrictedStyle = getGeofenceStyle({ is_active: true, zone_category: "restricted", severity: "high" });
  const cautionStyle = getGeofenceStyle({ is_active: true, zone_category: "caution", severity: "moderate" });
  assert.notEqual(restrictedStyle.color, cautionStyle.color);
});

test("admin geofence form validation covers circular and polygon requirements", () => {
  assert.match(
    validateAdminGeofenceInput({
      name: "ab",
      geofence_type: "circle",
      center_lat: "28.6",
      center_lon: "77.2",
      radius_m: "100",
    }),
    /at least 3 characters/i,
  );

  assert.match(
    validateAdminGeofenceInput({
      name: "Bad Circle",
      geofence_type: "circle",
      center_lat: "28.6",
      center_lon: "77.2",
      radius_m: "0",
    }),
    /radius/i,
  );

  assert.equal(
    validateAdminGeofenceInput({
      name: "Valid Circle Zone",
      geofence_type: "circle",
      center_lat: "28.6315",
      center_lon: "77.2167",
      radius_m: "350",
    }),
    null,
  );

  assert.match(
    validateAdminGeofenceInput({
      name: "Bad Poly",
      geofence_type: "polygon",
      polygon_vertices: [
        { latitude: 28.6, longitude: 77.2 },
        { latitude: 28.61, longitude: 77.21 },
      ],
    }),
    /at least 3 vertices/i,
  );
});

test("Module 4 API calls enforce credentials, CSRF headers, and 401 unauthorized clearing", async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const calls = [];
  let unauthorizedTriggered = 0;

  setUnauthorizedHandler(() => {
    unauthorizedTriggered += 1;
  });

  globalThis.document = { cookie: "sts_csrf_token=m4_csrf_abc" };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("/geofences/events")) {
      return new Response(JSON.stringify({ detail: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ items: [], id: "sess-1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    await fetchActiveGeofences();
    await startLocationSession({ mode: "simulation", consent_granted: false });
    await submitSessionPosition("sess-1", { latitude: 32.24, longitude: 77.18 });
    await stopLocationSession("sess-1");
    await createAdminGeofence({ name: "Demo", geofence_type: "circle" });
    const evtRes = await fetchMyGeofenceEvents();
    assert.equal(evtRes.status, 401);
    assert.equal(unauthorizedTriggered, 1);

    for (const c of calls) {
      assert.equal(c.init.credentials, "include");
      if (c.init.method === "POST") {
        assert.equal(c.init.headers["X-CSRF-Token"], "m4_csrf_abc");
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
    setUnauthorizedHandler(null);
  }
});
