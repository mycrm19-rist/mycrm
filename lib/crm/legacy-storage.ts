import type { LegacyCrmRecord } from "@/lib/supabase/crm-repository";

export type LegacyCrmCandidate = {
  record: LegacyCrmRecord | null;
  error?: string;
};

const legacyStorageKey = "mycrm-local-crm-v1";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toStringFields(value: unknown): Record<string, string> | null {
  if (!isObject(value)) return null;
  return Object.fromEntries(
    Object.entries(value).map(([key, fieldValue]) => [
      key,
      typeof fieldValue === "string" ? fieldValue : String(fieldValue ?? ""),
    ]),
  );
}

export function readLegacyCrmCandidates(): LegacyCrmCandidate[] {
  if (typeof window === "undefined") throw new Error("Legacy CRM data can only be read in a browser.");

  let serialized: string | null;
  try {
    serialized = window.localStorage.getItem(legacyStorageKey);
  } catch {
    throw new Error("Could not read the legacy CRM data from this browser.");
  }
  if (!serialized) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("Legacy CRM data is not valid JSON. The original browser data has been left unchanged.");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("Legacy CRM data has an unexpected format. The original browser data has been left unchanged.");
  }

  return parsed.map((value, index) => {
    if (!isObject(value)) return { record: null, error: `Legacy record ${index + 1} is not an object.` };

    const id = typeof value.id === "string" ? value.id : "";
    const moduleName = typeof value.module === "string" ? value.module : "";
    const name = typeof value.name === "string" ? value.name.trim() : "";
    const fields = toStringFields(value.fields);

    if (!id || !moduleName || !name || !fields) {
      return { record: null, error: `Legacy record ${index + 1} is missing required fields.` };
    }

    return {
      record: {
        id,
        module: moduleName,
        name,
        fields,
        createdAt: typeof value.createdAt === "string" ? value.createdAt : "",
        updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
        ...(typeof value.deletedAt === "string" ? { deletedAt: value.deletedAt } : {}),
      },
    };
  });
}
