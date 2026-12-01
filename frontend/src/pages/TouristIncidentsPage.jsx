import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import { FileTextIcon } from "../components/Icons";
import LoadingState from "../components/LoadingState";
import SosModal from "../components/SosModal";
import { EmptyState, StatusPill, SurfaceCard } from "../components/ui/Primitives";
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
  INCIDENT_CATEGORIES,
  INCIDENT_STATUSES,
  interpretIncidentSubmissionResult,
  isSessionPositionStale,
  validateIncidentSubmission,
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
          setLoadError(extractErrorMessage(res, "Unable to load your reports."));
        }
        if (!silent) setLoading(false);
        return;
      }

      setIncidentsData(res.data);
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
    <div className="space-y-6">
      {/* Header Actions */}
      <SurfaceCard padding="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#172B2A]">My Safety Reports</h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Academic demonstration reports are stored internally for review and do not dispatch
              real emergency responders. For real emergencies in India, dial <strong>112</strong>.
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
              className="min-h-[42px] rounded-xl border border-[#E2E8E5] bg-white px-4 py-2 text-sm font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
            >
              {showReportForm ? "Hide Form" : "New Incident Report"}
            </button>
          </div>
        </div>
      </SurfaceCard>

      {formSuccess && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-[#15803D]"
        >
          {formSuccess}
        </div>
      )}

      {/* Standard Report Form */}
      {showReportForm && (
        <SurfaceCard>
          <h3 className="text-base font-bold text-[#172B2A]">Submit a Safety Report</h3>
          <form onSubmit={handleReportSubmit} className="mt-4 space-y-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rpt-category" className="block font-semibold text-[#172B2A]">
                  Category
                </label>
                <select
                  id="rpt-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-sm text-[#172B2A]"
                >
                  {INCIDENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rpt-title" className="block font-semibold text-[#172B2A]">
                  Summary Title
                </label>
                <input
                  id="rpt-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary of the issue"
                  className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-sm text-[#172B2A]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="rpt-desc" className="block font-semibold text-[#172B2A]">
                Details
              </label>
              <textarea
                id="rpt-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened..."
                className="mt-1 w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-sm text-[#172B2A]"
              />
            </div>

            <div className="space-y-2 rounded-xl bg-[#F7F8F5] p-3.5">
              <label htmlFor="rpt-loc" className="block font-semibold text-[#172B2A]">
                Location Attachment (Optional)
              </label>
              <select
                id="rpt-loc"
                value={attachmentMode}
                onChange={(e) => setAttachmentMode(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs text-[#172B2A]"
              >
                {sessionPos && (
                  <option value="session">
                    Attach Active {sessionMode === "simulation" ? "Simulated" : "Live GPS"} Position
                  </option>
                )}
                <option value="none">Do not attach location</option>
                <option value="manual_text">Enter location description</option>
                <option value="manual_coordinates">Enter coordinates manually</option>
              </select>

              {attachmentMode === "session" && sessionPos && sessionMode !== "simulation" && (
                <label className="flex items-center gap-2 text-xs text-[#172B2A]">
                  <input
                    type="checkbox"
                    checked={liveConsentGiven}
                    onChange={(e) => setLiveConsentGiven(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#124C46]"
                  />
                  I consent to attach my live GPS coordinates.
                </label>
              )}

              {attachmentMode === "manual_text" && (
                <input
                  type="text"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="Enter place or landmark"
                  className="w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs text-[#172B2A]"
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
                    className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs text-[#172B2A]"
                  />
                  <input
                    type="number"
                    step="any"
                    value={manualLon}
                    onChange={(e) => setManualLon(e.target.value)}
                    placeholder="Longitude"
                    className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs text-[#172B2A]"
                  />
                </div>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className={`rounded-xl border p-3 text-xs ${
                  uncertainOutcome
                    ? "border-amber-200 bg-amber-50 text-[#D97706]"
                    : "border-rose-200 bg-rose-50 text-[#C62838]"
                }`}
              >
                {formError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReportForm(false)}
                className="rounded-xl border border-[#E2E8E5] bg-white px-4 py-2 text-xs font-semibold text-[#172B2A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-[#124C46] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36] disabled:opacity-60"
              >
                {submitting ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        </SurfaceCard>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-semibold text-[#172B2A]"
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
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-semibold text-[#172B2A]"
        >
          <option value="">All Categories</option>
          {INCIDENT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {loadError && <ErrorState message={loadError} onRetry={() => loadIncidents()} />}
      {loading && <LoadingState message="Loading your safety reports..." />}

      {!loading && !loadError && incidentsData.items.length === 0 && (
        <EmptyState
          icon={FileTextIcon}
          title="No incident reports found"
          description="Submitted SOS demonstrations and incident reports will appear here with live status updates."
        />
      )}

      {!loading && incidentsData.items.length > 0 && (
        <div className="space-y-3">
          {incidentsData.items.map((inc) => (
            <Link
              key={inc.id}
              to={`/tourist/incidents/${inc.id}`}
              className="block rounded-2xl border border-[#E2E8E5] bg-white p-5 transition hover:border-[#124C46] hover:shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#64748B]">
                      {inc.incident_ref}
                    </span>
                    {inc.is_sos && <StatusPill tone="emergency">SOS</StatusPill>}
                    <StatusPill tone={getStatusTone(inc.status)}>{inc.status}</StatusPill>
                    <StatusPill tone={getPriorityTone(inc.priority)}>{inc.priority}</StatusPill>
                  </div>
                  <h3 className="text-base font-bold text-[#172B2A]">{inc.title}</h3>
                  <p className="text-xs text-[#64748B]">
                    {inc.category} · {formatLocationSourceLabel(inc.location_source)}
                  </p>
                </div>

                <div className="text-right text-xs text-[#64748B]">
                  <p>{new Date(inc.created_at).toLocaleString()}</p>
                  <p className="mt-1 font-semibold text-[#124C46]">View details &rarr;</p>
                </div>
              </div>
            </Link>
          ))}

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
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
                className="rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B2A] disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
