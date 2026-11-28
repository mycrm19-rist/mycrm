import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseCsvText, parseSpreadsheet, extractOcrText, extractPdfText } from "./smart-import-files.ts";
import {
  buildRecordInput,
  createPreviewRows,
  detectColumnMapping,
  importPreviewRows,
  normalizePhone,
} from "./smart-import.ts";

function record(fields) {
  return {
    id: `record-${fields.phone ?? fields.email}`,
    module: "leads",
    name: fields.name ?? "Existing contact",
    workspaceId: "workspace-1",
    fields,
    createdAt: "",
    updatedAt: "",
  };
}

function spreadsheetBuffer(bookType) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Full Name", "Mobile", "Email", "Company"],
    ["Ayu Putri", "0812 3456 7890", "ayu@example.id", "Contoh"],
  ]), "Contacts");
  return XLSX.write(workbook, { type: "array", bookType });
}

test("parses CSV with quoted commas and maps Indonesian/English headers", () => {
  const parsed = parseCsvText('Nama,No HP,Perusahaan\n"Ayu Putri",081234567890,"Toko, Bandung"');
  assert.deepEqual(parsed.headers, ["Nama", "No HP", "Perusahaan"]);
  assert.deepEqual(parsed.rows[0], ["Ayu Putri", "081234567890", "Toko, Bandung"]);
  assert.deepEqual(detectColumnMapping(parsed.headers), {
    name: "Nama",
    phone: "No HP",
    email: "",
    company: "Perusahaan",
    status: "",
  });
});

test("parses XLSX workbooks", () => {
  const parsed = parseSpreadsheet(spreadsheetBuffer("xlsx"));
  assert.deepEqual(parsed.rows[0], ["Ayu Putri", "0812 3456 7890", "ayu@example.id", "Contoh"]);
});

test("parses legacy XLS workbooks", () => {
  const parsed = parseSpreadsheet(spreadsheetBuffer("biff8"));
  assert.deepEqual(parsed.rows[0], ["Ayu Putri", "0812 3456 7890", "ayu@example.id", "Contoh"]);
});

test("extracts PDF text rows with positional columns", async () => {
  const page = {
    getTextContent: async () => ({
      items: [
        { str: "Name", transform: [1, 0, 0, 1, 10, 700] },
        { str: "Phone", transform: [1, 0, 0, 1, 200, 700] },
        { str: "Ayu Putri", transform: [1, 0, 0, 1, 10, 680] },
        { str: "081234567890", transform: [1, 0, 0, 1, 200, 680] },
      ],
    }),
  };
  const parsed = await extractPdfText({ numPages: 1, getPage: async () => page });
  assert.deepEqual(parsed.headers, ["Name", "Phone"]);
  assert.deepEqual(parsed.rows, [["Ayu Putri", "081234567890"]]);
});

test("extracts OCR text into contact data without inventing phone numbers", () => {
  const parsed = extractOcrText("Ayu Putri, +62 812-3456-7890, ayu@example.id\nNo number here");
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0][0], "Ayu Putri");
  assert.equal(parsed.rows[0][1], "+62 812-3456-7890");
  assert.equal(parsed.rows[0][2], "ayu@example.id");
});

test("normalizes Indonesian phone prefixes and detects duplicate phones or emails, not names", () => {
  assert.equal(normalizePhone("0812 3456 7890"), normalizePhone("+62 812-3456-7890"));
  assert.equal(normalizePhone("0812 3456 7890"), normalizePhone("0062 812 3456 7890"));
  const table = {
    headers: ["Name", "Phone", "Email"],
    rows: [
      ["Ayu", "+62 812-3456-7890", ""],
      ["Budi", "081234567890", ""],
      ["Ayu", "081299998888", ""],
      ["Sari", "081277776666", "AYU@example.id"],
    ],
  };
  const previews = createPreviewRows(table, detectColumnMapping(table.headers), [
    record({ phone: "0812 3456 7890" }),
    record({ email: "ayu@example.id" }),
  ]);
  assert.equal(previews[0].duplicateReasons.length, 1);
  assert.equal(previews[1].duplicateReasons.length, 1);
  assert.equal(previews[2].duplicateReasons.length, 0);
  assert.equal(previews[3].duplicateReasons.length, 1);
});

test("marks missing name, invalid phone, and malformed email as invalid", () => {
  const table = {
    headers: ["Client", "WhatsApp", "Email"],
    rows: [
      ["", "081234567890", ""],
      ["Ayu", "unknown", ""],
      ["Budi", "081234567891", "not-an-email"],
    ],
  };
  const previews = createPreviewRows(table, detectColumnMapping(table.headers), []);
  assert.deepEqual(previews.map(row => row.errors.length), [1, 1, 1]);
  assert.equal(previews.some(row => row.selected), false);
});

test("builds a lead input with a default New status and preserves additional fields", () => {
  const table = { headers: ["Name", "Phone", "Source"], rows: [["Ayu", "081234567890", "Referral"]] };
  const mapping = detectColumnMapping(table.headers);
  const [preview] = createPreviewRows(table, mapping, []);
  const input = buildRecordInput(preview, table.headers, mapping, "workspace-1");
  assert.deepEqual(input, {
    name: "Ayu",
    fields: { Source: "Referral", phone: "081234567890", status: "New" },
    workspaceId: "workspace-1",
  });
});

test("imports in awaited batches, preserves workspace isolation, and reports partial failures", async () => {
  const table = { headers: ["Name", "Phone"], rows: [["Ayu", "081234567890"], ["Budi", "081234567891"]] };
  const mapping = detectColumnMapping(table.headers);
  const previews = createPreviewRows(table, mapping, []);
  const calls = [];
  const result = await importPreviewRows(
    previews.map(row => ({ row, input: buildRecordInput(row, table.headers, mapping, "workspace-active") })),
    "workspace-active",
    async (inputs, workspaceId) => {
      calls.push({ inputs, workspaceId });
      if (inputs.some(input => input.name === "Budi")) throw new Error("Row insert failed");
    },
  );
  assert.equal(result.imported, 1);
  assert.deepEqual(result.importedSourceRows, [2]);
  assert.deepEqual(result.failed.map(item => item.sourceRow), [3]);
  assert.equal(result.notAttempted, 0);
  assert.equal(calls.every(call => call.workspaceId === "workspace-active"
    && call.inputs.every(input => input.workspaceId === "workspace-active")), true);
});

test("uses batches of at most 100 and waits for each batch before continuing", async () => {
  const table = {
    headers: ["Name", "Phone"],
    rows: Array.from({ length: 225 }, (_, index) => [`Contact ${index}`, `0812${String(index).padStart(7, "0")}`]),
  };
  const mapping = detectColumnMapping(table.headers);
  const previews = createPreviewRows(table, mapping, []);
  const batchSizes = [];
  let activeWrites = 0;
  const result = await importPreviewRows(
    previews.map(row => ({ row, input: buildRecordInput(row, table.headers, mapping, "workspace-active") })),
    "workspace-active",
    async inputs => {
      activeWrites++;
      assert.equal(activeWrites, 1);
      batchSizes.push(inputs.length);
      await new Promise(resolve => setTimeout(resolve, 1));
      activeWrites--;
    },
  );
  assert.deepEqual(batchSizes, [100, 100, 25]);
  assert.equal(result.imported, 225);
  assert.equal(result.failed.length, 0);
});

test("splits a rejected batch to isolate failed rows and retains pending source rows", async () => {
  const table = {
    headers: ["Name", "Phone"],
    rows: Array.from({ length: 5 }, (_, index) => [`Contact ${index}`, `0812${String(index).padStart(7, "0")}`]),
  };
  const mapping = detectColumnMapping(table.headers);
  const previews = createPreviewRows(table, mapping, []);
  let shouldContinue = true;
  const result = await importPreviewRows(
    previews.map(row => ({ row, input: buildRecordInput(row, table.headers, mapping, "workspace-active") })),
    "workspace-active",
    async inputs => {
      if (inputs.some(input => input.name === "Contact 2")) throw new Error("Row insert failed");
    },
    undefined,
    () => shouldContinue,
  );
  assert.equal(result.imported, 4);
  assert.deepEqual(result.failed.map(item => item.sourceRow), [4]);
  assert.equal(result.notAttempted, 0);

  shouldContinue = false;
  const interrupted = await importPreviewRows(
    previews.map(row => ({ row, input: buildRecordInput(row, table.headers, mapping, "workspace-active") })),
    "workspace-active",
    async () => assert.fail("Should not write after the workspace changes"),
    undefined,
    () => shouldContinue,
  );
  assert.equal(interrupted.notAttempted, 5);
  assert.deepEqual(interrupted.notAttemptedSourceRows, [2, 3, 4, 5, 6]);
});

test("refuses batch writes without a workspace", async () => {
  await assert.rejects(importPreviewRows([], "", async () => undefined), /workspace aktif/);
});
