import { createClient } from "@/lib/supabase/client";
import { leadStageFromStatus, normalizePhoneNumber, summarizePeopleRecords } from "@/lib/crm/contact-links";
import { sortAndPaginatePeople, type PeopleSortOption } from "@/lib/crm/people-sorting";
import { isCrmDataModule, type CrmDataModule, type LocalRecord, type RecordInput } from "@/lib/crm/types";

const recordColumns = "id, workspace_id, module, name, fields, created_at, updated_at, deleted_at";
const pageSize = 500;

type DatabaseRecord = {
  id: string;
  workspace_id: string;
  module: string;
  name: string;
  fields: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type LegacyCrmRecord = {
  id: string;
  module: string;
  name: string;
  fields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type LegacyImportResult = {
  imported: number;
  alreadyPresent: number;
  failed: number;
  errors: string[];
};

export type CrmRecordPage = {
  records: LocalRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type CrmFollowupData = {
  people: LocalRecord[];
  followups: LocalRecord[];
};

export type CrmAssetCleanupJob = {
  job_id: string;
  workspace_id: string;
  record_id: string;
  file_path: string;
  attempt_count: number;
  last_error: string | null;
  created_at: string;
};

export type DashboardMetrics = {
  people: number;
  customers: number;
  businesses: number;
  highPriorityBusinesses: number;
  followupsPending: number;
  followupsOverdue: number;
  activities: number;
  tasksUpcoming: number;
  meetingsUpcoming: number;
  statuses: Record<string, number>;
  diagnostics: {
    queryWorkspaceId: string;
    peopleRecords: number;
    peopleQueryPages: number;
    peopleStatusTotal: number;
  };
};

export async function getWorkspaceClient(workspaceId: string) {
  if (!workspaceId) throw new Error("Choose an active workspace before accessing CRM records.");

  const supabase = createClient();
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw new Error(`Could not restore the signed-in session: ${sessionError.message}`);
  if (!session) throw new Error("Sign in before accessing CRM records.");

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(`Could not verify the signed-in user: ${userError.message}`);
  if (!user || user.id !== session.user.id) throw new Error("The current Supabase session could not be verified.");

  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .eq("is_active", true)
    .limit(1);

  if (membershipError) throw new Error(`Could not verify access to the active workspace: ${membershipError.message}`);
  if (!membership?.length) throw new Error("You do not have active access to the selected workspace.");

  return { supabase, userId: user.id };
}

async function validateRecordRelations(
  supabase: Awaited<ReturnType<typeof getWorkspaceClient>>["supabase"],
  workspaceId: string,
  module: CrmDataModule,
  fields: Record<string, string>,
) {
  const leadId = fields.leadId;
  const personId = fields.customerId;
  if (leadId && personId && leadId !== personId) {
    throw new Error("The selected Lead relationship is inconsistent.");
  }
  if (leadId) {
    const { data, error } = await supabase
      .from("crm_records")
      .select("id")
      .eq("id", leadId)
      .eq("workspace_id", workspaceId)
      .in("module", ["leads", "contacts"])
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(`Could not verify the selected Lead: ${error.message}`);
    if (!data) throw new Error("Select an existing Lead from the active workspace.");
  }

  const requiresPerson = module === "activities" || module === "followups";
  if (requiresPerson && !personId) {
    throw new Error(`${module === "activities" ? "Activities" : "Follow-ups"} must be linked to an existing person.`);
  }
  if (personId) {
    const { data, error } = await supabase
      .from("crm_records")
      .select("id")
      .eq("id", personId)
      .eq("workspace_id", workspaceId)
      .in("module", ["leads", "contacts"])
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(`Could not verify the selected person: ${error.message}`);
    if (!data) throw new Error("Select an existing person from the active workspace.");
  }

  const businessId = fields.relatedBusinessId || fields.businessId || fields.sourceCompanyId;
  if (businessId) {
    const { data, error } = await supabase
      .from("crm_records")
      .select("id")
      .eq("id", businessId)
      .eq("workspace_id", workspaceId)
      .eq("module", "companies")
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw new Error(`Could not verify the selected business: ${error.message}`);
    if (!data) throw new Error("Select an existing business from the active workspace.");
  }
}

export async function getCrmDashboardMetrics(workspaceId: string): Promise<DashboardMetrics> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const today = new Date().toISOString().slice(0, 10);
  const loadPeopleSummary = async () => {
    const records: Array<{ fields: Record<string, unknown> }> = [];
    let pages = 0;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("crm_records")
        .select("id, fields")
        .eq("workspace_id", workspaceId)
        .in("module", ["leads", "contacts"])
        .is("deleted_at", null)
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) throw new Error(`Could not load Dashboard people: ${error.message}`);
      const page = data ?? [];
      pages += 1;
      records.push(...page.map(record => ({ fields: record.fields ?? {} })));
      if (page.length < pageSize) break;
    }

    return { summary: summarizePeopleRecords(records), pages };
  };
  const countQuery = (
    modules: string[],
    filters: Array<{ field: string; operator: "eq" | "gte" | "lt" | "neq"; value: string }> = [],
  ) => {
    let query = supabase
      .from("crm_records")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .in("module", modules)
      .is("deleted_at", null);
    for (const filter of filters) {
      if (filter.operator === "eq") query = query.eq(filter.field, filter.value);
      else if (filter.operator === "gte") query = query.gte(filter.field, filter.value);
      else if (filter.operator === "lt") query = query.lt(filter.field, filter.value);
      else query = query.neq(filter.field, filter.value);
    }
    return query;
  };
  const labels = [
    "businesses",
    "highPriorityBusinesses",
    "followupsPending",
    "followupsOverdue",
    "activities",
    "tasksUpcoming",
    "meetingsUpcoming",
  ];
  const queries = [
    countQuery(["companies"]),
    countQuery(["companies"], [{ field: "fields->>priority", operator: "eq", value: "High" }]),
    countQuery(["followups"], [{ field: "fields->>status", operator: "eq", value: "Upcoming" }]),
    countQuery(["followups"], [
      { field: "fields->>status", operator: "eq", value: "Upcoming" },
      { field: "fields->>date", operator: "lt", value: today },
    ]),
    countQuery(["activities"]),
    countQuery(["tasks"], [
      { field: "fields->>dueDate", operator: "gte", value: today },
      { field: "fields->>status", operator: "neq", value: "Completed" },
    ]),
    countQuery(["calendar"], [
      { field: "fields->>kind", operator: "eq", value: "Meeting" },
      { field: "fields->>date", operator: "gte", value: today },
    ]),
  ];
  const [peopleResult, ...results] = await Promise.all([loadPeopleSummary(), ...queries]);
  const peopleSummary = peopleResult.summary;
  for (let index = 0; index < results.length; index += 1) {
    const resultError = results[index].error;
    if (resultError) {
      throw new Error(`Could not load Dashboard ${labels[index]}: ${resultError.message}`);
    }
  }
  const values = results.map(result => result.count ?? 0);
  return {
    people: peopleSummary.people,
    customers: peopleSummary.customers,
    businesses: values[0],
    highPriorityBusinesses: values[1],
    followupsPending: values[2],
    followupsOverdue: values[3],
    activities: values[4],
    tasksUpcoming: values[5],
    meetingsUpcoming: values[6],
    statuses: peopleSummary.statuses,
    diagnostics: {
      queryWorkspaceId: workspaceId,
      peopleRecords: peopleSummary.people,
      peopleQueryPages: peopleResult.pages,
      peopleStatusTotal: Object.values(peopleSummary.statuses).reduce((total, count) => total + count, 0),
    },
  };
}

function mapDatabaseRecord(row: DatabaseRecord): LocalRecord {
  if (!isCrmDataModule(row.module)) throw new Error("The database returned an unsupported CRM module.");
  const fields = Object.fromEntries(
    Object.entries(row.fields ?? {}).map(([key, value]) => [key, typeof value === "string" ? value : String(value ?? "")]),
  );

  return {
    id: row.id,
    workspaceId: row.workspace_id,
    module: row.module,
    name: row.name,
    fields,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  };
}

export async function listCrmRecords(
  module: CrmDataModule | "trash",
  workspaceId: string,
  includeDeleted = false,
): Promise<LocalRecord[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const records: LocalRecord[] = [];

  for (let offset = 0; ; offset += pageSize) {
    let query = supabase
      .from("crm_records")
      .select(recordColumns)
      .eq("workspace_id", workspaceId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (module === "trash") {
      query = query.not("deleted_at", "is", null);
    } else {
      query = query.eq("module", module);
      if (!includeDeleted) query = query.is("deleted_at", null);
    }

    const { data, error } = await query;
    if (error) throw new Error(`Could not load ${module} from Supabase: ${error.message}`);
    const page = (data ?? []) as DatabaseRecord[];
    records.push(...page.map(mapDatabaseRecord));
    if (page.length < pageSize) break;
  }

  return records;
}

export async function listCrmFollowupData(workspaceId: string): Promise<CrmFollowupData> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const statusPeople: LocalRecord[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("crm_records")
      .select(recordColumns)
      .eq("workspace_id", workspaceId)
      .in("module", ["leads", "contacts"])
      .in("fields->>status", ["Follow Up", "follow-up", "followup", "follow up"])
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw new Error(`Could not load Leads needing follow-up: ${error.message}`);
    const page = (data ?? []) as DatabaseRecord[];
    statusPeople.push(...page.map(mapDatabaseRecord));
    if (page.length < pageSize) break;
  }
  const followups = await listCrmRecords("followups", workspaceId);
  const peopleById = new Map(statusPeople.map(person => [person.id, person]));
  const linkedPersonIds = Array.from(new Set(followups.map(record => record.fields.customerId).filter(Boolean)));

  for (let offset = 0; offset < linkedPersonIds.length; offset += 200) {
    const ids = linkedPersonIds.slice(offset, offset + 200);
    const { data, error } = await supabase
      .from("crm_records")
      .select(recordColumns)
      .eq("workspace_id", workspaceId)
      .in("module", ["leads", "contacts"])
      .in("id", ids)
      .is("deleted_at", null);

    if (error) throw new Error(`Could not load people linked to scheduled follow-ups: ${error.message}`);
    for (const row of (data ?? []) as DatabaseRecord[]) {
      const person = mapDatabaseRecord(row);
      peopleById.set(person.id, person);
    }
  }

  return { people: Array.from(peopleById.values()), followups };
}

export async function listCrmRecordPage(
  module: "leads" | "pipeline" | "customers",
  workspaceId: string,
  options: { page: number; pageSize?: number; search?: string; status?: string; category?: string; sortBy?: PeopleSortOption },
): Promise<CrmRecordPage> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const pageSize = Math.min(Math.max(Math.trunc(options.pageSize ?? 100), 1), 200);
  const page = Math.max(Math.trunc(options.page), 1);
  const search = options.search?.trim();
  const buildQuery = () => {
    let query = supabase
      .from("crm_records")
      .select(recordColumns, { count: "exact" })
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null);
    query = query.in("module", ["leads", "contacts"]);
    if (module === "customers") {
      query = query.or('fields->>customerStatus.ilike.Customer,fields->>status.in.("Won / Customer",Won,Customer,Converted)');
    }

    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      const searchableFields = ["phone", "whatsapp", "email", "company", "companyName", "business", "businessName", "source", "address", "status"];
      const filters = [
        `name.ilike.${quotedFilterValue(pattern)}`,
        ...searchableFields.map(field => `fields->>${field}.ilike.${quotedFilterValue(pattern)}`),
      ];
      query = query.or(filters.join(","));
    }

    if (options.status) {
      const status = leadStageFromStatus(options.status);
      const statusValues = status === "First Contact"
        ? ["First Contact", "Contacted"]
        : status === "Won / Customer"
          ? ["Won / Customer", "Won", "Converted", "Customer"]
          : status === "Lost / No Deal"
            ? ["Lost / No Deal", "Lost"]
            : [status];
      query = query.in("fields->>status", statusValues);
    }
    if (options.category) query = query.eq("fields->>classification", options.category);
    return query;
  };

  const matchingRecords: LocalRecord[] = [];
  let total = 0;
  for (let offset = 0; ; offset += 500) {
    const { data, count, error } = await buildQuery()
      .order("id", { ascending: true })
      .range(offset, offset + 499);
    if (error) throw new Error(`Could not load ${module} records from Supabase: ${error.message}`);
    const rows = (data ?? []) as DatabaseRecord[];
    total = count ?? total;
    matchingRecords.push(...rows.map(record => {
      const mapped = mapDatabaseRecord(record);
      return { ...mapped, fields: { ...mapped.fields, status: leadStageFromStatus(mapped.fields.status) } };
    }));
    if (rows.length < 500) break;
  }

  const records = sortAndPaginatePeople(matchingRecords, options.sortBy ?? "name-asc", page, pageSize);
  return { records, total, page, pageSize };
}

function quotedFilterValue(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export async function searchCustomerRecords(queryText: string, workspaceId: string): Promise<LocalRecord[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const value = queryText.trim();
  if (value.length < 2) return [];

  const pattern = `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  const columns = [
    "name",
    "fields->>phone",
    "fields->>whatsapp",
    "fields->>email",
    "fields->>company",
    "fields->>companyName",
    "fields->>business",
    "fields->>customerId",
  ];
  const filters = columns.map(column => `${column}.ilike.${quotedFilterValue(pattern)}`);
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value)) filters.push(`id.eq.${value}`);

  const { data, error } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts", "customers", "companies"])
    .is("deleted_at", null)
    .or(filters.join(","))
    .order("updated_at", { ascending: false })
    .limit(20);

  if (error) throw new Error(`Could not search customers in the active workspace: ${error.message}`);
  return ((data ?? []) as DatabaseRecord[]).map(mapDatabaseRecord);
}

export async function searchCrmLeads(queryText: string, workspaceId: string): Promise<LocalRecord[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const value = queryText.trim();
  if (value.length < 2) return [];

  const pattern = `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  const searchableFields = [
    "fields->>phone",
    "fields->>whatsapp",
    "fields->>email",
    "fields->>company",
    "fields->>companyName",
    "fields->>business",
    "fields->>businessName",
    "fields->>location",
    "fields->>address",
  ];
  const filters = [
    `name.ilike.${quotedFilterValue(pattern)}`,
    ...searchableFields.map(field => `${field}.ilike.${quotedFilterValue(pattern)}`),
  ];
  const { data, error } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts"])
    .is("deleted_at", null)
    .or(filters.join(","))
    .order("updated_at", { ascending: false })
    .limit(20);

  if (error) throw new Error(`Could not search Leads in the active workspace: ${error.message}`);
  return ((data ?? []) as DatabaseRecord[]).map(mapDatabaseRecord);
}

export async function findExistingPersonByIdentity(
  workspaceId: string,
  identity: { email?: string; phone?: string },
): Promise<LocalRecord | null> {
  const email = identity.email?.trim().toLowerCase() ?? "";
  const phone = identity.phone?.trim() ?? "";
  const phoneNumber = normalizePhoneNumber(phone);
  const phoneCandidates = Array.from(new Set([
    phone,
    phoneNumber?.tel ?? "",
    phoneNumber?.whatsapp ?? "",
    phoneNumber?.tel.startsWith("+62") ? `0${phoneNumber.tel.slice(3)}` : "",
  ].filter(Boolean)));
  const filters = [
    ...(email ? [`fields->>email.ilike.${quotedFilterValue(email)}`] : []),
    ...phoneCandidates.flatMap(value => [
      `fields->>phone.eq.${quotedFilterValue(value)}`,
      `fields->>whatsapp.eq.${quotedFilterValue(value)}`,
    ]),
  ];
  if (!filters.length) return null;

  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts"])
    .is("deleted_at", null)
    .or(filters.join(","))
    .limit(50);
  if (error) throw new Error(`Could not check for an existing person: ${error.message}`);

  const records = ((data ?? []) as DatabaseRecord[]).map(mapDatabaseRecord);
  return records.find(record => {
    if (email && record.fields.email?.trim().toLowerCase() === email) return true;
    if (!phoneNumber) return false;
    return [record.fields.phone, record.fields.whatsapp].some(value => {
      const existing = value ? normalizePhoneNumber(value) : null;
      return existing?.tel === phoneNumber.tel;
    });
  }) ?? null;
}

export async function getCrmLeadById(id: string, workspaceId: string): Promise<LocalRecord | null> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts"])
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw new Error(`Could not load the linked Lead: ${error.message}`);
  return data ? mapDatabaseRecord(data as DatabaseRecord) : null;
}

export async function listCrmCustomerChoices(workspaceId: string): Promise<LocalRecord[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts"])
    .is("deleted_at", null)
    .order("name", { ascending: true })
    .limit(300);

  if (error) throw new Error(`Could not load customer choices: ${error.message}`);
  return ((data ?? []) as DatabaseRecord[]).map(mapDatabaseRecord);
}

export async function listCrmBusinessChoices(workspaceId: string): Promise<LocalRecord[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .eq("module", "companies")
    .is("deleted_at", null)
    .order("name", { ascending: true })
    .limit(300);

  if (error) throw new Error(`Could not load businesses: ${error.message}`);
  return ((data ?? []) as DatabaseRecord[]).map(mapDatabaseRecord);
}

export async function getCustomerProfileData(
  record: LocalRecord,
  workspaceId: string,
): Promise<{ relatedRecords: LocalRecord[]; history: LocalRecord[] }> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const identityFilters = [`id.eq.${record.id}`];
  if (record.fields.phone?.trim()) {
    identityFilters.push(`fields->>phone.eq.${quotedFilterValue(record.fields.phone.trim())}`);
  }
  if (record.fields.whatsapp?.trim()) {
    identityFilters.push(`fields->>whatsapp.eq.${quotedFilterValue(record.fields.whatsapp.trim())}`);
  }
  if (record.fields.email?.trim()) {
    identityFilters.push(`fields->>email.ilike.${quotedFilterValue(record.fields.email.trim())}`);
  }

  const { data: identityRows, error: identityError } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .in("module", ["leads", "contacts", "customers"])
    .is("deleted_at", null)
    .or(identityFilters.join(","))
    .limit(100);

  if (identityError) throw new Error(`Could not load related customer records: ${identityError.message}`);
  const identities = ((identityRows ?? []) as DatabaseRecord[]).map(mapDatabaseRecord);
  const identityIds = Array.from(new Set([record.id, ...identities.map(item => item.id)]));
  const idList = `(${identityIds.join(",")})`;
  const relationFilters = [
    `fields->>customerId.in.${idList}`,
    `fields->>contactId.in.${idList}`,
    `fields->>leadId.in.${idList}`,
    `fields->>recordId.in.${idList}`,
  ];
  if (record.fields.relatedBusinessId) {
    relationFilters.push(`id.eq.${record.fields.relatedBusinessId}`);
  }
  if (record.fields.phone?.trim()) {
    relationFilters.push(`fields->>phone.eq.${quotedFilterValue(record.fields.phone.trim())}`);
  }
  if (record.fields.email?.trim()) {
    relationFilters.push(`fields->>email.ilike.${quotedFilterValue(record.fields.email.trim())}`);
  }
  if (record.fields.company?.trim()) {
    relationFilters.push(`name.eq.${quotedFilterValue(record.fields.company.trim())}`);
  }

  const { data: linkedRows, error: linkedError } = await supabase
    .from("crm_records")
    .select(recordColumns)
    .eq("workspace_id", workspaceId)
    .in("module", ["companies", "tasks", "calendar", "activities", "followups"])
    .is("deleted_at", null)
    .or(relationFilters.join(","))
    .order("updated_at", { ascending: false })
    .limit(200);

  if (linkedError) throw new Error(`Could not load customer activities and follow-ups: ${linkedError.message}`);
  const relatedRecords = [...identities, ...((linkedRows ?? []) as DatabaseRecord[]).map(mapDatabaseRecord)];
  const recordIds = Array.from(new Set([record.id, ...relatedRecords.map(item => item.id)]));
  const { data: activityRows, error: activityError } = await supabase
    .from("crm_record_activity")
    .select("id, workspace_id, record_id, module, action, actor_id, occurred_at")
    .eq("workspace_id", workspaceId)
    .in("record_id", recordIds)
    .order("occurred_at", { ascending: false })
    .limit(150);

  if (activityError) throw new Error(`Could not load customer change history: ${activityError.message}`);
  const history = (activityRows ?? []).map(event => ({
    id: event.id,
    workspaceId: event.workspace_id,
    module: "audit" as const,
    name: `${event.module} ${event.action.replaceAll("_", " ")}`,
    fields: { kind: event.action.replaceAll("_", " "), module: event.module, recordId: event.record_id, ...(event.actor_id ? { actorId: event.actor_id } : {}) },
    createdAt: event.occurred_at,
    updatedAt: event.occurred_at,
  }));
  return { relatedRecords, history };
}

export async function listCrmActivityHistory(workspaceId: string): Promise<LocalRecord[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_record_activity")
    .select("id, workspace_id, record_id, module, action, occurred_at")
    .eq("workspace_id", workspaceId)
    .order("occurred_at", { ascending: false })
    .range(0, 199);

  if (error) throw new Error(`Could not load CRM activity history: ${error.message}`);

  return (data ?? []).map(event => ({
    id: event.id,
    workspaceId: event.workspace_id,
    module: "audit",
    name: `${event.module} ${event.action.replaceAll("_", " ")}`,
    fields: { kind: event.action.replaceAll("_", " "), module: event.module, recordId: event.record_id, action: event.action },
    createdAt: event.occurred_at,
    updatedAt: event.occurred_at,
  }));
}

export async function createCrmRecord(
  module: CrmDataModule,
  input: RecordInput,
  workspaceId: string,
): Promise<LocalRecord> {
  if (module === "pipeline") throw new Error("Pipeline stages are stored on Lead records and cannot be created separately.");
  if (module === "customers") throw new Error("Customers are a view of existing people; record a transaction instead of creating a Customer.");
  if (module === "contacts") throw new Error("Create new people in Leads so they share one canonical person record.");
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const fields = module === "leads"
    ? { ...input.fields, status: leadStageFromStatus(input.fields.status) }
    : input.fields;
  await validateRecordRelations(supabase, workspaceId, module, fields);
  const { data, error } = await supabase
    .from("crm_records")
    .insert({
      workspace_id: workspaceId,
      module,
      name: input.name,
      fields,
      created_by: userId,
    })
    .select(recordColumns)
    .single();

  if (error) throw new Error(`Could not create the ${module} record: ${error.message}`);
  return mapDatabaseRecord(data as DatabaseRecord);
}

export async function createCrmRecordsBatch(
  module: CrmDataModule,
  inputs: RecordInput[],
  workspaceId: string,
): Promise<LocalRecord[]> {
  if (!inputs.length) return [];
  if (module === "pipeline") throw new Error("Pipeline stages are stored on Lead records and cannot be created separately.");
  if (module === "customers") throw new Error("Customers are a view of existing people; record a transaction instead of creating a Customer.");
  if (module === "contacts") throw new Error("Create new people in Leads so they share one canonical person record.");
  if (inputs.some(input => input.workspaceId && input.workspaceId !== workspaceId)) {
    throw new Error("Every record in a batch must belong to the active workspace.");
  }

  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const records = await Promise.all(inputs.map(async input => {
    const fields = module === "leads"
      ? { ...input.fields, status: leadStageFromStatus(input.fields.status) }
      : input.fields;
    await validateRecordRelations(supabase, workspaceId, module, fields);
    return {
      workspace_id: workspaceId,
      module,
      name: input.name,
      fields,
      created_by: userId,
    };
  }));
  const { data, error } = await supabase
    .from("crm_records")
    .insert(records)
    .select(recordColumns);

  if (error) throw new Error(`Could not create the ${module} batch: ${error.message}`);
  const created = (data ?? []) as DatabaseRecord[];
  if (created.length !== inputs.length) {
    throw new Error(`Supabase created ${created.length} of ${inputs.length} ${module} records in this batch.`);
  }
  return created.map(mapDatabaseRecord);
}

export async function updateCrmRecord(
  id: string,
  input: RecordInput,
  workspaceId: string,
): Promise<LocalRecord> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const fields = Object.prototype.hasOwnProperty.call(input.fields, "status")
    ? { ...input.fields, status: leadStageFromStatus(input.fields.status) }
    : input.fields;
  const { data: current, error: currentError } = await supabase
    .from("crm_records")
    .select("module")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (currentError) throw new Error(`Could not verify this CRM record before updating: ${currentError.message}`);
  if (!current) throw new Error("This CRM record was not found in the active workspace.");
  if (isCrmDataModule(current.module)) await validateRecordRelations(supabase, workspaceId, current.module, fields);
  const { data, error } = await supabase
    .from("crm_records")
    .update({ name: input.name, fields, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .select(recordColumns)
    .maybeSingle();

  if (error) throw new Error(`Could not update the CRM record: ${error.message}`);
  if (!data) throw new Error("This CRM record was not found in the active workspace.");
  const updated = mapDatabaseRecord(data as DatabaseRecord);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("crm-record-updated", {
      detail: { workspaceId, module: updated.module },
    }));
  }
  return updated;
}

export async function softDeleteCrmRecord(id: string, workspaceId: string): Promise<void> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_records")
    .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Could not move the CRM record to Trash: ${error.message}`);
  if (!data) throw new Error("This CRM record was not found in the active workspace.");
}

export async function restoreCrmRecord(id: string, workspaceId: string): Promise<void> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_records")
    .update({ deleted_at: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Could not restore the CRM record: ${error.message}`);
  if (!data) throw new Error("This deleted CRM record was not found in the active workspace.");
}

function assertCleanupFilePath(workspaceId: string, recordId: string, filePath: string) {
  const prefix = `workspaces/${workspaceId}/${recordId}/`;
  const relativePath = filePath.startsWith(prefix) ? filePath.slice(prefix.length) : "";
  if (!/^(avatars\/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents\/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$/.test(relativePath)) {
    throw new Error("A queued customer file path did not match its workspace and record.");
  }
}

export async function listPendingCrmAssetCleanupJobs(workspaceId: string): Promise<CrmAssetCleanupJob[]> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data, error } = await supabase
    .from("crm_asset_cleanup_jobs")
    .select("job_id, workspace_id, record_id, file_path, attempt_count, last_error, created_at")
    .eq("workspace_id", workspaceId)
    .is("completed_at", null)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(`Could not load pending customer file cleanup: ${error.message}`);
  return (data ?? []) as CrmAssetCleanupJob[];
}

export async function retryCrmAssetCleanupJob(workspaceId: string, jobId: string): Promise<void> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data: job, error: jobError } = await supabase
    .from("crm_asset_cleanup_jobs")
    .select("job_id, workspace_id, record_id, file_path, attempt_count, last_error, created_at")
    .eq("job_id", jobId)
    .eq("workspace_id", workspaceId)
    .is("completed_at", null)
    .maybeSingle();
  if (jobError) throw new Error(`Could not verify the customer file cleanup job: ${jobError.message}`);
  if (!job) throw new Error("This customer file cleanup job is no longer pending.");

  const { data: record, error: recordError } = await supabase
    .from("crm_records")
    .select("deleted_at")
    .eq("id", job.record_id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (recordError) throw new Error(`Could not verify the customer record before retrying cleanup: ${recordError.message}`);
  if (record) {
    if (!record.deleted_at) throw new Error("This customer is not in Trash; its files were not removed.");
    await permanentlyDeleteCrmRecord(job.record_id, workspaceId);
    return;
  }

  assertCleanupFilePath(workspaceId, job.record_id, job.file_path);
  const { error: storageError } = await supabase.storage.from("crm-private").remove([job.file_path]);
  if (storageError) {
    const { error: logError } = await supabase.rpc("record_crm_asset_cleanup_attempt", {
      p_job_id: job.job_id,
      p_completed: false,
      p_error: "Storage removal failed; retry is available.",
    });
    if (logError) throw new Error(`Could not remove the customer file (${storageError.message}) or record the retry state (${logError.message}).`);
    throw new Error(`Could not remove the customer file: ${storageError.message}`);
  }
  const { error: completeError } = await supabase.rpc("record_crm_asset_cleanup_attempt", {
    p_job_id: job.job_id,
    p_completed: true,
    p_error: null,
  });
  if (completeError) throw new Error(`The file was removed, but cleanup status could not be saved: ${completeError.message}`);
}

export async function permanentlyDeleteCrmRecord(id: string, workspaceId: string): Promise<void> {
  const { supabase } = await getWorkspaceClient(workspaceId);
  const { data: record, error: recordError } = await supabase
    .from("crm_records")
    .select("module, fields")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (recordError) throw new Error(`Could not verify the CRM record before permanent deletion: ${recordError.message}`);
  if (!record) throw new Error("This deleted CRM record was not found in the active workspace.");

  if (record.module === "leads" || record.module === "contacts") {
    const { error: queueError } = await supabase.rpc("queue_crm_asset_cleanup_for_record", {
      p_workspace_id: workspaceId,
      p_record_id: id,
    });
    if (queueError) throw new Error(`Could not preserve customer file metadata before permanent deletion: ${queueError.message}`);
  }

  const { data: cleanupJobs, error: cleanupJobsError } = await supabase
    .from("crm_asset_cleanup_jobs")
    .select("job_id, file_path")
    .eq("workspace_id", workspaceId)
    .eq("record_id", id)
    .is("completed_at", null);
  if (cleanupJobsError) throw new Error(`Could not load customer files before permanent deletion: ${cleanupJobsError.message}`);

  for (const job of cleanupJobs ?? []) {
    assertCleanupFilePath(workspaceId, id, job.file_path);
    const { error: storageError } = await supabase.storage.from("crm-private").remove([job.file_path]);
    if (storageError) {
      const { error: logError } = await supabase.rpc("record_crm_asset_cleanup_attempt", {
        p_job_id: job.job_id,
        p_completed: false,
        p_error: "Storage removal failed; the CRM record and document metadata remain in Trash.",
      });
      if (logError) throw new Error(`Could not remove a customer file (${storageError.message}) or record its retry state (${logError.message}).`);
      throw new Error(`Could not remove a customer file. The CRM record and its document metadata remain in Trash; retry permanent deletion after resolving Storage access. ${storageError.message}`);
    }
  }

  const { data, error } = await supabase
    .from("crm_records")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Customer files were removed, but the CRM record and document metadata remain in Trash. Retry permanent deletion after resolving the database error: ${error.message}`);
  }
  if (!data) throw new Error("Customer files were removed, but the CRM record was not found for permanent deletion.");

  for (const job of cleanupJobs ?? []) {
    const { error: completeError } = await supabase.rpc("record_crm_asset_cleanup_attempt", {
      p_job_id: job.job_id,
      p_completed: true,
      p_error: null,
    });
    if (completeError) {
      throw new Error(`The CRM record was deleted, but cleanup status could not be saved. Retry this job from Trash: ${completeError.message}`);
    }
  }
}

export async function importLegacyCrmRecords(
  workspaceId: string,
  candidates: Array<{ record: LegacyCrmRecord | null; error?: string }>,
): Promise<LegacyImportResult> {
  const { supabase, userId } = await getWorkspaceClient(workspaceId);
  const result: LegacyImportResult = { imported: 0, alreadyPresent: 0, failed: 0, errors: [] };

  for (const candidate of candidates) {
    const record = candidate.record;
    if (!record) {
      result.failed += 1;
      if (candidate.error) result.errors.push(candidate.error);
      continue;
    }
    if (!isCrmDataModule(record.module) || record.module === "pipeline") {
      result.failed += 1;
      result.errors.push(`Legacy module cannot be imported as a separate record: ${record.module}`);
      continue;
    }
    if (record.module === "contacts" || record.module === "customers") {
      result.failed += 1;
      result.errors.push(`Legacy ${record.module} people are not imported as duplicate records; reconcile them through Leads first.`);
      continue;
    }

    const now = new Date().toISOString();
    const validDate = (value: string) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? now : date.toISOString();
    };

    const { data, error } = await supabase
      .from("crm_records")
      .upsert({
        workspace_id: workspaceId,
        module: record.module,
        name: record.name,
        fields: record.fields,
        created_at: validDate(record.createdAt),
        updated_at: validDate(record.updatedAt),
        deleted_at: record.deletedAt ? validDate(record.deletedAt) : null,
        created_by: userId,
        legacy_local_id: record.id,
      }, { onConflict: "workspace_id,legacy_local_id", ignoreDuplicates: true })
      .select("id")
      .maybeSingle();

    if (error) {
      result.failed += 1;
      result.errors.push(`A legacy record could not be imported: ${error.message}`);
      continue;
    }
    if (data) {
      result.imported += 1;
      continue;
    }

    const { data: existing, error: verifyError } = await supabase
      .from("crm_records")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("legacy_local_id", record.id)
      .maybeSingle();

    if (verifyError || !existing) {
      result.failed += 1;
      result.errors.push(
        verifyError?.message ?? "An imported record could not be verified.",
      );
    } else {
      result.alreadyPresent += 1;
    }
  }

  return result;
}
