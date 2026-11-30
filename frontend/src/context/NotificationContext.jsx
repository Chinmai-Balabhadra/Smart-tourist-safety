import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import {
  fetchNotifications,
  fetchUnreadNotificationCount,
  getNotificationsWebSocketUrl,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/api";

const NotificationContext = createContext(null);
const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10000, 30000];
const POLL_INTERVAL_MS = 20000;

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [wsStatus, setWsStatus] = useState("disconnected"); // connected | reconnecting | polling | disconnected
  const [toasts, setToasts] = useState([]);

  const wsRef = useRef(null);
  const retryAttemptRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const pollTimerRef = useRef(null);
  const seenToastIdsRef = useRef(new Set());

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (notif) => {
      if (!notif?.id || seenToastIdsRef.current.has(notif.id)) return;
      seenToastIdsRef.current.add(notif.id);
      setToasts((prev) => [notif, ...prev].slice(0, 3));
      setTimeout(() => {
        dismissToast(notif.id);
      }, 6500);
    },
    [dismissToast],
  );

  const refreshNotifications = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const [listRes, countRes] = await Promise.all([
      fetchNotifications({ page: 1, pageSize: 20 }),
      fetchUnreadNotificationCount(),
    ]);
    if (listRes.ok && listRes.data) {
      const items = listRes.data.items || [];
      setNotifications(items);
      items.forEach((n) => seenToastIdsRef.current.add(n.id));
      if (typeof listRes.data.unread_count === "number") {
        setUnreadCount(listRes.data.unread_count);
      }
    }
    if (countRes.ok && typeof countRes.data?.unread_count === "number") {
      setUnreadCount(countRes.data.unread_count);
    }
    setLoading(false);
  }, [user?.id]);

  const markRead = useCallback(async (notificationId) => {
    const res = await markNotificationRead(notificationId);
    if (res.ok && res.data) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, is_read: true, read_at: res.data.read_at } : n)),
      );
      if (typeof res.data.unread_count === "number") {
        setUnreadCount(res.data.unread_count);
      }
    }
    return res;
  }, []);

  const markAllRead = useCallback(async () => {
    const res = await markAllNotificationsRead();
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    }
    return res;
  }, []);

  useEffect(() => {
    if (!user?.id) {
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, "Logged out");
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      clearTimeout(reconnectTimerRef.current);
      clearInterval(pollTimerRef.current);
      setNotifications([]);
      setUnreadCount(0);
      setToasts([]);
      setWsStatus("disconnected");
      seenToastIdsRef.current.clear();
      return;
    }

    let cancelled = false;
    refreshNotifications();

    const connectWs = () => {
      if (cancelled || typeof WebSocket === "undefined") {
        setWsStatus("polling");
        return;
      }
      try {
        const ws = new WebSocket(getNotificationsWebSocketUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) return;
          retryAttemptRef.current = 0;
          setWsStatus("connected");
          refreshNotifications();
        };

        ws.onmessage = (evt) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.event === "notification.created" && payload.notification) {
              const incoming = payload.notification;
              setNotifications((prev) => [incoming, ...prev.filter((n) => n.id !== incoming.id)].slice(0, 25));
              if (typeof payload.unread_count === "number") {
                setUnreadCount(payload.unread_count);
              } else {
                setUnreadCount((c) => c + 1);
              }
              pushToast(incoming);
            } else if (payload?.event === "notification.read") {
              setNotifications((prev) =>
                prev.map((n) => (n.id === payload.notification_id ? { ...n, is_read: true } : n)),
              );
              if (typeof payload.unread_count === "number") {
                setUnreadCount(payload.unread_count);
              }
            } else if (payload?.event === "notification.read_all") {
              setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
              setUnreadCount(0);
            } else if (payload?.event === "connected" && typeof payload.unread_count === "number") {
              setUnreadCount(payload.unread_count);
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = (evt) => {
          if (cancelled) return;
          wsRef.current = null;
          if (evt.code === 1008) {
            setWsStatus("disconnected");
            return;
          }
          const idx = Math.min(retryAttemptRef.current, RECONNECT_DELAYS_MS.length - 1);
          const delay = RECONNECT_DELAYS_MS[idx];
          retryAttemptRef.current += 1;
          setWsStatus(retryAttemptRef.current >= RECONNECT_DELAYS_MS.length ? "polling" : "reconnecting");
          reconnectTimerRef.current = setTimeout(connectWs, delay);
        };

        ws.onerror = () => {
          try {
            ws.close();
          } catch {
            // ignore
          }
        };
      } catch {
        setWsStatus("polling");
      }
    };

    connectWs();
    pollTimerRef.current = setInterval(() => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        refreshNotifications();
      }
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimerRef.current);
      clearInterval(pollTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, "Cleanup");
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [user?.id, refreshNotifications, pushToast]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        wsStatus,
        toasts,
        dismissToast,
        refreshNotifications,
        markRead,
        markAllRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used inside a NotificationProvider");
  }
  return ctx;
}
