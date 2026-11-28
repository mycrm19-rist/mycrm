"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { ArrowDownToLine, ArrowUpFromLine, BriefcaseBusiness, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock3, Pencil, Plus, RotateCcw, Search, Trash2, UsersRound, X } from "lucide-react";
import { isCrmDataModule, crmDataModules, type CrmDataModule, type LocalRecord, type ModuleKey, type RecordInput } from "@/lib/crm/types";
import { leadStageFromStatus, leadStatuses } from "@/lib/crm/contact-links";
import { sortPeopleRecords, type PeopleSortOption } from "@/lib/crm/people-sorting";
import { formatAppDate } from "@/lib/crm/date-format";
import { buildFollowupView, isDateOverdue } from "@/lib/crm/followup-queue";
import { createUserWorkspace, listUserWorkspaces } from "@/lib/supabase/workspaces";
import { createCrmRecord, importLegacyCrmRecords, listCrmActivityHistory, listCrmBusinessChoices, listCrmCustomerChoices, listCrmFollowupData, listCrmRecordPage, listCrmRecords, permanentlyDeleteCrmRecord, restoreCrmRecord, softDeleteCrmRecord, updateCrmRecord, type LegacyImportResult } from "@/lib/supabase/crm-repository";
import { readLegacyCrmCandidates } from "@/lib/crm/legacy-storage";
import ContactActions from "@/components/contact-actions";
import PersonSelector from "@/components/person-selector";
import LeadSearchSelect from "@/components/lead-search-select";
import CalendarMonthView from "@/components/calendar-month-view";
import ReportsWorkspace from "@/components/reports-workspace";
import SmartImport from "@/components/smart-import";
import AssetCleanupRetry from "@/components/asset-cleanup-retry";
import "./module-workspace.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

type Field = { key: string; label: string; required?: boolean; type?: string; options?: string[]; section?: string };
type ModuleConfig = { title: string; description: string; singular: string; icon: typeof UsersRound; fields: Field[] };
const leadStages = [...leadStatuses];
const personFields: Field[] = [
  { key: "name", label: "Full name", required: true, section: "Personal information" },
  { key: "phone", label: "Phone number", type: "tel", section: "Personal information" },
  { key: "whatsapp", label: "WhatsApp number", type: "tel", section: "Personal information" },
  { key: "email", label: "Email address", type: "email", section: "Personal information" },
  { key: "dateOfBirth", label: "Date of birth", type: "date", section: "Personal information" },
  { key: "address", label: "Address", type: "textarea", section: "Personal information" },
  { key: "company", label: "Company / business", section: "Professional and business" },
  { key: "position", label: "Position / occupation", section: "Professional and business" },
  { key: "source", label: "Database source", section: "Professional and business" },
  { key: "relatedBusinessId", label: "Related business", type: "business", section: "Professional and business" },
  { key: "businessRelationship", label: "Relationship to business", section: "Professional and business" },
  { key: "classification", label: "Customer classification", options: ["Individual", "Business", "VIP", "Other"], section: "Customer information" },
  { key: "status", label: "Lead status", options: leadStages, section: "Customer information" },
  { key: "temperature", label: "Temperature", options: ["HOT", "WARM", "COLD"], section: "Additional information" },
  { key: "priority", label: "Priority", options: ["High", "Medium", "Low"], section: "Additional information" },
  { key: "notes", label: "Internal notes", type: "textarea", section: "Additional information" },
];
const configs: Record<ModuleKey, ModuleConfig> = {
  workspaces: { title: "Workspaces", description: "Separate your businesses and their CRM records.", singular: "Workspace", icon: BriefcaseBusiness, fields: [{ key: "name", label: "Workspace name", required: true }, { key: "category", label: "Business category" }, { key: "description", label: "Description" }] },
  leads: { title: "Leads", description: "The central people list for prospects and existing contacts.", singular: "Lead", icon: UsersRound, fields: personFields },
  contacts: { title: "Contacts", description: "A shared directory of people connected to your businesses.", singular: "Contact", icon: UsersRound, fields: [{ key: "name", label: "Full name", required: true }, { key: "phone", label: "Phone" }, { key: "whatsapp", label: "WhatsApp number" }, { key: "email", label: "Email", type: "email" }, { key: "company", label: "Company / business" }, { key: "position", label: "Position" }, { key: "address", label: "Address" }, { key: "notes", label: "Notes", type: "textarea" }] },
  companies: { title: "Companies / Businesses", description: "Keep company information organized by workspace.", singular: "Company", icon: BriefcaseBusiness, fields: [{ key: "name", label: "Business name", required: true }, { key: "category", label: "Business category" }, { key: "website", label: "Website", type: "url" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email", type: "email" }, { key: "notes", label: "Notes", type: "textarea" }] },
  customers: { title: "Customers", description: "People in Leads with a successful transaction.", singular: "Transaction", icon: UsersRound, fields: [{ key: "customerId", label: "Person", type: "customer", required: true }, { key: "product", label: "Products / services", required: true }, { key: "transactionDate", label: "Transaction date", type: "date", required: true }, { key: "value", label: "Transaction value", type: "number" }, { key: "currency", label: "Currency", options: ["IDR", "USD", "SGD", "EUR"] }, { key: "sourceCompanyId", label: "Transaction source / business", type: "business" }, { key: "notes", label: "Notes", type: "textarea" }] },
  tasks: { title: "Tasks", description: "Organize work and keep due dates visible.", singular: "Task", icon: Clock3, fields: [
    { key: "name", label: "Task title", required: true },
    { key: "kind", label: "Task type", options: ["Phone Call", "WhatsApp", "Email", "Meeting", "Site Visit", "General Task"] },
    { key: "lead", label: "Link to Lead", type: "lead" },
    { key: "contactName", label: "Contact name" },
    { key: "businessName", label: "Business name" },
    { key: "phone", label: "Phone number", type: "tel" },
    { key: "email", label: "Email", type: "email" },
    { key: "location", label: "Location" },
    { key: "dueDate", label: "Due date", type: "date" },
    { key: "dueTime", label: "Due time", type: "time" },
    { key: "priority", label: "Priority", options: ["Low", "Medium", "High", "Urgent"] },
    { key: "status", label: "Status", options: ["Pending", "In Progress", "Completed", "Cancelled"] },
    { key: "reminder", label: "Reminder", options: ["None", "At due time", "5 minutes before", "15 minutes before", "1 hour before", "1 day before"] },
    { key: "notes", label: "Description", type: "textarea" },
  ] },
  calendar: { title: "Calendar", description: "Plan meetings, appointments, and reminders.", singular: "Event", icon: Clock3, fields: [
    { key: "name", label: "Event title", required: true },
    { key: "kind", label: "Event type", options: ["Meeting", "Phone Call", "WhatsApp", "Email", "Site Visit", "Other"] },
    { key: "lead", label: "Link to Lead", type: "lead" },
    { key: "contactName", label: "Contact name" },
    { key: "businessName", label: "Business name" },
    { key: "phone", label: "Phone number", type: "tel" },
    { key: "email", label: "Email", type: "email" },
    { key: "date", label: "Date", type: "date" },
    { key: "startTime", label: "Start time", type: "time" },
    { key: "endTime", label: "End time", type: "time" },
    { key: "location", label: "Location" },
    { key: "status", label: "Status", options: ["Upcoming", "Completed", "Cancelled"] },
    { key: "reminder", label: "Reminder", options: ["None", "At event time", "5 minutes before", "15 minutes before", "1 hour before", "1 day before"] },
    { key: "notes", label: "Description", type: "textarea" },
  ] },
  activities: { title: "Activities", description: "Record interactions and notes against your CRM work.", singular: "Activity", icon: Clock3, fields: [{ key: "name", label: "Subject", required: true }, { key: "customerId", label: "Person", type: "customer", required: true }, { key: "kind", label: "Activity type", options: ["Phone Call", "WhatsApp", "Email", "Meeting", "Site Visit", "Presentation", "Follow-up", "Note", "Other"], required: true }, { key: "date", label: "Date and time", type: "datetime-local" }, { key: "notes", label: "Description", type: "textarea" }] },
  followups: { title: "Follow-ups", description: "Schedule and review your next customer touchpoints.", singular: "Follow-up", icon: Clock3, fields: [{ key: "name", label: "Subject", required: true }, { key: "customerId", label: "Person", type: "customer", required: true }, { key: "date", label: "Follow-up date", type: "date", required: true }, { key: "status", label: "Status", options: ["Upcoming", "Completed", "Cancelled"] }, { key: "notes", label: "Notes", type: "textarea" }] },
  pipeline: { title: "Pipeline", description: "Review and move Leads through the sales journey.", singular: "Lead", icon: BriefcaseBusiness, fields: [] },
  reports: { title: "Reports", description: "Review summaries of your CRM activity.", singular: "Report", icon: Clock3, fields: [] },
  importExport: { title: "Import / Export", description: "Move CRM records using CSV files.", singular: "Record", icon: ArrowDownToLine, fields: [] },
  trash: { title: "Trash", description: "Restore deleted records or remove them permanently.", singular: "Record", icon: Trash2, fields: [] },
  audit: { title: "Activity Log", description: "Review changes made to your records.", singular: "Entry", icon: Clock3, fields: [] },
  database: { title: "System status", description: "Review application availability.", singular: "Record", icon: Clock3, fields: [] },
  settings: { title: "Settings", description: "Manage your application preferences.", singular: "Setting", icon: Clock3, fields: [{ key: "name", label: "Preference label", required: true }, { key: "notes", label: "Value / notes", type: "textarea" }] },
  profile: { title: "Profile", description: "Manage your profile information.", singular: "Profile field", icon: UsersRound, fields: [{ key: "name", label: "Display name", required: true }, { key: "email", label: "Email", type: "email" }, { key: "phone", label: "Phone" }] },
  users: { title: "User Management", description: "Manage your team.", singular: "Team member", icon: UsersRound, fields: [{ key: "name", label: "Name", required: true }, { key: "notes", label: "Notes", type: "textarea" }] },
  customer360: { title: "Customer 360", description: "A complete view of existing customers.", singular: "Customer", icon: UsersRound, fields: [] },
};

export default function ModuleWorkspace({ module, onCreate, activeWorkspaceId, onActiveWorkspaceChange, onOpenCustomer }: {
  module: ModuleKey;
  onCreate?: (module: ModuleKey) => void;
  activeWorkspaceId?: string | null;
  onActiveWorkspaceChange?: (workspace: Pick<LocalRecord, "id" | "name"> | null) => void;
  onOpenCustomer?: (record: LocalRecord) => void;
}) {
  const config = configs[module];
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [workspaces, setWorkspaces] = useState<LocalRecord[]>([]);
  const [customerChoices, setCustomerChoices] = useState<LocalRecord[]>([]);
  const [businessChoices, setBusinessChoices] = useState<LocalRecord[]>([]);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [peopleSort, setPeopleSort] = useState<PeopleSortOption>("name-asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [totalRecords, setTotalRecords] = useState(0);
  const [modal, setModal] = useState<LocalRecord | "new" | "transaction" | "activity" | null>(null);
  const [followupPeople, setFollowupPeople] = useState<LocalRecord[]>([]);
  const [scheduledFollowups, setScheduledFollowups] = useState<LocalRecord[]>([]);
  const [followupPerson, setFollowupPerson] = useState<LocalRecord | null>(null);
  const [completingFollowupId, setCompletingFollowupId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingStageId, setChangingStageId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [csvModule, setCsvModule] = useState<CrmDataModule>("leads");
  const [migrating, setMigrating] = useState(false);
  const [legacyImportResult, setLegacyImportResult] = useState<LegacyImportResult | null>(null);
  const moduleWorkspaceRef = useRef<HTMLElement>(null);
  const recordFormRef = useRef<HTMLFormElement>(null);

  const refresh = useCallback(async (preferredWorkspaceId?: string) => {
    setLoading(true); setError("");
    try {
      const workspaceId = preferredWorkspaceId ?? activeWorkspaceId;
      let items: LocalRecord[] = [];
      let total = 0;
      if (module === "workspaces") {
        items = await listUserWorkspaces();
        total = items.length;
      } else if (module === "audit") {
        items = workspaceId ? await listCrmActivityHistory(workspaceId) : [];
        total = items.length;
      } else if (module === "trash") {
        items = workspaceId ? await listCrmRecords("trash", workspaceId) : [];
        total = items.length;
      } else if (module === "followups" && workspaceId) {
        const data = await listCrmFollowupData(workspaceId);
        setFollowupPeople(data.people);
        setScheduledFollowups(data.followups);
        items = data.followups;
        total = data.followups.length;
      } else if ((module === "leads" || module === "pipeline" || module === "customers") && workspaceId) {
        const result = await listCrmRecordPage(module, workspaceId, {
          page,
          pageSize,
          search,
          status: module === "customers" ? undefined : stageFilter,
          sortBy: peopleSort,
        });
        items = result.records;
        total = result.total;
      } else if (isCrmDataModule(module) && workspaceId) {
        items = await listCrmRecords(module, workspaceId);
        total = items.length;
      }
      const workspaceItemsPromise = module === "workspaces"
        ? Promise.resolve(items)
        : listUserWorkspaces();
      const needsCustomerChoices = ["tasks", "calendar", "activities", "followups", "customers"].includes(module);
      const customerChoicesPromise = needsCustomerChoices && workspaceId
        ? listCrmCustomerChoices(workspaceId)
        : Promise.resolve([]);
      const businessChoicesPromise = ["leads", "tasks", "customers"].includes(module) && workspaceId
        ? listCrmBusinessChoices(workspaceId)
        : Promise.resolve([]);
      const [workspaceItems, choices, businesses] = await Promise.all([
        workspaceItemsPromise,
        customerChoicesPromise,
        businessChoicesPromise,
      ]);
      setRecords(items);
      setTotalRecords(total);
      if (module === "followups" && !workspaceId) {
        setFollowupPeople([]);
        setScheduledFollowups([]);
      }
      if (["leads", "pipeline", "customers"].includes(module) && page > Math.max(1, Math.ceil(total / pageSize))) {
        setPage(Math.max(1, Math.ceil(total / pageSize)));
        return;
      }
      setWorkspaces(workspaceItems);
      setCustomerChoices(choices);
      setBusinessChoices(businesses);
      if (module === "workspaces") {
        const selected = workspaceItems.find(workspace => workspace.id === (preferredWorkspaceId ?? activeWorkspaceId))
          ?? workspaceItems[0]
          ?? null;
        onActiveWorkspaceChange?.(selected);
      }
    } catch (reason) {
      setRecords([]);
      setTotalRecords(0);
      if (module === "followups") {
        setFollowupPeople([]);
        setScheduledFollowups([]);
      }
      setError(reason instanceof Error ? reason.message : "Unable to read records.");
    }
    finally { setLoading(false); }
  }, [module, activeWorkspaceId, onActiveWorkspaceChange, page, pageSize, search, stageFilter, peopleSort]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (module !== "followups") return;
    const handleRecordUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ workspaceId: string; module: string }>).detail;
      if (detail?.workspaceId === activeWorkspaceId && ["leads", "contacts", "followups"].includes(detail.module)) {
        void refresh();
      }
    };
    window.addEventListener("crm-record-updated", handleRecordUpdate);
    return () => window.removeEventListener("crm-record-updated", handleRecordUpdate);
  }, [module, activeWorkspaceId, refresh]);

  const visible = useMemo(() => {
    const filtered = records.filter(record => module === "trash" ? Boolean(record.deletedAt) : !record.deletedAt)
    .filter(record => ["leads", "pipeline", "customers"].includes(module) || `${record.name} ${Object.values(record.fields).join(" ")}`.toLowerCase().includes(search.toLowerCase()))
    .filter(record => (module === "leads" || module === "pipeline" || module === "customers") || !stageFilter || leadStageFromStatus(record.fields.status) === stageFilter)
    .sort((a, b) => module === "calendar"
      ? `${a.fields.date ?? ""}T${a.fields.startTime ?? ""}`.localeCompare(`${b.fields.date ?? ""}T${b.fields.startTime ?? ""}`)
      : 0);
    return ["leads", "contacts", "customers", "pipeline"].includes(module)
      ? sortPeopleRecords(filtered, peopleSort)
      : filtered;
  }, [records, search, module, stageFilter, peopleSort]);
  const followupView = useMemo(
    () => buildFollowupView(followupPeople, scheduledFollowups, search),
    [followupPeople, scheduledFollowups, search],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (module === "reports" || module === "importExport" || module === "trash" || module === "audit" || module === "database" || module === "pipeline") return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const submittedFields = Object.fromEntries(formConfig.fields
      .filter(field => field.key !== "name" && field.type !== "lead")
      .map(field => [field.key, String(data.get(field.key) ?? "").trim()]));
    if (module === "tasks" || module === "calendar") {
      submittedFields.leadId = String(data.get("leadId") ?? "").trim();
      submittedFields.customerId = String(data.get("customerId") ?? "").trim();
    }
    const fields = typeof modal === "object" && modal !== null
      ? { ...modal.fields, ...submittedFields }
      : submittedFields;
    if (module === "leads") fields.status = leadStageFromStatus(fields.status);
    if (module === "workspaces" && !name) { setError("Workspace name is required."); return; }
    const workspaceId = activeWorkspaceId ?? undefined;
    if (module !== "workspaces" && !workspaceId) { setError("Choose an active workspace. Create one first if the list is empty."); return; }
    const input: RecordInput = { name, fields, ...(workspaceId ? { workspaceId } : {}) };
    setSaving(true); setError(""); setNotice("");
    try {
      if (module === "workspaces") {
        const created = await createUserWorkspace(name, fields.description ?? "", fields.category ?? "");
        setModal(null);
        setNotice("Workspace created.");
        onActiveWorkspaceChange?.(created);
        await refresh(created.id);
      } else {
        if (module === "customers" && modal === "transaction") {
          const personId = fields.customerId;
          if (!personId) throw new Error("Select an existing person before adding a transaction.");
          if (!workspaceId) throw new Error("Choose an active workspace.");
          const person = customerChoices.find(item => item.id === personId);
          if (!person) throw new Error("The selected person is no longer available in this workspace.");
          const transactionBusiness = businessChoices.find(item => item.id === fields.sourceCompanyId);
          const previousFields = person.fields;
          await updateCrmRecord(person.id, {
            name: person.name,
            fields: { ...person.fields, status: "Won / Customer", customerStatus: "Customer" },
            workspaceId,
          }, workspaceId);
          try {
            await createCrmRecord("activities", {
              name: `${fields.product} transaction`,
              workspaceId,
              fields: {
                ...fields,
                customerId: person.id,
                kind: "Transaction",
                status: "Successful",
                sourceCompanyId: transactionBusiness?.id ?? "",
                sourceCompany: transactionBusiness?.name ?? "",
              },
            }, workspaceId);
          } catch (transactionError) {
            try {
              await updateCrmRecord(person.id, { name: person.name, fields: previousFields, workspaceId }, workspaceId);
            } catch (rollbackError) {
              throw new Error(`Transaction was not saved (${transactionError instanceof Error ? transactionError.message : "unknown error"}), and customer status could not be restored (${rollbackError instanceof Error ? rollbackError.message : "unknown error"}).`);
            }
            throw transactionError;
          }
          setModal(null);
          setNotice(`Transaction saved for ${person.name}; the person is now listed as a Customer.`);
          await refresh();
          return;
        }
        const saveModule = module === "followups" && modal === "activity" ? "activities" : module;
        if (!isCrmDataModule(saveModule) || !workspaceId) throw new Error("This module cannot save CRM records.");
        if (typeof modal === "object" && modal !== null) await updateCrmRecord(modal.id, input, workspaceId);
        else await createCrmRecord(saveModule, input, workspaceId);
        setModal(null);
        setFollowupPerson(null);
        setNotice(`${configs[saveModule].singular} saved.`);
        await refresh();
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save this record."); }
    finally { setSaving(false); }
  }

  async function changeLeadStage(record: LocalRecord, status: string) {
    if (!activeWorkspaceId) { setError("Choose an active workspace first."); return; }
    setChangingStageId(record.id); setError(""); setNotice("");
    try {
      const updated = await updateCrmRecord(record.id, {
        name: record.name,
        fields: { ...record.fields, status },
        workspaceId: activeWorkspaceId,
      }, activeWorkspaceId);
      setRecords(current => current.map(item => item.id === updated.id ? updated : item));
      setNotice(`${record.name} moved to ${status}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the Lead pipeline stage.");
    } finally { setChangingStageId(""); }
  }

  async function completeFollowup(record: LocalRecord) {
    if (!activeWorkspaceId) { setError("Choose an active workspace first."); return; }
    setCompletingFollowupId(record.id); setError(""); setNotice("");
    try {
      await updateCrmRecord(record.id, {
        name: record.name,
        fields: { ...record.fields, status: "Completed" },
        workspaceId: activeWorkspaceId,
      }, activeWorkspaceId);
      setNotice(`Follow-up for ${followupPeople.find(person => person.id === record.fields.customerId)?.name ?? "this person"} completed. History was preserved.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not complete this follow-up.");
    } finally { setCompletingFollowupId(""); }
  }

  function openFollowupForm(person: LocalRecord | null, form: "new" | "activity") {
    setFollowupPerson(person);
    setError("");
    setNotice("");
    setModal(form);
  }

  async function softDelete(record: LocalRecord) {
    if (!window.confirm(`Move “${record.name}” to Trash?`)) return;
    if (!activeWorkspaceId) { setError("Choose an active workspace first."); return; }
    try { await softDeleteCrmRecord(record.id, activeWorkspaceId); setNotice("Moved to Trash."); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not move record to Trash."); }
  }
  async function restore(record: LocalRecord) {
    if (!activeWorkspaceId) { setError("Choose an active workspace first."); return; }
    try { await restoreCrmRecord(record.id, activeWorkspaceId); setNotice("Record restored."); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not restore record."); }
  }
  async function permanentlyDelete(record: LocalRecord) {
    if (!window.confirm(`Permanently delete “${record.name}”? This cannot be undone.`)) return;
    if (!activeWorkspaceId) { setError("Choose an active workspace first."); return; }
    try { await permanentlyDeleteCrmRecord(record.id, activeWorkspaceId); setNotice("Record permanently removed."); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not permanently delete record."); await refresh(); }
    window.dispatchEvent(new CustomEvent("mycrm-asset-cleanup-updated"));
  }

  async function exportCsv() {
    if (!activeWorkspaceId) { setError("Choose an active workspace before exporting."); return; }
    setError("");
    try {
      const rows = await listCrmRecords(csvModule, activeWorkspaceId);
      const headers = ["name", ...configs[csvModule].fields.filter(field => field.key !== "name").map(field => field.key), "workspaceId"];
      const csv = [headers.join(","), ...rows.map(row => headers.map(key => csvCell(key === "name" ? row.name : key === "workspaceId" ? row.workspaceId ?? "" : row.fields[key] ?? "")).join(","))].join("\r\n");
      download(`${csvModule}-supabase.csv`, csv, "text/csv;charset=utf-8");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not export records from Supabase."); }
  }
  async function migrateLegacyData() {
    if (!activeWorkspaceId) { setError("Choose an active workspace before migrating browser data."); return; }
    setMigrating(true); setError(""); setNotice(""); setLegacyImportResult(null);
    try {
      const candidates = readLegacyCrmCandidates();
      const result = await importLegacyCrmRecords(activeWorkspaceId, candidates);
      setLegacyImportResult(result);
      setNotice(`Legacy migration verified: ${result.imported} imported, ${result.alreadyPresent} already present, ${result.failed} failed. Original browser data was retained.`);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not migrate legacy browser data. The original data was retained.");
    } finally { setMigrating(false); }
  }

  const Icon = config.icon;
  const isEmptyUtility = ["reports", "database", "settings", "importExport"].includes(module);
  const showsContactColumns = ["leads", "contacts", "customers", "companies", "profile"].includes(module) || module === "pipeline";
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const canOpenProfile = (record: LocalRecord) => Boolean(onOpenCustomer) && ["leads", "contacts", "customers"].includes(record.module);
  const formModule = module === "followups" && modal === "activity" ? "activities" : module;
  const formConfig = module === "customers" && modal !== "transaction" ? configs.leads : configs[formModule];
  const actionLabel: Partial<Record<ModuleKey, string>> = {
    leads: "Add Lead",
    companies: "Add Business",
    tasks: "Add Task",
    calendar: "Create Event",
    activities: "Log Activity",
    followups: "Schedule Follow-up",
  };
  const formTitle = modal === "transaction"
    ? "Add Transaction"
    : modal === "activity"
      ? "Log Activity"
    : modal === "new"
      ? actionLabel[module] ?? `Add ${config.singular}`
      : module === "customers" ? "Edit Customer" : `Edit ${config.singular}`;
  const formSections = Array.from(formConfig.fields.reduce((sections, field) => {
    const section = field.section ?? "Details";
    sections.set(section, [...(sections.get(section) ?? []), field]);
    return sections;
  }, new Map<string, Field[]>()));
  useGSAP(() => {
    const root = moduleWorkspaceRef.current;
    if (!root || loading || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const toolbar = root.querySelector(".module-toolbar");
    if (toolbar) {
      gsap.fromTo(toolbar, { autoAlpha: 0, y: 7 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.28,
        ease: "power2.out",
        scrollTrigger: { trigger: toolbar, start: "top 92%", once: true },
      });
    }

    root.querySelectorAll<HTMLElement>(".records-card, .empty-panel").forEach(card => {
      gsap.fromTo(card, { autoAlpha: 0, y: 8 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.32,
        ease: "power2.out",
        scrollTrigger: { trigger: card, start: "top 90%", once: true },
      });

      const table = card.querySelector("table");
      const header = table?.querySelector("thead");
      const rows = table ? Array.from(table.querySelectorAll("tbody tr")).slice(0, 10) : [];
      if (header) {
        gsap.fromTo(header, { autoAlpha: 0, y: 4 }, {
          autoAlpha: 1,
          y: 0,
          duration: 0.24,
          ease: "power2.out",
          scrollTrigger: { trigger: card, start: "top 88%", once: true },
        });
      }
      if (rows.length) {
        gsap.fromTo(rows, { autoAlpha: 0, y: 5 }, {
          autoAlpha: 1,
          y: 0,
          duration: 0.22,
          stagger: 0.025,
          ease: "power2.out",
          scrollTrigger: { trigger: card, start: "top 86%", once: true },
        });
      }
    });
  }, { scope: moduleWorkspaceRef, dependencies: [records, loading, module], revertOnUpdate: true });

  return <section className="module-workspace" aria-labelledby="module-title" ref={moduleWorkspaceRef}>
    {!["reports", "settings"].includes(module) && <div className="module-toolbar">
      <label className="record-search"><Search size={16} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={`Search ${config.title.toLowerCase()}…`} aria-label={`Search ${config.title}`} /></label>
      <div className="toolbar-actions">
        {(module === "leads" || module === "pipeline") && <label className="form-field pipeline-filter">Status
          <select value={stageFilter} onChange={event => { setStageFilter(event.target.value); setPage(1); }} aria-label="Filter people by status">
            <option value="">All stages</option>{leadStages.map(stage => <option key={stage} value={stage}>{stage}</option>)}
          </select>
        </label>}
        {["leads", "contacts", "customers", "pipeline"].includes(module) && <label className="form-field people-sort-filter">Urutkan
          <select value={peopleSort} onChange={event => { setPeopleSort(event.target.value as PeopleSortOption); setPage(1); }} aria-label="Urutkan daftar kontak">
            <option value="name-asc">Nama A–Z</option>
            <option value="name-desc">Nama Z–A</option>
            <option value="phone-asc">Nomor telepon</option>
            <option value="created-desc">Tanggal dibuat terbaru</option>
            <option value="created-asc">Tanggal dibuat terlama</option>
          </select>
        </label>}
        {module === "importExport" && <>
          <label className="form-field">Export module
            <select value={csvModule} onChange={event => setCsvModule(event.target.value as CrmDataModule)}>
              {crmDataModules.filter(value => !["pipeline", "customers", "contacts", "settings", "profile", "users"].includes(value)).map(value => <option value={value} key={value}>{configs[value].title}</option>)}
            </select>
          </label>
          <button className="secondary-action" onClick={() => void exportCsv()}><ArrowDownToLine size={16} /> Export CSV</button>
          <button className="secondary-action" onClick={() => void migrateLegacyData()} disabled={migrating}>
            <ArrowUpFromLine size={16} /> {migrating ? "Migrating…" : "Migrate browser data"}
          </button>
        </>}
        {module === "customers" && <button className="primary-action" onClick={() => { setError(""); setModal("transaction"); }}><Plus size={17} /> Add Transaction</button>}
        {module === "followups" && <button className="primary-action" onClick={() => openFollowupForm(null, "new")}><Plus size={17} /> Schedule Follow-up</button>}
        {module !== "trash" && module !== "reports" && module !== "importExport" && module !== "audit" && module !== "database" && module !== "pipeline" && module !== "customers" && module !== "contacts" && module !== "followups" && <button className="primary-action" onClick={() => { setError(""); setModal("new"); onCreate?.(module); }}><Plus size={17} /> {actionLabel[module] ?? `Add ${config.singular}`}</button>}
      </div>
    </div>}
    {module === "contacts" && <p className="module-help-note">Create new people in Leads. Existing contact records remain available here.</p>}
    {error && <div className="module-alert error-alert" role="alert"><CircleAlert size={16} />{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
    {notice && <div className="module-alert success-alert" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss message"><X size={15} /></button></div>}
    {module === "importExport" && legacyImportResult?.errors[0] && <div className="module-alert error-alert" role="status">First failed row: {legacyImportResult.errors[0]}</div>}
    {module === "reports" && <ReportsWorkspace workspaceId={activeWorkspaceId} />}
    {module === "database" && <div className="empty-panel"><div className="empty-icon"><CircleAlert size={22} /></div><h2>No status details available</h2><p>There are no system details to display.</p></div>}
    {module === "importExport" && <SmartImport workspaceId={activeWorkspaceId} onImported={refresh} />}
    {module === "trash" && <AssetCleanupRetry workspaceId={activeWorkspaceId} />}
    {module === "calendar" && !loading && <CalendarMonthView events={visible} onSelect={record => { setError(""); setModal(record); }} />}
    {(module === "trash" || !isEmptyUtility) && <div className="records-card">
      <div className="records-card-header"><div><h2>{module === "trash" ? "Deleted records" : module === "followups" ? "Follow-ups — Action Needed" : config.title}</h2><p>{loading ? "Loading…" : `${module === "followups" ? followupView.queue.length : ["leads", "pipeline", "customers"].includes(module) ? totalRecords : visible.length} ${module === "followups" ? "people" : (["leads", "pipeline", "customers"].includes(module) ? totalRecords : visible.length) === 1 ? "record" : "records"}`}</p></div><ChevronDown size={17} aria-hidden="true" /></div>
      {loading ? <div className="table-message" role="status">Loading…</div> : module === "followups" ? <div className="followup-view">
        <section className="followup-section" aria-labelledby="followup-queue-title">
          <div className="followup-section-heading"><div><h3 id="followup-queue-title">Action Needed</h3><p>People with Follow Up status or an active scheduled follow-up.</p></div><span>{followupView.queue.length}</span></div>
          {followupView.queue.length === 0 ? <div className="table-message empty-table">
            <div className="empty-icon"><CalendarDays size={21} /></div><strong>{search ? "No matching follow-ups" : "No follow-ups need action"}</strong>
            <span>{search ? "Try a different search." : "Leads marked Follow Up and pending scheduled activities will appear here."}</span>
          </div> : <div className="responsive-table-wrap" data-lenis-prevent>
            <table className="records-table followup-table">
              <thead><tr><th>Person</th><th>Lead status</th><th>Scheduled date</th><th>Follow-up status</th><th>Actions</th></tr></thead>
              <tbody>{followupView.queue.map(({ person, schedules, statusBased }) => {
                const next = schedules[0];
                const isOverdue = next ? isDateOverdue(next.fields.date) : false;
                return <tr key={person.id}>
                  <td><button className="record-name-link" onClick={() => onOpenCustomer?.(person)}>{person.name}</button><small>{person.fields.company || person.fields.position || person.module}</small></td>
                  <td>{statusBased ? <span className="followup-indicator status-followup">Follow Up</span> : <span className="record-status">{person.fields.status ? leadStageFromStatus(person.fields.status) : "No Lead status"}</span>}</td>
                  <td>{next ? <><span>{formatFollowupDate(next.fields.date)}</span>{isOverdue && <span className="followup-indicator status-overdue">Overdue</span>}</> : <span className="record-status">Not scheduled</span>}</td>
                  <td>{next ? <span className="record-status">{schedules.length > 1 ? `${schedules.length} pending` : next.fields.status || "Pending"}</span> : <span className="record-status">Status-based</span>}</td>
                  <td className="followup-actions">
                    <button className="secondary-action" onClick={() => openFollowupForm(person, "activity")}>Log activity</button>
                    <button className="secondary-action" onClick={() => openFollowupForm(person, "new")}>Schedule follow-up</button>
                    {next && <button className="secondary-action" onClick={() => void completeFollowup(next)} disabled={completingFollowupId === next.id}>
                      <CheckCircle2 size={14} />{completingFollowupId === next.id ? "Completing…" : "Complete"}
                    </button>}
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
        </section>
        <section className="followup-section" aria-labelledby="followup-history-title">
          <div className="followup-section-heading"><div><h3 id="followup-history-title">Completed follow-ups</h3><p>Completed activities remain here as history.</p></div><span>{followupView.completed.length}</span></div>
          {followupView.completed.length === 0 ? <p className="followup-history-empty">No completed follow-ups yet.</p> : <div className="responsive-table-wrap" data-lenis-prevent>
            <table className="records-table followup-table">
              <thead><tr><th>Person</th><th>Subject</th><th>Scheduled date</th><th>Completion</th></tr></thead>
              <tbody>{followupView.completed.map(record => {
                const person = followupView.peopleById.get(record.fields.customerId);
                if (!person) return null;
                return <tr key={record.id}>
                  <td><button className="record-name-link" onClick={() => onOpenCustomer?.(person)}>{person.name}</button></td>
                  <td>{record.name}</td>
                  <td>{formatFollowupDate(record.fields.date)}</td>
                  <td><span className="followup-indicator status-completed"><CheckCircle2 size={13} />Completed</span><small className="followup-completed-date">Updated {formatAppDate(record.updatedAt)}</small></td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
        </section>
      </div> : visible.length === 0 ? <div className="table-message empty-table">
        <div className="empty-icon"><Icon size={21} /></div>
        <strong>{search || stageFilter ? "No matching records" : module === "workspaces" ? "No Workspaces for this account yet" : module === "audit" ? "No activity history yet" : `No ${module === "trash" ? "deleted records" : config.title.toLowerCase()} yet`}</strong>
        <span>{search || stageFilter ? "Try different search or filter criteria." : module === "workspaces" ? "Create a workspace to get started. It will be linked to your signed-in account." : module === "audit" ? "Changes to CRM records in this workspace will appear here." : module === "pipeline" ? "New and existing Leads in this workspace appear here." : "This is an empty state, not sample data. Add a record when you are ready."}</span>
      </div> : <div className="responsive-table-wrap" data-lenis-prevent>
        <table className="records-table">
          <thead><tr><th>Name</th>{showsContactColumns && <><th>Phone / WhatsApp</th><th>Email</th></>}{module === "calendar" && <th>Date / time</th>}<th>{module === "pipeline" ? "Pipeline stage" : module === "calendar" ? "Event type" : "Status / details"}</th><th>Updated</th>{module !== "workspaces" && module !== "audit" && module !== "pipeline" && <th><span className="sr-only">Actions</span></th>}</tr></thead>
          <tbody>{visible.map(record => <tr key={record.id}>
            <td>{canOpenProfile(record) ? <button className="record-name-link" onClick={() => onOpenCustomer?.(record)}>{record.name}</button> : <strong>{record.name}</strong>}<small>{record.fields.company || record.fields.category || record.fields.position || config.singular}</small></td>
            {showsContactColumns && <><td><ContactActions phone={record.fields.phone} whatsapp={record.fields.whatsapp} /></td><td><ContactActions email={record.fields.email} /></td></>}
            {module === "calendar" && <td>{record.fields.date || "—"}{record.fields.startTime ? ` · ${record.fields.startTime}` : ""}{record.fields.endTime ? `–${record.fields.endTime}` : ""}</td>}
            <td>{module === "pipeline" ? <select className="pipeline-stage-select" value={leadStageFromStatus(record.fields.status)} disabled={changingStageId === record.id} onChange={event => void changeLeadStage(record, event.target.value)} aria-label={`Pipeline stage for ${record.name}`}>{leadStages.map(stage => <option key={stage} value={stage}>{stage}</option>)}</select> : <span className="record-status">{module === "calendar" ? record.fields.kind || "Other" : record.fields.status || record.fields.kind || record.fields.category || "—"}</span>}</td>
            <td>{formatAppDate(record.updatedAt)}</td>
            {module !== "workspaces" && module !== "audit" && module !== "pipeline" && <td className="row-actions">{module === "trash" ? <><button onClick={() => void restore(record)} title="Restore" aria-label="Restore record"><RotateCcw size={16} /></button><button onClick={() => void permanentlyDelete(record)} title="Permanently delete" aria-label="Permanently delete record"><Trash2 size={16} /></button></> : <><button onClick={() => { setError(""); setModal(record); }} title={module === "customers" ? "Edit Customer" : "Edit"} aria-label={module === "customers" ? "Edit Customer" : "Edit record"}><Pencil size={16} /></button><button onClick={() => void softDelete(record)} title="Move to Trash" aria-label="Move record to Trash"><Trash2 size={16} /></button></>}</td>}
          </tr>)}</tbody>
        </table>
      </div>}
      {["leads", "pipeline", "customers"].includes(module) && <div className="records-pagination">
        <span>{totalRecords === 0 ? "0 records" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, totalRecords)} of ${totalRecords}`}</span>
        <label>Rows per page
          <select value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>
            {[50, 100, 200].map(size => <option value={size} key={size}>{size}</option>)}
          </select>
        </label>
        <span>Page {page} of {totalPages}</span>
        <button type="button" className="secondary-action" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={loading || page <= 1} aria-label="Previous page"><ChevronLeft size={16} /> Previous</button>
        <button type="button" className="secondary-action" onClick={() => setPage(current => Math.min(totalPages, current + 1))} disabled={loading || page >= totalPages} aria-label="Next page">Next <ChevronRight size={16} /></button>
      </div>}
    </div>}
    {modal && <div className="modal-backdrop" role="presentation" data-lenis-prevent onMouseDown={event => { if (event.target === event.currentTarget) setModal(null); }}>
      <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="record-modal-title" data-lenis-prevent>
        <header><div><h2 id="record-modal-title">{formTitle}</h2><p>{module === "workspaces" ? "This workspace will be linked to your account." : modal === "transaction" ? "Record a successful transaction for an existing person." : "Optional details can be completed later."}</p></div><button className="close-modal" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button></header>
        <form key={`${module}-${typeof modal === "object" ? modal.id : modal}`} ref={recordFormRef} onSubmit={event => void submit(event)}>
          {module !== "workspaces" && module !== "contacts" && module !== "profile" && module !== "settings" && module !== "users" && <label className="form-field workspace-form-field">Workspace <select name="workspaceId" defaultValue={activeWorkspaceId ?? ""} disabled><option value="">Select a workspace</option>{workspaces.filter(workspace => workspace.id === activeWorkspaceId).map(workspace => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select></label>}
          {(module === "tasks" || module === "calendar") && <>
            <input type="hidden" name="leadId" defaultValue={typeof modal === "object" && modal !== null ? modal.fields.leadId || modal.fields.customerId || "" : ""} />
            <input type="hidden" name="customerId" defaultValue={typeof modal === "object" && modal !== null ? modal.fields.customerId || modal.fields.leadId || "" : ""} />
          </>}
          {formSections.map(([title, fields]) => <section className="form-section" key={title}>
            <h3>{title}</h3>
            <div className="form-grid">{fields.map(field => {
              const isNew = modal === "new" || modal === "transaction" || modal === "activity";
              const isExistingRecord = typeof modal === "object" && modal !== null;
              const savedValue = isExistingRecord ? modal.fields[field.key] ?? "" : "";
              const defaultValue = field.key === "name" && isExistingRecord ? modal.name : savedValue;
              const selectedValue = field.key === "status" && module === "leads" && !isNew ? leadStageFromStatus(savedValue) : field.key === "status" && module === "leads" && isNew ? "New" : field.key === "status" && (module === "followups" || module === "calendar") && modal === "new" ? "Upcoming" : field.key === "status" && module === "tasks" && modal === "new" ? "Pending" : savedValue;
              return <label key={field.key} className={`form-field${field.type === "textarea" ? " full-field" : ""}`}>
                {field.label}{field.required && <span className="required-marker"> *</span>}
                {field.options ? <select name={field.key} defaultValue={selectedValue} required={field.required}><option value="">Select…</option>{field.options.map(option => <option value={option} key={option}>{option}</option>)}</select>
                  : field.type === "lead" ? <LeadSearchSelect
                    workspaceId={activeWorkspaceId ?? ""}
                    defaultLeadId={isExistingRecord ? modal.fields.leadId || modal.fields.customerId : ""}
                    onSelect={lead => {
                      const form = recordFormRef.current;
                      if (!form) return;
                      const values: Record<string, string> = lead ? {
                        leadId: lead.id,
                        customerId: lead.id,
                        contactName: lead.name,
                        businessName: lead.fields.company || lead.fields.businessName || lead.fields.business || "",
                        phone: lead.fields.phone || lead.fields.whatsapp || "",
                        email: lead.fields.email || "",
                        location: lead.fields.location || lead.fields.address || "",
                      } : { leadId: "", customerId: "" };
                      Object.entries(values).forEach(([name, value]) => {
                        const input = form.elements.namedItem(name);
                        if (input instanceof HTMLInputElement) input.value = value;
                      });
                    }}
                  />
                  : field.type === "customer" ? <PersonSelector people={module === "followups" && followupPerson && !customerChoices.some(person => person.id === followupPerson.id) ? [...customerChoices, followupPerson] : customerChoices} name={field.key} defaultValue={module === "followups" && followupPerson ? followupPerson.id : savedValue} required={field.required} />
                    : field.type === "business" ? <select name={field.key} defaultValue={savedValue}><option value="">Not linked</option>{businessChoices.map(business => <option value={business.id} key={business.id}>{business.name}</option>)}</select>
                      : field.type === "textarea" ? <textarea name={field.key} rows={3} defaultValue={defaultValue} placeholder={`Enter ${field.label.toLowerCase()} (optional)`} />
                        : <input name={field.key} type={field.type ?? "text"} defaultValue={defaultValue} required={field.required} placeholder={field.key === "name" ? "Enter full name" : `Enter ${field.label.toLowerCase()} (optional)`} />}
              </label>;
            })}</div>
          </section>)}
          <p className="form-hint">{module === "customers" ? "Transactions are stored as linked activity records; customer details remain on the existing person." : module === "followups" ? "Choose an existing person. Follow-ups never create or duplicate people." : module === "tasks" || module === "calendar" ? "Link an existing Lead or enter contact details manually. Saving this form never creates a Lead." : "Only the person's name is required. Other personal and business details are optional."}</p>
          <footer><button type="button" className="secondary-action" onClick={() => { setModal(null); setFollowupPerson(null); }}>Cancel</button><button type="submit" className="primary-action" disabled={saving}>{saving ? "Saving…" : modal === "transaction" ? "Save Transaction" : modal === "activity" ? "Log Activity" : module === "workspaces" ? "Create Workspace" : "Save"}</button></footer>
        </form>
      </section>
    </div>}
  </section>;
}
function csvCell(value: string) { return `"${value.replaceAll('"', '""')}"`; }
function download(filename: string, content: string, type: string) { const url = URL.createObjectURL(new Blob([content], { type })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url); }
function formatFollowupDate(value: string | undefined) {
  if (!value) return "—";
  return formatAppDate(value);
}
