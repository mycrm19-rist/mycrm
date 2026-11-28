"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { AlertCircle, ArrowRight, BriefcaseBusiness, CalendarDays, CheckCircle2, CheckSquare, Clock3, Database, UsersRound } from "lucide-react";
import type { ModuleKey } from "@/lib/crm/types";
import { leadStatuses } from "@/lib/crm/contact-links";
import { getCrmDashboardMetrics, type DashboardMetrics } from "@/lib/supabase/crm-repository";
import "./dashboard.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const numberFormatter = new Intl.NumberFormat("id-ID");

export default function Dashboard({ workspaceId, onNavigate }: {
  workspaceId?: string | null;
  onNavigate: (module: ModuleKey) => void;
}) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const dashboardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    if (!workspaceId) {
      setMetrics(null);
      setError("");
      setLoading(false);
      return () => { active = false; };
    }

    setMetrics(null);
    setLoading(true);
    setError("");
    void getCrmDashboardMetrics(workspaceId)
      .then(result => { if (active) setMetrics(result); })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load Dashboard data.");
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [workspaceId]);

  useGSAP(() => {
    if (!metrics || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const metricCards = gsap.utils.toArray<HTMLElement>(".dashboard-metric", dashboardRef.current);
    if (metricCards.length) {
      gsap.fromTo(metricCards, { autoAlpha: 0, y: 12 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.38,
        stagger: 0.055,
        ease: "power2.out",
        scrollTrigger: { trigger: metricCards[0], start: "top 88%", once: true },
      });

      metricCards.forEach(card => {
        const counter = card.querySelector("strong");
        const target = Number(card.dataset.metricValue);
        if (!counter || !Number.isFinite(target)) return;
        const value = { current: 0 };
        gsap.to(value, {
          current: target,
          duration: 0.75,
          ease: "power1.out",
          snap: { current: 1 },
          onUpdate: () => { counter.textContent = numberFormatter.format(Math.round(value.current)); },
          scrollTrigger: { trigger: card, start: "top 88%", once: true },
        });
      });
    }

    const statusCard = dashboardRef.current?.querySelector(".dashboard-status-card");
    if (statusCard) {
      gsap.fromTo(statusCard, { autoAlpha: 0, y: 12 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.38,
        ease: "power2.out",
        scrollTrigger: { trigger: statusCard, start: "top 90%", once: true },
      });
      gsap.fromTo(statusCard.querySelectorAll(".dashboard-status-fill"), { scaleX: 0 }, {
        scaleX: 1,
        duration: 0.6,
        stagger: 0.045,
        ease: "power2.out",
        transformOrigin: "left center",
        scrollTrigger: { trigger: statusCard, start: "top 88%", once: true },
      });
    }
  }, { scope: dashboardRef, dependencies: [metrics], revertOnUpdate: true });

  if (!workspaceId) {
    return <section className="dashboard-message"><BriefcaseBusiness size={22} /><h2>Select a workspace</h2><p>Create or select a workspace to see its CRM summary.</p></section>;
  }
  if (loading && !metrics) return <div className="dashboard-message" role="status">Loading workspace metrics…</div>;
  if (error) return <div className="dashboard-error" role="alert"><AlertCircle size={18} /><span>{error}</span></div>;
  if (!metrics) return null;

  const cards: { label: string; value: number; module: ModuleKey; icon: typeof UsersRound }[] = [
    { label: "Total People", value: metrics.people, module: "leads", icon: UsersRound },
    { label: "Customers — Dealing", value: metrics.customers, module: "customers", icon: UsersRound },
    { label: "Companies / Businesses", value: metrics.businesses, module: "companies", icon: BriefcaseBusiness },
    { label: "High Priority Businesses", value: metrics.highPriorityBusinesses, module: "companies", icon: BriefcaseBusiness },
    { label: "Pending Follow-ups", value: metrics.followupsPending, module: "followups", icon: Clock3 },
    { label: "Overdue Follow-ups", value: metrics.followupsOverdue, module: "followups", icon: Clock3 },
    { label: "Activities", value: metrics.activities, module: "activities", icon: Clock3 },
    { label: "Upcoming Tasks", value: metrics.tasksUpcoming, module: "tasks", icon: CheckSquare },
    { label: "Upcoming Meetings", value: metrics.meetingsUpcoming, module: "calendar", icon: CalendarDays },
  ];
  const hasData = cards.some(card => card.value > 0);

  return <section className="dashboard" ref={dashboardRef}>
    <div className="dashboard-intro"><div><span className="dashboard-eyebrow">WORKSPACE OVERVIEW</span><h2>CRM at a glance</h2><p>Counts reflect active records in the selected workspace.</p></div><button className="dashboard-link" onClick={() => onNavigate("leads")}>Open People <ArrowRight size={15} /></button></div>
    {!hasData ? <div className="dashboard-message"><UsersRound size={22} /><h2>No CRM records yet</h2><p>Create a person, business, task, or follow-up to start building your workspace summary.</p><button className="dashboard-primary" onClick={() => onNavigate("leads")}>Add your first person</button></div> : <>
      <div className="dashboard-metrics">{cards.map(({ label, value, module, icon: Icon }) => <button className="dashboard-metric" data-metric-value={value} key={label} onClick={() => onNavigate(module)}>
        <span className="dashboard-metric-icon"><Icon size={17} /></span><span className="dashboard-metric-label">{label}</span><strong>{numberFormatter.format(value)}</strong><small>View records <ArrowRight size={12} /></small>
      </button>)}</div>
      <section className="dashboard-status-card"><header><div><h2>People by status</h2><p>Status totals are calculated from workspace people records.</p></div><button className="dashboard-link" onClick={() => onNavigate("pipeline")}>Open Pipeline <ArrowRight size={15} /></button></header>
        <div className="dashboard-status-grid">{leadStatuses.map(status => {
          const count = metrics.statuses[status] ?? 0;
          const maximum = Math.max(0, ...leadStatuses.map(item => metrics.statuses[item] ?? 0));
          const width = maximum === 0 ? 0 : (count / maximum) * 100;
          return <div key={status}><span>{status}</span><strong>{numberFormatter.format(count)}</strong><span className="dashboard-status-track" aria-hidden="true"><span className="dashboard-status-fill" style={{ width: `${width}%` }} /></span></div>;
        })}</div>
      </section>
    </>}
    <section className="dashboard-database-card" aria-labelledby="dashboard-database-title">
      <header><span className="dashboard-database-icon"><Database size={17} /></span><h2 id="dashboard-database-title">Ringkasan Database</h2></header>
      <div className="dashboard-database-content">
        <div className="dashboard-database-total"><span>Total Kontak</span><strong>{numberFormatter.format(metrics.people)}</strong></div>
        <div className="dashboard-database-status">
          <span><i aria-hidden="true" />Status Database: Normal <CheckCircle2 size={15} aria-hidden="true" /></span>
          <p>Data workspace berhasil disinkronkan.</p>
        </div>
      </div>
    </section>
  </section>;
}
