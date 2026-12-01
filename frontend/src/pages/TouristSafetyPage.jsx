import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import DestinationSearchBox from "../components/DestinationSearchBox";
import { MapPinIcon, ShieldCheckIcon } from "../components/Icons";
import { Disclosure, StatusPill, SurfaceCard } from "../components/ui/Primitives";
import WeatherCard from "../components/WeatherCard";
import { useLocationContext } from "../context/LocationContext";
import {
  assessRisk,
  extractErrorMessage,
  fetchActiveGeofences,
  fetchCurrentLocationSession,
  fetchCurrentWeather,
  fetchLatestRisk,
  fetchRiskHistory,
} from "../services/api";
import {
  DEMO_DESTINATION_PRESETS,
  formatTimestampReadable,
  getRefreshCooldownRemainingMs,
  isRequestLatest,
} from "../utils/safety";

function getRiskTone(level) {
  const l = String(level || "").toLowerCase();
  if (l === "high" || l === "critical") return "emergency";
  if (l === "moderate" || l === "medium") return "warning";
  if (l === "low" || l === "safe") return "success";
  return "neutral";
}

export default function TouristSafetyPage() {
  const {
    locationCtx,
    gpsLoading,
    gpsError,
    selectSearchedDestination,
    selectMapPoint,
    requestConsentedGps,
  } = useLocationContext();

  const [activeSession, setActiveSession] = useState(null);
  const [manualLat, setManualLat] = useState("28.6139");
  const [manualLon, setManualLon] = useState("77.2090");
  const [coordError, setCoordError] = useState("");

  const [weather, setWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [lastWeatherAttemptMs, setLastWeatherAttemptMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [riskResult, setRiskResult] = useState(null);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState("");
  const [historyData, setHistoryData] = useState({ items: [], total: 0, page: 1, page_size: 5 });
  const [historyPage, setHistoryPage] = useState(1);
  const [destZones, setDestZones] = useState([]);
  const [destZonesLoading, setDestZonesLoading] = useState(false);

  const weatherSeqRef = useRef(0);
  const destZonesSeqRef = useRef(0);

  const loadRiskHistory = useCallback(async (page = 1) => {
    const res = await fetchRiskHistory({ page, pageSize: 5 });
    if (res.ok && res.data) {
      setHistoryData(res.data);
    }
  }, []);

  const loadWeatherForCoords = useCallback(async (lat, lon, refresh = false) => {
    const seq = ++weatherSeqRef.current;
    setWeatherLoading(true);
    setWeatherError("");
    setLastWeatherAttemptMs(Date.now());

    const res = await fetchCurrentWeather({ latitude: lat, longitude: lon, refresh });
    if (!isRequestLatest(seq, weatherSeqRef.current)) return;

    if (res.ok && res.data) {
      setWeather(res.data);
    } else {
      setWeatherError(extractErrorMessage(res, "Failed to load weather data."));
    }
    setWeatherLoading(false);
  }, []);

  useEffect(() => {
    if (!lastWeatherAttemptMs) return undefined;
    const timer = setInterval(() => {
      const remaining = getRefreshCooldownRemainingMs(lastWeatherAttemptMs, 5000);
      setCooldownSec(Math.ceil(remaining / 1000));
      if (remaining <= 0) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [lastWeatherAttemptMs]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchCurrentLocationSession(),
      fetchLatestRisk(),
      fetchRiskHistory({ page: 1, pageSize: 5 }),
    ]).then(([sessRes, latestRes, histRes]) => {
      if (!active) return;
      if (latestRes.ok && latestRes.data) setRiskResult(latestRes.data);
      if (histRes.ok && histRes.data) setHistoryData(histRes.data);
      setActiveSession(sessRes.ok ? sessRes.data?.session : null);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const seq = ++destZonesSeqRef.current;
    setDestZones([]);
    if (locationCtx && typeof locationCtx.latitude === "number" && typeof locationCtx.longitude === "number") {
      loadWeatherForCoords(locationCtx.latitude, locationCtx.longitude, false);
      if (!locationCtx.is_demo) {
        setDestZonesLoading(true);
        fetchActiveGeofences({
          lat: locationCtx.latitude,
          lon: locationCtx.longitude,
          radiusM: 50000,
          isDemo: false,
          limit: 20,
        }).then((res) => {
          if (!isRequestLatest(seq, destZonesSeqRef.current)) return;
          if (res.ok && res.data?.items) {
            setDestZones(res.data.items.filter((g) => !g.is_demo));
          } else {
            setDestZones([]);
          }
          setDestZonesLoading(false);
        });
      } else {
        setDestZonesLoading(false);
      }
    } else {
      setDestZonesLoading(false);
    }
  }, [locationCtx, loadWeatherForCoords]);

  const handleUseManualCoords = (e) => {
    e.preventDefault();
    setCoordError("");
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setCoordError("Enter valid coordinates: latitude [-90, 90] and longitude [-180, 180].");
      return;
    }
    selectMapPoint({
      latitude: lat,
      longitude: lon,
      label: `Custom Coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
    });
  };

  const handleAssessRisk = async () => {
    setRiskLoading(true);
    setRiskError("");
    const hasCoords =
      locationCtx && typeof locationCtx.latitude === "number" && typeof locationCtx.longitude === "number";
    const payload = hasCoords
      ? {
          latitude: locationCtx.latitude,
          longitude: locationCtx.longitude,
          location_source: locationCtx.location_source || "manual_coordinates",
          location_consent_given: Boolean(locationCtx.location_consent_given),
          location_session_id: activeSession?.id || null,
          destination_label: locationCtx.destination_label,
          bypass_weather_cache: false,
        }
      : {
          location_source: "none",
          location_consent_given: false,
        };

    const res = await assessRisk(payload);
    setRiskLoading(false);
    if (res.ok && res.data) {
      setRiskResult(res.data);
      setHistoryPage(1);
      loadRiskHistory(1);
    } else {
      setRiskError(extractErrorMessage(res, "Could not complete safety assessment."));
    }
  };

  const handlePageChange = (nextPage) => {
    setHistoryPage(nextPage);
    loadRiskHistory(nextPage);
  };

  // Ensure historical assessment from another city (e.g. Manali/Delhi) is never displayed as current
  const riskMatchesLocation = Boolean(
    riskResult &&
      locationCtx?.destination_label &&
      riskResult.destination_label &&
      riskResult.destination_label.toLowerCase().trim() ===
        locationCtx.destination_label.toLowerCase().trim(),
  );
  const currentRisk = !locationCtx ? riskResult : riskMatchesLocation ? riskResult : null;

  const historyTotalPages = Math.max(1, Math.ceil((historyData.total || 0) / 5));

  return (
    <div className="space-y-6">
      {/* Location Selector Strip */}
      <SurfaceCard padding="p-5">
        <div className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Location for Safety &amp; Weather Check
              </p>
              {locationCtx ? (
                <div className="flex flex-wrap items-center gap-2">
                  <MapPinIcon className="h-4 w-4 text-[#124C46]" />
                  <span className="text-sm font-semibold text-[#172B2A]">
                    {locationCtx.destination_label}
                  </span>
                  <StatusPill
                    tone={
                      locationCtx.is_demo
                        ? "warning"
                        : locationCtx.selection_kind === "live_gps"
                          ? "success"
                          : "primary"
                    }
                  >
                    {locationCtx.is_demo
                      ? "Simulated (Academic Demo)"
                      : locationCtx.selection_kind === "live_gps"
                        ? "Live GPS"
                        : "Selected Destination"}
                  </StatusPill>
                </div>
              ) : (
                <p className="text-sm text-[#64748B]">
                  Search any destination across India or share your live GPS to check weather and
                  safety conditions.
                </p>
              )}
              {(gpsError || coordError) && (
                <p className="text-xs font-medium text-[#C62838]">{gpsError || coordError}</p>
              )}
            </div>

            <button
              type="button"
              onClick={requestConsentedGps}
              disabled={gpsLoading}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
            >
              <MapPinIcon className="h-4 w-4" />
              {gpsLoading ? "Locating..." : "Use my current location"}
            </button>
          </div>

          <DestinationSearchBox compact onSelectDestination={selectSearchedDestination} />

          <Disclosure title="Academic Demonstration &amp; Custom Coordinates">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {DEMO_DESTINATION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      selectMapPoint({
                        latitude: preset.latitude,
                        longitude: preset.longitude,
                        label: preset.label,
                      })
                    }
                    className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <form onSubmit={handleUseManualCoords} className="flex flex-wrap items-end gap-2">
                <label className="text-xs text-[#64748B]">
                  Latitude
                  <input
                    type="number"
                    step="any"
                    value={manualLat}
                    onChange={(e) => setManualLat(e.target.value)}
                    className="mt-1 block w-32 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs text-[#172B2A]"
                  />
                </label>
                <label className="text-xs text-[#64748B]">
                  Longitude
                  <input
                    type="number"
                    step="any"
                    value={manualLon}
                    onChange={(e) => setManualLon(e.target.value)}
                    className="mt-1 block w-32 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs text-[#172B2A]"
                  />
                </label>
                <button
                  type="submit"
                  className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                >
                  Apply Coordinates
                </button>
              </form>
            </div>
          </Disclosure>
        </div>
      </SurfaceCard>

      {/* Main Grid: Weather Overview + Safety Assessment */}
      {locationCtx && !locationCtx.is_demo && (
        <SurfaceCard padding="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheckIcon className="h-4 w-4 text-[#124C46]" />
              <h2 className="text-sm font-bold text-[#172B2A]">
                Destination Safety Zones — {locationCtx.destination_label}
              </h2>
            </div>
            <Link to="/tourist/map" className="text-xs font-semibold text-[#124C46] hover:underline">
              View on Map &rarr;
            </Link>
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {destZonesLoading
              ? "Checking verified safety zones for this destination..."
              : destZones.some((z) => z.contains_point || z.relevance === "contains")
                ? `${destZones.filter((z) => z.contains_point || z.relevance === "contains").length} active safety zone(s) cover this location.`
                : destZones.length > 0
                  ? `No active safety zone covers this exact point (${destZones.length} nearby within 50 km).`
                  : "No verified safety zone data is currently available for this location. This does not confirm that the destination is safe."}
          </p>
        </SurfaceCard>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <WeatherCard
            weather={weather}
            loading={weatherLoading}
            error={weatherError}
            hasCoordinates={Boolean(locationCtx)}
            locationModeLabel={locationCtx?.destination_label}
            isSimulation={Boolean(locationCtx?.is_demo)}
            cooldownRemainingSec={cooldownSec}
            onRefresh={() =>
              locationCtx &&
              loadWeatherForCoords(locationCtx.latitude, locationCtx.longitude, true)
            }
          />
        </div>

        {/* Dedicated Safety Assessment Section */}
        <div className="lg:col-span-7">
          <SurfaceCard>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheckIcon className="h-5 w-5 text-[#124C46]" />
                  <h2 className="text-base font-bold text-[#172B2A]">Safety Assessment</h2>
                  {currentRisk ? (
                    <StatusPill tone={getRiskTone(currentRisk.overall_risk_level)}>
                      {currentRisk.overall_risk_level} Risk
                    </StatusPill>
                  ) : (
                    <StatusPill tone="neutral">Not assessed</StatusPill>
                  )}
                  {currentRisk?.is_demo && <StatusPill tone="warning">Demo</StatusPill>}
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Evaluates current weather conditions and available safety zone data for your
                  selected location.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAssessRisk}
                disabled={riskLoading}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
              >
                {riskLoading ? "Assessing..." : "Assess My Location"}
              </button>
            </div>

            {riskError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-[#C62838]"
              >
                {riskError}
              </div>
            )}

            {!currentRisk ? (
              <div className="mt-5 rounded-xl bg-[#F7F8F5] p-6 text-center text-xs text-[#64748B]">
                {locationCtx
                  ? `No current safety assessment has been run for ${locationCtx.destination_label}. Click Assess My Location to evaluate current conditions.`
                  : "No safety assessment recorded yet. Select a location and click Assess My Location."}
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F7F8F5] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Overall Risk
                    </p>
                    <p className="mt-1 text-base font-bold text-[#172B2A]">
                      {currentRisk.overall_risk_level}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F7F8F5] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Weather Risk
                    </p>
                    <p className="mt-1 text-base font-bold text-[#172B2A]">
                      {currentRisk.weather_risk_level}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F7F8F5] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Safety Zone Risk
                    </p>
                    <p className="mt-1 text-base font-bold text-[#172B2A]">
                      {currentRisk.geofence_risk_level}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[#E2E8E5] p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
                    Why this rating was assigned
                  </p>
                  <p className="text-sm leading-relaxed text-[#172B2A]">{currentRisk.explanation}</p>
                  <p className="text-xs text-[#64748B]">
                    Location: {currentRisk.destination_label || "Not specified"} · Assessed:{" "}
                    {formatTimestampReadable(currentRisk.assessed_at)}
                  </p>
                </div>

                {Array.isArray(currentRisk.missing_information) &&
                  currentRisk.missing_information.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-[#172B2A]">
                      <p className="font-semibold text-[#D97706]">Missing or Unavailable Inputs</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#64748B]">
                        {currentRisk.missing_information.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                {Array.isArray(currentRisk.general_precautions) &&
                  currentRisk.general_precautions.length > 0 && (
                    <div className="rounded-xl bg-[#E6EEE9]/50 p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#124C46]">
                        Recommended Precautions
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#172B2A]">
                        {currentRisk.general_precautions.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                <Disclosure
                  title="How this assessment was calculated"
                  subtitle={`Rule set ${currentRisk.rule_set_version || "v1"}`}
                >
                  <div className="space-y-3">
                    <p className="text-xs text-[#64748B]">
                      Data freshness: <strong className="text-[#172B2A]">{currentRisk.data_freshness}</strong>
                    </p>
                    {Array.isArray(currentRisk.triggered_rules) &&
                    currentRisk.triggered_rules.length > 0 ? (
                      <ul className="space-y-2">
                        {currentRisk.triggered_rules.map((rule, idx) => (
                          <li
                            key={`${rule.code}-${idx}`}
                            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs"
                          >
                            <span className="rounded bg-[#F7F8F5] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#172B2A]">
                              {rule.code}
                            </span>
                            <span className="font-semibold capitalize text-[#64748B]">
                              {rule.source} · {rule.severity}
                            </span>
                            <span className="text-[#172B2A]">{rule.summary}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#64748B]">No risk rules were triggered.</p>
                    )}
                    <p className="text-[11px] text-[#64748B]">
                      {currentRisk.disclaimer ||
                        "Academic prototype: rule-based assessments are informational only and do not guarantee real-world safety."}
                    </p>
                  </div>
                </Disclosure>
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>

      {/* Quick Link to Nearby Help */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8E5] bg-white px-5 py-4">
        <p className="text-sm text-[#172B2A]">Need medical or police assistance nearby?</p>
        <Link
          to="/tourist/nearby-help"
          className="rounded-xl bg-[#E6EEE9] px-4 py-2 text-xs font-semibold text-[#124C46] hover:bg-[#d5e5dc]"
        >
          Open Nearby Help &rarr;
        </Link>
      </div>

      {/* Assessment History */}
      <SurfaceCard>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#172B2A]">Past Safety Assessments</h2>
            <p className="text-xs text-[#64748B]">
              Historical checks saved to your account (distinct from current live conditions)
            </p>
          </div>
          <span className="text-xs text-[#64748B]">{historyData.total || 0} total</span>
        </div>

        {!historyData.items?.length ? (
          <p className="mt-4 rounded-xl bg-[#F7F8F5] p-4 text-xs text-[#64748B]">
            No past safety assessments yet.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {historyData.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8E5] px-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={getRiskTone(item.overall_risk_level)}>
                      {item.overall_risk_level}
                    </StatusPill>
                    <span className="font-semibold text-[#172B2A]">
                      {item.destination_label || "Assessed Location"}
                    </span>
                    {item.is_demo && <StatusPill tone="warning">Demo</StatusPill>}
                  </div>
                  <p className="text-[#64748B]">{item.explanation}</p>
                </div>
                <span className="text-[#64748B]">
                  {formatTimestampReadable(item.assessed_at)}
                </span>
              </div>
            ))}

            {historyTotalPages > 1 && (
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => handlePageChange(historyPage - 1)}
                  className="rounded-lg border border-[#E2E8E5] px-3 py-1 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-xs text-[#64748B]">
                  Page {historyPage} of {historyTotalPages}
                </span>
                <button
                  type="button"
                  disabled={historyPage >= historyTotalPages}
                  onClick={() => handlePageChange(historyPage + 1)}
                  className="rounded-lg border border-[#E2E8E5] px-3 py-1 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
