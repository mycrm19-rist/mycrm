export type ModuleKey =
  | "workspaces" | "leads" | "contacts" | "companies" | "customers" | "tasks"
  | "calendar" | "activities" | "followups" | "pipeline" | "reports" | "importExport"
  | "trash" | "audit" | "database" | "settings" | "profile" | "users" | "customer360";

export const crmDataModules = [
  "leads", "contacts", "companies", "customers", "tasks", "calendar",
  "activities", "followups", "pipeline", "settings", "profile", "users",
] as const;

export type CrmDataModule = typeof crmDataModules[number];

export function isCrmDataModule(value: string): value is CrmDataModule {
  return crmDataModules.some(module => module === value);
}

export type LocalRecord = {
  id: string;
  module: ModuleKey;
  name: string;
  workspaceId?: string;
  fields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type RecordInput = Pick<LocalRecord, "name" | "workspaceId" | "fields">;
