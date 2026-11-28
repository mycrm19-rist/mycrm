export type NotificationCategory = "lead" | "followup" | "sales" | "birthday" | "system";
export type NotificationFilter = "all" | "unread" | NotificationCategory;

export type CrmNotification = {
  notificationId: string;
  eventKey: string;
  userId: string;
  workspaceId: string;
  notificationType: string;
  category: NotificationCategory;
  relatedRecordId: string | null;
  relatedModule: string | null;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
};

export type TickerMetrics = {
  newLeadsToday: number;
  followupsToday: number;
  customersTotal: number;
  dealsThisMonth: number;
  birthdaysToday: number;
  birthdaysThisMonth: number;
};

export function unreadCount(notifications: CrmNotification[]): number {
  return notifications.filter(notification => !notification.readAt).length;
}

export function filterNotifications(
  notifications: CrmNotification[],
  filter: NotificationFilter,
): CrmNotification[] {
  if (filter === "unread") return notifications.filter(notification => !notification.readAt);
  if (filter === "all") return notifications;
  return notifications.filter(notification => notification.category === filter);
}

export function filterNotificationsForWorkspace(
  notifications: CrmNotification[],
  workspaceId: string,
): CrmNotification[] {
  if (!workspaceId) return [];
  return notifications.filter(notification => notification.workspaceId === workspaceId);
}

export function notificationTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    lead_new: "New Lead",
    lead_status: "Lead status",
    customer_new: "New customer",
    deal_success: "Successful deal",
    followup_completed: "Completed",
    followup_due: "Due today",
    followup_overdue: "Overdue",
    followup_upcoming: "Upcoming",
    task_due: "Task due today",
    task_overdue: "Overdue task",
    task_upcoming: "Upcoming task",
    birthday_today: "Birthday today",
    birthday_tomorrow: "Birthday tomorrow",
  };
  return labels[type] ?? "CRM update";
}

export function buildTickerMessages(metrics: TickerMetrics, date = new Date()): string[] {
  const messages: string[] = [];
  if (metrics.newLeadsToday > 0) messages.push(`LIVE UPDATE: ${metrics.newLeadsToday} new Lead${metrics.newLeadsToday === 1 ? "" : "s"} today.`);
  if (metrics.followupsToday > 0) messages.push(`FOLLOW-UP: ${metrics.followupsToday} item${metrics.followupsToday === 1 ? "" : "s"} due today.`);
  if (metrics.birthdaysToday > 0) messages.push(`${metrics.birthdaysToday} customer birthday${metrics.birthdaysToday === 1 ? "" : "s"} today.`);
  if (metrics.dealsThisMonth > 0) messages.push(`MONTHLY PERFORMANCE: ${metrics.dealsThisMonth} successful deal${metrics.dealsThisMonth === 1 ? "" : "s"} this month.`);
  if (metrics.customersTotal > 0) messages.push(`${metrics.customersTotal} customer${metrics.customersTotal === 1 ? "" : "s"} in this workspace.`);
  if (metrics.birthdaysThisMonth > 0) messages.push(`${metrics.birthdaysThisMonth} customer birthday${metrics.birthdaysThisMonth === 1 ? "" : "s"} this month.`);

  const motivations = [
    "Every follow-up opens a new opportunity.",
    "Focus today. Build stronger customer relationships.",
    "Consistent service creates lasting trust.",
    "Small steps today lead to stronger results.",
  ];
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  messages.push(`DAILY MOTIVATION: ${motivations[((day % motivations.length) + motivations.length) % motivations.length]}`);
  return messages;
}

export const loginTickerMessages = [
  "Welcome back to MY CRM.",
  "Every customer is a new opportunity.",
  "Consistent follow-up builds lasting relationships.",
  "Focus today. Achieve better results.",
  "Keep your Leads and customers organized.",
] as const;
