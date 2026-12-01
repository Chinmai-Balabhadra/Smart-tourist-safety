import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronDownIcon,
  MapPinIcon,
  ShieldCheckIcon,
} from "../components/Icons";
import { Disclosure, StatusPill, SurfaceCard } from "../components/ui/Primitives";
import WeatherCard from "../components/WeatherCard";
import { useLocationContext } from "../context/LocationContext";
import {
  assessRisk,
  extractErrorMessage,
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
  const { locationCtx, selectSimulationPreset } = useLocationContext();

  const [activeSession, setActiveSession] = useState(null);
  const [locationContext, setLocationContext] = useState(null);
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const [manualLat, setManualLat] = useState("28.6139");
  const [manualLon, setManualLon] = useState("77.2090");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");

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

  const weatherSeqRef = useRef(0);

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

      const sess = sessRes.ok ? sessRes.data?.session : null;
      setActiveSession(sess);

      if (locationCtx && typeof locationCtx.latitude === "number" && typeof locationCtx.longitude === "number") {
        const ctx = {
          latitude: locationCtx.latitude,
          longitude: locationCtx.longitude,
          locationSource: locationCtx.location_source || (locationCtx.is_demo ? "simulation" : "live_gps"),
          locationConsentGiven: Boolean(locationCtx.location_consent_given),
          locationSessionId: sess?.id || null,
          destinationLabel: locationCtx.destination_label,
          isDemo: Boolean(locationCtx.is_demo),
        };
        setLocationContext(ctx);
        loadWeatherForCoords(ctx.latitude, ctx.longitude, false);
      } else if (sess && typeof sess.latest_latitude === "number" && typeof sess.latest_longitude === "number") {
        const isSim = sess.mode === "simulation";
        const ctx = {
          latitude: sess.latest_latitude,
          longitude: sess.latest_longitude,
          locationSource: isSim ? "simulation" : "live_gps",
          locationConsentGiven: !isSim,
          locationSessionId: sess.id,
          destinationLabel: isSim ? "Active Simulated Location" : "Consented Live GPS Location",
          isDemo: isSim,
        };
        setLocationContext(ctx);
        loadWeatherForCoords(ctx.latitude, ctx.longitude, false);
      }
    });
    return () => {
      active = false;
    };
  }, [locationCtx, loadWeatherForCoords]);

  const applyLocationContext = (ctx) => {
    setGpsError("");
    setRiskError("");
    setLocationContext(ctx);
    loadWeatherForCoords(ctx.latitude, ctx.longitude, false);
  };

  const handleUsePreset = (preset) => {
    applyLocationContext({
      latitude: preset.latitude,
      longitude: preset.longitude,
      locationSource: "simulation",
      locationConsentGiven: false,
      locationSessionId: null,
      destinationLabel: preset.label,
      isDemo: true,
    });
    setDemoPickerOpen(false);
  };

  const handleUseManualCoords = (e) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setGpsError("Enter valid coordinates: latitude [-90, 90] and longitude [-180, 180].");
      return;
    }
    applyLocationContext({
      latitude: lat,
      longitude: lon,
      locationSource: "manual_coordinates",
      locationConsentGiven: false,
      locationSessionId: null,
      destinationLabel: `Custom Coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
      isDemo: false,
    });
  };

  const handleCaptureBrowserGps = () => {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation is unavailable here. Choose a demo destination instead.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const { latitude, longitude, accuracy } = pos.coords;
        applyLocationContext({
          latitude,
          longitude,
          accuracyM: accuracy,
          locationSource: "live_gps",
          locationConsentGiven: true,
          locationSessionId: activeSession?.mode === "live" ? activeSession.id : null,
          destinationLabel: `Live GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
          isDemo: false,
        });
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(err?.message || "GPS permission denied or unavailable.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  };

  const handleAssessRisk = async () => {
    setRiskLoading(true);
    setRiskError("");
    const payload = locationContext
      ? {
          latitude: locationContext.latitude,
          longitude: locationContext.longitude,
          location_source: locationContext.locationSource,
          location_consent_given: Boolean(locationContext.locationConsentGiven),
          location_session_id: locationContext.locationSessionId || null,
          destination_label: locationContext.destinationLabel,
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

  const historyTotalPages = Math.max(1, Math.ceil((historyData.total || 0) / 5));

  return (
    <div className="space-y-6">
      {/* Location Selector Strip */}
      <SurfaceCard padding="p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Location for Safety &amp; Weather Check
            </p>
            {locationContext ? (
              <div className="flex flex-wrap items-center gap-2">
                <MapPinIcon className="h-4 w-4 text-[#124C46]" />
                <span className="text-sm font-semibold text-[#172B2A]">
                  {locationContext.destinationLabel}
                </span>
                <StatusPill tone={locationContext.isDemo ? "warning" : "success"}>
                  {locationContext.isDemo ? "Simulated" : "Live / Custom"}
                </StatusPill>
              </div>
            ) : (
              <p className="text-sm text-[#64748B]">
                Select your current location or a demo destination to check local weather and safety.
              </p>
            )}
            {gpsError && <p className="text-xs font-medium text-[#C62838]">{gpsError}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCaptureBrowserGps}
              disabled={gpsLoading}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
            >
              <MapPinIcon className="h-4 w-4" />
              {gpsLoading ? "Locating..." : "Use my current location"}
            </button>
            <button
              type="button"
              onClick={() => setDemoPickerOpen((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
            >
              Demo destination
              <ChevronDownIcon
                className={`h-3.5 w-3.5 text-[#64748B] transition-transform ${
                  demoPickerOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>
        </div>

        {demoPickerOpen && (
          <div className="mt-4 space-y-3 border-t border-[#E2E8E5] pt-4">
            <div className="flex flex-wrap gap-2">
              {DEMO_DESTINATION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleUsePreset(preset)}
                  className="rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#E6EEE9]"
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
        )}
      </SurfaceCard>

      {/* Main Grid: Weather Overview + Safety Assessment */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <WeatherCard
            weather={weather}
            loading={weatherLoading}
            error={weatherError}
            hasCoordinates={Boolean(locationContext)}
            locationModeLabel={locationContext?.destinationLabel}
            isSimulation={Boolean(locationContext?.isDemo)}
            cooldownRemainingSec={cooldownSec}
            onRefresh={() =>
              locationContext &&
              loadWeatherForCoords(locationContext.latitude, locationContext.longitude, true)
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
                  {riskResult && (
                    <StatusPill tone={getRiskTone(riskResult.overall_risk_level)}>
                      {riskResult.overall_risk_level} Risk
                    </StatusPill>
                  )}
                  {riskResult?.is_demo && <StatusPill tone="warning">Demo</StatusPill>}
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Evaluates local weather conditions and nearby safety zones using transparent
                  academic rules.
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

            {!riskResult ? (
              <div className="mt-5 rounded-xl bg-[#F7F8F5] p-6 text-center text-xs text-[#64748B]">
                No safety assessment recorded yet. Click <strong>Assess My Location</strong> to
                check current weather and safety zone conditions.
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#F7F8F5] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Overall Risk
                    </p>
                    <p className="mt-1 text-base font-bold text-[#172B2A]">
                      {riskResult.overall_risk_level}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F7F8F5] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Weather Risk
                    </p>
                    <p className="mt-1 text-base font-bold text-[#172B2A]">
                      {riskResult.weather_risk_level}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F7F8F5] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Safety Zone Risk
                    </p>
                    <p className="mt-1 text-base font-bold text-[#172B2A]">
                      {riskResult.geofence_risk_level}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[#E2E8E5] p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
                    Why this rating was assigned
                  </p>
                  <p className="text-sm leading-relaxed text-[#172B2A]">{riskResult.explanation}</p>
                  <p className="text-xs text-[#64748B]">
                    Location: {riskResult.destination_label || "Not specified"} · Assessed:{" "}
                    {formatTimestampReadable(riskResult.assessed_at)}
                  </p>
                </div>

                {Array.isArray(riskResult.missing_information) &&
                  riskResult.missing_information.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-[#172B2A]">
                      <p className="font-semibold text-[#D97706]">Missing or Unavailable Inputs</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#64748B]">
                        {riskResult.missing_information.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                {Array.isArray(riskResult.general_precautions) &&
                  riskResult.general_precautions.length > 0 && (
                    <div className="rounded-xl bg-[#E6EEE9]/50 p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#124C46]">
                        Recommended Precautions
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#172B2A]">
                        {riskResult.general_precautions.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                {/* Expandable Rule Identifiers & Calculation Details */}
                <Disclosure
                  title="How this assessment was calculated"
                  subtitle={`Rule set ${riskResult.rule_set_version || "v1"}`}
                >
                  <div className="space-y-3">
                    <p className="text-xs text-[#64748B]">
                      Data freshness: <strong className="text-[#172B2A]">{riskResult.data_freshness}</strong>
                    </p>
                    {Array.isArray(riskResult.triggered_rules) &&
                    riskResult.triggered_rules.length > 0 ? (
                      <ul className="space-y-2">
                        {riskResult.triggered_rules.map((rule, idx) => (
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
                      {riskResult.disclaimer ||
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
        <p className="text-sm text-[#172B2A]">
          Need medical or police assistance nearby?
        </p>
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
