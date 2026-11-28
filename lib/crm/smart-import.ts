import type { LocalRecord, RecordInput } from "@/lib/crm/types";

export const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 10_000;
export const MAX_PDF_PAGES = 20;
export const IMPORT_BATCH_SIZE = 100;

export type ImportTable = {
  headers: string[];
  rows: string[][];
  usedOcr?: boolean;
};

export type ColumnMapping = {
  name: string;
  phone: string;
  email: string;
  company: string;
  status: string;
};

export type ImportPreviewRow = {
  sourceRow: number;
  sourceValues: string[];
  name: string;
  phone: string;
  email: string;
  company: string;
  status: string;
  errors: string[];
  duplicateReasons: string[];
  selected: boolean;
};

export type DuplicatePolicy = "skip" | "import" | "review";

const aliases: Record<keyof ColumnMapping, string[]> = {
  name: ["nama", "name", "fullname", "customername", "contactperson", "client"],
  phone: ["phone", "mobile", "telephone", "nohp", "nomorhp", "nomortelepon", "whatsapp", "wa"],
  email: ["email", "emailaddress", "mail"],
  company: ["company", "business", "companyname", "businessname", "perusahaan"],
  status: ["status", "leadstatus", "stage"],
};

function normalizedHeader(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = { name: "", phone: "", email: "", company: "", status: "" };
  for (const key of Object.keys(aliases) as Array<keyof ColumnMapping>) {
    const header = headers.find(value => aliases[key].includes(normalizedHeader(value)));
    if (header) mapping[key] = header;
  }
  return mapping;
}

export function normalizePhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0062")) digits = `62${digits.slice(4)}`;
  else if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  return digits;
}

function normalizedEmail(value: string) {
  return value.trim().toLowerCase();
}

function rowErrors(row: Pick<ImportPreviewRow, "name" | "phone" | "email">) {
  const errors: string[] = [];
  if (!row.name.trim()) errors.push("Nama wajib diisi.");
  const digits = normalizePhone(row.phone);
  if (digits.length < 7 || digits.length > 15) errors.push("Nomor telepon harus memiliki 7–15 digit.");
  if (row.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim())) errors.push("Format email tidak valid.");
  return errors;
}

export function createPreviewRows(
  table: ImportTable,
  mapping: ColumnMapping,
  existingRecords: LocalRecord[],
): ImportPreviewRow[] {
  const indexes = Object.fromEntries(
    (Object.keys(mapping) as Array<keyof ColumnMapping>).map(key => [
      key,
      mapping[key] ? table.headers.indexOf(mapping[key]) : -1,
    ]),
  ) as Record<keyof ColumnMapping, number>;

  const seenPhones = new Set(
    existingRecords.map(record => normalizePhone(record.fields.phone ?? record.fields.whatsapp ?? "")).filter(Boolean),
  );
  const seenEmails = new Set(
    existingRecords.map(record => normalizedEmail(record.fields.email ?? "")).filter(Boolean),
  );

  return table.rows.map((sourceValues, index) => {
    const value = (key: keyof ColumnMapping) => {
      const columnIndex = indexes[key];
      return columnIndex < 0 ? "" : String(sourceValues[columnIndex] ?? "").trim();
    };
    const row: ImportPreviewRow = {
      sourceRow: index + 2,
      sourceValues,
      name: value("name"),
      phone: value("phone"),
      email: value("email"),
      company: value("company"),
      status: value("status"),
      errors: [],
      duplicateReasons: [],
      selected: false,
    };
    row.errors = rowErrors(row);
    const phone = normalizePhone(row.phone);
    const email = normalizedEmail(row.email);
    if (phone && seenPhones.has(phone)) row.duplicateReasons.push("Nomor telepon sudah ada atau muncul lebih dari sekali.");
    if (email && seenEmails.has(email)) row.duplicateReasons.push("Email sudah ada atau muncul lebih dari sekali.");
    if (!row.errors.length && !row.duplicateReasons.length) row.selected = true;
    if (phone) seenPhones.add(phone);
    if (email) seenEmails.add(email);
    return row;
  });
}

export function updatePreviewRow(
  rows: ImportPreviewRow[],
  sourceRow: number,
  update: Partial<Pick<ImportPreviewRow, "name" | "phone" | "email" | "company" | "status" | "selected">>,
) {
  return rows.map(row => {
    if (row.sourceRow !== sourceRow) return row;
    const updated = { ...row, ...update };
    updated.errors = rowErrors(updated);
    if (updated.errors.length) updated.selected = false;
    return updated;
  });
}

export function refreshDuplicateReasons(rows: ImportPreviewRow[], existingRecords: LocalRecord[]) {
  const seenPhones = new Set(
    existingRecords.map(record => normalizePhone(record.fields.phone ?? record.fields.whatsapp ?? "")).filter(Boolean),
  );
  const seenEmails = new Set(
    existingRecords.map(record => normalizedEmail(record.fields.email ?? "")).filter(Boolean),
  );
  return rows.map(row => {
    const duplicateReasons: string[] = [];
    const phone = normalizePhone(row.phone);
    const email = normalizedEmail(row.email);
    if (phone && seenPhones.has(phone)) duplicateReasons.push("Nomor telepon sudah ada atau muncul lebih dari sekali.");
    if (email && seenEmails.has(email)) duplicateReasons.push("Email sudah ada atau muncul lebih dari sekali.");
    if (phone) seenPhones.add(phone);
    if (email) seenEmails.add(email);
    return { ...row, duplicateReasons };
  });
}

export function buildRecordInput(
  row: ImportPreviewRow,
  headers: string[],
  mapping: ColumnMapping,
  workspaceId: string,
): RecordInput {
  const mappedHeaders = new Set(Object.values(mapping).filter(Boolean).map(normalizedHeader));
  const fields: Record<string, string> = {};
  headers.forEach((header, index) => {
    const key = header.trim();
    const normalized = normalizedHeader(key);
    const value = String(row.sourceValues[index] ?? "").trim();
    if (!key || !value || mappedHeaders.has(normalized) || ["workspaceid", "workspace_id"].includes(normalized)) return;
    fields[key] = value;
  });

  fields.phone = row.phone.trim();
  if (row.email.trim()) fields.email = row.email.trim();
  if (row.company.trim()) fields.company = row.company.trim();
  fields.status = row.status.trim() || "New";

  return { name: row.name.trim(), fields, workspaceId };
}

export type BatchImportResult = {
  imported: number;
  importedSourceRows: number[];
  failed: Array<{ sourceRow: number; message: string }>;
  attempted: number;
  notAttempted: number;
  notAttemptedSourceRows: number[];
};

export async function importPreviewRows(
  rows: Array<{ row: ImportPreviewRow; input: RecordInput }>,
  workspaceId: string,
  createRecords: (inputs: RecordInput[], workspaceId: string) => Promise<unknown>,
  onProgress?: (attempted: number, total: number) => void,
  shouldContinue: () => boolean = () => true,
): Promise<BatchImportResult> {
  if (!workspaceId) throw new Error("Pilih workspace aktif sebelum mengimpor.");
  const result: BatchImportResult = {
    imported: 0,
    importedSourceRows: [],
    failed: [],
    attempted: 0,
    notAttempted: 0,
    notAttemptedSourceRows: [],
  };

  for (let offset = 0; offset < rows.length; offset += IMPORT_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + IMPORT_BATCH_SIZE);
    const processBatch = async (items: typeof batch): Promise<boolean> => {
      if (!shouldContinue()) {
        result.notAttemptedSourceRows.push(...items.map(item => item.row.sourceRow));
        return false;
      }

      try {
        await createRecords(items.map(item => item.input), workspaceId);
        result.imported += items.length;
        result.attempted += items.length;
        result.importedSourceRows.push(...items.map(item => item.row.sourceRow));
        onProgress?.(result.attempted, rows.length);
        return true;
      } catch (reason) {
        if (items.length === 1) {
          result.attempted++;
          result.failed.push({
            sourceRow: items[0].row.sourceRow,
            message: reason instanceof Error ? reason.message : "Record gagal disimpan.",
          });
          onProgress?.(result.attempted, rows.length);
          return true;
        }

        const midpoint = Math.ceil(items.length / 2);
        if (!await processBatch(items.slice(0, midpoint))) {
          result.notAttemptedSourceRows.push(...items.slice(midpoint).map(item => item.row.sourceRow));
          return false;
        }
        return processBatch(items.slice(midpoint));
      }
    };

    if (!await processBatch(batch)) {
      result.notAttemptedSourceRows.push(...rows.slice(offset + batch.length).map(item => item.row.sourceRow));
      break;
    }
  }
  result.notAttempted = result.notAttemptedSourceRows.length;
  return result;
}
