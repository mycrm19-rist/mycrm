import type { CrmRepository, LocalRecord, ModuleKey, RecordInput } from "./types";

const STORAGE_KEY = "mycrm-local-crm-v1";

function readRecords(): LocalRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value) ? value as LocalRecord[] : [];
  } catch {
    throw new Error("Browser storage is unavailable or contains unreadable CRM data.");
  }
}

function writeRecords(records: LocalRecord[]) {
  if (typeof window === "undefined") throw new Error("Local CRM storage is only available in a browser.");
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    throw new Error("Could not save this change in browser storage. Check available storage space and privacy settings.");
  }
}

export const localCrmRepository: CrmRepository = {
  async list(module: ModuleKey, includeDeleted = false) {
    return readRecords().filter(record => record.module === module && (includeDeleted || !record.deletedAt));
  },
  async create(module: ModuleKey, input: RecordInput) {
    const now = new Date().toISOString();
    const record: LocalRecord = { ...input, id: crypto.randomUUID(), module, createdAt: now, updatedAt: now };
    writeRecords([...readRecords(), record]);
    return record;
  },
  async update(id: string, input: RecordInput) {
    const records = readRecords();
    const index = records.findIndex(record => record.id === id);
    if (index < 0) throw new Error("This local record could not be found.");
    const updated = { ...records[index], ...input, updatedAt: new Date().toISOString() };
    records[index] = updated;
    writeRecords(records);
    return updated;
  },
  async softDelete(id: string) {
    const records = readRecords();
    const index = records.findIndex(record => record.id === id);
    if (index < 0) throw new Error("This local record could not be found.");
    records[index] = { ...records[index], deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    writeRecords(records);
  },
  async restore(id: string) {
    const records = readRecords();
    const index = records.findIndex(record => record.id === id);
    if (index < 0) throw new Error("This local record could not be found.");
    const { deletedAt: _deletedAt, ...record } = records[index];
    records[index] = { ...record, updatedAt: new Date().toISOString() };
    writeRecords(records);
  },
  async permanentlyDelete(id: string) {
    writeRecords(readRecords().filter(record => record.id !== id));
  },
};
