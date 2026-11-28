import { getWorkspaceClient } from "@/lib/supabase/crm-repository";
import { filterNotificationsForWorkspace, type CrmNotification, type NotificationCategory, type TickerMetrics } from "@/lib/crm/notification-rules";

export type NotificationPreferences = {
  tickerEnabled: boolean;
  followupReminders: boolean;
  birthdayReminders: boolean;
  salesNotifications: boolean;
  reducedMotion: boolean;
  tickerSpeed: number;
};

export const defaultNotificationPreferences: NotificationPreferences = {
  tickerEnabled: true,
  followupReminders: true,
  birthdayReminders: true,
  salesNotifications: true,
  reducedMotion: false,
  tickerSpeed: 48,
};

function mapPreferences(row: Record<string, unknown> | null): NotificationPreferences {
  if (!row) return defaultNotificationPreferences;
  const speed = Number(row.ticker_speed);
  return {
    tickerEnabled: row.ticker_enabled === true,
    followupReminders: row.followup_reminders === true,
    birthdayReminders: row.birthday_reminders === true,
    salesNotifications: row.sales_notifications === true,
    reducedMotion: row.reduced_motion === true,
    tickerSpeed: Number.isInteger(speed) && speed >= 24 && speed <= 90 ? speed : defaultNotificationPreferences.tickerSpeed,
  };
}

function mapNotification(row: Record<string, unknown>): CrmNotification {
  return {
    notificationId: String(row.notification_id),
    eventKey: String(row.event_key),
    userId: String(row.user_id),
    workspaceId: String(row.workspace_id),
    notificationType: String(row.notification_type),
    category: row.category as NotificationCategory,
    relatedRecordId: typeof row.related_record_id === "string" ? row.related_record_id : null,
    relatedModule: typeof row.related_module === "string" ? row.related_module : null,
    title: String(row.title),
    message: String(row.message),
    readAt: typeof row.read_at === "string" ? row.read_at : null,
    createdAt: String(row.created_at),
  };
}

export async function loadNotificationPreferences(workspaceId: string): Promise<NotificationPreferences> {
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_notification_preferences")
    .select("ticker_enabled, followup_reminders, birthday_reminders, sales_notifications, reduced_motion, ticker_speed")
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(`Could not load notification preferences: ${error.message}`);
  return mapPreferences(data as Record<string, unknown> | null);
}

export async function saveNotificationPreferences(
  workspaceId: string,
  preferences: NotificationPreferences,
): Promise<void> {
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const { error } = await supabase.from("crm_notification_preferences").upsert({
    user_id: userId,
    workspace_id: workspaceId,
    ticker_enabled: preferences.tickerEnabled,
    followup_reminders: preferences.followupReminders,
    birthday_reminders: preferences.birthdayReminders,
    sales_notifications: preferences.salesNotifications,
    reduced_motion: preferences.reducedMotion,
    ticker_speed: preferences.tickerSpeed,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,workspace_id" });
  if (error) throw new Error(`Could not save notification preferences: ${error.message}`);
}

export async function loadNotifications(
  workspaceId: string,
  refreshReminders = true,
): Promise<{ notifications: CrmNotification[]; unread: number }> {
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  if (refreshReminders) {
    const { error: refreshError } = await supabase.rpc("refresh_crm_daily_notifications_for_current_user", {
      p_workspace_id: workspaceId,
    });
    if (refreshError) throw new Error(`Could not refresh CRM reminders: ${refreshError.message}`);
  }

  const [listResult, unreadResult] = await Promise.all([
    supabase.from("crm_notifications")
      .select("notification_id, event_key, user_id, workspace_id, notification_type, category, related_record_id, related_module, title, message, read_at, created_at")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("crm_notifications")
      .select("notification_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .is("read_at", null),
  ]);
  if (listResult.error) throw new Error(`Could not load notifications: ${listResult.error.message}`);
  if (unreadResult.error) throw new Error(`Could not count unread notifications: ${unreadResult.error.message}`);
  return {
    notifications: filterNotificationsForWorkspace(
      (listResult.data ?? []).map(row => mapNotification(row as Record<string, unknown>)),
      workspaceId,
    ),
    unread: unreadResult.count ?? 0,
  };
}

export async function markNotificationRead(workspaceId: string, notificationId: string): Promise<void> {
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase.from("crm_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("notification_id", notificationId)
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .select("notification_id")
    .maybeSingle();
  if (error) throw new Error(`Could not mark notification as read: ${error.message}`);
  if (!data) throw new Error("This notification is no longer available in the active workspace.");
}

export async function markAllNotificationsRead(workspaceId: string): Promise<void> {
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const { error } = await supabase.from("crm_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw new Error(`Could not mark notifications as read: ${error.message}`);
}

export async function loadTickerMetrics(workspaceId: string): Promise<TickerMetrics> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase.rpc("get_crm_ticker_summary_for_current_user", {
    p_workspace_id: workspaceId,
  });
  if (error) throw new Error(`Could not load live CRM updates: ${error.message}`);
  const metrics = (data ?? {}) as Record<string, unknown>;
  const readCount = (key: string) => {
    const value = Number(metrics[key] ?? 0);
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  };
  return {
    newLeadsToday: readCount("newLeadsToday"),
    followupsToday: readCount("followupsToday"),
    customersTotal: readCount("customersTotal"),
    dealsThisMonth: readCount("dealsThisMonth"),
    birthdaysToday: readCount("birthdaysToday"),
    birthdaysThisMonth: readCount("birthdaysThisMonth"),
  };
}

export function relativeNotificationTime(value: string, language: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return language === "id" ? "waktu tidak diketahui" : "time unavailable";
  const seconds = Math.round((timestamp - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  const formatter = new Intl.RelativeTimeFormat(language === "id" ? "id" : "en", { numeric: "auto" });
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return formatter.format(seconds, "second");
}
