import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTickerMessages,
  filterNotifications,
  filterNotificationsForWorkspace,
  loginTickerMessages,
  notificationTypeLabel,
  unreadCount,
} from "./notification-rules.ts";

const notifications = [
  { notificationId: "1", workspaceId: "workspace-a", category: "lead", readAt: null },
  { notificationId: "2", workspaceId: "workspace-a", category: "followup", readAt: "2026-11-28T00:00:00Z" },
  { notificationId: "3", workspaceId: "workspace-b", category: "sales", readAt: null },
];

test("counts and filters unread and category notifications", () => {
  assert.equal(unreadCount(notifications), 2);
  assert.deepEqual(filterNotifications(notifications, "unread").map(item => item.notificationId), ["1", "3"]);
  assert.deepEqual(filterNotifications(notifications, "followup").map(item => item.notificationId), ["2"]);
});

test("filters notification rows to the selected workspace", () => {
  assert.deepEqual(
    filterNotificationsForWorkspace(notifications, "workspace-a").map(item => item.notificationId),
    ["1", "2"],
  );
  assert.deepEqual(filterNotificationsForWorkspace(notifications, ""), []);
});

test("ticker only reports positive database metrics and keeps distinct messages", () => {
  const emptyMessages = buildTickerMessages({
    newLeadsToday: 0,
    followupsToday: 0,
    customersTotal: 0,
    dealsThisMonth: 0,
    birthdaysToday: 0,
    birthdaysThisMonth: 0,
  }, new Date("2026-11-28T00:00:00Z"));
  assert.equal(emptyMessages.length, 1);
  assert.match(emptyMessages[0], /DAILY MOTIVATION:/);

  const messages = buildTickerMessages({
    newLeadsToday: 3,
    followupsToday: 0,
    customersTotal: 1,
    dealsThisMonth: 2,
    birthdaysToday: 0,
    birthdaysThisMonth: 0,
  }, new Date("2026-11-28T00:00:00Z"));
  assert.equal(messages.length, 4);
  assert.match(messages[0], /3 new Leads today/);
  assert.match(messages[1], /2 successful deals this month/);
  assert.match(messages[2], /1 customer in this workspace/);
  assert.equal(new Set(messages).size, messages.length);
});

test("birthday and follow-up event labels are explicit", () => {
  assert.equal(notificationTypeLabel("followup_overdue"), "Overdue");
  assert.equal(notificationTypeLabel("followup_due"), "Due today");
  assert.equal(notificationTypeLabel("birthday_tomorrow"), "Birthday tomorrow");
});

test("pre-login ticker is general and contains no customer or workspace data", () => {
  const messages = loginTickerMessages.join(" ");
  assert.match(messages, /Welcome back to MY CRM/);
  assert.doesNotMatch(messages, /@|(?:\+?\d[\d\s()-]{7,}\d)/);
});
