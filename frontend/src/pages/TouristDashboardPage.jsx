import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import LoadingState from "../components/LoadingState";
import SosModal from "../components/SosModal";
import { useAuth } from "../context/AuthContext";
import { useLocationContext } from "../context/LocationContext";
import { useNotifications } from "../context/NotificationContext";
import { fetchTouristDashboardSummary, extractErrorMessage } from "../services/api";
import { DEMO_DESTINATIONS } from "../utils/geolocation";
import { formatTimestampReadable, getRiskLevelStyle } from "../utils/safety";

export default function TouristDashboardPage() {
  const { user } = useAuth();
  const {
    locationCtx,
    sessionInfo,
    gpsLoading,
    gpsError,
    selectSimulationPreset,
    requestConsentedGps,
    clearLocation,
  } = useLocationContext();
  const { unreadCount, notifications, markRead } = useNotifications();

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async (retryOnNetworkError = true) => {
    setLoading(true);
    setError("");
    let res = await fetchTouristDashboardSummary();
    if (!res.ok && res.status === 0 && retryOnNetworkError) {
      await new Promise((r) => setTimeout(r, 1200));
      res = await fetchTouristDashboardSummary();
    }
    if (res.ok && res.data) {
      setSummary(res.data);
    } else {
      setError(extractErrorMessage(res, "Unable to load tourist dashboard summary."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const activeSession = summary?.location_session || sessionInfo;
  const sessionPos =
    locationCtx && typeof locationCtx.latitude === "number" && typeof locationCtx.longitude === "number"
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
  const riskLabel = !hasSummary ? "Unavailable" : latestRisk?.overall_risk_level || "Unknown";
  const riskStyle = getRiskLevelStyle(riskLabel);
  const counts = summary?.counts || null;
  const effectiveUnread = hasSummary ? (unreadCount ?? counts?.unread_notifications ?? 0) : null;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Overview Header */}
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-teal-300">
                Tourist Portal
              </span>
              <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-300">
                Academic Prototype — Not Emergency Dispatch (Dial 112)
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-slate-900">
              Welcome, {user?.full_name || "Tourist"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Unified safety command center for location monitoring, weather &amp; risk checks,
              AI guidance, SOS reporting, and real-time notifications.
            </p>
            {summary?.generated_at && (
              <p className="mt-1.5 text-xs text-slate-400">
                Last updated: {formatTimestampReadable(summary.generated_at)}
              </p>
            )}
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
              onIncidentCreated={() => loadDashboard()}
            />
            <button
              type="button"
              onClick={() => loadDashboard(false)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </div>

        {/* Authorized Location Context Strip */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Authorized Location Context
              </p>
              {locationCtx ? (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-800">
                  <span className="font-semibold">{locationCtx.destination_label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                      locationCtx.is_demo
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {locationCtx.is_demo ? "SIMULATION" : "CONSENTED LIVE GPS"}
                  </span>
                  <span className="text-xs text-slate-500">
                    Session: {activeSession?.is_active ? "Active" : "Context Ready"}
                  </span>
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-600">
                  No authorized location selected. Select a simulation preset or grant explicit live
                  GPS consent when needed.
                </p>
              )}
              {gpsError && <p className="mt-1 text-xs text-rose-700">{gpsError}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {DEMO_DESTINATIONS.slice(0, 3).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => selectSimulationPreset(d, "insideCircle")}
                  className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sim: {d.label.split(",")[0]}
                </button>
              ))}
              <button
                type="button"
                disabled={gpsLoading}
                onClick={requestConsentedGps}
                className="min-h-[36px] rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {gpsLoading ? "Locating..." : "Use Live GPS"}
              </button>
              {locationCtx && (
                <button
                  type="button"
                  onClick={clearLocation}
                  className="min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                >
                  Clear Location
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {error && <ErrorState message={error} onRetry={() => loadDashboard(false)} />}
      {loading && !summary && <LoadingState label="Loading tourist safety overview..." />}

      {/* Safety Overview Cards */}
      <section aria-label="Safety overview metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Latest Saved Risk
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                riskStyle.badgeClass
              }`}
            >
              {riskLabel}
            </span>
            {latestRisk && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                {latestRisk.location_source === "simulation" ? "Sim" : "Live GPS"}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {!hasSummary
              ? "Dashboard summary unavailable — missing data is not treated as safe."
              : latestRisk
                ? `${latestRisk.destination_label || "Saved location"} • ${formatTimestampReadable(latestRisk.assessed_at)}${
                    locationCtx && !riskMatchesSelected
                      ? " (Current selected location unassessed: Unknown)"
                      : ""
                  }`
                : "No assessment yet — missing data is not treated as safe."}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Weather Risk Status
          </p>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {!hasSummary
              ? "Unavailable"
              : latestRisk?.weather_risk_level && latestRisk.weather_risk_level !== "Unknown"
                ? `${latestRisk.weather_risk_level} Risk`
                : "Unavailable"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {!hasSummary
              ? "Dashboard summary unavailable"
              : latestRisk?.destination_label || "Open Safety & Weather for live forecast"}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Demo Geofences
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {hasSummary ? counts.active_demo_geofences : "Unavailable"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {hasSummary ? "Active synthetic zones" : "Dashboard summary unavailable"}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Active Incidents
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {hasSummary ? counts.active_incidents : "Unavailable"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {hasSummary ? "Open or in-progress reports" : "Dashboard summary unavailable"}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Unread Notifications
          </p>
          <p className="mt-2 text-2xl font-bold text-teal-800">
            {effectiveUnread !== null ? effectiveUnread : "Unavailable"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Real-time &amp; persisted alerts</p>
        </article>
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">Quick Actions</h2>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/tourist/map"
            className="flex min-h-[44px] items-center justify-center rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            Open Interactive Map
          </Link>
          <Link
            to="/tourist/safety"
            className="flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Check Weather &amp; Safety
          </Link>
          <Link
            to="/tourist/safety"
            className="flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
          >
            Find Hospitals &amp; Police
          </Link>
          <Link
            to="/tourist/assistant"
            className="flex min-h-[44px] items-center justify-center rounded-lg border border-teal-300 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-900 transition hover:bg-teal-100"
          >
            Open AI &amp; Agentic Assistant
          </Link>
          <Link
            to="/tourist/incidents"
            className="flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
          >
            View Incident History
          </Link>
          <Link
            to="/profile"
            className="flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
          >
            Account &amp; Profile
          </Link>
        </div>
      </section>

      {/* Recent Activity Grid */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Recent Geofence Events */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Geofence Events</h2>
            <Link to="/tourist/map" className="text-xs font-semibold text-teal-700 hover:underline">
              Open Map
            </Link>
          </div>
          {!summary?.recent_geofence_events?.length ? (
            <p className="mt-4 rounded-lg bg-slate-50 p-4 text-xs text-slate-500">
              No geofence entry or exit transitions recorded yet for your account.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {summary.recent_geofence_events.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {ev.is_demo && !String(ev.geofence_name || "").startsWith("[DEMO]") ? "[DEMO] " : ""}
                      {ev.event_type === "entry" ? "Entered" : "Exited"} {ev.geofence_name}
                    </p>
                    <p className="text-slate-500">Severity: {ev.severity}</p>
                  </div>
                  <span className="shrink-0 text-slate-400">
                    {formatTimestampReadable(ev.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Recent Incidents */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Incident Updates</h2>
            <Link
              to="/tourist/incidents"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              View All
            </Link>
          </div>
          {!summary?.recent_incidents?.length ? (
            <p className="mt-4 rounded-lg bg-slate-50 p-4 text-xs text-slate-500">
              No incident or SOS reports submitted under your account.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {summary.recent_incidents.map((inc) => (
                <li key={inc.id} className="py-2.5 text-xs">
                  <Link
                    to={`/tourist/incidents/${inc.id}`}
                    className="flex items-center justify-between gap-3 hover:text-teal-700"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {inc.is_sos ? "[SOS] " : ""}
                        {inc.incident_ref} — {inc.title}
                      </p>
                      <p className="text-slate-500">
                        Status: {inc.status.replace("_", " ")} • Priority: {inc.priority}
                      </p>
                    </div>
                    <span className="shrink-0 text-slate-400">
                      {formatTimestampReadable(inc.updated_at || inc.created_at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Recent Notifications */}
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Notifications</h2>
            <span className="text-xs text-slate-500">{effectiveUnread} unread</span>
          </div>
          {!notifications?.length && !summary?.recent_notifications?.length ? (
            <p className="mt-4 rounded-lg bg-slate-50 p-4 text-xs text-slate-500">
              No notifications yet. Geofence transitions and admin incident updates will appear here
              in real time.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {(notifications.length ? notifications.slice(0, 5) : summary.recent_notifications).map(
                (n) => (
                  <li key={n.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {!n.is_read && (
                          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-teal-600" />
                        )}
                        {n.is_demo && !String(n.title || "").startsWith("[DEMO]") ? "[DEMO] " : ""}
                        {n.title}
                      </p>
                      <p className="text-slate-600">{n.message}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-slate-400">{formatTimestampReadable(n.created_at)}</span>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => markRead(n.id)}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </li>
                ),
              )}
            </ul>
          )}
        </article>
      </section>
    </main>
  );
}
