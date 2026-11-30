import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import ErrorState from "../components/ErrorState";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { extractErrorMessage, fetchMyIncidentDetail } from "../services/api";
import {
  ACTIVE_LOCATION_ZOOM,
} from "../utils/geolocation";
import {
  formatLocationSourceLabel,
  getPriorityBadgeStyle,
  getStatusBadgeStyle,
} from "../utils/incidents";

export default function TouristIncidentDetailPage() {
  const { incidentId } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetchMyIncidentDetail(incidentId);
    if (!res.ok) {
      if (res.status !== 401) {
        setError(extractErrorMessage(res, "Unable to load incident details."));
      }
      setLoading(false);
      return;
    }
    setIncident(res.data);
    setLoading(false);
  }, [incidentId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <LoadingState message="Loading incident details and status timeline..." />
      </main>
    );
  }

  if (error || !incident) {
    return (
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
        <ErrorState title="Could not load incident" message={error} onRetry={loadDetail} />
        <Link to="/tourist/incidents" className="inline-block text-sm font-semibold text-teal-700 hover:underline">
          &larr; Back to Incident History
        </Link>
      </main>
    );
  }

  const hasCoords =
    typeof incident.latitude === "number" && typeof incident.longitude === "number";

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/tourist/incidents" className="text-xs font-semibold text-teal-700 hover:underline">
          &larr; Back to Incident History
        </Link>
        <button
          type="button"
          onClick={loadDetail}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Refresh Status
        </button>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-bold text-slate-500">
              {incident.incident_ref} &bull; {incident.report_mode.toUpperCase()}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{incident.title}</h1>
            <p className="mt-1 text-sm text-slate-600">{incident.category}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${getPriorityBadgeStyle(
                incident.priority,
              )}`}
            >
              Priority: {incident.priority}
            </span>
            <span
              className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${getStatusBadgeStyle(
                incident.status,
              )}`}
            >
              Status: {incident.status}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          {incident.official_emergency_notice}
        </div>

        <div className="mt-5 grid gap-4 border-t border-slate-200 pt-5 text-xs sm:grid-cols-2">
          <div>
            <h2 className="font-semibold uppercase tracking-wide text-slate-500">Description</h2>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800">
              {incident.description || "No additional description provided."}
            </p>
          </div>

          <dl className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Location Provenance</dt>
              <dd className="font-semibold text-slate-900">
                {formatLocationSourceLabel(incident.location_source)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Coordinates / Label</dt>
              <dd className="text-right font-mono text-slate-800">
                {hasCoords
                  ? `${incident.latitude.toFixed(5)}, ${incident.longitude.toFixed(5)}`
                  : incident.location_label || "Location Not Provided"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Reported At</dt>
              <dd className="text-slate-800">
                {new Date(incident.created_at).toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Last Updated</dt>
              <dd className="text-slate-800">
                {new Date(incident.updated_at).toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>

        {incident.latest_admin_note && (
          <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-950">
            <p className="font-bold uppercase tracking-wide">Latest Administrator Response Note</p>
            <p className="mt-1 text-sm">{incident.latest_admin_note}</p>
          </div>
        )}
      </section>

      {hasCoords && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Attached Incident Location Snapshot ({formatLocationSourceLabel(incident.location_source)})
          </h2>
          <LeafletMap
            position={{
              latitude: incident.latitude,
              longitude: incident.longitude,
              accuracy_m: incident.accuracy_m,
            }}
            mode={incident.location_source === "simulation" ? "simulation" : "live"}
            viewTarget={{
              center: [incident.latitude, incident.longitude],
              zoom: ACTIVE_LOCATION_ZOOM,
            }}
            focusTrigger={incident.id}
            heightClass="h-[280px] sm:h-[340px]"
          />
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Status History Timeline</h2>
        <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
          {(incident.history || []).map((entry) => (
            <li key={entry.id} className="relative text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusBadgeStyle(
                    entry.new_status,
                  )}`}
                >
                  {entry.previous_status ? `${entry.previous_status} → ${entry.new_status}` : entry.new_status}
                </span>
                <span className="text-slate-500">
                  {new Date(entry.created_at).toLocaleString()}
                </span>
                {entry.actor_name && (
                  <span className="text-slate-600">
                    by <strong>{entry.actor_name}</strong> ({entry.actor_role})
                  </span>
                )}
              </div>
              {entry.note && <p className="mt-1 text-sm text-slate-800">{entry.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
