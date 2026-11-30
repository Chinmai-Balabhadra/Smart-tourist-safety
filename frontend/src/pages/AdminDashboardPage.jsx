import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import LoadingState from "../components/LoadingState";
import { useAuth } from "../context/AuthContext";
import { extractErrorMessage, fetchAdminIncidentsSummary, fetchAdminUsers } from "../services/api";

const UPCOMING_ADMIN_MODULES = [
  {
    name: "Agent Execution Logs",
    module: "Module 8 — Upcoming",
    detail: "Inspect sanitized read-only tool execution summaries.",
  },
];

export default function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [usersData, setUsersData] = useState({ items: [], total: 0, page: 1, page_size: 10 });
  const [incidentSummary, setIncidentSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async (targetPage) => {
    setLoading(true);
    setError("");
    const [res, sumRes] = await Promise.all([
      fetchAdminUsers(targetPage, 10),
      fetchAdminIncidentsSummary(),
    ]);
    if (sumRes.ok && sumRes.data) {
      setIncidentSummary(sumRes.data);
    }
    if (res.ok && res.data) {
      setUsersData(res.data);
    } else {
      setError(extractErrorMessage(res, "Failed to load registered users."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadUsers(page);
  }, [page, loadUsers]);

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
            Open Incident Queue &rarr;
          </Link>
        </div>
      )}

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
