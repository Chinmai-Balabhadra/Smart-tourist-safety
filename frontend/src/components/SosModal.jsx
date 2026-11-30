import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { extractErrorMessage, submitSosIncident } from "../services/api";
import {
  buildIncidentLocationFields,
  formatLocationSourceLabel,
  generateIdempotencyKey,
  getStatusBadgeStyle,
  INCIDENT_CATEGORIES,
  interpretIncidentSubmissionResult,
  isSessionPositionStale,
  OFFICIAL_EMERGENCY_NOTICE,
  validateIncidentSubmission,
} from "../utils/incidents";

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
          "inline-flex items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
        }
      >
        <span aria-hidden="true">&#9888;</span>
        SOS Emergency (Demo)
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sos-dialog-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-rose-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-rose-800">
                  Internal Academic SOS Prototype
                </span>
                <h2 id="sos-dialog-title" className="mt-2 text-xl font-bold text-slate-900">
                  Emergency Incident Reporting
                </h2>
              </div>
              {!submitting && (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close SOS dialog"
                  className="rounded-md px-2 py-1 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  &times;
                </button>
              )}
            </div>

            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="font-semibold">{OFFICIAL_EMERGENCY_NOTICE}</p>
              <p className="mt-1">
                For real emergencies in India, dial official emergency number{" "}
                <strong className="text-rose-800">112</strong>.
              </p>
            </div>

            {submittedIncident ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
                  <p className="font-bold">Internal Incident Recorded Successfully</p>
                  <p className="mt-1 text-xs">
                    This prototype record is now visible to the administrator queue. Real emergency
                    services were not contacted or dispatched.
                  </p>
                </div>

                <dl className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Incident Reference</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {submittedIncident.incident_ref}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Status</dt>
                    <dd className="mt-0.5">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeStyle(
                          submittedIncident.status,
                        )}`}
                      >
                        {submittedIncident.status}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Submitted At</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {new Date(submittedIncident.created_at).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Attached Location</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {submittedIncident.latitude !== null &&
                      submittedIncident.longitude !== null
                        ? `${submittedIncident.latitude.toFixed(5)}, ${submittedIncident.longitude.toFixed(5)} (${formatLocationSourceLabel(
                            submittedIncident.location_source,
                          )})`
                        : `${submittedIncident.location_label || "Location Not Provided"}`}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <Link
                    to={`/tourist/incidents/${submittedIncident.id}`}
                    onClick={() => setOpen(false)}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    View Incident
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmSos} className="mt-4 space-y-4 text-xs">
                <div>
                  <label htmlFor="sos-category" className="block font-semibold text-slate-700">
                    Incident Category
                  </label>
                  <select
                    id="sos-category"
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
                  <label htmlFor="sos-desc" className="block font-semibold text-slate-700">
                    Short Description (Optional)
                  </label>
                  <textarea
                    id="sos-desc"
                    rows={2}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Briefly describe the demonstration emergency context..."
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <label htmlFor="sos-loc-mode" className="block font-semibold text-slate-800">
                    Location Attachment &amp; Provenance
                  </label>
                  <select
                    id="sos-loc-mode"
                    value={attachmentMode}
                    onChange={(e) => setAttachmentMode(e.target.value)}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                  >
                    {hasSessionCoords && (
                      <option value="session">
                        Attach Current{" "}
                        {sessionMode === "simulation" ? "Simulated Demo" : "Live GPS"} Position (
                        {sessionPosition.latitude.toFixed(4)}, {sessionPosition.longitude.toFixed(4)})
                      </option>
                    )}
                    <option value="none">Submit Without Location (Location Not Provided)</option>
                    <option value="manual_text">Enter Manual Location Description</option>
                    <option value="manual_coordinates">Enter Manual Coordinates</option>
                  </select>

                  {attachmentMode === "session" && hasSessionCoords && (
                    <div className="space-y-2 pt-1 text-slate-700">
                      <p>
                        Source:{" "}
                        <strong>
                          {sessionMode === "simulation"
                            ? "Simulated Demonstration Coordinates"
                            : "Live Browser GPS"}
                        </strong>{" "}
                        {typeof sessionPosition.accuracy_m === "number" &&
                          `(Accuracy: ±${Math.round(sessionPosition.accuracy_m)} m)`}
                      </p>
                      {sessionMode !== "simulation" && (
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={liveConsentGiven}
                            onChange={(e) => setLiveConsentGiven(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-700"
                          />
                          <span>
                            I consent to attach this live coordinate snapshot to my incident report.
                          </span>
                        </label>
                      )}
                      {positionIsStale && (
                        <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-amber-950">
                          <input
                            type="checkbox"
                            checked={staleConfirmed}
                            onChange={(e) => setStaleConfirmed(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-700"
                          />
                          <span>
                            Warning: This GPS reading is over 5 minutes old. Confirm attaching stale
                            coordinates anyway.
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
                      placeholder="e.g., Near Mall Road Taxi Stand, Manali"
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                    />
                  )}

                  {attachmentMode === "manual_coordinates" && (
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="any"
                        value={manualLat}
                        onChange={(e) => setManualLat(e.target.value)}
                        placeholder="Latitude (-90..90)"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                      />
                      <input
                        type="number"
                        step="any"
                        value={manualLon}
                        onChange={(e) => setManualLon(e.target.value)}
                        placeholder="Longitude (-180..180)"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className={`rounded-lg border px-3.5 py-2.5 ${
                      uncertainOutcome
                        ? "border-amber-300 bg-amber-50 text-amber-950"
                        : "border-rose-200 bg-rose-50 text-rose-900"
                    }`}
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setOpen(false)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-rose-700 px-4 py-2 font-bold text-white shadow-sm hover:bg-rose-800 disabled:opacity-60"
                  >
                    {submitting
                      ? "Submitting SOS..."
                      : uncertainOutcome
                        ? "Retry / Reconcile SOS"
                        : "Confirm SOS"}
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
