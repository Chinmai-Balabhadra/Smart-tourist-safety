import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import {
  AlertTriangleIcon,
  BellIcon,
  MapIcon,
  RefreshIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "../components/Icons";
import LoadingState from "../components/LoadingState";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useNotifications } from "../context/NotificationContext";
import {
  extractErrorMessage,
  fetchAdminDashboardSummary,
  fetchAdminIncidents,
  fetchAdminIncidentsSummary,
} from "../services/api";
import { formatTimestampReadable } from "../utils/safety";

function getStatusTone(status) {
  if (status === "Resolved") return "success";
  if (status === "In Progress") return "primary";
  if (status === "Acknowledged") return "warning";
  return "neutral";
}

function getPriorityTone(priority) {
  if (priority === "Critical" || priority === "High") return "emergency";
  if (priority === "Medium") return "warning";
  return "neutral";
}

export default function AdminDashboardPage() {
  const { notifications, unreadCount } = useNotifications();

  const [overview, setOverview] = useState(null);
  const [incidentSummary, setIncidentSummary] = useState(null);
  const [recentIncidents, setRecentIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    const [ovRes, sumRes, incRes] = await Promise.all([
      fetchAdminDashboardSummary(),
      fetchAdminIncidentsSummary(),
      fetchAdminIncidents({ page: 1, pageSize: 6 }),
    ]);

    if (ovRes.ok && ovRes.data) setOverview(ovRes.data);
    if (sumRes.ok && sumRes.data) setIncidentSummary(sumRes.data);
    if (incRes.ok && incRes.data?.items) setRecentIncidents(incRes.data.items);

    if (!ovRes.ok && !sumRes.ok) {
      setError(extractErrorMessage(ovRes, "Unable to load administrator operations overview."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const latestNotifId = notifications[0]?.id;
  const latestNotifType = notifications[0]?.notification_type;
  useEffect(() => {
    if (!latestNotifId || latestNotifType !== "incident_reported") return;
    const timer = setTimeout(() => {
      loadOverview();
    }, 900);
    return () => clearTimeout(timer);
  }, [latestNotifId, latestNotifType, loadOverview]);

  const metrics = overview?.metrics || {};
  const newEmergencyCount = incidentSummary?.open_unacknowledged ?? metrics.open_incidents ?? 0;

  return (
    <div className="space-y-6">
      {/* Highest Priority Banner: New Emergency / Unacknowledged Reports */}
      {newEmergencyCount > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C62838] text-white">
              <AlertTriangleIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#C62838]">
                {newEmergencyCount} New Incident Report{newEmergencyCount === 1 ? "" : "s"} Awaiting
                Review
              </h2>
              <p className="mt-0.5 text-xs text-[#172B2A]">
                Newly reported tourist incidents require administrator acknowledgement and status
                triage.
              </p>
            </div>
          </div>
          <Link
            to="/admin/incidents"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#C62838] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#A51E2C]"
          >
            Review Incidents &rarr;
          </Link>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={loadOverview} />}
      {loading && !overview && <LoadingState message="Loading operations overview..." />}

      {/* Operations Metrics Grid */}
      <section aria-label="Operations metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SurfaceCard padding="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              New Emergency Reports
            </p>
            <AlertTriangleIcon className="h-4 w-4 text-[#C62838]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#C62838]">
            {incidentSummary?.open_unacknowledged ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Unacknowledged reports in queue</p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Open Incidents
            </p>
            <AlertTriangleIcon className="h-4 w-4 text-[#D97706]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#172B2A]">
            {metrics.open_incidents ?? incidentSummary?.total ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Reported, acknowledged, or in progress</p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Resolved Incidents
            </p>
            <ShieldCheckIcon className="h-4 w-4 text-[#15803D]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#15803D]">
            {incidentSummary?.resolved ?? metrics.resolved_incidents ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Completed academic incident records</p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Active Safety Zones
            </p>
            <MapIcon className="h-4 w-4 text-[#124C46]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#172B2A]">
            {metrics.active_geofences ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            <Link to="/admin/geofences" className="font-semibold text-[#124C46] hover:underline">
              Manage safety zones &rarr;
            </Link>
          </p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Registered Users
            </p>
            <UsersIcon className="h-4 w-4 text-[#124C46]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#172B2A]">
            {metrics.registered_users ?? "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            <Link to="/admin/users" className="font-semibold text-[#124C46] hover:underline">
              View user directory &rarr;
            </Link>
          </p>
        </SurfaceCard>

        <SurfaceCard padding="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Unread Notifications
            </p>
            <BellIcon className="h-4 w-4 text-[#124C46]" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#124C46]">{unreadCount}</p>
          <p className="mt-1 text-xs text-[#64748B]">
            <Link to="/admin/notifications" className="font-semibold text-[#124C46] hover:underline">
              Open notification centre &rarr;
            </Link>
          </p>
        </SurfaceCard>
      </section>

      {/* Clean Recent Incident Management Table */}
      <SurfaceCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#172B2A]">Recent Incidents</h2>
            <p className="text-xs text-[#64748B]">
              Latest tourist reports requiring review or status updates
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadOverview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
            >
              <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
              Refresh
            </button>
            <Link
              to="/admin/incidents"
              className="rounded-xl bg-[#124C46] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0E3B36]"
            >
              Open Incident Console
            </Link>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8E5] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 pr-4">Report</th>
                <th className="py-2.5 pr-4">Category</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Priority</th>
                <th className="py-2.5 pr-4">Reported</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8E5]">
              {recentIncidents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#64748B]">
                    No incident reports found.
                  </td>
                </tr>
              ) : (
                recentIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-[#F7F8F5]/60">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#172B2A]">
                        {inc.is_sos && (
                          <span className="mr-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-[#C62838]">
                            SOS
                          </span>
                        )}
                        {inc.title}
                      </p>
                      <p className="font-mono text-[11px] text-[#64748B]">{inc.incident_ref}</p>
                    </td>
                    <td className="py-3 pr-4 text-[#64748B]">{inc.category}</td>
                    <td className="py-3 pr-4">
                      <StatusPill tone={getStatusTone(inc.status)}>{inc.status}</StatusPill>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill tone={getPriorityTone(inc.priority)}>{inc.priority}</StatusPill>
                    </td>
                    <td className="py-3 pr-4 text-[#64748B]">
                      {formatTimestampReadable(inc.created_at)}
                    </td>
                    <td className="py-3 text-right">
                      <Link
                        to="/admin/incidents"
                        className="font-semibold text-[#124C46] hover:underline"
                      >
                        Manage &rarr;
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </div>
  );
}
