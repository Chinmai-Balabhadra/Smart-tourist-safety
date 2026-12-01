import { useNotifications } from "../context/NotificationContext";
import { XIcon } from "./Icons";

const TOAST_STYLE = {
  critical: "border-rose-200 bg-white text-[#172B2A] border-l-4 border-l-[#C62838]",
  warning: "border-amber-200 bg-white text-[#172B2A] border-l-4 border-l-[#D97706]",
  info: "border-[#E2E8E5] bg-white text-[#172B2A] border-l-4 border-l-[#124C46]",
};

function cleanTitle(title) {
  return String(title || "").replace(/^(\[DEMO\]\s*)+/i, "").trim();
}

export default function NotificationToast() {
  const { toasts, dismissToast, markRead } = useNotifications();

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[1200] flex w-full max-w-sm flex-col gap-2.5 pl-4 sm:pl-0"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto rounded-2xl border p-4 shadow-lg ${
            TOAST_STYLE[t.severity] || TOAST_STYLE.info
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-xs font-bold text-[#172B2A]">{cleanTitle(t.title)}</p>
                {t.is_demo && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#D97706]">
                    Demo
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">{t.message}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                markRead(t.id);
                dismissToast(t.id);
              }}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-[#64748B] hover:bg-[#F7F8F5] hover:text-[#172B2A]"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
