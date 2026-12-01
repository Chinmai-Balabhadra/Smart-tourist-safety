import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BellIcon, RefreshIcon } from "../components/Icons";
import { EmptyState, StatusPill, SurfaceCard } from "../components/ui/Primitives";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { formatTimestampReadable } from "../utils/safety";

function cleanTitle(title) {
  return String(title || "").replace(/^(\[DEMO\]\s*)+/i, "").trim();
}

function getCategory(notif) {
  const type = String(notif.notification_type || notif.related_entity_type || "").toLowerCase();
  if (type.includes("geofence")) return "zone";
  if (type.includes("incident")) return "incident";
  return "general";
}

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

function getSeverityTone(severity) {
  if (severity === "critical") return "emergency";
  if (severity === "warning") return "warning";
  return "primary";
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    notifications,
    unreadCount,
    loading,
    refreshNotifications,
    markRead,
    markAllRead,
  } = useNotifications();

  const [filter, setFilter] = useState("all"); // all | zone | incident | general

  const grouped = useMemo(() => {
    const groups = { zone: [], incident: [], general: [] };
    for (const n of notifications) {
      groups[getCategory(n)].push(n);
    }
    return groups;
  }, [notifications]);

  const sections = [
    { key: "zone", title: "Safety Zone Alerts", items: grouped.zone },
    { key: "incident", title: "Incident Updates", items: grouped.incident },
    { key: "general", title: "General Notifications", items: grouped.general },
  ].filter((sec) => filter === "all" || sec.key === filter);

  const handleOpen = async (notif) => {
    if (!notif.is_read) {
      await markRead(notif.id);
    }
    navigate(getTargetRoute(notif, user?.role));
  };

  return (
    <div className="space-y-6">
      <SurfaceCard padding="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#172B2A]">Notification Centre</h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              {unreadCount > 0 ? `${unreadCount} unread notification(s)` : "All notifications read"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshNotifications}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
            >
              <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
              Refresh
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="rounded-xl bg-[#124C46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E3B36]"
              >
                Mark All Read
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {[
            { id: "all", label: `All (${notifications.length})` },
            { id: "zone", label: `Safety Zones (${grouped.zone.length})` },
            { id: "incident", label: `Incident Updates (${grouped.incident.length})` },
            { id: "general", label: `General (${grouped.general.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? "bg-[#124C46] text-white"
                  : "bg-[#F7F8F5] text-[#64748B] hover:text-[#172B2A]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </SurfaceCard>

      {notifications.length === 0 ? (
        <EmptyState
          icon={BellIcon}
          title="No notifications yet"
          description="Safety zone entry/exit alerts and incident report updates will appear here in real time."
        />
      ) : (
        <div className="space-y-5">
          {sections.map((section) => (
            <SurfaceCard key={section.key} padding="p-5">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#64748B]">
                {section.title}
              </h3>
              {section.items.length === 0 ? (
                <p className="mt-3 text-xs text-[#64748B]">No notifications in this category.</p>
              ) : (
                <ul className="mt-3 divide-y divide-[#E2E8E5]">
                  {section.items.map((n) => (
                    <li
                      key={n.id}
                      className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                        !n.is_read ? "bg-[#E6EEE9]/30 -mx-2 px-2 rounded-xl" : ""
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {!n.is_read && (
                            <span className="h-2 w-2 rounded-full bg-[#124C46]" aria-label="Unread" />
                          )}
                          <StatusPill tone={getSeverityTone(n.severity)}>
                            {n.severity || "info"}
                          </StatusPill>
                          <p className="text-sm font-semibold text-[#172B2A]">
                            {cleanTitle(n.title)}
                          </p>
                          {n.is_demo && <StatusPill tone="warning">Demo</StatusPill>}
                        </div>
                        <p className="text-xs text-[#64748B]">{n.message}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {formatTimestampReadable(n.created_at)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => markRead(n.id)}
                            className="rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5]"
                          >
                            Mark as Read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpen(n)}
                          className="rounded-xl bg-[#E6EEE9] px-3 py-1.5 text-xs font-semibold text-[#124C46] hover:bg-[#d5e5dc]"
                        >
                          View &rarr;
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          ))}
        </div>
      )}
    </div>
  );
}
