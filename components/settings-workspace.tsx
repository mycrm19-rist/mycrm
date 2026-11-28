"use client";

import { useEffect, useState } from "react";
import { Bell, CircleAlert, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import {
  defaultNotificationPreferences,
  loadNotificationPreferences,
  saveNotificationPreferences,
  type NotificationPreferences,
} from "@/lib/supabase/notifications";
import "./settings-workspace.css";

const controls: { key: keyof Pick<NotificationPreferences, "tickerEnabled" | "followupReminders" | "birthdayReminders" | "salesNotifications" | "reducedMotion">; title: string; description: string }[] = [
  { key: "tickerEnabled", title: "Live CRM ticker", description: "Show workspace aggregates and helpful updates in the header." },
  { key: "followupReminders", title: "Follow-up reminders", description: "Create due, overdue, and upcoming reminders from saved schedules." },
  { key: "birthdayReminders", title: "Birthday reminders", description: "Create reminders for customer birthdays today and tomorrow." },
  { key: "salesNotifications", title: "Sales notifications", description: "Notify about real customer conversions and successful transactions." },
  { key: "reducedMotion", title: "Reduced motion", description: "Pause the moving ticker and show a static update instead." },
];

export default function SettingsWorkspace({ workspaceId }: { workspaceId?: string }) {
  const [preferences, setPreferences] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    if (!workspaceId) {
      setLoading(false);
      setError("");
      setPreferences(defaultNotificationPreferences);
      return () => { active = false; };
    }
    setLoading(true);
    setError("");
    setPreferences(defaultNotificationPreferences);
    void loadNotificationPreferences(workspaceId).then(value => {
      if (active) setPreferences(value);
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load notification preferences.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [workspaceId]);

  async function save() {
    if (!workspaceId) {
      setError("Choose an active workspace before saving notification settings.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveNotificationPreferences(workspaceId, preferences);
      setNotice("Notification settings saved for this user and workspace.");
      window.dispatchEvent(new CustomEvent("mycrm-notification-preferences-updated"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save notification preferences.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="settings-workspace" aria-label="Notification and ticker settings">
    <section className="settings-panel notification-settings">
      <div className="settings-panel-heading"><h2><Bell size={17} /> Notification Center &amp; Live Ticker</h2><p>Personal settings are saved separately for each active workspace. Only saved CRM activity can generate notifications.</p></div>
      {error && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{error}</div>}
      {notice && <div className="module-alert success-alert" role="status">{notice}</div>}
      {!workspaceId ? <p className="notification-settings-empty"><ShieldCheck size={16} />Choose a workspace to manage your personal notification preferences.</p>
        : loading ? <p className="notification-settings-empty" role="status"><LoaderCircle size={16} className="lead-search-spinner" />Loading saved preferences…</p>
          : <div className="notification-settings-controls">
            {controls.map(control => <label className="notification-setting-row" key={control.key}>
              <span><strong>{control.title}</strong><small>{control.description}</small></span>
              <input
                type="checkbox"
                checked={preferences[control.key]}
                onChange={event => {
                  setNotice("");
                  setPreferences(current => ({ ...current, [control.key]: event.target.checked }));
                }}
                aria-label={control.title}
              />
            </label>)}
            <label className="notification-speed-control">
              <span><strong>Ticker speed</strong><small>Duration for one full message loop. Longer is slower.</small></span>
              <span className="notification-speed-input"><input type="range" min="24" max="90" step="6" value={preferences.tickerSpeed} onChange={event => setPreferences(current => ({ ...current, tickerSpeed: Number(event.target.value) }))} aria-label="Ticker duration in seconds" /><output>{preferences.tickerSpeed}s</output></span>
            </label>
            <button type="button" className="primary-action notification-settings-save" onClick={() => void save()} disabled={saving || loading}><Save size={15} />{saving ? "Saving…" : "Save notification settings"}</button>
          </div>}
    </section>
  </section>;
}
