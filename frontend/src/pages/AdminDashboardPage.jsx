import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import LoadingState from "../components/LoadingState";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import {
  extractErrorMessage,
  fetchAdminAgentLogs,
  fetchAdminAgentSummary,
  fetchAdminDashboardSummary,
  fetchAdminIncidentsSummary,
  fetchAdminKnowledgeSummary,
  fetchAdminRiskSummary,
  fetchAdminUsers,
} from "../services/api";
import { formatTimestampReadable, getRiskLevelStyle } from "../utils/safety";

const UPCOMING_ADMIN_MODULES = [
  {
    name: "System Evaluation & Final QA",
    module: "Module 10 — Upcoming",
    detail: "End-to-end verification, responsive QA, and final academic project closure.",
  },
];

export default function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("all");
  const [adminOverview, setAdminOverview] = useState(null);
  const [usersData, setUsersData] = useState({ items: [], total: 0, page: 1, page_size: 10 });
  const [incidentSummary, setIncidentSummary] = useState(null);
  const [riskSummary, setRiskSummary] = useState(null);
  const [kbSummary, setKbSummary] = useState(null);
  const [agentSummary, setAgentSummary] = useState(null);
  const [agentLogs, setAgentLogs] = useState({ items: [], total: 0, page: 1, page_size: 5 });
  const [agentPage, setAgentPage] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async (targetPage, targetAgentPage = 1) => {
    setLoading(true);
    setError("");
    const [res, sumRes, riskRes, kbRes, agSumRes, agLogsRes, ovRes] = await Promise.all([
      fetchAdminUsers(targetPage, 10),
      fetchAdminIncidentsSummary(),
      fetchAdminRiskSummary(),
      fetchAdminKnowledgeSummary(),
      fetchAdminAgentSummary(),
      fetchAdminAgentLogs({ page: targetAgentPage, pageSize: 5 }),
      fetchAdminDashboardSummary(),
    ]);
    if (ovRes.ok && ovRes.data) {
      setAdminOverview(ovRes.data);
    }
    if (sumRes.ok && sumRes.data) {
      setIncidentSummary(sumRes.data);
    }
    if (riskRes.ok && riskRes.data) {
      setRiskSummary(riskRes.data);
    }
    if (kbRes.ok && kbRes.data) {
      setKbSummary(kbRes.data);
    }
    if (agSumRes.ok && agSumRes.data) {
      setAgentSummary(agSumRes.data);
    }
    if (agLogsRes.ok && agLogsRes.data) {
      setAgentLogs(agLogsRes.data);
    }
    if (res.ok && res.data) {
      setUsersData(res.data);
    } else {
      setError(extractErrorMessage(res, "Failed to load registered users."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadUsers(page, agentPage);
  }, [page, agentPage, loadUsers]);

  // Debounced refresh of DB-only incident & overview metrics when new incident_reported notification arrives
  const latestNotifId = notifications[0]?.id;
  const latestNotifType = notifications[0]?.notification_type;
  useEffect(() => {
    if (!latestNotifId || latestNotifType !== "incident_reported") return;
    const timer = setTimeout(async () => {
      const [sumRes, ovRes] = await Promise.all([
        fetchAdminIncidentsSummary(),
        fetchAdminDashboardSummary(),
      ]);
      if (sumRes.ok && sumRes.data) setIncidentSummary(sumRes.data);
      if (ovRes.ok && ovRes.data) setAdminOverview(ovRes.data);
    }, 900);
    return () => clearTimeout(timer);
  }, [latestNotifId, latestNotifType]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const totalPages = Math.max(1, Math.ceil(usersData.total / usersData.page_size));

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-teal-300">
              Role: Administrator (Academic Prototype Operator)
            </span>
            <h1 className="mt-3 text-2xl font-bold text-slate-900">
              Welcome, {user?.full_name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Protected administration portal ({user?.email}). Showing database-backed
              registered users only.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/admin/incidents"
              className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-800"
            >
              Manage Incidents
              {incidentSummary?.open_unacknowledged > 0
                ? ` (${incidentSummary.open_unacknowledged} New)`
                : ""}
            </Link>
            <Link
              to="/admin/geofences"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              Manage Geofences
            </Link>
            <Link
              to="/profile"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Profile
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {incidentSummary && incidentSummary.open_unacknowledged > 0 && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-950"
        >
          <span>
            <strong>{incidentSummary.open_unacknowledged}</strong> newly reported / unacknowledged
            incident(s) pending administrator review (Total logged: {incidentSummary.total}).
          </span>
          <Link to="/admin/incidents" className="font-semibold underline">
            Open Incident Console &rarr;
          </Link>
        </div>
      )}

      {/* Database-Backed Overview Metrics */}
      {adminOverview?.metrics && (
        <section
          aria-label="Administrator overview metrics"
          className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Registered Users</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">{adminOverview.metrics.total_users}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active Demo Geofences</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">{adminOverview.metrics.active_geofences}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Incidents (Open / Resolved)
            </p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">
              {adminOverview.metrics.total_incidents}{" "}
              <span className="text-xs font-medium text-slate-500">
                ({adminOverview.metrics.open_incidents} open / {adminOverview.metrics.resolved_incidents} resolved)
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Unread Admin Alerts</p>
            <p className="mt-1.5 text-2xl font-bold text-teal-800">
              {unreadCount ?? adminOverview.metrics.unread_notifications}
            </p>
          </div>
        </section>
      )}

      {/* Section Filter Tabs */}
      <nav aria-label="Dashboard sections" className="mt-6 flex flex-wrap gap-2">
        {[
          { id: "all", label: "All Sections" },
          { id: "operations", label: "Users & Operations" },
          { id: "risk", label: "Risk & Providers" },
          { id: "ai", label: "Knowledge & AI Agents" },
          { id: "notifications", label: `Notifications (${unreadCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              activeTab === tab.id
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {(activeTab === "all" || activeTab === "notifications") && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Administrator Notification Center
              </h2>
              <p className="text-xs text-slate-500">
                Persisted real-time SOS &amp; incident alerts ({unreadCount} unread)
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Mark All Read
              </button>
            )}
          </div>
          {!notifications.length ? (
            <p className="mt-4 rounded-lg bg-slate-50 p-4 text-xs text-slate-500">
              No administrator notifications recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {notifications.slice(0, 8).map((n) => (
                <li key={n.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {!n.is_read && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-600" />}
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
                        Read
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {(activeTab === "all" || activeTab === "operations") && (
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Registered Users (Read-Only)
            </h2>
            <p className="text-xs text-slate-500">
              Total registered accounts: {usersData.total}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadUsers(page)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh List
          </button>
        </div>

        <div className="mt-4">
          {loading ? (
            <LoadingState message="Loading registered users..." />
          ) : error ? (
            <ErrorState
              title="Unable to load users"
              message={error}
              onRetry={() => loadUsers(page)}
            />
          ) : usersData.items.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
              No registered users found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Full Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {usersData.items.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        #{u.id}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {u.full_name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            u.role === "admin"
                              ? "bg-slate-900 text-teal-300"
                              : "bg-teal-50 text-teal-800"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {u.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(u.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!loading && !error && usersData.total > 0 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
            <span>
              Page {usersData.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
      )}

      {(activeTab === "all" || activeTab === "risk") && (
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Safety Risk Assessments &amp; External Provider Health (Module 6)
            </h2>
            <p className="text-xs text-slate-500">
              Database-backed rule-based assessment metrics and configuration status (no secrets exposed).
            </p>
          </div>
          {riskSummary?.external_services && (
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  riskSummary.external_services.openweather_configured
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                OpenWeatherMap:{" "}
                {riskSummary.external_services.openweather_configured
                  ? "Configured"
                  : "Not Configured"}
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                Overpass API: Enabled
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  riskSummary.external_services.nominatim_enabled
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                Nominatim: {riskSummary.external_services.nominatim_enabled ? "Enabled" : "Disabled"}
              </span>
            </div>
          )}
        </div>

        {riskSummary ? (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Total Assessed</p>
                <p className="mt-0.5 text-xl font-bold text-slate-900">{riskSummary.total}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-xs text-emerald-800">Low Risk</p>
                <p className="mt-0.5 text-xl font-bold text-emerald-950">{riskSummary.low}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-xs text-amber-800">Moderate Risk</p>
                <p className="mt-0.5 text-xl font-bold text-amber-950">{riskSummary.moderate}</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                <p className="text-xs text-rose-800">High Risk</p>
                <p className="mt-0.5 text-xl font-bold text-rose-950">{riskSummary.high}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Unknown</p>
                <p className="mt-0.5 text-xl font-bold text-slate-900">{riskSummary.unknown}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Simulation / GPS</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {riskSummary.demo_assessments} / {riskSummary.live_gps_assessments}
                </p>
              </div>
            </div>

            {Array.isArray(riskSummary.recent_assessments) &&
              riskSummary.recent_assessments.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Assessed At</th>
                        <th className="px-3 py-2">Tourist</th>
                        <th className="px-3 py-2">Context</th>
                        <th className="px-3 py-2">Overall Risk</th>
                        <th className="px-3 py-2">Weather / Geofence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {riskSummary.recent_assessments.map((item) => {
                        const style = getRiskLevelStyle(item.overall_risk_level);
                        return (
                          <tr key={item.id}>
                            <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                              {formatTimestampReadable(item.assessed_at)}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              {item.user_name || `User #${item.user_id}`}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {item.destination_label || item.location_source}
                              {item.is_demo && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  DEMO
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${style.badgeClass}`}
                              >
                                {item.overall_risk_level}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {item.weather_risk_level} / {item.geofence_risk_level}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">Loading risk assessment summary...</p>
        )}
      </section>
      )}

      {(activeTab === "all" || activeTab === "ai") && (
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              AI Knowledge Base &amp; Gemini RAG Readiness (Module 7)
            </h2>
            <p className="text-xs text-slate-500">
              Indexed authoritative document counts, FAISS vector store readiness, and Gemini configuration status (no secrets exposed).
            </p>
          </div>
          {kbSummary && (
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  kbSummary.faiss_ready
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-rose-50 text-rose-800"
                }`}
              >
                FAISS: {kbSummary.faiss_ready ? "Ready" : "Unavailable"}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  kbSummary.gemini_configured
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                Gemini: {kbSummary.gemini_configured ? `Configured (${kbSummary.gemini_model})` : "Not Configured"}
              </span>
            </div>
          )}
        </div>

        {kbSummary ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Indexed Documents</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{kbSummary.indexed_documents}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Total Chunks</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{kbSummary.total_chunks}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Embedding Model</p>
              <p
                title={kbSummary.embedding_model}
                className="mt-1 break-all font-mono text-xs font-semibold text-slate-900"
              >
                {kbSummary.embedding_model}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Last Indexed</p>
              <p className="mt-1 text-xs font-semibold text-slate-900">
                {kbSummary.last_indexed_at ? formatTimestampReadable(kbSummary.last_indexed_at) : "Never"}
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">Loading knowledge base summary...</p>
        )}
      </section>
      )}

      {(activeTab === "all" || activeTab === "risk") && (
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Multi-Agent Execution Logs &amp; Metrics (Module 8)
            </h2>
            <p className="text-xs text-slate-500">
              Sanitized database-backed execution metadata (no raw prompts, chat messages, GPS coordinates, or private reasoning).
            </p>
          </div>
          {agentSummary && (
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
              Avg Duration: {agentSummary.avg_duration_ms} ms
            </span>
          )}
        </div>

        {agentSummary ? (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Total Executions</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{agentSummary.total_executions}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs text-emerald-700">Successful</p>
                <p className="mt-1 text-xl font-bold text-emerald-900">{agentSummary.successful_executions}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-700">Partial</p>
                <p className="mt-1 text-xl font-bold text-amber-900">{agentSummary.partial_executions}</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                <p className="text-xs text-rose-700">Failed</p>
                <p className="mt-1 text-xl font-bold text-rose-900">{agentSummary.failed_executions}</p>
              </div>
            </div>

            {(Object.keys(agentSummary.agent_selection_counts || {}).length > 0 ||
              Object.keys(agentSummary.tool_execution_counts || {}).length > 0) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="font-semibold text-slate-700">Agent Selection Counts</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {Object.entries(agentSummary.agent_selection_counts || {}).map(([ag, cnt]) => (
                      <span key={ag} className="rounded bg-white px-2 py-0.5 font-mono text-slate-700 border border-slate-200">
                        {ag}: {cnt}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="font-semibold text-slate-700">Tool Execution Counts</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {Object.entries(agentSummary.tool_execution_counts || {}).map(([tl, cnt]) => (
                      <span key={tl} className="rounded bg-white px-2 py-0.5 font-mono text-slate-700 border border-slate-200">
                        {tl}: {cnt}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {agentLogs.items.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-600">
                No multi-agent execution logs recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Execution ID</th>
                      <th className="px-3 py-2">Agents</th>
                      <th className="px-3 py-2">Tools</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Duration</th>
                      <th className="px-3 py-2">Timestamp</th>
                      <th className="px-3 py-2">Failure Category</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {agentLogs.items.map((log) => (
                      <tr key={log.execution_id}>
                        <td className="px-3 py-2 font-mono text-slate-700">{log.execution_id}</td>
                        <td className="px-3 py-2 text-slate-700">
                          {log.selected_agents.length > 0 ? log.selected_agents.join(", ") : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600">
                          {log.executed_tools.length > 0 ? log.executed_tools.join(", ") : "—"}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold uppercase text-slate-800">
                            {log.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{log.duration_ms} ms</td>
                        <td className="px-3 py-2 text-slate-500">
                          {formatTimestampReadable(log.created_at)}
                        </td>
                        <td className="px-3 py-2 text-slate-500">{log.error_category || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {agentLogs.total > agentLogs.page_size && (
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-600">
                <span>
                  Logs page {agentLogs.page} of {Math.max(1, Math.ceil(agentLogs.total / agentLogs.page_size))}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={agentPage <= 1}
                    onClick={() => setAgentPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={agentPage >= Math.ceil(agentLogs.total / agentLogs.page_size)}
                    onClick={() => setAgentPage((p) => p + 1)}
                    className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">Loading agent execution logs...</p>
        )}
      </section>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Active &amp; Upcoming Administration Modules
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <article className="rounded-xl border border-teal-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 4 &mdash; Active
            </span>
            <h3 className="mt-2 text-base font-semibold text-slate-900">
              Geofence Management
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Create, preview, edit, and activate/deactivate circular and polygon demonstration geofences.
            </p>
            <Link
              to="/admin/geofences"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Open Geofence Manager &rarr;
            </Link>
          </article>
          <article className="rounded-xl border border-rose-200 bg-white p-5 shadow-sm">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
              Module 5 &mdash; Active
            </span>
            <h3 className="mt-2 text-base font-semibold text-slate-900">
              Incident Management
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Review tourist SOS &amp; incident reports, adjust priorities, post notes, and progress statuses.
            </p>
            <Link
              to="/admin/incidents"
              className="mt-3 inline-flex text-xs font-semibold text-teal-700 hover:underline"
            >
              Open Incident Console &rarr;
            </Link>
          </article>
          {UPCOMING_ADMIN_MODULES.map((item) => (
            <article
              key={item.name}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                {item.module}
              </span>
              <h3 className="mt-2 text-base font-semibold text-slate-900">
                {item.name}
              </h3>
              <p className="mt-1 text-sm text-slate-600">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
