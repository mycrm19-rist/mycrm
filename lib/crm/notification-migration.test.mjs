import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migrationUrl = new URL("../../supabase/migrations/20261128020000_add_crm_notifications_and_ticker.sql", import.meta.url);
const sql = readFileSync(migrationUrl, "utf8");
const reliabilityMigrationUrl = new URL("../../supabase/migrations/20261128030000_add_crm_reliability_jobs.sql", import.meta.url);
const reliabilitySql = readFileSync(reliabilityMigrationUrl, "utf8");

test("notification events are deduplicated per user and workspace", () => {
  assert.match(sql, /UNIQUE \(user_id, workspace_id, event_key\)/);
  assert.match(sql, /ON CONFLICT \(user_id, workspace_id, event_key\) DO NOTHING/);
});

test("notification rows and preferences require the user's active workspace membership", () => {
  assert.match(sql, /CREATE POLICY crm_notifications_read_own_workspace[\s\S]*?user_id = auth\.uid\(\)[\s\S]*?wm\.workspace_id = crm_notifications\.workspace_id[\s\S]*?wm\.is_active = true/);
  assert.match(sql, /CREATE POLICY crm_notification_preferences_read_own_workspace[\s\S]*?user_id = auth\.uid\(\)[\s\S]*?wm\.workspace_id = crm_notification_preferences\.workspace_id[\s\S]*?wm\.is_active = true/);
});

test("database reminder generation covers due dates and customer birthdays", () => {
  assert.match(sql, /due_date < current_date/);
  assert.match(sql, /due_date = current_date/);
  assert.match(sql, /due_date > current_date/);
  assert.match(sql, /birthday_month_day = to_char\(current_date, 'MM-DD'\)/);
  assert.match(sql, /birthday_month_day = to_char\(current_date \+ 1, 'MM-DD'\)/);
});

test("reliability migration adds timezone wrappers, a scheduled worker, and retryable asset cleanup", () => {
  assert.match(reliabilitySql, /RETURN 'Asia\/Makassar'/);
  assert.match(reliabilitySql, /pg_catalog\.set_config\('TimeZone'/);
  assert.match(reliabilitySql, /CREATE FUNCTION public\.run_crm_daily_reminder_scheduler/);
  assert.match(reliabilitySql, /cron\.schedule\([\s\S]*?'mycrm-daily-reminders'[\s\S]*?'\*\/15 \* \* \* \*'/);
  assert.match(reliabilitySql, /CREATE TABLE public\.crm_asset_cleanup_jobs/);
  assert.match(reliabilitySql, /CREATE TRIGGER crm_records_before_delete_cleanup/);
  assert.match(reliabilitySql, /related_record_id = NULL,[\s\S]*?related_module = NULL/);
  assert.match(reliabilitySql, /CREATE FUNCTION public\.record_crm_asset_cleanup_attempt/);
  assert.match(reliabilitySql, /p_completed AND EXISTS \([\s\S]*?crm_records record_row[\s\S]*?record_row\.id = job_record_id/);
  assert.match(reliabilitySql, /p_completed AND EXISTS \([\s\S]*?storage\.objects storage_object[\s\S]*?storage_object\.name = job_file_path/);
  assert.match(reliabilitySql, /CREATE TRIGGER customer_documents_validate_customer/);
});
