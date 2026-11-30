import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import FacilitiesPanel from "../components/FacilitiesPanel";
import LeafletMap from "../components/LeafletMap";
import SosModal from "../components/SosModal";
import WeatherCard from "../components/WeatherCard";
import {
  assessRisk,
  extractErrorMessage,
  fetchActiveGeofences,
  fetchCurrentLocationSession,
  fetchCurrentWeather,
  fetchLatestRisk,
  fetchNearbyFacilities,
  fetchRiskHistory,
} from "../services/api";
import {
  DEMO_DESTINATION_PRESETS,
  filterFacilitiesByCategory,
  formatTimestampReadable,
  getRefreshCooldownRemainingMs,
  getRiskLevelStyle,
  isRequestLatest,
} from "../utils/safety";

export default function TouristSafetyPage() {
  const [activeSession, setActiveSession] = useState(null);
  const [geofences, setGeofences] = useState([]);

  // Location selection state (session / live_gps / simulation / manual_coordinates)
  const [locationContext, setLocationContext] = useState(null);
  const [selectedPresetId, setSelectedPresetId] = useState(DEMO_DESTINATION_PRESETS[0].id);
  const [manualLat, setManualLat] = useState("28.6139");
  const [manualLon, setManualLon] = useState("77.2090");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");

  // Weather state
  const [weather, setWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [lastWeatherAttemptMs, setLastWeatherAttemptMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  // Facilities state
  const [facilitiesRes, setFacilitiesRes] = useState(null);
  const [facilitiesLoading, setFacilitiesLoading] = useState(false);
  const [facilitiesError, setFacilitiesError] = useState("");
  const [facilityRadiusM, setFacilityRadiusM] = useState(5000);
  const [facilityCategory, setFacilityCategory] = useState("all");

  // Map focus state
  const [viewTarget, setViewTarget] = useState(null);
  const [focusTrigger, setFocusTrigger] = useState(0);

  // Risk Assessment state
  const [riskResult, setRiskResult] = useState(null);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState("");
  const [historyData, setHistoryData] = useState({ items: [], total: 0, page: 1, page_size: 5 });
  const [historyPage, setHistoryPage] = useState(1);

  const weatherSeqRef = useRef(0);
  const facilitiesSeqRef = useRef(0);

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

  const loadFacilitiesForCoords = useCallback(
    async (lat, lon, radiusM, refresh = false, allowDemoFallback = false) => {
      const seq = ++facilitiesSeqRef.current;
      setFacilitiesLoading(true);
      setFacilitiesError("");

      const res = await fetchNearbyFacilities({
        latitude: lat,
        longitude: lon,
        radius_m: radiusM,
        category: "all",
        limit: 15,
        refresh,
        allow_demo_fallback: allowDemoFallback,
      });
      if (!isRequestLatest(seq, facilitiesSeqRef.current)) return;

      if (res.ok && res.data) {
        setFacilitiesRes(res.data);
      } else {
        setFacilitiesError(extractErrorMessage(res, "Failed to query nearby emergency facilities."));
      }
      setFacilitiesLoading(false);
    },
    [],
  );

  // Cooldown ticker for manual Weather refresh throttling (5s window)
  useEffect(() => {
    if (!lastWeatherAttemptMs) return undefined;
    const timer = setInterval(() => {
      const remaining = getRefreshCooldownRemainingMs(lastWeatherAttemptMs, 5000);
      setCooldownSec(Math.ceil(remaining / 1000));
      if (remaining <= 0) {
        clearInterval(timer);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [lastWeatherAttemptMs]);

  // Initial load: active Module 4 session, geofences, latest assessment, history
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchCurrentLocationSession(),
      fetchActiveGeofences(),
      fetchLatestRisk(),
      fetchRiskHistory({ page: 1, pageSize: 5 }),
    ]).then(([sessRes, gfRes, latestRes, histRes]) => {
      if (!active) return;

      if (gfRes.ok && gfRes.data?.items) {
        setGeofences(gfRes.data.items);
      }
      if (latestRes.ok && latestRes.data) {
        setRiskResult(latestRes.data);
      }
      if (histRes.ok && histRes.data) {
        setHistoryData(histRes.data);
      }

      const sess = sessRes.ok ? sessRes.data?.session : null;
      setActiveSession(sess);

      if (
        sess &&
        typeof sess.latest_latitude === "number" &&
        typeof sess.latest_longitude === "number"
      ) {
        const isSim = sess.mode === "simulation";
        const ctx = {
          latitude: sess.latest_latitude,
          longitude: sess.latest_longitude,
          locationSource: isSim ? "simulation" : "live_gps",
          locationConsentGiven: !isSim,
          locationSessionId: sess.id,
          destinationLabel: isSim
            ? `Active Simulation Session #${sess.id}`
            : `Active Live GPS Session #${sess.id}`,
          isDemo: isSim,
        };
        setLocationContext(ctx);
        setViewTarget({ center: [ctx.latitude, ctx.longitude], zoom: 14 });
        setFocusTrigger((n) => n + 1);
        loadWeatherForCoords(ctx.latitude, ctx.longitude, false);
        loadFacilitiesForCoords(ctx.latitude, ctx.longitude, 5000, false);
      }
    });
    return () => {
      active = false;
    };
  }, [loadWeatherForCoords, loadFacilitiesForCoords]);

  const applyLocationContext = (ctx) => {
    setGpsError("");
    setRiskError("");
    setLocationContext(ctx);
    setViewTarget({ center: [ctx.latitude, ctx.longitude], zoom: 14 });
    setFocusTrigger((n) => n + 1);
    loadWeatherForCoords(ctx.latitude, ctx.longitude, false);
    loadFacilitiesForCoords(ctx.latitude, ctx.longitude, facilityRadiusM, false);
  };

  const handleUsePreset = () => {
    const preset =
      DEMO_DESTINATION_PRESETS.find((p) => p.id === selectedPresetId) ||
      DEMO_DESTINATION_PRESETS[0];
    applyLocationContext({
      latitude: preset.latitude,
      longitude: preset.longitude,
      locationSource: "simulation",
      locationConsentGiven: false,
      locationSessionId: null,
      destinationLabel: preset.label,
      isDemo: true,
    });
  };

  const handleUseManualCoords = (e) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setGpsError("Manual latitude must be between -90 and 90.");
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setGpsError("Manual longitude must be between -180 and 180.");
      return;
    }
    applyLocationContext({
      latitude: lat,
      longitude: lon,
      locationSource: "manual_coordinates",
      locationConsentGiven: false,
      locationSessionId: null,
      destinationLabel: `Manual Coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
      isDemo: false,
    });
  };

  const handleCaptureBrowserGps = () => {
    setGpsError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation API is unavailable here. Use a Simulation Preset or Manual Coordinates.");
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
          destinationLabel: `Consented Browser GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
          isDemo: false,
        });
      },
      (err) => {
        setGpsLoading(false);
        setGpsError(
          err?.message || "Browser GPS permission denied or unavailable. Use Simulation Mode instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  };

  const handleRadiusChange = (nextRadius) => {
    setFacilityRadiusM(nextRadius);
    if (locationContext) {
      loadFacilitiesForCoords(locationContext.latitude, locationContext.longitude, nextRadius, false);
    }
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
      setRiskError(extractErrorMessage(res, "Could not complete rule-based risk assessment."));
    }
  };

  const handlePageChange = (nextPage) => {
    setHistoryPage(nextPage);
    loadRiskHistory(nextPage);
  };

  const visibleFacilities = filterFacilitiesByCategory(
    facilitiesRes?.items || [],
    facilityCategory,
  );
  const riskStyle = getRiskLevelStyle(riskResult?.overall_risk_level);
  const historyTotalPages = Math.max(1, Math.ceil((historyData.total || 0) / 5));

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-600/20">
              Module 6 &mdash; Weather, Nearby Help &amp; Rule-Based Safety
            </span>
            <h1 className="mt-2.5 text-2xl font-bold text-slate-900">
              Safety Assessment, Weather &amp; Nearby Emergency Services
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Transparent deterministic safety indicators combining OpenWeatherMap conditions,
              OpenStreetMap Overpass hospitals &amp; police stations, and PostGIS geofences.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <SosModal
              sessionPosition={
                locationContext
                  ? {
                      latitude: locationContext.latitude,
                      longitude: locationContext.longitude,
                      accuracy_m: locationContext.accuracyM,
                    }
                  : null
              }
              sessionMode={locationContext?.isDemo ? "simulation" : "live"}
            />
            <Link
              to="/tourist/dashboard"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Location Context Selector */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          1. Select Location Context (Explicit Consent or Simulation)
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Browser GPS is requested only when you click Capture Live GPS. For classroom testing,
          select any Indian demonstration destination or enter coordinates manually.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Live Browser GPS
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Uses browser Geolocation API only on explicit click.
            </p>
            <button
              type="button"
              onClick={handleCaptureBrowserGps}
              disabled={gpsLoading}
              className="mt-3 w-full rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {gpsLoading ? "Requesting GPS..." : "Capture Live GPS"}
            </button>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
              Simulation Destination (DEMO)
            </p>
            <select
              aria-label="Simulation destination preset"
              value={selectedPresetId}
              onChange={(e) => setSelectedPresetId(e.target.value)}
              className="mt-2 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              {DEMO_DESTINATION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleUsePreset}
              className="mt-2.5 w-full rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Load Simulated Destination
            </button>
          </div>

          <form
            onSubmit={handleUseManualCoords}
            className="rounded-lg border border-slate-200 bg-slate-50 p-3.5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Manual Coordinates
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-[11px] font-medium text-slate-700">
                Latitude
                <input
                  type="number"
                  step="any"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </label>
              <label className="text-[11px] font-medium text-slate-700">
                Longitude
                <input
                  type="number"
                  step="any"
                  value={manualLon}
                  onChange={(e) => setManualLon(e.target.value)}
                  className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </label>
            </div>
            <button
              type="submit"
              className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              Apply Coordinates
            </button>
          </form>
        </div>

        {gpsError && (
          <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
            {gpsError}
          </p>
        )}

        {locationContext && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2 text-xs text-teal-950">
            <span>
              <strong>Active Target:</strong> {locationContext.destinationLabel} (
              {locationContext.latitude.toFixed(4)}, {locationContext.longitude.toFixed(4)})
            </span>
            {locationContext.isDemo && (
              <span className="rounded bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                SIMULATION MODE
              </span>
            )}
          </div>
        )}
      </section>

      {/* Rule-Based Risk Assessment Card */}
      <section
        aria-labelledby="risk-assessment-heading"
        className={`rounded-xl border p-5 shadow-sm ${riskStyle.cardClass}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="risk-assessment-heading" className="text-lg font-semibold text-slate-900">
                2. Rule-Based Safety Risk Assessment
              </h2>
              {riskResult && (
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-bold uppercase ${riskStyle.badgeClass}`}
                >
                  {riskStyle.label}
                </span>
              )}
              {riskResult?.is_demo && (
                <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                  SIMULATION / DEMO
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-700">
              Deterministic rules evaluate current weather conditions and PostGIS active geofences.
              Saved directly to your account history.
            </p>
          </div>

          <button
            type="button"
            onClick={handleAssessRisk}
            disabled={riskLoading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {riskLoading
              ? "Assessing Risk..."
              : locationContext
                ? "Assess Safety Risk"
                : "Assess Without Location"}
          </button>
        </div>

        {riskError && (
          <div role="alert" className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
            {riskError}
          </div>
        )}

        {riskResult && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-xs text-slate-500">Overall Risk Level</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {riskResult.overall_risk_level}
                </p>
                <p className="text-[11px] text-slate-500">Rule set: {riskResult.rule_set_version}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-xs text-slate-500">Weather Contribution</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {riskResult.weather_risk_level}
                </p>
                <p className="text-[11px] text-slate-500">
                  Data freshness: {riskResult.data_freshness}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-xs text-slate-500">Geofence Contribution</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {riskResult.geofence_risk_level}
                </p>
                <p className="text-[11px] text-slate-500">
                  Assessed: {formatTimestampReadable(riskResult.assessed_at)}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Transparent Explanation
              </h3>
              <p className="mt-1 text-sm text-slate-800">{riskResult.explanation}</p>

              {Array.isArray(riskResult.triggered_rules) && riskResult.triggered_rules.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-semibold text-slate-700">Triggered Rules:</p>
                  <ul className="mt-1.5 space-y-1.5">
                    {riskResult.triggered_rules.map((rule, idx) => (
                      <li
                        key={`${rule.code}-${idx}`}
                        className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800"
                      >
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                          {rule.code}
                        </span>
                        <span className="font-semibold uppercase text-slate-600">
                          [{rule.source} &bull; {rule.severity}]
                        </span>
                        {rule.is_demo && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            DEMO ZONE
                          </span>
                        )}
                        <span>{rule.summary}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {Array.isArray(riskResult.missing_information) &&
                riskResult.missing_information.length > 0 && (
                  <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <p className="font-semibold">Missing or Unavailable Inputs:</p>
                    <ul className="mt-1 list-disc pl-4">
                      {riskResult.missing_information.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

              {Array.isArray(riskResult.general_precautions) &&
                riskResult.general_precautions.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-semibold text-slate-700">General Precautions:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-600">
                      {riskResult.general_precautions.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

              <p className="mt-3 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
                {riskResult.disclaimer}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Weather & Interactive Facilities Map Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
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

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Nearby Emergency Services &amp; Geofences Map
          </h2>
          <p className="mt-1 mb-3 text-xs text-slate-600">
            Displays active PostGIS geofences, your chosen point, search radius circle, and mapped
            OpenStreetMap hospitals (+) / police stations (P).
          </p>
          <LeafletMap
            geofences={geofences}
            facilities={visibleFacilities}
            searchRadiusOverlay={
              locationContext
                ? {
                    latitude: locationContext.latitude,
                    longitude: locationContext.longitude,
                    radius_m: facilityRadiusM,
                  }
                : null
            }
            position={
              locationContext
                ? {
                    latitude: locationContext.latitude,
                    longitude: locationContext.longitude,
                    accuracy_m: locationContext.accuracyM,
                  }
                : null
            }
            mode={locationContext?.isDemo ? "simulation" : "live"}
            viewTarget={viewTarget}
            focusTrigger={focusTrigger}
            heightClass="h-[340px]"
          />
        </section>
      </div>

      <FacilitiesPanel
        facilitiesResponse={facilitiesRes}
        loading={facilitiesLoading}
        error={facilitiesError}
        hasCoordinates={Boolean(locationContext)}
        radiusM={facilityRadiusM}
        category={facilityCategory}
        onRadiusChange={handleRadiusChange}
        onCategoryChange={setFacilityCategory}
        onRefresh={() =>
          locationContext &&
          loadFacilitiesForCoords(
            locationContext.latitude,
            locationContext.longitude,
            facilityRadiusM,
            true,
            false,
          )
        }
        onLoadDemoFallback={() =>
          locationContext &&
          loadFacilitiesForCoords(
            locationContext.latitude,
            locationContext.longitude,
            facilityRadiusM,
            true,
            true,
          )
        }
        onFocusFacility={(facility) => {
          setViewTarget({ center: [facility.latitude, facility.longitude], zoom: 16 });
          setFocusTrigger((n) => n + 1);
        }}
      />

      {/* Persisted Risk Assessment History */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Your Saved Risk Assessment History
            </h2>
            <p className="text-xs text-slate-500">
              Database-backed history ({historyData.total} total assessments recorded).
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadRiskHistory(historyPage)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh History
          </button>
        </div>

        {historyData.items.length === 0 ? (
          <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            No risk assessments recorded yet. Click &ldquo;Assess Safety Risk&rdquo; above to run
            and save your first rule-based evaluation.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Assessed At</th>
                  <th className="px-3 py-2.5">Context</th>
                  <th className="px-3 py-2.5">Overall</th>
                  <th className="px-3 py-2.5">Weather</th>
                  <th className="px-3 py-2.5">Geofence</th>
                  <th className="px-3 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {historyData.items.map((item) => {
                  const style = getRiskLevelStyle(item.overall_risk_level);
                  return (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                        {formatTimestampReadable(item.assessed_at)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-800">
                        {item.destination_label || item.location_source}
                        {item.is_demo && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            DEMO
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${style.badgeClass}`}
                        >
                          {item.overall_risk_level}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-700">
                        {item.weather_risk_level}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-700">
                        {item.geofence_risk_level}
                      </td>
                      <td className="max-w-xs truncate px-3 py-2.5 text-slate-600" title={item.explanation}>
                        {item.explanation}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {historyData.total > 5 && (
          <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-600">
            <span>
              Page {historyPage} of {historyTotalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={historyPage <= 1}
                onClick={() => handlePageChange(Math.max(1, historyPage - 1))}
                className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={historyPage >= historyTotalPages}
                onClick={() => handlePageChange(Math.min(historyTotalPages, historyPage + 1))}
                className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
