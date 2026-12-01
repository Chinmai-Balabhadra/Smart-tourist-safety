import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { BellIcon } from "./Icons";

const SEVERITY_BADGE = {
  critical: "bg-rose-50 text-[#C62838] border-rose-200",
  warning: "bg-amber-50 text-[#D97706] border-amber-200",
  info: "bg-[#E6EEE9] text-[#124C46] border-[#C5DAD0]",
};

function getTargetRoute(notif, role) {
  if (notif.related_entity_type === "incident" && notif.related_entity_id) {
    return role === "admin"
      ? "/admin/incidents"
      : `/tourist/incidents/${notif.related_entity_id}`;
  }
  if (notif.related_entity_type === "geofence_event" || notif.related_entity_type === "geofence") {
    return role === "admin" ? "/admin/geofences" : "/tourist/map";
  }
  return role === "admin" ? "/admin/dashboard" : "/tourist/dashboard";
}

function cleanNotificationTitle(title, isDemo) {
  const raw = String(title || "").replace(/^(\[DEMO\]\s*)+/i, "").trim();
  return isDemo ? `${raw}` : raw;
}

export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  if (!user) return null;

  const notificationsPagePath =
    user.role === "admin" ? "/admin/notifications" : "/tourist/notifications";

  const handleOpenItem = async (notif) => {
    if (!notif.is_read) {
      await markRead(notif.id);
    }
    setOpen(false);
    navigate(getTargetRoute(notif, user.role));
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8E5] bg-white text-[#172B2A] transition hover:bg-[#F7F8F5]"
      >
        <BellIcon className="h-5 w-5" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-badge"
            className="absolute -top-1 -right-1 inline-flex min-w-[1.2rem] items-center justify-center rounded-full bg-[#C62838] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification Center"
          className="fixed inset-x-3 top-16 z-[950] rounded-2xl border border-[#E2E8E5] bg-white text-[#172B2A] shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8E5] px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-[#172B2A]">Notifications</h3>
              <p className="text-xs text-[#64748B]">
                {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="rounded-lg bg-[#E6EEE9] px-2.5 py-1 text-xs font-semibold text-[#124C46] hover:bg-[#d5e5dc]"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#E2E8E5]">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#64748B]">
                No notifications yet. Safety zone alerts and report updates will appear here.
              </div>
            ) : (
              notifications.slice(0, 8).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleOpenItem(n)}
                  className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition hover:bg-[#F7F8F5] ${
                    !n.is_read ? "bg-[#E6EEE9]/35" : "bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        SEVERITY_BADGE[n.severity] || SEVERITY_BADGE.info
                      }`}
                    >
                      {n.severity || "info"}
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {n.created_at ? new Date(n.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#172B2A]">
                    {!n.is_read && (
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#124C46] align-middle" />
                    )}
                    {cleanNotificationTitle(n.title, n.is_demo)}
                    {n.is_demo && (
                      <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#D97706]">
                        Demo
                      </span>
                    )}
                  </p>
                  <p className="line-clamp-2 text-xs text-[#64748B]">{n.message}</p>
                </button>
              ))
            )}
          </div>

          <div className="border-t border-[#E2E8E5] px-4 py-2.5 text-center">
            <Link
              to={notificationsPagePath}
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[#124C46] hover:underline"
            >
              Open Notification Centre &rarr;
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
