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
            const tone = isEntry
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-emerald-300 bg-emerald-50 text-emerald-950";
            return (
              <div
                key={note.localKey || note.event_id}
                role="status"
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-sm shadow-sm ${tone}`}
              >
                <div>
                  <span className="mr-2 inline-flex rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-bold uppercase">
                    {note.mode === "simulation" ? "Simulation" : "Live GPS"} &bull; {note.event_type}
                  </span>
                  <span className="font-semibold">{note.geofence_name}</span>
                  {note.is_demo && (
                    <span className="ml-2 text-xs font-medium opacity-80">(Demo Data)</span>
                  )}
                </div>
                {onDismissNotification && (
                  <button
                    type="button"
                    onClick={() => onDismissNotification(note.localKey || note.event_id)}
                    className="text-xs font-semibold underline opacity-80 hover:opacity-100"
                  >
                    Dismiss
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
          className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900"
        >
          <strong>Uncertain GPS Accuracy:</strong> Reported GPS accuracy exceeds 150 metres.
          Boundary transitions are temporarily held to minimize jitter-induced false alerts.
        </div>
      )}

      {activeGeofences.length > 0 ? (
        <div
          role="alert"
          className={`rounded-xl border p-4 shadow-sm ${
            hasHighSeverity
              ? "border-rose-300 bg-rose-50 text-rose-950"
              : "border-amber-300 bg-amber-50 text-amber-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">
              Active Demonstration Geofence Alert ({activeGeofences.length})
            </h2>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-800">
              Informational Only
            </span>
          </div>
          <ul className="mt-2 space-y-1.5 text-xs">
            {activeGeofences.map((gf) => (
              <li key={gf.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{gf.name}</span>
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-medium capitalize">
                  {gf.zone_category} / {gf.severity}
                </span>
                {gf.is_demo && (
                  <span className="rounded bg-amber-200/70 px-1.5 py-0.5 font-semibold text-amber-950">
                    DEMO DATA
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] opacity-85">
            Academic prototype notice: geofence notifications do not submit SOS incidents or
            contact real emergency services.
          </p>
        </div>
      ) : (
        statusNote && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            {statusNote}
          </div>
        )
      )}
    </div>
  );
}
