import { useCallback, useEffect, useState } from "react";
import ErrorState from "../components/ErrorState";
import { RefreshIcon } from "../components/Icons";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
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
  INCIDENT_CATEGORIES,
  INCIDENT_PRIORITIES,
  INCIDENT_STATUSES,
} from "../utils/incidents";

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

      if (sumRes.ok && sumRes.data) setSummary(sumRes.data);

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
    <div className="space-y-6">
      {summary.open_unacknowledged > 0 && (
        <div
          role="status"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-[#C62838]"
        >
          Attention: <strong>{summary.open_unacknowledged}</strong> newly reported incident(s)
          awaiting administrator review.
        </div>
      )}

      {/* Summary Metrics */}
      <section aria-label="Incident summary metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total", val: summary.total, tone: "text-[#172B2A]" },
          { label: "Reported", val: summary.reported, tone: "text-[#C62838]" },
          { label: "Acknowledged", val: summary.acknowledged, tone: "text-[#D97706]" },
          { label: "In Progress", val: summary.in_progress, tone: "text-[#124C46]" },
          { label: "Resolved", val: summary.resolved, tone: "text-[#15803D]" },
          { label: "Critical", val: summary.critical_priority, tone: "text-[#C62838]" },
        ].map((card) => (
          <SurfaceCard key={card.label} padding="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              {card.label}
            </p>
            <p className={`mt-1 text-2xl font-bold ${card.tone}`}>{card.val}</p>
          </SurfaceCard>
        ))}
      </section>

      {/* Queue & Detail Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <SurfaceCard padding="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#172B2A]">Incident Queue</h2>
              <button
                type="button"
                onClick={() => loadSummaryAndList()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
              >
                <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
                Refresh
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  setSearchQuery(searchInput);
                }}
                className="flex flex-1 gap-2 min-w-[200px]"
              >
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search reference or title..."
                  className="w-full rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] px-3 py-1.5 text-xs text-[#172B2A]"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#124C46] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0E3B36]"
                >
                  Search
                </button>
              </form>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B2A]"
              >
                <option value="">All Statuses</option>
                {INCIDENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B2A]"
              >
                <option value="">All Priorities</option>
                {INCIDENT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-[#E2E8E5] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B2A]"
              >
                <option value="">All Categories</option>
                {INCIDENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {loadError && <div className="mt-4"><ErrorState message={loadError} onRetry={() => loadSummaryAndList()} /></div>}
            {loading && <div className="mt-4"><LoadingState message="Loading incidents..." /></div>}

            {!loading && !loadError && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8E5] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      <th className="py-2 pr-3">Report</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Priority</th>
                      <th className="py-2 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E5]">
                    {listData.items.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[#64748B]">
                          No matching incidents found.
                        </td>
                      </tr>
                    ) : (
                      listData.items.map((inc) => (
                        <tr
                          key={inc.id}
                          onClick={() => selectIncident(inc.id)}
                          className={`cursor-pointer transition ${
                            selectedIncident?.id === inc.id
                              ? "bg-[#E6EEE9]/60"
                              : "hover:bg-[#F7F8F5]"
                          }`}
                        >
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-[#172B2A]">
                              {inc.is_sos && (
                                <span className="mr-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-[#C62838]">
                                  SOS
                                </span>
                              )}
                              {inc.title}
                            </p>
                            <p className="font-mono text-[11px] text-[#64748B]">
                              {inc.incident_ref} · {inc.category}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            <StatusPill tone={getStatusTone(inc.status)}>{inc.status}</StatusPill>
                          </td>
                          <td className="py-3 pr-3">
                            <StatusPill tone={getPriorityTone(inc.priority)}>
                              {inc.priority}
                            </StatusPill>
                          </td>
                          <td className="py-3 text-right text-[#64748B]">
                            {new Date(inc.created_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>

                {totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="rounded-xl border border-[#E2E8E5] px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <span className="text-xs text-[#64748B]">
                      Page {page} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="rounded-xl border border-[#E2E8E5] px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </SurfaceCard>
        </div>

        {/* Selected Incident Actions */}
        <div className="lg:col-span-5">
          <SurfaceCard padding="p-5">
            {detailLoading ? (
              <LoadingState message="Loading report details..." />
            ) : !selectedIncident ? (
              <div className="py-12 text-center text-xs text-[#64748B]">
                Select any incident from the queue to review details, update priority, or advance
                its status.
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] font-semibold text-[#64748B]">
                      {selectedIncident.incident_ref}
                    </p>
                    <h3 className="mt-0.5 text-base font-bold text-[#172B2A]">
                      {selectedIncident.title}
                    </h3>
                    <p className="text-[#64748B]">{selectedIncident.category}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusPill tone={getStatusTone(selectedIncident.status)}>
                      {selectedIncident.status}
                    </StatusPill>
                    <StatusPill tone={getPriorityTone(selectedIncident.priority)}>
                      {selectedIncident.priority}
                    </StatusPill>
                  </div>
                </div>

                <p className="rounded-xl bg-[#F7F8F5] p-3 text-[#172B2A]">
                  {selectedIncident.description || "No additional description provided."}
                </p>

                <p className="text-[#64748B]">
                  Location:{" "}
                  <strong className="text-[#172B2A]">
                    {selectedHasCoords
                      ? `${selectedIncident.latitude.toFixed(4)}, ${selectedIncident.longitude.toFixed(4)} (${formatLocationSourceLabel(
                          selectedIncident.location_source,
                        )})`
                      : selectedIncident.location_label || "Not provided"}
                  </strong>
                </p>

                {selectedHasCoords && (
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
                    heightClass="h-[200px]"
                  />
                )}

                {actionError && (
                  <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[#C62838]">
                    {actionError}
                  </div>
                )}
                {actionSuccess && (
                  <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[#15803D]">
                    {actionSuccess}
                  </div>
                )}

                <div className="space-y-3 border-t border-[#E2E8E5] pt-4">
                  <div>
                    <label htmlFor="admin-note" className="block font-semibold text-[#172B2A]">
                      Response Note (Optional)
                    </label>
                    <textarea
                      id="admin-note"
                      rows={2}
                      value={responseNote}
                      onChange={(e) => setResponseNote(e.target.value)}
                      placeholder="Add an update for the tourist..."
                      className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs text-[#172B2A]"
                    />
                  </div>

                  {nextValidStatus && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleAdvanceStatus(nextValidStatus)}
                      className="w-full rounded-xl bg-[#124C46] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
                    >
                      Advance Status to {nextValidStatus}
                    </button>
                  )}

                  <form onSubmit={handlePriorityUpdate} className="flex items-center gap-2">
                    <select
                      aria-label="Update priority"
                      value={priorityDraft}
                      onChange={(e) => setPriorityDraft(e.target.value)}
                      className="flex-1 rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-semibold text-[#172B2A]"
                    >
                      {INCIDENT_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          Priority: {p}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                    >
                      Save Priority
                    </button>
                  </form>
                </div>
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
