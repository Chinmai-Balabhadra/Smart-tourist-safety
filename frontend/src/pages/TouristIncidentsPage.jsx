import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import ErrorState from "../components/ErrorState";
import LoadingState from "../components/LoadingState";
import SosModal from "../components/SosModal";
import { useAuth } from "../context/AuthContext";
import {
  createStandardIncident,
  extractErrorMessage,
  fetchCurrentLocationSession,
  fetchMyIncidents,
} from "../services/api";
import {
  buildIncidentLocationFields,
  formatLocationSourceLabel,
  generateIdempotencyKey,
  getPriorityBadgeStyle,
  getStatusBadgeStyle,
  INCIDENT_CATEGORIES,
  INCIDENT_STATUSES,
  interpretIncidentSubmissionResult,
  isSessionPositionStale,
  validateIncidentSubmission,
} from "../utils/incidents";

export default function TouristIncidentsPage() {
  const { user } = useAuth();

  const [incidentsData, setIncidentsData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
  });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [activeSession, setActiveSession] = useState(null);
  const [showReportForm, setShowReportForm] = useState(false);

  // Detailed non-SOS Report Incident form state
  const [category, setCategory] = useState("Personal Safety Concern");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [attachmentMode, setAttachmentMode] = useState("none");
  const [liveConsentGiven, setLiveConsentGiven] = useState(false);
  const [staleConfirmed, setStaleConfirmed] = useState(false);
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");
  const [manualText, setManualText] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [uncertainOutcome, setUncertainOutcome] = useState(false);
  const [formSuccess, setFormSuccess] = useState("");

  const [notifications, setNotifications] = useState([]);
  const seenStatusMapRef = useRef(new Map());
  const reportKeyRef = useRef(generateIdempotencyKey("rpt"));

  const loadIncidents = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setLoadError("");
      }
      const res = await fetchMyIncidents({
        page,
        pageSize: 10,
        status: statusFilter,
        category: categoryFilter,
      });

      if (!res.ok) {
        if (!silent && res.status !== 401) {
          setLoadError(extractErrorMessage(res, "Unable to load your incident history."));
        }
        if (!silent) setLoading(false);
        return;
      }

      const data = res.data;
      setIncidentsData(data);

      // Detect status changes / admin notes deterministically without duplicate alerts
      const newNotices = [];
      for (const item of data.items || []) {
        const signature = `${item.status}|${item.updated_at}|${item.latest_admin_note || ""}`;
        const prevSig = seenStatusMapRef.current.get(item.id);
        if (prevSig && prevSig !== signature) {
          newNotices.push({
            key: `${item.id}-${signature}`,
            incidentId: item.id,
            incidentRef: item.incident_ref,
            status: item.status,
            note: item.latest_admin_note,
          });
        }
        seenStatusMapRef.current.set(item.id, signature);
      }
      if (newNotices.length > 0) {
        setNotifications((prev) => {
          const existingKeys = new Set(prev.map((n) => n.key));
          const fresh = newNotices.filter((n) => !existingKeys.has(n.key));
          return [...fresh, ...prev].slice(0, 5);
        });
      }

      if (!silent) setLoading(false);
    },
    [page, statusFilter, categoryFilter],
  );

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  useEffect(() => {
    let active = true;
    fetchCurrentLocationSession().then((res) => {
      if (active && res.ok && res.data?.session) {
        setActiveSession(res.data.session);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Lightweight polling while authenticated & page mounted (cleaned up on unmount/logout)
  useEffect(() => {
    if (!user) return undefined;
    const timer = setInterval(() => {
      loadIncidents({ silent: true });
    }, 20000);
    return () => clearInterval(timer);
  }, [user, loadIncidents]);

  const sessionPos =
    activeSession &&
    typeof activeSession.latest_latitude === "number" &&
    typeof activeSession.latest_longitude === "number"
      ? {
          latitude: activeSession.latest_latitude,
          longitude: activeSession.latest_longitude,
          accuracy_m: activeSession.latest_accuracy_m,
        }
      : null;

  const sessionMode = activeSession?.mode === "simulation" ? "simulation" : "live";
  const positionIsStale =
    sessionMode !== "simulation" && isSessionPositionStale(activeSession?.latest_position_at);

  const handleReportSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setFormError("");
    setFormSuccess("");

    const validationError = validateIncidentSubmission({
      reportMode: "standard",
      category,
      title,
      description,
      attachmentMode,
      sessionPosition: sessionPos,
      sessionMode,
      liveConsentGiven,
      staleConfirmed,
      positionIsStale,
      manualLat,
      manualLon,
      manualText,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const locationFields = buildIncidentLocationFields({
      attachmentMode,
      sessionPosition: sessionPos,
      sessionMode,
      liveConsentGiven,
      staleConfirmed,
      manualLat,
      manualLon,
      manualText,
    });

    setSubmitting(true);
    const res = await createStandardIncident({
      category,
      title: title.trim(),
      description: description.trim(),
      idempotency_key: reportKeyRef.current,
      ...locationFields,
    });
    setSubmitting(false);

    const parsed = interpretIncidentSubmissionResult(res, extractErrorMessage);
    if (parsed.outcome === "created" || parsed.outcome === "replayed") {
      setUncertainOutcome(false);
      setFormSuccess(parsed.message);
      setTitle("");
      setDescription("");
      setManualLat("");
      setManualLon("");
      setManualText("");
      setLiveConsentGiven(false);
      setStaleConfirmed(false);
      reportKeyRef.current = generateIdempotencyKey("rpt");
      await loadIncidents();
      return;
    }

    setUncertainOutcome(parsed.outcome === "uncertain");
    if (!parsed.keepIdempotencyKey) {
      reportKeyRef.current = generateIdempotencyKey("rpt");
    }
    setFormError(parsed.message);
  };

  const totalPages = Math.max(1, Math.ceil(incidentsData.total / incidentsData.page_size));

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Module 5 &bull; Incident Response &amp; History
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            My SOS &amp; Incident Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Submit an academic demonstration SOS or detailed incident report, track administrator
            updates, and review status history.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <SosModal
            sessionPosition={sessionPos}
            sessionMode={sessionMode}
            positionTimestampIso={activeSession?.latest_position_at}
            onIncidentCreated={() => loadIncidents()}
          />
          <button
            type="button"
            onClick={() => setShowReportForm((prev) => !prev)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            {showReportForm ? "Hide Incident Form" : "Report Incident"}
          </button>
        </div>
      </header>

      {notifications.length > 0 && (
        <div className="space-y-2" aria-live="polite">
          {notifications.map((notice) => (
            <div
              key={notice.key}
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950 shadow-sm"
            >
              <div>
                <span className="font-mono font-bold">{notice.incidentRef}</span> status updated to{" "}
                <strong>{notice.status}</strong>
                {notice.note ? ` — Note: "${notice.note}"` : ""}
              </div>
              <div className="flex items-center gap-3">
                <Link
                  to={`/tourist/incidents/${notice.incidentId}`}
                  className="font-semibold underline"
                >
                  View Details
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    setNotifications((prev) => prev.filter((item) => item.key !== notice.key))
                  }
                  className="font-semibold text-slate-600 hover:text-slate-900"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showReportForm && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Detailed Incident Report (Non-SOS)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Academic prototype only — records an internal report without contacting external
            services. For real emergencies in India, dial <strong>112</strong>.
          </p>

          <form onSubmit={handleReportSubmit} className="mt-4 grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <label htmlFor="rpt-category" className="block font-semibold text-slate-700">
                Category
              </label>
              <select
                id="rpt-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              >
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rpt-title" className="block font-semibold text-slate-700">
                Title
              </label>
              <input
                id="rpt-title"
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brief summary of the incident"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="rpt-desc" className="block font-semibold text-slate-700">
                Description
              </label>
              <textarea
                id="rpt-desc"
                required
                minLength={5}
                maxLength={2000}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide context, observations, or assistance needed..."
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
              <label htmlFor="rpt-loc-mode" className="block font-semibold text-slate-800">
                Optional Location Attachment
              </label>
              <select
                id="rpt-loc-mode"
                value={attachmentMode}
                onChange={(e) => setAttachmentMode(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
              >
                {sessionPos && (
                  <option value="session">
                    Attach Active {sessionMode === "simulation" ? "Simulated" : "Live GPS"} Snapshot (
                    {sessionPos.latitude.toFixed(4)}, {sessionPos.longitude.toFixed(4)})
                  </option>
                )}
                <option value="none">Do Not Attach Location (Location Not Provided)</option>
                <option value="manual_text">Manual Location Description</option>
                <option value="manual_coordinates">Manual Coordinates</option>
              </select>

              {attachmentMode === "session" && sessionPos && sessionMode !== "simulation" && (
                <div className="space-y-1.5 pt-1">
                  <label className="flex items-start gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={liveConsentGiven}
                      onChange={(e) => setLiveConsentGiven(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                    />
                    <span>I consent to attach my live GPS snapshot to this incident report.</span>
                  </label>
                  {positionIsStale && (
                    <label className="flex items-start gap-2 text-amber-900">
                      <input
                        type="checkbox"
                        checked={staleConfirmed}
                        onChange={(e) => setStaleConfirmed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-amber-400"
                      />
                      <span>Confirm attaching GPS reading older than 5 minutes.</span>
                    </label>
                  )}
                </div>
              )}

              {attachmentMode === "manual_text" && (
                <input
                  type="text"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="Describe the location (e.g., Near Old Manali Bridge)"
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                />
              )}

              {attachmentMode === "manual_coordinates" && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="any"
                    value={manualLat}
                    onChange={(e) => setManualLat(e.target.value)}
                    placeholder="Latitude"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="number"
                    step="any"
                    value={manualLon}
                    onChange={(e) => setManualLon(e.target.value)}
                    placeholder="Longitude"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                </div>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className={`rounded-lg border px-3.5 py-2.5 sm:col-span-2 ${
                  uncertainOutcome
                    ? "border-amber-300 bg-amber-50 text-amber-950"
                    : "border-rose-200 bg-rose-50 text-rose-900"
                }`}
              >
                {formError}
              </div>
            )}
            {formSuccess && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-900 sm:col-span-2"
              >
                {formSuccess}
              </div>
            )}

            <div className="flex justify-end gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-teal-700 px-5 py-2.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {submitting
                  ? "Submitting..."
                  : uncertainOutcome
                    ? "Retry / Reconcile Report"
                    : "Submit Incident Report"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Incident History ({incidentsData.total})
            </h2>
            <p className="text-xs text-slate-500">
              Showing only incidents submitted by {user?.email}.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-800"
            >
              <option value="">All Statuses</option>
              {INCIDENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setPage(1);
                setCategoryFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-800"
            >
              <option value="">All Categories</option>
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => loadIncidents()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-4">
          {loading ? (
            <LoadingState message="Loading your incidents..." />
          ) : loadError ? (
            <ErrorState title="Could not load incidents" message={loadError} onRetry={loadIncidents} />
          ) : incidentsData.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-600">
              No incidents recorded yet. Use the SOS Emergency button or Report Incident form to
              create an academic demonstration incident.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Reference</th>
                    <th className="px-3 py-2.5">Category &amp; Title</th>
                    <th className="px-3 py-2.5">Priority</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Location Source</th>
                    <th className="px-3 py-2.5">Created</th>
                    <th className="px-3 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {incidentsData.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                        {item.incident_ref}
                        {item.report_mode === "sos" && (
                          <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-800">
                            SOS
                          </span>
                        )}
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
                      <td className="px-3 py-3 text-slate-700">
                        {formatLocationSourceLabel(item.location_source)}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {new Date(item.created_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          to={`/tourist/incidents/${item.id}`}
                          className="rounded border border-slate-300 px-2.5 py-1 font-semibold text-teal-800 hover:bg-slate-50"
                        >
                          View Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {!loading && !loadError && incidentsData.total > 0 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
            <span>
              Page {incidentsData.page} of {totalPages}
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
    </main>
  );
}
