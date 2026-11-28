"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Check, CircleAlert, LoaderCircle } from "lucide-react";
import type { LocalRecord, ModuleKey } from "@/lib/crm/types";
import { getCrmLeadById } from "@/lib/supabase/crm-repository";
import {
  filterNotifications,
  notificationTypeLabel,
  type CrmNotification,
  type NotificationFilter,
} from "@/lib/crm/notification-rules";
import {
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  relativeNotificationTime,
} from "@/lib/supabase/notifications";
import "./notification-center.css";

const filters: { value: NotificationFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "followup", label: "Follow-up" },
  { value: "sales", label: "Sales" },
  { value: "birthday", label: "Birthday" },
  { value: "system", label: "System" },
];

const crmModules = new Set(["leads", "contacts", "followups", "tasks", "calendar", "activities"]);

export default function NotificationCenter({
  workspaceId,
  language,
  onOpenRecord,
  onNavigate,
}: {
  workspaceId?: string;
  language: "en" | "id";
  onOpenRecord: (record: LocalRecord) => void;
  onNavigate: (module: ModuleKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [notifications, setNotifications] = useState<CrmNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    let reminderRefreshPending = false;
    let reminderRefreshDate = "";
    setNotifications([]);
    setUnread(0);
    setError("");
    if (!workspaceId) {
      setLoading(false);
      return () => { active = false; };
    }
    const refresh = async (forceReminderRefresh = false) => {
      if (refreshing) {
        reminderRefreshPending ||= forceReminderRefresh;
        return;
      }
      refreshing = true;
      if (active) setLoading(true);
      try {
        const today = new Date().toISOString().slice(0, 10);
        const shouldRefreshReminders = forceReminderRefresh || reminderRefreshDate !== today;
        const result = await loadNotifications(workspaceId, shouldRefreshReminders);
        if (active) {
          setNotifications(result.notifications);
          setUnread(result.unread);
          setError("");
          if (shouldRefreshReminders) reminderRefreshDate = today;
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load notifications.");
      } finally {
        refreshing = false;
        if (active) setLoading(false);
        if (active && reminderRefreshPending) {
          reminderRefreshPending = false;
          void refresh(true);
        }
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 120_000);
    const refreshOnFocus = () => void refresh();
    const refreshAfterPreferencesChange = () => void refresh(true);
    window.addEventListener("focus", refreshOnFocus);
    window.addEventListener("mycrm-notification-preferences-updated", refreshAfterPreferencesChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener("mycrm-notification-preferences-updated", refreshAfterPreferencesChange);
    };
  }, [workspaceId]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onEscape);
    };
  }, []);

  const visibleNotifications = useMemo(() => filterNotifications(notifications, filter), [notifications, filter]);

  async function markAllRead() {
    if (!workspaceId || unread === 0) return;
    setError("");
    try {
      await markAllNotificationsRead(workspaceId);
      setNotifications(current => current.map(item => item.readAt ? item : { ...item, readAt: new Date().toISOString() }));
      setUnread(0);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not mark notifications as read.");
    }
  }

  async function openNotification(notification: CrmNotification) {
    if (!workspaceId) return;
    setWorkingId(notification.notificationId);
    setError("");
    try {
      if (!notification.readAt) {
        await markNotificationRead(workspaceId, notification.notificationId);
        setNotifications(current => current.map(item => item.notificationId === notification.notificationId
          ? { ...item, readAt: new Date().toISOString() }
          : item));
        setUnread(current => Math.max(0, current - 1));
      }
      if (notification.relatedRecordId && ["leads", "contacts"].includes(notification.relatedModule ?? "")) {
        const record = await getCrmLeadById(notification.relatedRecordId, workspaceId);
        if (!record) throw new Error("This CRM record is no longer available in the active workspace.");
        onOpenRecord(record);
      } else if (notification.relatedModule && crmModules.has(notification.relatedModule)) {
        onNavigate(notification.relatedModule as ModuleKey);
      }
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open this notification.");
    } finally {
      setWorkingId("");
    }
  }

  return <div className="notification-center" ref={rootRef}>
    <button
      type="button"
      className="notification-bell"
      aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
      aria-expanded={open}
      aria-haspopup="dialog"
      disabled={!workspaceId}
      onClick={() => setOpen(value => !value)}
    >
      <Bell size={18} />
      {unread > 0 && <span className="notification-badge">{unread > 99 ? "99+" : unread}</span>}
    </button>
    {open && <section className="notification-popover" role="dialog" aria-label="Notification Center">
      <header className="notification-heading">
        <div><h2>Notifications</h2><p>{unread ? `${unread} unread` : "You're all caught up"}</p></div>
        <button type="button" className="notification-mark-all" onClick={() => void markAllRead()} disabled={!unread}><Check size={14} />Mark all as read</button>
      </header>
      <div className="notification-filters" role="tablist" aria-label="Filter notifications">
        {filters.map(item => <button key={item.value} type="button" role="tab" aria-selected={filter === item.value} className={filter === item.value ? "selected" : ""} onClick={() => setFilter(item.value)}>{item.label}</button>)}
      </div>
      {error && <p className="notification-error" role="alert"><CircleAlert size={14} />{error}</p>}
      {loading && notifications.length === 0 ? <div className="notification-empty" role="status"><LoaderCircle size={18} className="lead-search-spinner" />Loading notifications…</div>
        : visibleNotifications.length === 0 ? <div className="notification-empty">{error ? "Notifications could not be refreshed. Check the error above." : notifications.length ? "No notifications in this filter." : "No notifications yet. CRM updates and due reminders will appear here."}</div>
          : <ul className="notification-list">{visibleNotifications.map(item => <li key={item.notificationId}>
            <button type="button" className={`notification-item${item.readAt ? "" : " unread"}`} onClick={() => void openNotification(item)} disabled={workingId === item.notificationId}>
              <span className="notification-item-dot" />
              <span className="notification-item-copy"><strong>{item.title}</strong><span>{item.message}</span><small>{relativeNotificationTime(item.createdAt, language)} · {notificationTypeLabel(item.notificationType)}</small></span>
              {workingId === item.notificationId && <LoaderCircle size={14} className="lead-search-spinner" />}
            </button>
          </li>)}</ul>}
      <footer className="notification-footer">{loading ? "Refreshing…" : "Updates are saved to this workspace account."}</footer>
    </section>}
  </div>;
}
