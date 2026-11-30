import assert from "node:assert/strict";
import test from "node:test";

import {
  createStandardIncident,
  fetchAdminIncidentsSummary,
  fetchMyIncidents,
  setUnauthorizedHandler,
  submitSosIncident,
  updateAdminIncidentPriority,
  updateAdminIncidentStatus,
} from "../src/services/api.js";
import {
  ALLOWED_NEXT_STATUS,
  buildIncidentLocationFields,
  formatLocationSourceLabel,
  getPriorityBadgeStyle,
  getStatusBadgeStyle,
  interpretIncidentSubmissionResult,
  isSessionPositionStale,
  validateIncidentSubmission,
} from "../src/utils/incidents.js";

test("incident form validation enforces category, titles, coordinates, and live consent", () => {
  assert.match(
    validateIncidentSubmission({ reportMode: "sos", category: "InvalidCat" }),
    /valid incident category/i,
  );

  assert.match(
    validateIncidentSubmission({
      reportMode: "standard",
      category: "Personal Safety Concern",
      title: "ab",
      description: "Valid longer description.",
    }),
    /title must be at least 3/i,
  );

  assert.match(
    validateIncidentSubmission({
      reportMode: "sos",
      category: "Medical Emergency",
      attachmentMode: "session",
      sessionPosition: { latitude: 32.24, longitude: 77.18 },
      sessionMode: "live",
      liveConsentGiven: false,
    }),
    /consent to attach your live gps/i,
  );

  assert.match(
    validateIncidentSubmission({
      reportMode: "sos",
      category: "Medical Emergency",
      attachmentMode: "session",
      sessionPosition: { latitude: 32.24, longitude: 77.18 },
      sessionMode: "live",
      liveConsentGiven: true,
      positionIsStale: true,
      staleConfirmed: false,
    }),
    /older than 5 minutes/i,
  );

  assert.equal(
    validateIncidentSubmission({
      reportMode: "sos",
      category: "Other Emergency",
      attachmentMode: "none",
    }),
    null,
  );
});

test("location payload builder labels live, simulation, manual, and missing locations cleanly", () => {
  const sim = buildIncidentLocationFields({
    attachmentMode: "session",
    sessionPosition: { latitude: 28.613, longitude: 77.23, accuracy_m: 5 },
    sessionMode: "simulation",
  });
  assert.equal(sim.location_source, "simulation");
  assert.equal(sim.is_demo, true);

  const none = buildIncidentLocationFields({ attachmentMode: "none" });
  assert.equal(none.location_source, "none");
  assert.equal(none.latitude, null);
  assert.equal(none.location_label, "Location Not Provided");

  assert.equal(formatLocationSourceLabel("simulation"), "Simulated Demo Coordinates");
  assert.equal(formatLocationSourceLabel("none"), "Location Not Provided");
});

test("submission outcome retains idempotency key on uncertain timeout/5xx and maps replays", () => {
  const uncertain = interpretIncidentSubmissionResult({
    ok: false,
    status: 0,
    data: null,
    error: "Request timed out",
  });
  assert.equal(uncertain.outcome, "uncertain");
  assert.equal(uncertain.keepIdempotencyKey, true);
  assert.match(uncertain.message, /uncertain/i);

  const replayed = interpretIncidentSubmissionResult({
    ok: true,
    status: 200,
    data: { incident_ref: "STS-20261130-1234ABCD", idempotent_replay: true },
  });
  assert.equal(replayed.outcome, "replayed");
  assert.equal(replayed.keepIdempotencyKey, false);

  assert.equal(ALLOWED_NEXT_STATUS.Reported, "Acknowledged");
  assert.equal(ALLOWED_NEXT_STATUS.Acknowledged, "In Progress");
  assert.equal(ALLOWED_NEXT_STATUS["In Progress"], "Resolved");
  assert.equal(ALLOWED_NEXT_STATUS.Resolved, null);

  assert.match(getStatusBadgeStyle("Reported"), /rose/);
  assert.match(getPriorityBadgeStyle("Critical"), /rose/);
  assert.equal(isSessionPositionStale(new Date(Date.now() - 600000).toISOString()), true);
});

test("Module 5 API client enforces credentials, CSRF headers, and clears auth on 401", async () => {
  const originalFetch = globalThis.fetch;
  const originalDocument = globalThis.document;
  const calls = [];
  let cleared = 0;

  setUnauthorizedHandler(() => {
    cleared += 1;
  });
  globalThis.document = { cookie: "sts_csrf_token=m5_csrf_xyz" };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("/admin/incidents/summary")) {
      return new Response(JSON.stringify({ detail: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ incident_ref: "STS-20261130-AAAAAAAA", items: [], total: 0 }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    await submitSosIncident({ confirmed: true, idempotency_key: "sos-12345678" });
    await createStandardIncident({ category: "Other Emergency", title: "Test", description: "Detail", idempotency_key: "rpt-12345678" });
    await fetchMyIncidents({ page: 1 });
    await updateAdminIncidentStatus(1, { new_status: "Acknowledged" });
    await updateAdminIncidentPriority(1, { priority: "High" });
    const unauth = await fetchAdminIncidentsSummary();
    assert.equal(unauth.status, 401);
    assert.equal(cleared, 1);

    for (const c of calls) {
      assert.equal(c.init.credentials, "include");
      if (c.init.method === "POST" || c.init.method === "PATCH") {
        assert.equal(c.init.headers["X-CSRF-Token"], "m5_csrf_xyz");
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
    setUnauthorizedHandler(null);
  }
});
