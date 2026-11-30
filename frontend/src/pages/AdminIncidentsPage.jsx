import { useCallback, useEffect, useState } from "react";

import ErrorState from "../components/ErrorState";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { useAuth } from "../context/AuthContext";
import {
  extractErrorMessage,
  fetchAdminIncidentDetail,
  fetchAdminIncidents,
  fetchAdminIncidentsSummary,
  updateAdminIncidentPriority,
  updateAdminIncidentStatus,
} from "../services/api";
import { ACTIVE_LOCATION_ZOOM } from "../utils/geolocation";
import {
  ALLOWED_NEXT_STATUS,
  formatLocationSourceLabel,
  getPriorityBadgeStyle,
  getStatusBadgeStyle,
  INCIDENT_CATEGORIES,
  INCIDENT_PRIORITIES,
  INCIDENT_STATUSES,
} from "../utils/incidents";

export default function AdminIncidentsPage() {
  const { user } = useAuth();

  const [summary, setSummary] = useState({
    total: 0,
    reported: 0,
    acknowledged: 0,
    in_progress: 0,
    resolved: 0,
    critical_priority: 0,
    open_unacknowledged: 0,
  });

  const [listData, setListData] = useState({ items: [], total: 0, page: 1, page_size: 10 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [selectedIncident, setSelectedIncident] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [responseNote, setResponseNote] = useState("");
  const [priorityDraft, setPriorityDraft] = useState("Critical");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const loadSummaryAndList = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setLoadError("");
      }

      const [sumRes, listRes] = await Promise.all([
        fetchAdminIncidentsSummary(),
        fetchAdminIncidents({
          page,
          pageSize: 10,
          category: categoryFilter,
          status: statusFilter,
          priority: priorityFilter,
          search: searchQuery,
        }),
      ]);

      if (sumRes.ok && sumRes.data) {
        setSummary(sumRes.data);
      }

      if (!listRes.ok) {
        if (!silent && listRes.status !== 401) {
          setLoadError(extractErrorMessage(listRes, "Unable to fetch incidents."));
        }
        if (!silent) setLoading(false);
        return;
      }

      setListData(listRes.data);
      if (!silent) setLoading(false);
    },
    [page, categoryFilter, statusFilter, priorityFilter, searchQuery],
  );

  useEffect(() => {
    loadSummaryAndList();
  }, [loadSummaryAndList]);

  // Lightweight polling for newly reported incidents cleanly cleared on unmount/logout
  useEffect(() => {
    if (!user) return undefined;
    const timer = setInterval(() => {
      loadSummaryAndList({ silent: true });
    }, 20000);
    return () => clearInterval(timer);
  }, [user, loadSummaryAndList]);

  const selectIncident = async (incidentId) => {
    setDetailLoading(true);
    setActionError("");
    setActionSuccess("");
    const res = await fetchAdminIncidentDetail(incidentId);
    setDetailLoading(false);
    if (!res.ok) {
      setActionError(extractErrorMessage(res, "Unable to fetch incident detail."));
      return;
    }
    setSelectedIncident(res.data);
    setPriorityDraft(res.data.priority);
    setResponseNote("");
  };

  const handleAdvanceStatus = async (nextStatus) => {
    if (!selectedIncident || !nextStatus) return;
    setActionBusy(true);
    setActionError("");
    setActionSuccess("");
    const res = await updateAdminIncidentStatus(selectedIncident.id, {
      new_status: nextStatus,
      note: responseNote.trim() || null,
    });
    setActionBusy(false);

    if (!res.ok) {
      setActionError(extractErrorMessage(res, "Failed to update incident status."));
      return;
    }
    setSelectedIncident(res.data);
    setResponseNote("");
    setActionSuccess(`Status updated to ${res.data.status}.`);
    await loadSummaryAndList({ silent: true });
  };

  const handlePriorityUpdate = async (event) => {
    event.preventDefault();
    if (!selectedIncident) return;
    setActionBusy(true);
    setActionError("");
    setActionSuccess("");
    const res = await updateAdminIncidentPriority(selectedIncident.id, {
      priority: priorityDraft,
      note: responseNote.trim() || null,
    });
    setActionBusy(false);

    if (!res.ok) {
      setActionError(extractErrorMessage(res, "Failed to update incident priority."));
      return;
    }
    setSelectedIncident(res.data);
    setResponseNote("");
    setActionSuccess(`Priority updated to ${res.data.priority}.`);
    await loadSummaryAndList({ silent: true });
  };

  const totalPages = Math.max(1, Math.ceil(listData.total / listData.page_size));
  const nextValidStatus = selectedIncident ? ALLOWED_NEXT_STATUS[selectedIncident.status] : null;
  const selectedHasCoords =
    selectedIncident &&
    typeof selectedIncident.latitude === "number" &&
    typeof selectedIncident.longitude === "number";

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Administrator Response Console
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Incident Queue &amp; Response Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review tourist SOS and incident reports, assign priorities, post notes, and advance
            statuses along Reported &rarr; Acknowledged &rarr; In Progress &rarr; Resolved.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadSummaryAndList()}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          Refresh Queue
        </button>
      </header>

      {summary.open_unacknowledged > 0 && (
        <div
          role="status"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-950"
        >
          Attention: <strong>{summary.open_unacknowledged}</strong> unacknowledged incident(s) in{" "}
          <strong>Reported</strong> status require administrator review.
        </div>
      )}

      <section aria-label="Incident Summary Metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Incidents", val: summary.total, tone: "border-slate-200 bg-white text-slate-900" },
          { label: "Reported", val: summary.reported, tone: "border-rose-200 bg-rose-50 text-rose-900" },
          { label: "Acknowledged", val: summary.acknowledged, tone: "border-amber-200 bg-amber-50 text-amber-900" },
          { label: "In Progress", val: summary.in_progress, tone: "border-sky-200 bg-sky-50 text-sky-900" },
          { label: "Resolved", val: summary.resolved, tone: "border-emerald-200 bg-emerald-50 text-emerald-900" },
          { label: "Critical Priority", val: summary.critical_priority, tone: "border-rose-300 bg-rose-900 text-white" },
        ].map((card) => (
          <div key={card.label} className={`rounded-xl border p-4 shadow-sm ${card.tone}`}>
            <p className="text-[11px] font-semibold uppercase opacity-80">{card.label}</p>
            <p className="mt-1 text-2xl font-bold">{card.val}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSearchQuery(searchInput);
            }}
            className="flex flex-wrap gap-2 text-xs"
          >
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search ref (STS-...) or title"
              aria-label="Search incident reference or title"
              className="w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap gap-2 text-xs">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setPage(1);
                setCategoryFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            >
              <option value="">All Categories</option>
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPage(1);
                setPriorityFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            >
              <option value="">All Priorities</option>
              {INCIDENT_PRIORITIES.map((pri) => (
                <option key={pri} value={pri}>
                  {pri}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5"
            >
              <option value="">All Statuses</option>
              {INCIDENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4">
          {loading ? (
            <LoadingState message="Loading incident queue..." />
          ) : loadError ? (
            <ErrorState title="Could not load incident queue" message={loadError} onRetry={loadSummaryAndList} />
          ) : listData.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-600">
              No incidents match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Reference</th>
                    <th className="px-3 py-2.5">Reporting Tourist</th>
                    <th className="px-3 py-2.5">Category &amp; Title</th>
                    <th className="px-3 py-2.5">Priority</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Created</th>
                    <th className="px-3 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {listData.items.map((item) => (
                    <tr
                      key={item.id}
                      className={selectedIncident?.id === item.id ? "bg-teal-50/60" : ""}
                    >
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                        {item.incident_ref}
                        {item.report_mode === "sos" && (
                          <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-800">
                            SOS
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-900">
                          {item.reporter?.full_name || `User #${item.user_id}`}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.reporter?.email || ""}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        <p className="text-[11px] text-slate-500">{item.category}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getPriorityBadgeStyle(
                            item.priority,
                          )}`}
                        >
                          {item.priority}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeStyle(
                            item.status,
                          )}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {new Date(item.created_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => selectIncident(item.id)}
                          className="rounded border border-slate-300 px-2.5 py-1 font-semibold text-teal-800 hover:bg-slate-50"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!loading && !loadError && listData.total > 0 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
            <span>
              Page {listData.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {detailLoading ? (
        <LoadingState message="Loading selected incident..." />
      ) : (
        selectedIncident && (
          <section className="space-y-5 rounded-2xl border border-teal-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="font-mono text-xs font-bold text-slate-500">
                  {selectedIncident.incident_ref} &bull; Reporter:{" "}
                  {selectedIncident.reporter?.full_name} ({selectedIncident.reporter?.email})
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{selectedIncident.title}</h2>
                <p className="mt-1 text-xs text-slate-600">
                  {selectedIncident.category} &bull;{" "}
                  {formatLocationSourceLabel(selectedIncident.location_source)}
                  {selectedHasCoords
                    ? ` (${selectedIncident.latitude.toFixed(5)}, ${selectedIncident.longitude.toFixed(5)})`
                    : selectedIncident.location_label
                      ? ` — ${selectedIncident.location_label}`
                      : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                className="text-xs font-semibold text-slate-600 hover:underline"
              >
                Close Panel
              </button>
            </div>

            <p className="whitespace-pre-wrap text-sm text-slate-800">
              {selectedIncident.description}
            </p>

            {actionError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                {actionError}
              </div>
            )}
            {actionSuccess && (
              <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                {actionSuccess}
              </div>
            )}

            <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs md:grid-cols-2">
              <div className="space-y-3">
                <label htmlFor="admin-note" className="block font-semibold text-slate-800">
                  Tourist-Visible Response Note (Optional)
                </label>
                <textarea
                  id="admin-note"
                  rows={2}
                  maxLength={1000}
                  value={responseNote}
                  onChange={(e) => setResponseNote(e.target.value)}
                  placeholder="Enter response instructions or status update note visible to tourist..."
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                />

                {nextValidStatus ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleAdvanceStatus(nextValidStatus)}
                    className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    {actionBusy
                      ? "Updating..."
                      : `Advance Status to "${nextValidStatus}"`}
                  </button>
                ) : (
                  <p className="font-semibold text-emerald-800">
                    Incident is Resolved (final workflow state).
                  </p>
                )}
              </div>

              <form onSubmit={handlePriorityUpdate} className="space-y-3">
                <label htmlFor="admin-priority" className="block font-semibold text-slate-800">
                  Adjust Incident Priority
                </label>
                <select
                  id="admin-priority"
                  value={priorityDraft}
                  onChange={(e) => setPriorityDraft(e.target.value)}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                >
                  {INCIDENT_PRIORITIES.map((pri) => (
                    <option key={pri} value={pri}>
                      {pri}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                  Update Priority
                </button>
              </form>
            </div>

            {selectedHasCoords && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Incident Coordinate Snapshot
                </h3>
                <LeafletMap
                  position={{
                    latitude: selectedIncident.latitude,
                    longitude: selectedIncident.longitude,
                    accuracy_m: selectedIncident.accuracy_m,
                  }}
                  mode={selectedIncident.location_source === "simulation" ? "simulation" : "live"}
                  viewTarget={{
                    center: [selectedIncident.latitude, selectedIncident.longitude],
                    zoom: ACTIVE_LOCATION_ZOOM,
                  }}
                  focusTrigger={selectedIncident.id}
                  heightClass="h-[260px] sm:h-[300px]"
                />
              </div>
            )}

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Status History Timeline</h3>
              <ol className="mt-3 space-y-2.5 border-l-2 border-slate-200 pl-4 text-xs">
                {(selectedIncident.history || []).map((entry) => (
                  <li key={entry.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeStyle(
                          entry.new_status,
                        )}`}
                      >
                        {entry.previous_status
                          ? `${entry.previous_status} → ${entry.new_status}`
                          : entry.new_status}
                      </span>
                      <span className="text-slate-500">
                        {new Date(entry.created_at).toLocaleString()}
                      </span>
                      {entry.actor_name && (
                        <span className="text-slate-700">
                          by <strong>{entry.actor_name}</strong>
                        </span>
                      )}
                    </div>
                    {entry.note && <p className="mt-1 text-slate-800">{entry.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )
      )}
    </main>
  );
}
