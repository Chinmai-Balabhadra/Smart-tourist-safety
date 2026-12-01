export default function StatusCard({ title, statusLabel, badgeTone, detail, meta }) {
  const toneClasses = {
    connected: "bg-emerald-50 text-[#15803D] border-emerald-200",
    unavailable: "bg-rose-50 text-[#C62838] border-rose-200",
    loading: "bg-amber-50 text-[#D97706] border-amber-200",
    warning: "bg-[#E6EEE9] text-[#124C46] border-[#C5DAD0]",
  };

  const badgeStyle = toneClasses[badgeTone] || toneClasses.warning;

  return (
    <section className="rounded-2xl border border-[#E2E8E5] bg-white p-5 shadow-[0_1px_3px_rgba(23,43,42,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold text-[#172B2A]">{title}</h2>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
        >
          {statusLabel}
        </span>
      </div>
      {detail && <p className="mt-2 text-sm text-[#64748B]">{detail}</p>}
      {meta && <p className="mt-3 text-xs text-[#64748B]">{meta}</p>}
    </section>
  );
}
