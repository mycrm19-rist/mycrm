"use client";

import { useEffect, useState } from "react";
import { Activity, CircleAlert } from "lucide-react";
import type { CSSProperties } from "react";
import { buildTickerMessages, type TickerMetrics } from "@/lib/crm/notification-rules";
import {
  defaultNotificationPreferences,
  loadNotificationPreferences,
  loadTickerMetrics,
  type NotificationPreferences,
} from "@/lib/supabase/notifications";
import "./live-crm-ticker.css";

export default function LiveCrmTicker({ workspaceId }: { workspaceId?: string }) {
  const [preferences, setPreferences] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [metrics, setMetrics] = useState<TickerMetrics | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let loading = false;
    setMetrics(null);
    setPreferences(defaultNotificationPreferences);
    setError("");
    if (!workspaceId) {
      return () => { active = false; };
    }
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const [savedPreferences, tickerMetrics] = await Promise.all([
          loadNotificationPreferences(workspaceId),
          loadTickerMetrics(workspaceId),
        ]);
        if (active) {
          setPreferences(savedPreferences);
          setMetrics(tickerMetrics);
          setError("");
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Live CRM updates are unavailable.");
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 120_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("mycrm-notification-preferences-updated", onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("mycrm-notification-preferences-updated", onFocus);
    };
  }, [workspaceId]);

  if (!preferences.tickerEnabled) return null;
  const messages = buildTickerMessages(metrics ?? {
    newLeadsToday: 0,
    followupsToday: 0,
    customersTotal: 0,
    dealsThisMonth: 0,
    birthdaysToday: 0,
    birthdaysThisMonth: 0,
  });
  const duration = `${preferences.tickerSpeed}s`;

  return <section
    className={`live-crm-ticker${preferences.reducedMotion ? " motion-reduced" : ""}`}
    aria-label="Live CRM updates"
    title={error || undefined}
    style={{ "--ticker-duration": duration } as CSSProperties}
  >
    <span className="ticker-live-indicator">{error ? <CircleAlert size={12} /> : <Activity size={12} />}<strong>{error ? "PAUSED" : "LIVE"}</strong></span>
    <div className="ticker-window" tabIndex={0} aria-label={messages.join(" ")}>
      <div className="ticker-track" aria-hidden="true">
        {[...messages, ...messages].map((message, index) => <span className="ticker-message" key={`${index}-${message}`}>{message}</span>)}
      </div>
    </div>
  </section>;
}
