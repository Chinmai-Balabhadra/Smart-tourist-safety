import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import DestinationSearchBox from "../components/DestinationSearchBox";
import ErrorState from "../components/ErrorState";
import {
  AlertTriangleIcon,
  FileTextIcon,
  HeartPulseIcon,
  MapIcon,
  MapPinIcon,
  RefreshIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SunCloudIcon,
} from "../components/Icons";
import LoadingState from "../components/LoadingState";
import SosModal from "../components/SosModal";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useAuth } from "../context/AuthContext";
import { useLocationContext } from "../context/LocationContext";
import {
  extractErrorMessage,
  fetchActiveGeofences,
  fetchHazardSyncStatus,
  fetchTouristDashboardSummary,
} from "../services/api";
import { formatTimestampReadable, isRequestLatest } from "../utils/safety";

function getRiskTone(level) {
  const normalized = String(level || "").toLowerCase();
  if (normalized === "high" || normalized === "critical") return "emergency";
  if (normalized === "moderate" || normalized === "medium") return "warning";
  if (normalized === "low" || normalized === "safe") return "success";
  return "neutral";
}

export default function TouristDashboardPage() {
  const { user } = useAuth();
  const {
    locationCtx,
    sessionInfo,
    gpsLoading,
    gpsError,
    selectSearchedDestination,
    requestConsentedGps,
    clearLocation,
  } = useLocationContext();

  const [summary, setSummary] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [destZones, setDestZones] = useState([]);
  const [destZonesLoading, setDestZonesLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const destZonesSeqRef = useRef(0);

  const loadDashboard = useCallback(async (retryOnNetworkError = true) => {
    setLoading(true);
    setError("");
    let [res, syncRes] = await Promise.all([
      fetchTouristDashboardSummary(),
      fetchHazardSyncStatus(),
    ]);
    if (!res.ok && res.status === 0 && retryOnNetworkError) {
      await new Promise((r) => setTimeout(r, 1200));
      res = await fetchTouristDashboardSummary();
    }
    if (res.ok && res.data) {
      setSummary(res.data);
    } else {
      setError(extractErrorMessage(res, "Unable to load your safety overview."));
    }
    if (syncRes.ok && syncRes.data) {
      setSyncStatus(syncRes.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const seq = ++destZonesSeqRef.current;
    setDestZones([]);
    if (
      !locationCtx ||
      locationCtx.is_demo ||
      typeof locationCtx.latitude !== "number" ||
      typeof locationCtx.longitude !== "number"
    ) {
      setDestZonesLoading(false);
      return;
    }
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
  }, [locationCtx]);

  const activeSession = summary?.location_session || sessionInfo;
  // Never auto-attach a searched destination or map point as the user's actual emergency GPS location
  const sessionPos =
    locationCtx &&
    (locationCtx.selection_kind === "live_gps" || locationCtx.selection_kind === "simulation") &&
    typeof locationCtx.latitude === "number" &&
    typeof locationCtx.longitude === "number"
      ? {
          latitude: locationCtx.latitude,
          longitude: locationCtx.longitude,
          accuracy_m: locationCtx.accuracy_m ?? null,
        }
      : activeSession &&
          typeof activeSession.latest_latitude === "number" &&
          typeof activeSession.latest_longitude === "number"
        ? {
            latitude: activeSession.latest_latitude,
            longitude: activeSession.latest_longitude,
            accuracy_m: activeSession.latest_accuracy_m,
          }
        : null;

  const hasSummary = Boolean(summary);
  const latestRisk = summary?.latest_risk || null;
  const riskMatchesSelected = Boolean(
    latestRisk &&
      locationCtx?.destination_label &&
      latestRisk.destination_label &&
      locationCtx.destination_label
        .toLowerCase()
        .includes(latestRisk.destination_label.split("—")[0].trim().toLowerCase()),
  );

  // Never present a historical assessment for a different location as current safety
  const currentRiskLabel = !hasSummary
    ? "Unavailable"
    : !latestRisk
      ? "Not assessed"
      : locationCtx && !riskMatchesSelected
        ? "Not assessed"
        : latestRisk.overall_risk_level || "Unknown";

  const counts = summary?.counts || null;

  // Combine recent safety zone alerts & incident updates chronologically
  const recentActivity = useMemo(() => {
    const items = [];
    for (const ev of summary?.recent_geofence_events || []) {
      const cleanName = String(ev.geofence_name || "Safety Zone").replace(/^(\[DEMO\]\s*)+/i, "");
      items.push({
        id: `gf-${ev.id}`,
        kind: "zone",
        title: `${ev.event_type === "entry" ? "Entered" : "Exited"} ${cleanName}`,
        subtitle: `Safety zone alert · ${ev.severity || "advisory"}`,
        timestamp: ev.created_at,
        to: "/tourist/map",
        isDemo: Boolean(ev.is_demo),
      });
    }
    for (const inc of summary?.recent_incidents || []) {
      items.push({
        id: `inc-${inc.id}`,
        kind: "incident",
        title: inc.title || "Incident Report",
        subtitle: `${inc.status ? inc.status.replace("_", " ") : "Reported"} · ${inc.category || "Report"}`,
        timestamp: inc.updated_at || inc.created_at,
        to: `/tourist/incidents/${inc.id}`,
        isSos: Boolean(inc.is_sos),
      });
    }
    items.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
    return items.slice(0, 6);
  }, [summary]);

  return (
    <div className="space-y-6">
      {/* Welcome & Location Card */}
      <SurfaceCard>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone="warning">Academic Prototype · Real emergencies dial 112</StatusPill>
            </div>
            <h2 className="pt-1 text-2xl font-bold tracking-tight text-[#172B2A]">
              Welcome back, {user?.full_name || "Traveller"}
            </h2>
            <p className="text-sm text-[#64748B]">
              Check your current area, view nearby safety zones, find medical or police help, or ask
              the AI safety assistant.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SosModal
              sessionPosition={sessionPos}
              sessionMode={
                locationCtx?.location_source === "simulation" || activeSession?.mode === "simulation"
                  ? "simulation"
                  : "live"
              }
              positionTimestampIso={locationCtx?.updated_at || activeSession?.latest_position_at}
              locationLabelHint={locationCtx?.destination_label || ""}
              onIncidentCreated={() => loadDashboard(false)}
            />
            <button
              type="button"
              onClick={() => loadDashboard(false)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-sm font-semibold text-[#172B2A] transition hover:bg-[#F7F8F5]"
            >
              <RefreshIcon className="h-4 w-4 text-[#64748B]" />
              Refresh
            </button>
          </div>
        </div>

        {/* Where am I? Location Selector */}
        <div className="mt-6 space-y-4 rounded-2xl border border-[#E2E8E5] bg-[#F7F8F5] p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Your Location
              </p>
              {locationCtx ? (
                <div className="flex flex-wrap items-center gap-2">
                  <MapPinIcon className="h-4 w-4 shrink-0 text-[#124C46]" />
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
                        : locationCtx.selection_kind === "map_point"
                          ? "Map Selection"
                          : "Searched Destination"}
                  </StatusPill>
                </div>
              ) : (
                <p className="text-sm text-[#64748B]">
                  Search any destination across India or share your live GPS to personalize safety
                  checks.
                </p>
              )}
              {gpsError && <p className="text-xs font-medium text-[#C62838]">{gpsError}</p>}
              {locationCtx && !locationCtx.is_demo && (
                <p className="text-xs text-[#64748B]">
                  {destZonesLoading
                    ? "Checking verified safety zones for this destination..."
                    : destZones.some((z) => z.contains_point || z.relevance === "contains")
                      ? `${destZones.filter((z) => z.contains_point || z.relevance === "contains").length} active safety zone(s) affect this location.`
                      : destZones.length > 0
                        ? `No active zone covers this exact point (${destZones.length} nearby within 50 km).`
                        : "No verified safety zone data is currently available for this location. This does not confirm that the destination is safe."}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={gpsLoading}
                onClick={requestConsentedGps}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0E3B36] disabled:opacity-60"
              >
                <MapPinIcon className="h-4 w-4" />
                {gpsLoading ? "Locating..." : "Use my current location"}
              </button>

              {locationCtx && (
                <button
                  type="button"
                  onClick={clearLocation}
                  className="min-h-[40px] rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#172B2A]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <DestinationSearchBox compact onSelectDestination={selectSearchedDestination} />
        </div>
      </SurfaceCard>

      {error && <ErrorState message={error} onRetry={() => loadDashboard(false)} />}
      {loading && !summary && <LoadingState message="Loading your safety overview..." />}

      {/* Safety Overview Summary */}
      <section aria-label="Safety overview">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SurfaceCard padding="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Safety Assessment
              </p>
              <ShieldCheckIcon className="h-4 w-4 text-[#124C46]" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StatusPill tone={getRiskTone(currentRiskLabel)}>{currentRiskLabel}</StatusPill>
              {currentRiskLabel !== "Not assessed" &&
                currentRiskLabel !== "Unavailable" &&
                latestRisk && (
                  <span className="text-[11px] font-medium text-[#64748B]">
                    {latestRisk.location_source === "simulation" ? "Simulated" : "Live GPS"}
                  </span>
                )}
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#64748B]">
              {!hasSummary
                ? "Safety summary could not be loaded."
                : currentRiskLabel === "Not assessed"
                  ? latestRisk
                    ? `Current location not yet assessed. Last saved check: ${latestRisk.destination_label || "previous area"} (${latestRisk.overall_risk_level}).`
                    : "Run a safety check in Safety Centre to assess your area."
                  : `${latestRisk.destination_label || "Selected area"} · ${formatTimestampReadable(
                      latestRisk.assessed_at,
                    )}`}
            </p>
          </SurfaceCard>

          <SurfaceCard padding="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Local Weather
              </p>
              <SunCloudIcon className="h-4 w-4 text-[#124C46]" />
            </div>
            <p className="mt-3 text-lg font-bold text-[#172B2A]">
              {!hasSummary
                ? "Unavailable"
                : currentRiskLabel !== "Not assessed" &&
                    latestRisk?.weather_risk_level &&
                    latestRisk.weather_risk_level !== "Unknown"
                  ? `${latestRisk.weather_risk_level} Weather Risk`
                  : "Check Live Forecast"}
            </p>
            <p className="mt-2 text-xs text-[#64748B]">
              <Link to="/tourist/safety" className="font-semibold text-[#124C46] hover:underline">
                View temperature &amp; conditions &rarr;
              </Link>
            </p>
          </SurfaceCard>

          <SurfaceCard padding="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Nearby Safety Zones
              </p>
              <AlertTriangleIcon className="h-4 w-4 text-[#D97706]" />
            </div>
            <p className="mt-3 text-2xl font-bold text-[#172B2A]">
              {hasSummary ? counts.active_demo_geofences : "—"}
            </p>
            <p className="mt-2 text-xs text-[#64748B]">
              {syncStatus?.synced_at
                ? `Official alerts synced ${formatTimestampReadable(syncStatus.synced_at)}`
                : "Safety zones monitored on Explore Map"}
            </p>
          </SurfaceCard>

          <SurfaceCard padding="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Active Reports
              </p>
              <FileTextIcon className="h-4 w-4 text-[#124C46]" />
            </div>
            <p className="mt-3 text-2xl font-bold text-[#172B2A]">
              {hasSummary ? counts.active_incidents : "—"}
            </p>
            <p className="mt-2 text-xs text-[#64748B]">
              {hasSummary && counts.active_incidents > 0 ? (
                <Link to="/tourist/incidents" className="font-semibold text-[#124C46] hover:underline">
                  Track report status &rarr;
                </Link>
              ) : (
                "Open or in-progress reports"
              )}
            </p>
          </SurfaceCard>
        </div>
      </section>

      {/* Four Prominent Quick Actions */}
      <section aria-label="Quick actions">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[#64748B]">
          What would you like to do?
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/tourist/map"
            className="group rounded-2xl border border-[#E2E8E5] bg-white p-5 transition hover:border-[#124C46] hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6EEE9] text-[#124C46] transition group-hover:bg-[#124C46] group-hover:text-white">
              <MapIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-[#172B2A]">Explore Map</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              See your location and active safety zones on the interactive map.
            </p>
          </Link>

          <Link
            to="/tourist/safety"
            className="group rounded-2xl border border-[#E2E8E5] bg-white p-5 transition hover:border-[#124C46] hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6EEE9] text-[#124C46] transition group-hover:bg-[#124C46] group-hover:text-white">
              <ShieldCheckIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-[#172B2A]">Check Local Safety</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              View current weather conditions and run a safety assessment for your area.
            </p>
          </Link>

          <Link
            to="/tourist/nearby-help"
            className="group rounded-2xl border border-[#E2E8E5] bg-white p-5 transition hover:border-[#124C46] hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6EEE9] text-[#124C46] transition group-hover:bg-[#124C46] group-hover:text-white">
              <HeartPulseIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-[#172B2A]">Find Nearby Help</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Locate mapped hospitals and police stations near your selected location.
            </p>
          </Link>

          <Link
            to="/tourist/assistant"
            className="group rounded-2xl border border-[#E2E8E5] bg-white p-5 transition hover:border-[#124C46] hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6EEE9] text-[#124C46] transition group-hover:bg-[#124C46] group-hover:text-white">
              <SparklesIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-[#172B2A]">Ask AI Assistant</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Get safety guidance, disaster tips, and live status answers from the AI assistant.
            </p>
          </Link>
        </div>
      </section>

      {/* Recent Activity */}
      <SurfaceCard>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#172B2A]">Recent Activity</h2>
            <p className="text-xs text-[#64748B]">
              Latest safety zone alerts and incident report updates
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/tourist/incidents"
              className="text-xs font-semibold text-[#124C46] hover:underline"
            >
              View All Reports
            </Link>
            <Link
              to="/tourist/notifications"
              className="text-xs font-semibold text-[#124C46] hover:underline"
            >
              View All Alerts
            </Link>
          </div>
        </div>

        {recentActivity.length === 0 ? (
          <div className="mt-4 rounded-xl bg-[#F7F8F5] px-4 py-6 text-center text-xs text-[#64748B]">
            No recent safety zone alerts or report updates yet.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#E2E8E5]">
            {recentActivity.map((item) => (
              <li key={item.id}>
                <Link
                  to={item.to}
                  className="flex items-center justify-between gap-4 py-3 transition hover:bg-[#F7F8F5]/70 px-2 rounded-xl"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#172B2A]">{item.title}</p>
                      {item.isSos && <StatusPill tone="emergency">SOS</StatusPill>}
                      {item.isDemo && <StatusPill tone="warning">Demo</StatusPill>}
                    </div>
                    <p className="mt-0.5 text-xs capitalize text-[#64748B]">{item.subtitle}</p>
                  </div>
                  <span className="shrink-0 text-xs text-[#64748B]">
                    {formatTimestampReadable(item.timestamp)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SurfaceCard>
    </div>
  );
}
