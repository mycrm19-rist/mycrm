"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, CircleAlert, LoaderCircle } from "lucide-react";
import type { LocalRecord } from "@/lib/crm/types";
import { listCrmRecords } from "@/lib/supabase/crm-repository";
import { formatAppDate } from "@/lib/crm/date-format";

type ReportModule = "leads" | "contacts" | "tasks" | "calendar";
type ReportData = Record<ReportModule, LocalRecord[]>;

const emptyData: ReportData = { leads: [], contacts: [], tasks: [], calendar: [] };
const dateValue = (date: Date) => date.toISOString().slice(0, 10);
const normalized = (value?: string) => value?.trim().toLowerCase() ?? "";
const leadStatus = (record: LocalRecord) => record.fields.status || "Unspecified";
const sourceValue = (record: LocalRecord) => record.fields.source || "Unspecified";

function withinRange(record: LocalRecord, module: ReportModule, from: string, to: string) {
  const date = module === "tasks"
    ? record.fields.dueDate || record.createdAt.slice(0, 10)
    : module === "calendar"
      ? record.fields.date || record.createdAt.slice(0, 10)
      : record.createdAt.slice(0, 10);
  return (!from || date >= from) && (!to || date <= to);
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export default function ReportsWorkspace({ workspaceId }: { workspaceId?: string | null }) {
  const [data, setData] = useState<ReportData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return dateValue(date);
  });
  const [to, setTo] = useState(() => dateValue(new Date()));
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [assignedFilter, setAssignedFilter] = useState("");

  useEffect(() => {
    let active = true;
    if (!workspaceId) {
      setData(emptyData);
      setError("Choose an active workspace to load reports.");
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    setError("");
    void Promise.all([
      listCrmRecords("leads", workspaceId),
      listCrmRecords("contacts", workspaceId),
      listCrmRecords("tasks", workspaceId),
      listCrmRecords("calendar", workspaceId),
    ]).then(([leads, contacts, tasks, calendar]) => {
      if (active) setData({ leads, contacts, tasks, calendar });
    }).catch(reason => {
      if (active) {
        setData(emptyData);
        setError(reason instanceof Error ? reason.message : "Could not load report data from Supabase.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [workspaceId]);

  const leadRecords = useMemo(() => [...data.leads, ...data.contacts].filter(record =>
    withinRange(record, record.module as ReportModule, from, to)
    && (!statusFilter || normalized(leadStatus(record)) === normalized(statusFilter))
    && (!sourceFilter || normalized(sourceValue(record)) === normalized(sourceFilter))
    && (!assignedFilter || [record.fields.assignedUserId, record.fields.assignedUser, record.fields.assignedTo]
      .some(value => normalized(value) === normalized(assignedFilter))),
  ), [data, from, to, statusFilter, sourceFilter, assignedFilter]);

  const tasks = useMemo(() => data.tasks.filter(record =>
    withinRange(record, "tasks", from, to)
    && (!statusFilter || normalized(record.fields.status) === normalized(statusFilter))
    && (!sourceFilter || normalized(record.fields.source) === normalized(sourceFilter))
    && (!assignedFilter || [record.fields.assignedUserId, record.fields.assignedUser, record.fields.assignedTo]
      .some(value => normalized(value) === normalized(assignedFilter))),
  ), [data.tasks, from, to, statusFilter, sourceFilter, assignedFilter]);

  const events = useMemo(() => data.calendar.filter(record =>
    withinRange(record, "calendar", from, to)
    && (!statusFilter || normalized(record.fields.status) === normalized(statusFilter))
    && (!sourceFilter || normalized(record.fields.source) === normalized(sourceFilter))
    && (!assignedFilter || [record.fields.assignedUserId, record.fields.assignedUser, record.fields.assignedTo]
      .some(value => normalized(value) === normalized(assignedFilter))),
  ), [data.calendar, from, to, statusFilter, sourceFilter, assignedFilter]);

  const allStatuses = useMemo(() => Array.from(new Set([
    ...[...data.leads, ...data.contacts, ...data.tasks, ...data.calendar].map(record => record.fields.status).filter(Boolean),
  ])).sort((a, b) => a.localeCompare(b)), [data]);
  const allSources = useMemo(() => Array.from(new Set(
    [...data.leads, ...data.contacts].map(sourceValue).filter(value => value !== "Unspecified"),
  )).sort((a, b) => a.localeCompare(b)), [data]);
  const allAssignees = useMemo(() => Array.from(new Set(
    [...data.leads, ...data.contacts, ...data.tasks, ...data.calendar]
      .flatMap(record => [record.fields.assignedUser, record.fields.assignedTo, record.fields.assignedUserId])
      .filter((value): value is string => Boolean(value?.trim())),
  )).sort((a, b) => a.localeCompare(b)), [data]);

  const counts = useMemo(() => {
    const totalLeads = leadRecords.length;
    const newLeads = leadRecords.filter(record => normalized(record.fields.status) === "new").length;
    const interested = leadRecords.filter(record => normalized(record.fields.status) === "interested").length;
    const won = leadRecords.filter(record => ["won", "won / customer", "customer", "converted"].includes(normalized(record.fields.status))).length;
    const lost = leadRecords.filter(record => ["lost", "lost / no deal"].includes(normalized(record.fields.status))).length;
    const completedTasks = tasks.filter(record => normalized(record.fields.status) === "completed").length;
    const pendingTasks = tasks.filter(record => ["pending", "in progress", ""].includes(normalized(record.fields.status))).length;
    const overdueTasks = tasks.filter(record => record.fields.dueDate && record.fields.dueDate < dateValue(new Date())
      && !["completed", "cancelled"].includes(normalized(record.fields.status))).length;
    const now = new Date();
    const eventTimestamp = (record: LocalRecord) => new Date(`${record.fields.date || ""}T${record.fields.startTime || "00:00"}`);
    const upcomingEvents = events.filter(record => {
      const timestamp = eventTimestamp(record);
      return !Number.isNaN(timestamp.getTime()) && timestamp >= now
        && !["completed", "cancelled"].includes(normalized(record.fields.status));
    }).length;
    const completedEvents = events.filter(record => normalized(record.fields.status) === "completed").length;
    const eventKind = (record: LocalRecord) => normalized(record.fields.kind || record.fields.type);
    return {
      totalLeads, newLeads, interested, won, lost,
      conversion: totalLeads ? won / totalLeads * 100 : 0,
      totalTasks: tasks.length, completedTasks, pendingTasks,
      overdueTasks, totalEvents: events.length, meetings: events.filter(record => eventKind(record) === "meeting").length,
      siteVisits: events.filter(record => eventKind(record) === "site visit").length,
      calls: events.filter(record => eventKind(record) === "phone call" || eventKind(record) === "call").length,
      upcomingEvents, completedEvents,
    };
  }, [leadRecords, tasks, events]);

  const statusCounts = useMemo(() => groupCounts(leadRecords, record => leadStatus(record)), [leadRecords]);
  const sourceCounts = useMemo(() => groupCounts(leadRecords, record => sourceValue(record)), [leadRecords]);
  const taskKinds = useMemo(() => groupCounts(tasks, record => record.fields.kind || record.fields.type || "Unspecified"), [tasks]);
  const latestRows = useMemo(() => [...leadRecords, ...tasks, ...events]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20), [leadRecords, tasks, events]);

  function exportCsv() {
    const rows = [
      ...leadRecords.map(record => ({ ...record, reportType: "Lead" })),
      ...tasks.map(record => ({ ...record, reportType: "Task" })),
      ...events.map(record => ({ ...record, reportType: "Calendar Event" })),
    ];
    const headers = ["type", "name", "status", "source", "kind", "date", "assignedUser", "updatedAt", "leadId"];
    const csv = [
      headers.join(","),
      ...rows.map(record => headers.map(key => csvCell(key === "type" ? record.reportType
        : key === "name" ? record.name
          : key === "updatedAt" ? record.updatedAt
            : key === "leadId" ? record.fields.leadId ?? ""
              : key === "date" ? record.fields.dueDate || record.fields.date || record.createdAt.slice(0, 10)
                : key === "assignedUser" ? record.fields.assignedUser || record.fields.assignedTo || record.fields.assignedUserId || ""
                  : record.fields[key] ?? "")).join(",")),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "my-crm-report.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return <section className="reports-workspace" aria-label="CRM reports">
    <div className="reports-toolbar">
      <label className="form-field">From<input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
      <label className="form-field">To<input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
      <label className="form-field">Status<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">All statuses</option>{allStatuses.map(value => <option value={value} key={value}>{value}</option>)}</select></label>
      <label className="form-field">Source<select value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}><option value="">All sources</option>{allSources.map(value => <option value={value} key={value}>{value}</option>)}</select></label>
      {allAssignees.length > 0 && <label className="form-field">Assigned user<select value={assignedFilter} onChange={event => setAssignedFilter(event.target.value)}><option value="">All users</option>{allAssignees.map(value => <option value={value} key={value}>{value}</option>)}</select></label>}
      <button type="button" className="secondary-action" onClick={exportCsv} disabled={loading}><ArrowDownToLine size={15} /> Export CSV</button>
    </div>
    {error && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{error}</div>}
    {loading ? <div className="reports-loading" role="status"><LoaderCircle size={18} className="lead-search-spinner" /> Loading reports from Supabase…</div> : <>
      <div className="report-summary-grid">
        <SummaryCard label="Total Leads" value={counts.totalLeads} detail={`${counts.newLeads} new`} />
        <SummaryCard label="Interested" value={counts.interested} detail="Current status" />
        <SummaryCard label="Won / Customers" value={counts.won} detail={`${counts.lost} lost`} />
        <SummaryCard label="Lead Conversion" value={`${counts.conversion.toFixed(1)}%`} detail="Won leads / leads in period" />
        <SummaryCard label="Tasks" value={counts.totalTasks} detail={`${counts.completedTasks} completed · ${counts.overdueTasks} overdue`} />
        <SummaryCard label="Calendar Events" value={counts.totalEvents} detail={`${counts.upcomingEvents} upcoming`} />
      </div>
      <div className="reports-grid">
        <ReportChart title="Lead Status Report" rows={statusCounts} empty="No lead statuses in this date range." />
        <ReportChart title="Lead Source Report" rows={sourceCounts} empty="No source values are recorded for this period." />
        <ReportChart title="Task & Activity Report" rows={taskKinds} empty="No task types in this date range." />
        <section className="report-panel">
          <h2>Calendar & Meeting Report</h2>
          <div className="report-stat-list">
            <span>Total events <strong>{counts.totalEvents}</strong></span>
            <span>Meetings <strong>{counts.meetings}</strong></span>
            <span>Site visits <strong>{counts.siteVisits}</strong></span>
            <span>Calls <strong>{counts.calls}</strong></span>
            <span>Upcoming / past <strong>{counts.upcomingEvents} / {counts.completedEvents}</strong></span>
          </div>
        </section>
        <section className="report-panel">
          <h2>Task Status Report</h2>
          <div className="report-stat-list">
            <span>Total tasks <strong>{counts.totalTasks}</strong></span>
            <span>Completed <strong>{counts.completedTasks}</strong></span>
            <span>Pending / in progress <strong>{counts.pendingTasks}</strong></span>
            <span>Overdue <strong>{counts.overdueTasks}</strong></span>
          </div>
        </section>
        <section className="report-panel conversion-note">
          <h2>Conversion Report</h2>
          <p>Conversion rate = leads currently in Won / Customer status ÷ all active Leads and Contacts created in the selected date range × 100. Both numerator and denominator use the same created-date cohort and filters.</p>
          <strong>{counts.won} / {counts.totalLeads} = {counts.conversion.toFixed(1)}%</strong>
        </section>
      </div>
      <section className="report-panel report-data-table">
        <div className="report-table-heading"><h2>Report Data</h2><span>{latestRows.length} latest matching records</span></div>
        {latestRows.length === 0 ? <p className="reports-empty">No data matches the selected date range and filters.</p> : <div className="responsive-table-wrap">
          <table className="records-table"><thead><tr><th>Record</th><th>Type</th><th>Status / Type</th><th>Date</th><th>Updated</th></tr></thead>
            <tbody>{latestRows.map(record => <tr key={`${record.module}-${record.id}`}>
              <td><strong>{record.name}</strong></td><td>{record.module}</td>
              <td>{record.fields.status || record.fields.kind || "—"}</td>
              <td>{record.fields.dueDate || record.fields.date || record.createdAt.slice(0, 10)}</td>
              <td>{formatAppDate(record.updatedAt)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </>}
  </section>;
}

function groupCounts(records: LocalRecord[], group: (record: LocalRecord) => string) {
  const counts = new Map<string, number>();
  records.forEach(record => counts.set(group(record), (counts.get(group(record)) ?? 0) + 1));
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
}

function SummaryCard({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return <article className="report-summary-card"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function ReportChart({ title, rows, empty }: { title: string; rows: Array<[string, number]>; empty: string }) {
  const maximum = Math.max(1, ...rows.map(([, count]) => count));
  return <section className="report-panel">
    <h2>{title}</h2>
    {rows.length === 0 ? <p className="reports-empty">{empty}</p> : <div className="report-bars">{rows.map(([label, count]) =>
      <div className="report-bar-row" key={label}>
        <span title={label}>{label}</span><div><i style={{ width: `${Math.max(3, count / maximum * 100)}%` }} /></div><strong>{count}</strong>
      </div>)}</div>}
  </section>;
}
