export default function LoadingState({ message, label }) {
  const text = message || label || "Loading...";
  return (
    <div
      className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center shadow-[0_1px_3px_rgba(23,43,42,0.04)]"
      role="status"
      aria-live="polite"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#124C46] border-t-transparent" />
      <p className="text-sm font-medium text-[#64748B]">{text}</p>
    </div>
  );
}
