export default function LoadingState({ message = "Loading..." }) {
  return (
    <div
      className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm"
      role="status"
      aria-live="polite"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-700 border-t-transparent" />
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  );
}
