import { AlertTriangleIcon, XIcon } from "./Icons";
import { StatusPill } from "./ui/Primitives";

export default function GeofenceAlertsBanner({
  activeGeofences = [],
  notifications = [],
  uncertainBoundary = false,
  statusNote = "",
  onDismissNotification = null,
}) {
  const hasHighSeverity = activeGeofences.some(
    (gf) => gf.severity === "high" || gf.zone_category === "restricted",
  );

  return (
    <div className="space-y-3">
      {notifications.length > 0 && (
        <div className="space-y-2" aria-live="polite">
          {notifications.map((note) => {
            const isEntry = note.event_type === "entry";
            const cleanName = String(note.geofence_name || "Safety Zone").replace(
              /^(\[DEMO\]\s*)+/i,
              "",
            );
            return (
              <div
                key={note.localKey || note.event_id}
                role="status"
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm shadow-sm ${
                  isEntry
                    ? "border-amber-200 bg-amber-50 text-[#172B2A]"
                    : "border-emerald-200 bg-emerald-50 text-[#172B2A]"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={isEntry ? "warning" : "success"}>
                    {isEntry ? "Entered Zone" : "Exited Zone"}
                  </StatusPill>
                  <span className="font-semibold">{cleanName}</span>
                  <span className="text-xs text-[#64748B]">
                    ({note.mode === "simulation" ? "Simulated" : "Live GPS"})
                  </span>
                  {note.is_demo && <StatusPill tone="neutral">Demo</StatusPill>}
                </div>
                {onDismissNotification && (
                  <button
                    type="button"
                    onClick={() => onDismissNotification(note.localKey || note.event_id)}
                    aria-label="Dismiss alert"
                    className="rounded-lg p-1 text-[#64748B] hover:bg-white/70 hover:text-[#172B2A]"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {uncertainBoundary && (
        <div
          role="alert"
          className="rounded-xl border border-[#C5DAD0] bg-[#E6EEE9]/60 px-4 py-3 text-xs text-[#172B2A]"
        >
          <strong>Uncertain GPS Accuracy:</strong> Reported GPS accuracy exceeds 150 metres.
          Safety zone entry/exit alerts are paused until accuracy improves.
        </div>
      )}

      {activeGeofences.length > 0 ? (
        <div
          role="alert"
          className={`rounded-2xl border p-4 shadow-sm ${
            hasHighSeverity
              ? "border-rose-200 bg-rose-50/90 text-[#172B2A]"
              : "border-amber-200 bg-amber-50/90 text-[#172B2A]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangleIcon
                className={`h-4 w-4 ${hasHighSeverity ? "text-[#C62838]" : "text-[#D97706]"}`}
              />
              <h2 className="text-sm font-bold">
                You are inside {activeGeofences.length} active safety{" "}
                {activeGeofences.length === 1 ? "zone" : "zones"}
              </h2>
            </div>
            <StatusPill tone={hasHighSeverity ? "emergency" : "warning"}>
              Informational Only
            </StatusPill>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs">
            {activeGeofences.map((gf) => (
              <li key={gf.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {String(gf.name || "").replace(/^(\[DEMO\]\s*)+/i, "")}
                </span>
                <span className="rounded-md bg-white/80 px-2 py-0.5 font-medium capitalize text-[#64748B]">
                  {gf.zone_category} · {gf.severity}
                </span>
                {gf.is_demo && <StatusPill tone="neutral">Demo Zone</StatusPill>}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[11px] text-[#64748B]">
            Academic prototype notice: safety zone alerts are informational and do not contact
            real emergency services.
          </p>
        </div>
      ) : (
        statusNote && (
          <div className="rounded-xl border border-[#E2E8E5] bg-white px-4 py-2.5 text-xs text-[#64748B]">
            {statusNote}
          </div>
        )
      )}
    </div>
  );
}
