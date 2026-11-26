export type ModuleKey =
  | "workspaces" | "leads" | "contacts" | "companies" | "customers" | "tasks"
  | "calendar" | "activities" | "followups" | "pipeline" | "reports" | "importExport"
  | "trash" | "audit" | "database" | "settings" | "profile" | "users";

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

export interface CrmRepository {
  list(module: ModuleKey, includeDeleted?: boolean): Promise<LocalRecord[]>;
  create(module: ModuleKey, input: RecordInput): Promise<LocalRecord>;
  update(id: string, input: RecordInput): Promise<LocalRecord>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  permanentlyDelete(id: string): Promise<void>;
}
