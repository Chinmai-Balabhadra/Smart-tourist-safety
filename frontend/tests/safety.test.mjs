import assert from "node:assert/strict";
import test from "node:test";

import {
  assessRisk,
  fetchAdminRiskSummary,
  fetchCurrentWeather,
  fetchLatestRisk,
  fetchNearbyFacilities,
  fetchRiskHistory,
} from "../src/services/api.js";
import {
  filterFacilitiesByCategory,
  formatDistanceM,
  formatHumidity,
  formatTemperatureC,
  formatVisibility,
  formatWindSpeed,
  getRefreshCooldownRemainingMs,
  getRiskLevelStyle,
  getWeatherFreshnessMeta,
  isRequestLatest,
} from "../src/utils/safety.js";

test("weather and distance formatters handle zero, null, and valid metric values cleanly", () => {
  assert.equal(formatTemperatureC(0), "0.0 °C");
  assert.equal(formatTemperatureC(27.456), "27.5 °C");
  assert.equal(formatTemperatureC(null), "Not available");

  assert.equal(formatWindSpeed(0), "0.0 m/s (0.0 km/h)");
  assert.equal(formatWindSpeed(10), "10.0 m/s (36.0 km/h)");

  assert.equal(formatVisibility(450), "450 m");
  assert.equal(formatVisibility(5200), "5.2 km");
  assert.equal(formatVisibility(undefined), "Not available");

  assert.equal(formatHumidity(0), "0%");
  assert.equal(formatDistanceM(450), "450 m");
  assert.equal(formatDistanceM(1850), "1.85 km");
  assert.equal(formatDistanceM(-1), "Distance unavailable");
});

test("facility filter separates hospitals and police stations cleanly", () => {
  const sample = [
    { osm_id: 1, category: "hospital", name: "H1" },
    { osm_id: 2, category: "police", name: "P1" },
    { osm_id: 3, category: "hospital", name: "H2" },
  ];
  assert.equal(filterFacilitiesByCategory(sample, "all").length, 3);
  assert.deepEqual(
    filterFacilitiesByCategory(sample, "hospital").map((i) => i.osm_id),
    [1, 3],
  );
  assert.deepEqual(
    filterFacilitiesByCategory(sample, "police").map((i) => i.osm_id),
    [2],
  );
});

test("risk level styles and weather freshness metadata map deterministically", () => {
  assert.equal(getRiskLevelStyle("High").label, "High Risk");
  assert.equal(getRiskLevelStyle("Moderate").label, "Moderate Risk");
  assert.equal(getRiskLevelStyle("Low").label, "Low Risk");
  assert.equal(getRiskLevelStyle("Unknown").label, "Unknown Risk");

  assert.equal(getWeatherFreshnessMeta({ available: true, stale: false, cached: false }).label, "Live observation");
  assert.equal(getWeatherFreshnessMeta({ available: true, stale: true, cached: true }).label, "Cached (Stale fallback)");
  assert.equal(getWeatherFreshnessMeta({ available: false }).label, "Live weather unavailable");
});

test("refresh cooldown throttling and stale-response race guard work deterministically", () => {
  assert.equal(getRefreshCooldownRemainingMs(0, 5000, 10000), 0);
  assert.equal(getRefreshCooldownRemainingMs(8000, 5000, 10000), 3000);
  assert.equal(getRefreshCooldownRemainingMs(4000, 5000, 10000), 0);
  assert.equal(isRequestLatest(2, 3), false);
  assert.equal(isRequestLatest(3, 3), true);
});

test("Module 6 API client wrappers are exported as functions", () => {
  for (const fn of [
    fetchCurrentWeather,
    fetchNearbyFacilities,
    assessRisk,
    fetchRiskHistory,
    fetchLatestRisk,
    fetchAdminRiskSummary,
  ]) {
    assert.equal(typeof fn, "function");
  }
});
