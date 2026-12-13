import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaBell } from "react-icons/fa";

import { apiGet, apiPut } from "../utils/api";

const REFRESH_INTERVAL_MS = 60000;

const formatTime = (value) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);

  if (hours < 24) return `${hours} h ago`;

  return date.toLocaleDateString();
};

/*
| Real notifications from GET /api/notifications. The red badge shows the
| actual unread count and disappears when there is nothing unread.
*/
function NotificationBell() {
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await apiGet("/notifications");

      setNotifications(
        Array.isArray(data.notifications) ? data.notifications : []
      );
      setUnreadCount(Number(data.unreadCount || 0));
      setError("");
    } catch (err) {
      setError(err.message || "Unable to load notifications.");
    }
  }, []);

  useEffect(() => {
    load();

    const timer = setInterval(load, REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const toggle = async () => {
    const willOpen = !open;

    setOpen(willOpen);

    if (willOpen) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  };

  const handleSelect = async (notification) => {
    if (!notification.is_read) {
      try {
        await apiPut(`/notifications/${notification.id}/read`);

        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, is_read: true } : item
          )
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (err) {
        setError(err.message || "Unable to update the notification.");
        return;
      }
    }

    // Only in-app paths are followed.
    if (
      typeof notification.link === "string" &&
      notification.link.startsWith("/") &&
      !notification.link.startsWith("//")
    ) {
      setOpen(false);
      navigate(notification.link);
    }
  };

  const handleMarkAll = async () => {
    try {
      await apiPut("/notifications/read-all");

      setNotifications((current) =>
        current.map((item) => ({ ...item, is_read: true }))
      );
      setUnreadCount(0);
    } catch (err) {
      setError(err.message || "Unable to update notifications.");
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        aria-haspopup="true"
        aria-expanded={open}
        title="Notifications"
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-[#2563EB]"
      >
        <FaBell />

        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-3 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-extrabold text-[#0F172A]">
              Notifications
            </p>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="text-xs font-bold text-[#2563EB] hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>

          {error && (
            <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs font-semibold text-red-600">
              {error}
            </p>
          )}

          <div className="max-h-96 overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                Loading...
              </p>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                You have no notifications yet.
              </p>
            ) : (
              <ul>
                {notifications.map((notification) => (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(notification)}
                      className={`block w-full border-b border-slate-100 px-4 py-3 text-left transition hover:bg-slate-50 ${
                        notification.is_read ? "bg-white" : "bg-blue-50/60"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {!notification.is_read && (
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#2563EB]" />
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-[#0F172A]">
                            {notification.title}
                          </p>

                          <p className="mt-0.5 line-clamp-3 text-xs leading-5 text-slate-600">
                            {notification.message}
                          </p>

                          <p className="mt-1 text-[11px] font-semibold text-slate-400">
                            {formatTime(notification.created_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
