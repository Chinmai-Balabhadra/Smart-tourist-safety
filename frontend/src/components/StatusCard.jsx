export default function StatusCard({ title, statusLabel, badgeTone, detail, meta }) {
  const toneClasses = {
    connected: "bg-emerald-100 text-emerald-800 border-emerald-200",
    unavailable: "bg-rose-100 text-rose-800 border-rose-200",
    loading: "bg-amber-100 text-amber-800 border-amber-200",
    warning: "bg-sky-100 text-sky-800 border-sky-200",
  };

  const badgeStyle = toneClasses[badgeTone] || toneClasses.warning;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle}`}
        >
          {statusLabel}
        </span>
      </div>
      {detail && <p className="mt-2 text-sm text-slate-600">{detail}</p>}
      {meta && <p className="mt-3 text-xs text-slate-500">{meta}</p>}
    </section>
  );
}
