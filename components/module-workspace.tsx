"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownToLine, ArrowUpFromLine, BriefcaseBusiness, Check, ChevronDown, CircleAlert, Clock3, FilePlus2, Pencil, Plus, RotateCcw, Search, Trash2, UsersRound, X } from "lucide-react";
import { localCrmRepository } from "@/lib/crm/local-repository";
import type { LocalRecord, ModuleKey, RecordInput } from "@/lib/crm/types";
import "./module-workspace.css";

type Field = { key: string; label: string; required?: boolean; type?: string; options?: string[] };
type ModuleConfig = { title: string; description: string; singular: string; icon: typeof UsersRound; fields: Field[] };
const statusOptions = ["New", "Contacted", "Interested", "Follow-up", "Qualified", "Converted", "Lost"];
const configs: Record<ModuleKey, ModuleConfig> = {
  workspaces: { title: "Workspaces", description: "Separate your businesses and their CRM records.", singular: "Workspace", icon: BriefcaseBusiness, fields: [{ key: "name", label: "Workspace name", required: true }, { key: "category", label: "Business category" }, { key: "description", label: "Description" }] },
  leads: { title: "Leads", description: "Track potential customers through your sales journey.", singular: "Lead", icon: UsersRound, fields: [{ key: "name", label: "Full name", required: true }, { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" }, { key: "company", label: "Company / business" }, { key: "status", label: "Lead status", options: statusOptions }, { key: "temperature", label: "Temperature", options: ["HOT", "WARM", "COLD"] }, { key: "notes", label: "Notes", type: "textarea" }] },
  contacts: { title: "Contacts", description: "A shared directory of people connected to your businesses.", singular: "Contact", icon: UsersRound, fields: [{ key: "name", label: "Full name", required: true }, { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" }, { key: "position", label: "Position" }, { key: "notes", label: "Notes", type: "textarea" }] },
  companies: { title: "Companies / Businesses", description: "Keep company information organized by workspace.", singular: "Company", icon: BriefcaseBusiness, fields: [{ key: "name", label: "Business name", required: true }, { key: "category", label: "Business category" }, { key: "website", label: "Website", type: "url" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" }, { key: "notes", label: "Notes", type: "textarea" }] },
  customers: { title: "Customers", description: "Manage customer relationships, including customers added directly.", singular: "Customer", icon: UsersRound, fields: [{ key: "name", label: "Customer name", required: true }, { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" }, { key: "company", label: "Company" }, { key: "status", label: "Customer status", options: ["Active", "Inactive"] }, { key: "notes", label: "Notes", type: "textarea" }] },
  tasks: { title: "Tasks", description: "Organize work and keep due dates visible.", singular: "Task", icon: Clock3, fields: [{ key: "name", label: "Task title", required: true }, { key: "dueDate", label: "Due date", type: "date" }, { key: "priority", label: "Priority", options: ["Low", "Medium", "High", "Urgent"] }, { key: "status", label: "Status", options: ["Pending", "In Progress", "Completed", "Cancelled"] }, { key: "notes", label: "Description", type: "textarea" }] },
  calendar: { title: "Calendar", description: "Calendar events are local drafts until connected to a database.", singular: "Event", icon: Clock3, fields: [{ key: "name", label: "Event title", required: true }, { key: "date", label: "Date", type: "date" }, { key: "kind", label: "Event type", options: ["Meeting", "Appointment", "Reminder", "Other"] }, { key: "notes", label: "Description", type: "textarea" }] },
  activities: { title: "Activities", description: "Record interactions and notes against your CRM work.", singular: "Activity", icon: Clock3, fields: [{ key: "name", label: "Subject", required: true }, { key: "kind", label: "Activity type", options: ["Phone Call", "WhatsApp", "Email", "Meeting", "Site Visit", "Presentation", "Follow-up", "Note", "Other"] }, { key: "date", label: "Date and time", type: "datetime-local" }, { key: "notes", label: "Description", type: "textarea" }] },
  followups: { title: "Follow-ups", description: "Schedule and review your next customer touchpoints.", singular: "Follow-up", icon: Clock3, fields: [{ key: "name", label: "Subject", required: true }, { key: "date", label: "Follow-up date", type: "date" }, { key: "status", label: "Status", options: ["Upcoming", "Completed", "Cancelled"] }, { key: "notes", label: "Notes", type: "textarea" }] },
  pipeline: { title: "Pipeline", description: "Review locally stored leads by stage. Changes are not synced to Supabase.", singular: "Lead", icon: BriefcaseBusiness, fields: [{ key: "name", label: "Full name", required: true }, { key: "status", label: "Lead status", options: statusOptions }, { key: "company", label: "Company / business" }, { key: "phone", label: "Phone" }] },
  reports: { title: "Reports", description: "Reports will be based on your records in this browser only.", singular: "Report", icon: Clock3, fields: [] },
  importExport: { title: "Import / Export", description: "Import and export local browser records. This does not access Supabase.", singular: "Record", icon: ArrowDownToLine, fields: [] },
  trash: { title: "Trash", description: "Restore records removed from this browser, or permanently delete them.", singular: "Record", icon: Trash2, fields: [] },
  audit: { title: "Activity Log", description: "Browser-local actions are not an immutable or server audit log.", singular: "Entry", icon: Clock3, fields: [] },
  database: { title: "Database", description: "No database is connected. Local browser storage is active for this prototype.", singular: "Record", icon: Clock3, fields: [] },
  settings: { title: "Settings", description: "Application appearance is available in the header. Workspace settings need backend access.", singular: "Setting", icon: Clock3, fields: [{ key: "name", label: "Preference label", required: true }, { key: "notes", label: "Value / notes", type: "textarea" }] },
  profile: { title: "Profile", description: "There is no signed-in user profile until authentication is configured.", singular: "Profile field", icon: UsersRound, fields: [{ key: "name", label: "Display name", required: true }, { key: "email", label: "Email", type: "email" }, { key: "phone", label: "Phone" }] },
  users: { title: "User Management", description: "User accounts and invitations require Supabase Auth and server-side authorization.", singular: "Local note", icon: UsersRound, fields: [{ key: "name", label: "Note title", required: true }, { key: "notes", label: "Notes", type: "textarea" }] },
};

export default function ModuleWorkspace({ module, onCreate }: { module: ModuleKey; onCreate?: (module: ModuleKey) => void }) {
  const config = configs[module];
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [workspaces, setWorkspaces] = useState<LocalRecord[]>([]);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<LocalRecord | "new" | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fileInputKey, setFileInputKey] = useState(0);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [items, workspaceItems] = await Promise.all([
        localCrmRepository.list(module, module === "trash"),
        localCrmRepository.list("workspaces"),
      ]);
      setRecords(module === "trash" ? (await Promise.all(["workspaces", "leads", "contacts", "companies", "customers", "tasks", "calendar", "activities", "followups", "pipeline"] as ModuleKey[]).then(async keys => (await Promise.all(keys.map(key => localCrmRepository.list(key, true)))).flat().filter(item => item.deletedAt))) : items);
      setWorkspaces(workspaceItems);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to read local browser records."); }
    finally { setLoading(false); }
  }, [module]);
  useEffect(() => { void refresh(); }, [refresh]);

  const visible = useMemo(() => records.filter(record => module === "trash" ? Boolean(record.deletedAt) : !record.deletedAt)
    .filter(record => `${record.name} ${Object.values(record.fields).join(" ")}`.toLowerCase().includes(search.toLowerCase())), [records, search, module]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (module === "reports" || module === "importExport" || module === "trash" || module === "audit" || module === "database") return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const fields = Object.fromEntries(config.fields.filter(field => field.key !== "name").map(field => [field.key, String(data.get(field.key) ?? "").trim()]));
    const phone = fields.phone?.trim(); const email = fields.email?.trim();
    if ((module === "leads" || module === "customers") && !phone && !email) { setError("Add at least one contact method: phone or email."); return; }
    const workspaceId = String(data.get("workspaceId") ?? "") || undefined;
    if (module !== "workspaces" && module !== "contacts" && module !== "profile" && module !== "settings" && module !== "users" && !workspaceId) { setError("Choose a workspace. Create one first if the list is empty."); return; }
    const input: RecordInput = { name, fields, ...(workspaceId ? { workspaceId } : {}) };
    setSaving(true); setError(""); setNotice("");
    try {
      if (modal !== "new" && modal) await localCrmRepository.update(modal.id, input);
      else await localCrmRepository.create(module, input);
      setModal(null); setNotice(`${config.singular} saved in this browser only.`); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save this record."); }
    finally { setSaving(false); }
  }

  async function softDelete(record: LocalRecord) {
    if (!window.confirm(`Move “${record.name}” to this browser’s Trash?`)) return;
    try { await localCrmRepository.softDelete(record.id); setNotice("Moved to browser-local Trash."); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not move record to Trash."); }
  }
  async function restore(record: LocalRecord) { try { await localCrmRepository.restore(record.id); setNotice("Record restored in this browser."); await refresh(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not restore record."); } }
  async function permanentlyDelete(record: LocalRecord) {
    if (!window.confirm(`Permanently delete “${record.name}” from this browser? This cannot be undone.`)) return;
    try { await localCrmRepository.permanentlyDelete(record.id); setNotice("Record permanently removed from this browser."); await refresh(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not permanently delete record."); }
  }

  async function exportCsv() {
    const rows = await localCrmRepository.list(module);
    const headers = ["name", ...config.fields.filter(field => field.key !== "name").map(field => field.key), "workspaceId"];
    const csv = [headers.join(","), ...rows.map(row => headers.map(key => csvCell(key === "name" ? row.name : key === "workspaceId" ? row.workspaceId ?? "" : row.fields[key] ?? "")).join(","))].join("\r\n");
    download(`${module}-local.csv`, csv, "text/csv;charset=utf-8");
  }
  async function importCsv(file?: File) {
    if (!file) return;
    try {
      const text = await file.text(); const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) throw new Error("CSV must include a header row and at least one record.");
      const headers = parseCsvLine(lines[0]).map(value => value.trim());
      if (!headers.includes("name")) throw new Error('CSV needs a “name” column.');
      let created = 0;
      for (const line of lines.slice(1)) {
        const values = parseCsvLine(line); const row = Object.fromEntries(headers.map((key, index) => [key, values[index] ?? ""]));
        const name = String(row.name ?? "").trim(); if (!name) continue;
        const fields = Object.fromEntries(headers.filter(key => key !== "name" && key !== "workspaceId").map(key => [key, String(row[key] ?? "")]));
        const workspaceId = String(row.workspaceId ?? "") || undefined;
        if ((module === "leads" || module === "customers") && !fields.phone && !fields.email) continue;
        if (module !== "workspaces" && module !== "contacts" && !workspaceId && workspaces.length) continue;
        await localCrmRepository.create(module, { name, fields, ...(workspaceId ? { workspaceId } : {}) }); created++;
      }
      setNotice(`Imported ${created} record(s) to browser storage. No existing records were overwritten.`); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not import this CSV file."); }
    finally { setFileInputKey(key => key + 1); }
  }

  const Icon = config.icon;
  const isEmptyUtility = ["reports", "audit", "database"].includes(module);
  return <section className="module-workspace" aria-labelledby="module-title">
    <div className="local-data-banner"><CircleAlert size={16} /><span><strong>Browser-local prototype.</strong> Changes are stored in this browser only; they are not saved to Supabase, shared with users, or backed up.</span></div>
    <div className="module-toolbar">
      <label className="record-search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${config.title.toLowerCase()}…`} aria-label={`Search ${config.title}`} /></label>
      <div className="toolbar-actions">
        {module === "importExport" && <><button className="secondary-action" onClick={exportCsv}><ArrowDownToLine size={16} /> Export CSV</button><label className="primary-action file-action"><ArrowUpFromLine size={16} /> Import CSV<input key={fileInputKey} type="file" accept=".csv,text/csv" onChange={event => void importCsv(event.target.files?.[0])} /></label></>}
        {module !== "trash" && module !== "reports" && module !== "importExport" && module !== "audit" && module !== "database" && <button className="primary-action" onClick={() => { setError(""); setModal("new"); onCreate?.(module); }}><Plus size={17} /> Add {config.singular}</button>}
      </div>
    </div>
    {error && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
    {notice && <div className="module-alert success-alert" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss message"><X size={15} /></button></div>}
    {module === "reports" ? <div className="empty-panel"><div className="empty-icon"><Clock3 size={22} /></div><h2>Reports need real connected data</h2><p>No charts or metrics are shown yet. Once Supabase is configured, reports can use verified workspace records instead of fabricated totals.</p></div> : null}
    {module === "database" ? <div className="empty-panel"><div className="empty-icon"><CircleAlert size={22} /></div><h2>No database connection configured</h2><p>Supabase URL and public anon key are not set in this environment. No schema, policies, or migration status has been assumed.</p></div> : null}
    {module === "audit" ? <div className="empty-panel"><div className="empty-icon"><Clock3 size={22} /></div><h2>No secure audit log available</h2><p>Browser-local changes are not a tamper-resistant audit trail. Audit history must be implemented server-side and protected by database policies.</p></div> : null}
    {module === "importExport" ? <div className="empty-panel compact-empty"><div className="empty-icon"><FilePlus2 size={22} /></div><h2>Local CSV tools</h2><p>Export and import work only with records in this browser. XLSX, mapping preview, and server-side import are not included yet.</p><div className="empty-stats">{records.length} local record(s) in this module</div></div> : null}
    {module === "trash" || !isEmptyUtility ? <div className="records-card">
      <div className="records-card-header"><div><h2>{module === "trash" ? "Deleted records" : config.title}</h2><p>{loading ? "Loading local records…" : `${visible.length} ${visible.length === 1 ? "record" : "records"} in this browser`}</p></div><ChevronDown size={17} aria-hidden="true" /></div>
      {loading ? <div className="table-message" role="status">Loading…</div> : visible.length === 0 ? <div className="table-message empty-table"><div className="empty-icon"><Icon size={21} /></div><strong>{search ? "No matching records" : `No ${module === "trash" ? "deleted records" : config.title.toLowerCase()} yet`}</strong><span>{search ? "Try a different search term." : "This is an empty state, not sample data. Add a record when you are ready."}</span></div> : <div className="responsive-table-wrap"><table className="records-table"><thead><tr><th>Name</th><th>Workspace</th><th>Status / details</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visible.map(record => <tr key={record.id}><td><strong>{record.name}</strong><small>{record.fields.email || record.fields.phone || config.singular}</small></td><td>{workspaces.find(workspace => workspace.id === record.workspaceId)?.name ?? (record.workspaceId ? "Workspace unavailable" : "—")}</td><td><span className="record-status">{record.fields.status || record.fields.kind || record.fields.category || "—"}</span></td><td>{new Date(record.updatedAt).toLocaleDateString()}</td><td className="row-actions">{module === "trash" ? <><button onClick={() => void restore(record)} title="Restore"><RotateCcw size={16} /></button><button onClick={() => void permanentlyDelete(record)} title="Permanently delete"><Trash2 size={16} /></button></> : <><button onClick={() => { setError(""); setModal(record); }} title="Edit"><Pencil size={16} /></button><button onClick={() => void softDelete(record)} title="Move to Trash"><Trash2 size={16} /></button></>}</td></tr>)}</tbody></table></div>}
    </div> : null}
    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setModal(null); }}><section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="record-modal-title"><header><div><h2 id="record-modal-title">{modal === "new" ? `Add ${config.singular}` : `Edit ${config.singular}`}</h2><p>Saved in this browser only, not to Supabase.</p></div><button className="close-modal" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button></header><form onSubmit={event => void submit(event)}><div className="form-grid">{module !== "workspaces" && module !== "contacts" && module !== "profile" && module !== "settings" && module !== "users" && <label className="form-field">Workspace <span className="required-marker">*</span><select name="workspaceId" defaultValue={modal === "new" ? "" : modal.workspaceId ?? ""} required><option value="">Select a workspace</option>{workspaces.map(workspace => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select>{workspaces.length === 0 && <small>Create a workspace first. Workspace records also remain browser-local.</small>}</label>}{config.fields.map(field => <label key={field.key} className={`form-field${field.type === "textarea" ? " full-field" : ""}`}>{field.label}{field.required && <span className="required-marker"> *</span>}{field.options ? <select name={field.key} defaultValue={modal === "new" ? "" : modal.fields[field.key] ?? ""} required={field.required}><option value="">Select…</option>{field.options.map(option => <option value={option} key={option}>{option}</option>)}</select> : field.type === "textarea" ? <textarea name={field.key} rows={3} defaultValue={modal === "new" ? "" : modal.fields[field.key] ?? ""} /> : <input name={field.key} type={field.type ?? "text"} defaultValue={modal === "new" ? "" : field.key === "name" ? modal.name : modal.fields[field.key] ?? ""} required={field.required} />}</label>)}</div><p className="form-hint">Leads and customers require a name and at least one phone number or email address.</p><footer><button type="button" className="secondary-action" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="primary-action" disabled={saving}>{saving ? "Saving…" : "Save locally"}</button></footer></form></section></div>}
  </section>;
}
function csvCell(value: string) { return `"${value.replaceAll('"', '""')}"`; }
function parseCsvLine(line: string) { const result: string[] = []; let value = ""; let quoted = false; for (let i = 0; i < line.length; i++) { const char = line[i]; if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; } else if (char === '"') quoted = !quoted; else if (char === "," && !quoted) { result.push(value); value = ""; } else value += char; } result.push(value); return result; }
function download(filename: string, content: string, type: string) { const url = URL.createObjectURL(new Blob([content], { type })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url); }
