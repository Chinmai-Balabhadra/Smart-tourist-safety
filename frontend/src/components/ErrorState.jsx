export default function ErrorState({ title = "Something went wrong", message, onRetry }) {
  return (
    <div
      className="rounded-2xl border border-rose-200 bg-rose-50/80 p-6 text-[#C62838]"
      role="alert"
    >
      <h2 className="text-base font-semibold text-[#172B2A]">{title}</h2>
      {message && <p className="mt-1 text-sm text-[#C62838]">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center rounded-xl bg-[#C62838] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#A51E2C]"
        >
          Try Again
        </button>
      )}
    </div>
  );
}
