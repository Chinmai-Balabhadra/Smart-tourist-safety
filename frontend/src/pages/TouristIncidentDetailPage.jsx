import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ErrorState from "../components/ErrorState";
import { RefreshIcon } from "../components/Icons";
import LeafletMap from "../components/LeafletMap";
import LoadingState from "../components/LoadingState";
import { StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { extractErrorMessage, fetchMyIncidentDetail } from "../services/api";
import { ACTIVE_LOCATION_ZOOM } from "../utils/geolocation";
import { formatLocationSourceLabel } from "../utils/incidents";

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
        setError(extractErrorMessage(res, "Unable to load report details."));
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
    return <LoadingState message="Loading report details and status timeline..." />;
  }

  if (error || !incident) {
    return (
      <div className="space-y-4">
        <ErrorState title="Could not load report" message={error} onRetry={loadDetail} />
        <Link to="/tourist/incidents" className="inline-block text-sm font-semibold text-[#124C46] hover:underline">
          &larr; Back to My Reports
        </Link>
      </div>
    );
  }

  const hasCoords =
    typeof incident.latitude === "number" && typeof incident.longitude === "number";
  const history = Array.isArray(incident.status_history) ? incident.status_history : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/tourist/incidents" className="text-xs font-semibold text-[#124C46] hover:underline">
          &larr; Back to My Reports
        </Link>
        <button
          type="button"
          onClick={loadDetail}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
        >
          <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
          Refresh Status
        </button>
      </div>

      <SurfaceCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold text-[#64748B]">
              {incident.incident_ref} · {incident.report_mode?.toUpperCase()}
            </p>
            <h2 className="mt-1 text-2xl font-bold text-[#172B2A]">{incident.title}</h2>
            <p className="mt-1 text-sm text-[#64748B]">{incident.category}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <StatusPill tone={getPriorityTone(incident.priority)}>
              Priority: {incident.priority}
            </StatusPill>
            <StatusPill tone={getStatusTone(incident.status)}>
              Status: {incident.status}
            </StatusPill>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-[#172B2A]">
          {incident.official_emergency_notice}
        </div>

        <div className="mt-5 grid gap-5 border-t border-[#E2E8E5] pt-5 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Incident Details
            </h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#172B2A]">
              {incident.description || "No additional description provided."}
            </p>
          </div>

          <dl className="space-y-2.5 rounded-xl bg-[#F7F8F5] p-4 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">Location Source</dt>
              <dd className="font-semibold text-[#172B2A]">
                {formatLocationSourceLabel(incident.location_source)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">Attached Location</dt>
              <dd className="text-right font-mono text-[#172B2A]">
                {hasCoords
                  ? `${incident.latitude.toFixed(5)}, ${incident.longitude.toFixed(5)}`
                  : incident.location_label || "Not provided"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">Submitted</dt>
              <dd className="text-[#172B2A]">{new Date(incident.created_at).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#64748B]">Last Updated</dt>
              <dd className="text-[#172B2A]">{new Date(incident.updated_at).toLocaleString()}</dd>
            </div>
          </dl>
        </div>

        {incident.latest_admin_note && (
          <div className="mt-4 rounded-xl border border-[#C5DAD0] bg-[#E6EEE9]/50 p-4 text-xs">
            <p className="font-bold uppercase tracking-wide text-[#124C46]">
              Administrator Note
            </p>
            <p className="mt-1 text-sm text-[#172B2A]">{incident.latest_admin_note}</p>
          </div>
        )}
      </SurfaceCard>

      {hasCoords && (
        <SurfaceCard>
          <h3 className="mb-3 text-base font-bold text-[#172B2A]">Attached Location</h3>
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
        </SurfaceCard>
      )}

      <SurfaceCard>
        <h3 className="text-base font-bold text-[#172B2A]">Status Timeline</h3>
        {history.length === 0 ? (
          <p className="mt-3 text-xs text-[#64748B]">No status changes recorded yet.</p>
        ) : (
          <ol className="mt-4 space-y-3 border-l-2 border-[#E2E8E5] pl-4">
            {history.map((entry, idx) => (
              <li key={entry.id || idx} className="relative text-xs">
                <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#124C46]" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusPill tone={getStatusTone(entry.new_status || entry.status)}>
                    {entry.new_status || entry.status}
                  </StatusPill>
                  <span className="text-[#64748B]">
                    {entry.changed_at ? new Date(entry.changed_at).toLocaleString() : ""}
                  </span>
                </div>
                {entry.note && <p className="mt-1 text-[#172B2A]">{entry.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </SurfaceCard>
    </div>
  );
}
