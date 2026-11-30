import { useNotifications } from "../context/NotificationContext";

const TOAST_STYLE = {
  critical: "border-rose-400 bg-rose-50 text-rose-950",
  warning: "border-amber-400 bg-amber-50 text-amber-950",
  info: "border-teal-400 bg-white text-slate-900",
};

export default function NotificationToast() {
  const { toasts, dismissToast, markRead } = useNotifications();

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2 pl-4 sm:pl-0"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto rounded-xl border p-3.5 shadow-lg ${
            TOAST_STYLE[t.severity] || TOAST_STYLE.info
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold">
                {t.is_demo && !String(t.title || "").startsWith("[DEMO]") ? "[DEMO] " : ""}
                {t.title}
              </p>
              <p className="mt-0.5 text-xs opacity-90">{t.message}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                markRead(t.id);
                dismissToast(t.id);
              }}
              aria-label="Dismiss notification"
              className="rounded px-1.5 py-0.5 text-xs font-semibold opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
