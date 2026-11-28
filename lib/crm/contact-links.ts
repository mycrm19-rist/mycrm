export const leadStatuses = [
  "New",
  "First Contact",
  "Follow Up",
  "Interested",
  "Negotiation",
  "Won / Customer",
  "Lost / No Deal",
] as const;

export function summarizePeopleRecords(records: Array<{ fields: Record<string, unknown> }>) {
  const statuses = Object.fromEntries(leadStatuses.map(status => [status, 0])) as Record<typeof leadStatuses[number], number>;
  let customers = 0;

  for (const record of records) {
    const rawStatus = record.fields.status;
    const status = leadStageFromStatus(typeof rawStatus === "string" ? rawStatus : undefined);
    statuses[status] += 1;
    if (isCustomerStatus(
      typeof record.fields.status === "string" ? record.fields.status : undefined,
      typeof record.fields.customerStatus === "string" ? record.fields.customerStatus : undefined,
    )) customers += 1;
  }

  return { people: records.length, customers, statuses };
}

export function isCustomerStatus(status?: string, customerStatus?: string) {
  return customerStatus?.trim().toLowerCase() === "customer"
    || ["won / customer", "won", "customer", "converted"].includes(status?.trim().toLowerCase() ?? "");
}

export function describePersonStatus(status?: string, customerStatus?: string) {
  const stage = status?.trim() ? leadStageFromStatus(status) : "";
  const kind = isCustomerStatus(status, customerStatus) ? "Customer" : "Lead";
  return stage ? `${kind} · ${stage}` : kind;
}

export function normalizePhoneNumber(phone: string): { tel: string; whatsapp: string } | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;

  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  if (!trimmed.startsWith("+")) {
    if (trimmed.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
    else if (!digits.startsWith("62") && digits.startsWith("8")) digits = `62${digits}`;
  }

  if (digits.length < 7 || digits.length > 15) return null;

  return { tel: `+${digits}`, whatsapp: digits };
}

export function leadStageFromStatus(status?: string): typeof leadStatuses[number] {
  switch (status?.trim().toLowerCase()) {
    case "contacted":
    case "first contact": return "First Contact";
    case "interested": return "Interested";
    case "follow up":
    case "follow-up":
    case "followup": return "Follow Up";
    case "negotiation":
    case "qualified": return "Negotiation";
    case "won":
    case "converted":
    case "won / customer":
    case "customer": return "Won / Customer";
    case "lost":
    case "lost / no deal": return "Lost / No Deal";
    case "new":
    case "":
    case undefined: return "New";
    default: return "New";
  }
}
