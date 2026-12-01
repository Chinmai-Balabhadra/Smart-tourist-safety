import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { extractErrorMessage, submitSosIncident } from "../services/api";
import {
  buildIncidentLocationFields,
  formatLocationSourceLabel,
  generateIdempotencyKey,
  INCIDENT_CATEGORIES,
  interpretIncidentSubmissionResult,
  isSessionPositionStale,
  OFFICIAL_EMERGENCY_NOTICE,
  validateIncidentSubmission,
} from "../utils/incidents";
import { AlertTriangleIcon, ShieldCheckIcon, XIcon } from "./Icons";
import { StatusPill } from "./ui/Primitives";

export default function SosModal({
  sessionPosition = null,
  sessionMode = "live",
  positionTimestampIso = null,
  locationLabelHint = "",
  onIncidentCreated = null,
  buttonClassName = "",
}) {
  const hasSessionCoords = Boolean(
    sessionPosition &&
      Number.isFinite(sessionPosition.latitude) &&
      Number.isFinite(sessionPosition.longitude),
  );
  const positionIsStale =
    sessionMode !== "simulation" && isSessionPositionStale(positionTimestampIso);

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("Other Emergency");
  const [description, setDescription] = useState("");
  const [attachmentMode, setAttachmentMode] = useState(
    hasSessionCoords ? "session" : "none",
  );
  const [liveConsentGiven, setLiveConsentGiven] = useState(false);
  const [staleConfirmed, setStaleConfirmed] = useState(false);
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");
  const [manualText, setManualText] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [uncertainOutcome, setUncertainOutcome] = useState(false);
  const [submittedIncident, setSubmittedIncident] = useState(null);

  const idempotencyKeyRef = useRef(generateIdempotencyKey("sos"));

  useEffect(() => {
    if (!open) {
      setAttachmentMode(hasSessionCoords ? "session" : "none");
    }
  }, [hasSessionCoords, open]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && open && !submitting) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting]);

  const openModal = () => {
    setErrorMsg("");
    setUncertainOutcome(false);
    setSubmittedIncident(null);
    setLiveConsentGiven(false);
    setStaleConfirmed(false);
    setAttachmentMode(hasSessionCoords ? "session" : "none");
    idempotencyKeyRef.current = generateIdempotencyKey("sos");
    setOpen(true);
  };

  const handleConfirmSos = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMsg("");

    const validationError = validateIncidentSubmission({
      reportMode: "sos",
      category,
      description,
      attachmentMode,
      sessionPosition,
      sessionMode,
      liveConsentGiven,
      staleConfirmed,
      positionIsStale,
      manualLat,
      manualLon,
      manualText,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const locationFields = buildIncidentLocationFields({
      attachmentMode,
      sessionPosition,
      sessionMode,
      liveConsentGiven,
      staleConfirmed,
      manualLat,
      manualLon,
      manualText,
      locationLabel: locationLabelHint,
    });

    const payload = {
      confirmed: true,
      category,
      description: description.trim(),
      idempotency_key: idempotencyKeyRef.current,
      ...locationFields,
    };

    setSubmitting(true);
    const res = await submitSosIncident(payload);
    setSubmitting(false);

    const parsed = interpretIncidentSubmissionResult(res, extractErrorMessage);
    if (parsed.outcome === "created" || parsed.outcome === "replayed") {
      setUncertainOutcome(false);
      setSubmittedIncident(parsed.incident);
      idempotencyKeyRef.current = generateIdempotencyKey("sos");
      if (onIncidentCreated) {
        onIncidentCreated(parsed.incident);
      }
      return;
    }

    setUncertainOutcome(parsed.outcome === "uncertain");
    if (!parsed.keepIdempotencyKey) {
      idempotencyKeyRef.current = generateIdempotencyKey("sos");
    }
    setErrorMsg(parsed.message);
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        aria-label="Open Emergency SOS Demonstration Dialog"
        className={
          buttonClassName ||
          "inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#C62838] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#A51E2C] focus:outline-none focus:ring-2 focus:ring-[#C62838] focus:ring-offset-2"
        }
      >
        <AlertTriangleIcon className="h-4 w-4" />
        SOS Emergency (Demo)
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[1300] flex items-center justify-center bg-[#172B2A]/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sos-dialog-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2E8E5] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <StatusPill tone="emergency">Academic Demonstration Only</StatusPill>
                <h2 id="sos-dialog-title" className="mt-2 text-xl font-bold text-[#172B2A]">
                  Emergency Incident Report
                </h2>
              </div>
              {!submitting && (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close SOS dialog"
                  className="rounded-xl p-1.5 text-[#64748B] hover:bg-[#F7F8F5] hover:text-[#172B2A]"
                >
                  <XIcon className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-[#172B2A]">
              <p className="font-semibold text-[#C62838]">
                For real emergencies in India, dial <strong>112</strong> immediately.
              </p>
              <p className="mt-1 text-[#64748B]">{OFFICIAL_EMERGENCY_NOTICE}</p>
            </div>

            {submittedIncident ? (
              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-[#172B2A]">
                  <ShieldCheckIcon className="h-5 w-5 shrink-0 text-[#15803D]" />
                  <div>
                    <p className="font-bold text-[#15803D]">Demo Incident Recorded Internally</p>
                    <p className="mt-1 text-[#64748B]">
                      Your report has been saved to the academic prototype queue. No real
                      emergency responders have been contacted or dispatched.
                    </p>
                  </div>
                </div>

                <dl className="grid gap-3 rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] p-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-[#64748B]">Incident Reference</dt>
                    <dd className="mt-0.5 font-mono font-bold text-[#172B2A]">
                      {submittedIncident.incident_ref}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Status</dt>
                    <dd className="mt-0.5">
                      <StatusPill tone="warning">{submittedIncident.status}</StatusPill>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Submitted At</dt>
                    <dd className="mt-0.5 text-[#172B2A]">
                      {new Date(submittedIncident.created_at).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Attached Location</dt>
                    <dd className="mt-0.5 text-[#172B2A]">
                      {submittedIncident.latitude !== null && submittedIncident.longitude !== null
                        ? `${submittedIncident.latitude.toFixed(4)}, ${submittedIncident.longitude.toFixed(4)} (${formatLocationSourceLabel(
                            submittedIncident.location_source,
                          )})`
                        : submittedIncident.location_label || "Not provided"}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-[#E2E8E5] bg-white px-4 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                  >
                    Close
                  </button>
                  <Link
                    to={`/tourist/incidents/${submittedIncident.id}`}
                    onClick={() => setOpen(false)}
                    className="rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36]"
                  >
                    View Report Status
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmSos} className="mt-5 space-y-4 text-xs">
                {/* Step 1: Select emergency category */}
                <div>
                  <label htmlFor="sos-category" className="block font-bold text-[#172B2A]">
                    1. Select emergency category
                  </label>
                  <select
                    id="sos-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 block w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2.5 text-sm text-[#172B2A]"
                  >
                    {INCIDENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Step 2: Provide incident details */}
                <div>
                  <label htmlFor="sos-desc" className="block font-bold text-[#172B2A]">
                    2. Provide incident details (optional)
                  </label>
                  <textarea
                    id="sos-desc"
                    rows={2}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Briefly describe the situation for this demonstration..."
                    className="mt-1.5 block w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-sm text-[#172B2A]"
                  />
                </div>

                {/* Step 3: Review optional location attachment */}
                <div className="space-y-2.5 rounded-xl border border-[#E2E8E5] bg-[#F7F8F5] p-3.5">
                  <label htmlFor="sos-loc-mode" className="block font-bold text-[#172B2A]">
                    3. Review optional location attachment
                  </label>
                  <select
                    id="sos-loc-mode"
                    value={attachmentMode}
                    onChange={(e) => setAttachmentMode(e.target.value)}
                    className="block w-full rounded-xl border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-medium text-[#172B2A]"
                  >
                    {hasSessionCoords && (
                      <option value="session">
                        Attach {sessionMode === "simulation" ? "Simulated" : "Live GPS"} Location (
                        {sessionPosition.latitude.toFixed(4)}, {sessionPosition.longitude.toFixed(4)})
                      </option>
                    )}
                    <option value="none">Do not attach location</option>
                    <option value="manual_text">Enter location description</option>
                    <option value="manual_coordinates">Enter coordinates manually</option>
                  </select>

                  {attachmentMode === "session" && hasSessionCoords && (
                    <div className="space-y-2 pt-1 text-[#172B2A]">
                      {sessionMode !== "simulation" && (
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={liveConsentGiven}
                            onChange={(e) => setLiveConsentGiven(e.target.checked)}
                            className="mt-0.5 h-3.5 w-3.5 accent-[#124C46]"
                          />
                          <span>
                            I consent to attach my live GPS coordinates to this demo report.
                          </span>
                        </label>
                      )}
                      {positionIsStale && (
                        <label className="flex items-start gap-2 text-[#D97706] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={staleConfirmed}
                            onChange={(e) => setStaleConfirmed(e.target.checked)}
                            className="mt-0.5 h-3.5 w-3.5 accent-[#D97706]"
                          />
                          <span>
                            My last GPS fix is older than 5 minutes — confirm attaching it anyway.
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {attachmentMode === "manual_text" && (
                    <input
                      type="text"
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder="e.g., Near Mall Road, Manali"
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

                {errorMsg && (
                  <div
                    role="alert"
                    className={`rounded-xl border p-3 text-xs ${
                      uncertainOutcome
                        ? "border-amber-200 bg-amber-50 text-[#D97706]"
                        : "border-rose-200 bg-rose-50 text-[#C62838]"
                    }`}
                  >
                    {errorMsg}
                  </div>
                )}

                {/* Step 4: Submit demo incident */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-[#E2E8E5] bg-white px-4 py-2.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-[#C62838] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#A51E2C] disabled:opacity-60"
                  >
                    {submitting ? "Submitting..." : "4. Submit Demo Incident"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
