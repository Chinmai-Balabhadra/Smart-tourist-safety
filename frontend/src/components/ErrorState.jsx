export default function ErrorState({ title = "Something went wrong", message, onRetry }) {
  return (
    <div
      className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900 shadow-sm"
      role="alert"
    >
      <h2 className="text-base font-semibold">{title}</h2>
      {message && <p className="mt-1 text-sm text-rose-800">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
        >
          Try Again
        </button>
      )}
    </div>
  );
}
