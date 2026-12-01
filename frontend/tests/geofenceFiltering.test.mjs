import test from "node:test";
import assert from "node:assert/strict";

import { fetchActiveGeofences } from "../src/services/api.js";
import { isRequestLatest } from "../src/utils/safety.js";

test("fetchActiveGeofences builds spatial and viewport query parameters", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  globalThis.fetch = async (url) => {
    capturedUrl = String(url);
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ items: [], total: 0 }),
    };
  };

  try {
    await fetchActiveGeofences({
      lat: 30.901,
      lon: 75.8573,
      radiusM: 50000,
      minLat: 30.5,
      minLon: 75.4,
      maxLat: 31.3,
      maxLon: 76.3,
      isDemo: false,
      limit: 60,
    });
    assert.match(capturedUrl, /lat=30\.901/);
    assert.match(capturedUrl, /lon=75\.8573/);
    assert.match(capturedUrl, /radius_m=50000/);
    assert.match(capturedUrl, /min_lat=30\.5/);
    assert.match(capturedUrl, /max_lon=76\.3/);
    assert.match(capturedUrl, /is_demo=false/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("isRequestLatest discards stale async destination responses", () => {
  let latestSeq = 0;
  const req1 = ++latestSeq;
  const req2 = ++latestSeq;
  assert.equal(isRequestLatest(req1, latestSeq), false);
  assert.equal(isRequestLatest(req2, latestSeq), true);
});
