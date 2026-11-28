"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Check, ChevronLeft, ChevronRight, CircleAlert, FileSpreadsheet, FileText, Image as ImageIcon, LoaderCircle, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { buildRecordInput, createPreviewRows, detectColumnMapping, importPreviewRows, refreshDuplicateReasons, updatePreviewRow, type ColumnMapping, type DuplicatePolicy, type ImportPreviewRow, type ImportTable } from "@/lib/crm/smart-import";
import { createCrmRecordsBatch, listCrmRecords } from "@/lib/supabase/crm-repository";
import type { LocalRecord } from "@/lib/crm/types";
import "./smart-import.css";

const previewPageSize = 50;
const allowedTypes = ".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png";
const mappingFields: Array<{ key: keyof ColumnMapping; label: string; required?: boolean }> = [
  { key: "name", label: "Nama", required: true },
  { key: "phone", label: "Nomor telepon", required: true },
  { key: "email", label: "Email" },
  { key: "company", label: "Perusahaan" },
  { key: "status", label: "Status" },
];

type Props = {
  workspaceId?: string | null;
  onImported: () => Promise<void>;
};

type ImportReport = {
  imported: number;
  failed: Array<{ sourceRow: number; message: string }>;
  skipped: number;
  duplicates: number;
  notAttempted: number;
  notAttemptedSourceRows: number[];
};

function fileTypeLabel(filename: string) {
  const extension = filename.split(".").pop()?.toLowerCase();
  return extension ? extension.toUpperCase() : "File";
}

function fileIcon(filename: string) {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return <FileText size={17} />;
  if (["jpg", "jpeg", "png"].includes(extension ?? "")) return <ImageIcon size={17} />;
  return <FileSpreadsheet size={17} />;
}

export default function SmartImport({ workspaceId, onImported }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const currentWorkspaceRef = useRef(workspaceId);
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<ImportTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({ name: "", phone: "", email: "", company: "", status: "" });
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [sourceRowCount, setSourceRowCount] = useState(0);
  const [removedSourceRows, setRemovedSourceRows] = useState<Set<number>>(new Set());
  const [policy, setPolicy] = useState<DuplicatePolicy>("skip");
  const [existingRecords, setExistingRecords] = useState<LocalRecord[]>([]);
  const [phase, setPhase] = useState<"idle" | "reading" | "ready" | "importing">("idle");
  const [readStatus, setReadStatus] = useState("");
  const [readProgress, setReadProgress] = useState(0);
  const [importProgress, setImportProgress] = useState({ attempted: 0, total: 0 });
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState("");
  const [previewPage, setPreviewPage] = useState(0);
  const [dragging, setDragging] = useState(false);

  currentWorkspaceRef.current = workspaceId;

  useEffect(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setFileName("");
    setTable(null);
    setRows([]);
    setSourceRowCount(0);
    setRemovedSourceRows(new Set());
    setExistingRecords([]);
    setReport(null);
    setError("");
    setPhase("idle");
    setReadStatus("");
  }, [workspaceId]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const validCount = useMemo(() => rows.filter(row => row.errors.length === 0).length, [rows]);
  const invalidCount = rows.length - validCount;
  const duplicateCount = useMemo(() => rows.filter(row => row.duplicateReasons.length > 0).length, [rows]);
  const selectedCount = rows.filter(row => row.selected && row.errors.length === 0).length;
  const pageCount = Math.max(1, Math.ceil(rows.length / previewPageSize));
  const visibleRows = rows.slice(previewPage * previewPageSize, (previewPage + 1) * previewPageSize);

  async function loadFile(file?: File) {
    if (!file) return;
    if (!workspaceId) {
      setError("Pilih workspace aktif sebelum membaca file.");
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setFileName(file.name);
    setTable(null);
    setRows([]);
    setSourceRowCount(0);
    setRemovedSourceRows(new Set());
    setReport(null);
    setError("");
    setPhase("reading");
    setReadStatus("Menyiapkan pembacaan lokal…");
    setReadProgress(0);
    setPreviewPage(0);

    try {
      const { parseImportFile } = await import("@/lib/crm/smart-import-files");
      const parsed = await parseImportFile(file, progress => {
        setReadStatus(progress.stage);
        if (typeof progress.progress === "number") setReadProgress(progress.progress);
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (currentWorkspaceRef.current !== workspaceId) throw new Error("Workspace aktif berubah. Pilih file kembali untuk memulai impor di workspace yang benar.");
      const existing = await listCrmRecords("leads", workspaceId);
      if (currentWorkspaceRef.current !== workspaceId) throw new Error("Workspace aktif berubah saat pemeriksaan duplikat. Silakan pilih file kembali.");
      const detectedMapping = detectColumnMapping(parsed.headers);
      setTable(parsed);
      setMapping(detectedMapping);
      setExistingRecords(existing);
      setSourceRowCount(parsed.rows.length);
      setRemovedSourceRows(new Set());
      setRows(createPreviewRows(parsed, detectedMapping, existing));
      setPolicy("skip");
      setPhase("ready");
      setReadStatus(parsed.usedOcr ? "Selesai dengan OCR lokal." : "Selesai diproses di browser.");
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") return;
      setError(reason instanceof Error ? reason.message : "File tidak dapat dibaca secara lokal.");
      setPhase("idle");
      setReadStatus("");
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    void loadFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void loadFile(event.dataTransfer.files[0]);
  }

  function updateMapping(key: keyof ColumnMapping, value: string) {
    if (!table) return;
    const nextMapping = { ...mapping, [key]: value };
    setMapping(nextMapping);
    setRows(createPreviewRows(table, nextMapping, existingRecords).filter(row => !removedSourceRows.has(row.sourceRow)));
    setPreviewPage(0);
  }

  function editRow(sourceRow: number, field: "name" | "phone" | "email" | "company" | "status", value: string) {
    setRows(current => refreshDuplicateReasons(
      updatePreviewRow(current, sourceRow, { [field]: value }),
      existingRecords,
    ));
  }

  function selectRow(sourceRow: number, selected: boolean) {
    setRows(current => current.map(row => row.sourceRow === sourceRow ? { ...row, selected } : row));
  }

  function removeRow(sourceRow: number) {
    setRemovedSourceRows(current => new Set(current).add(sourceRow));
    setRows(current => current.filter(row => row.sourceRow !== sourceRow));
    setPreviewPage(page => Math.min(page, Math.max(0, Math.ceil((rows.length - 1) / previewPageSize) - 1)));
  }

  function changeDuplicatePolicy(nextPolicy: DuplicatePolicy) {
    setPolicy(nextPolicy);
    setRows(current => current.map(row => ({
      ...row,
      selected: row.errors.length === 0 && (row.duplicateReasons.length === 0 || nextPolicy === "import"),
    })));
  }

  function cancelBeforeSave() {
    if (phase === "reading") controllerRef.current?.abort();
    setTable(null);
    setRows([]);
    setSourceRowCount(0);
    setRemovedSourceRows(new Set());
    setReport(null);
    setError("");
    setFileName("");
    setReadStatus("");
    setPhase("idle");
  }

  async function confirmImport(resumeSourceRows?: number[]) {
    if (!workspaceId || !table) {
      setError("Pilih workspace aktif dan baca file sebelum mengimpor.");
      return;
    }
    if (currentWorkspaceRef.current !== workspaceId) {
      setError("Workspace aktif berubah. Batalkan lalu baca file kembali.");
      return;
    }
    setError("");
    setPhase("importing");
    const previousReport = report;
    setImportProgress({ attempted: 0, total: 0 });
    try {
      const latestExisting = await listCrmRecords("leads", workspaceId);
      if (currentWorkspaceRef.current !== workspaceId) {
        throw new Error("Workspace aktif berubah saat memeriksa duplikat. Baris yang belum disimpan dapat dilanjutkan setelah memilih workspace yang benar.");
      }
      const checkedRows = refreshDuplicateReasons(rows, latestExisting);
      setExistingRecords(latestExisting);
      setRows(checkedRows);
      const resumeRows = resumeSourceRows ? new Set(resumeSourceRows) : null;
      const candidates = checkedRows.filter(row =>
        !row.errors.length
        && (resumeRows ? resumeRows.has(row.sourceRow) : row.selected)
        && (resumeRows
          ? !row.duplicateReasons.length
          : policy !== "skip" || !row.duplicateReasons.length),
      );
      if (!candidates.length) {
        const duplicateRows = checkedRows.filter(row =>
          (!resumeRows || resumeRows.has(row.sourceRow)) && row.duplicateReasons.length > 0,
        ).length;
        setReport({
          imported: previousReport?.imported ?? 0,
          failed: [],
          skipped: sourceRowCount - duplicateRows,
          duplicates: duplicateRows,
          notAttempted: 0,
          notAttemptedSourceRows: [],
        });
        setError("Tidak ada baris valid yang tersisa untuk dilanjutkan. Data yang sudah tersimpan terdeteksi sebagai duplikat.");
        setPhase("ready");
        return;
      }
      setImportProgress({ attempted: 0, total: candidates.length });
      const importItems = candidates.map(row => ({ row, input: buildRecordInput(row, table.headers, mapping, workspaceId) }));
      const result = await importPreviewRows(
        importItems,
        workspaceId,
        (inputs, targetWorkspaceId) => createCrmRecordsBatch("leads", inputs, targetWorkspaceId),
        (attempted, total) => setImportProgress({ attempted, total }),
        () => currentWorkspaceRef.current === workspaceId,
      );
      const importedRows = new Set(result.importedSourceRows);
      const importedRecords = candidates
        .filter(row => importedRows.has(row.sourceRow))
        .map(row => ({
          id: `imported-${row.sourceRow}`,
          module: "leads" as const,
          name: row.name,
          workspaceId,
          fields: buildRecordInput(row, table.headers, mapping, workspaceId).fields,
          createdAt: "",
          updatedAt: "",
        }));
      const updatedExistingRecords = [...latestExisting, ...importedRecords];
      setExistingRecords(updatedExistingRecords);
      setRows(current => refreshDuplicateReasons(current.map(row => (
        importedRows.has(row.sourceRow) ? { ...row, selected: false } : row
      )), updatedExistingRecords));
      setReport({
        imported: (previousReport?.imported ?? 0) + result.imported,
        failed: result.failed,
        skipped: sourceRowCount - candidates.length,
        duplicates: checkedRows.filter(row => row.duplicateReasons.length > 0).length,
        notAttempted: result.notAttempted,
        notAttemptedSourceRows: result.notAttemptedSourceRows,
      });
      await onImported();
      setPhase("ready");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impor gagal. Periksa baris dan coba lagi.");
      setPhase("ready");
    }
  }

  return <section className="smart-import" aria-labelledby="smart-import-title">
    <header className="smart-import-heading">
      <div>
        <span className="smart-import-eyebrow"><ShieldCheck size={14} /> PEMROSESAN LOKAL</span>
        <h2 id="smart-import-title">Smart Import</h2>
        <p>Impor data sebagai Leads ke workspace yang sedang aktif.</p>
      </div>
      {phase === "ready" && <button className="smart-import-quiet" type="button" onClick={cancelBeforeSave}><X size={15} /> Batalkan</button>}
    </header>

    <aside className="smart-import-privacy" aria-label="Informasi privasi">
      <ShieldCheck size={17} />
      <p><strong>Privasi Anda terlindungi.</strong> File dibaca di browser dan tidak diunggah atau disimpan ke Supabase Storage. Tidak ada OpenAI, Gemini, atau API AI eksternal. OCR memakai Tesseract.js di perangkat ini; browser dapat mengunduh worker/model OCR, tetapi isi dokumen tetap lokal. Hanya baris yang Anda pilih dan konfirmasi dikirim ke Supabase.</p>
    </aside>

    {error && <div className="smart-import-alert" role="alert"><CircleAlert size={16} />{error}</div>}

    {phase === "idle" && <div
      className={`smart-import-dropzone${dragging ? " is-dragging" : ""}`}
      onDragOver={event => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <div className="smart-import-upload-icon"><Upload size={23} /></div>
      <h3>Tarik file ke sini</h3>
      <p>File diproses hanya di browser Anda</p>
      <button className="primary-action" type="button" onClick={() => inputRef.current?.click()}><Upload size={15} /> Browse Files</button>
      <input ref={inputRef} className="smart-import-file-input" type="file" accept={allowedTypes} onChange={handleFileChange} />
      <small>Didukung: XLSX, XLS, CSV, PDF, JPG, JPEG, PNG · Maks. 20 MB · PDF maks. 20 halaman · maks. 10.000 baris</small>
    </div>}

    {phase === "reading" && <div className="smart-import-reading" role="status">
      <LoaderCircle size={20} className="smart-import-spinner" />
      <div><strong>{readStatus}</strong><span>{fileName}</span></div>
      <progress max={1} value={readProgress} aria-label="Progres pemrosesan file" />
      <button className="secondary-action" type="button" onClick={cancelBeforeSave}>Cancel</button>
    </div>}

    {phase !== "idle" && fileName && <div className="smart-import-file-meta">
      {fileIcon(fileName)}<strong title={fileName}>{fileName}</strong><span>{fileTypeLabel(fileName)}</span>
      {table && <span>{sourceRowCount.toLocaleString()} baris ditemukan{table.usedOcr ? " · OCR lokal" : ""}</span>}
    </div>}

    {(phase === "ready" || phase === "importing") && table && <>
      <div className="smart-import-mapping">
        <div className="smart-import-section-title"><div><h3>Pemetaan kolom</h3><p>Pastikan nama dan nomor telepon sesuai sebelum melanjutkan.</p></div></div>
        <div className="smart-import-mapping-grid">
          {mappingFields.map(field => <label className="form-field" key={field.key}>
            {field.label}{field.required && <span className="required-marker"> *</span>}
            <select value={mapping[field.key]} onChange={event => updateMapping(field.key, event.target.value)}>
              <option value="">— Tidak dipetakan —</option>
              {table.headers.map((header, index) => <option value={header} key={`${index}-${header}`}>{header}</option>)}
            </select>
          </label>)}
        </div>
        {(!mapping.name || !mapping.phone) && <p className="smart-import-mapping-warning" role="status">Mapping nama dan nomor telepon belum lengkap. Pilih kolom yang tepat atau edit data sebelum impor.</p>}
      </div>

      <div className="smart-import-summary-grid">
        <div><span>Baris ditemukan</span><strong>{sourceRowCount.toLocaleString()}</strong></div>
        <div><span>Valid</span><strong>{validCount.toLocaleString()}</strong></div>
        <div><span>Tidak valid</span><strong>{invalidCount.toLocaleString()}</strong></div>
        <div><span>Duplikat</span><strong>{duplicateCount.toLocaleString()}</strong></div>
      </div>

      <div className="smart-import-duplicates">
        <label className="form-field">Penanganan duplikat
          <select value={policy} onChange={event => changeDuplicatePolicy(event.target.value as DuplicatePolicy)}>
            <option value="skip">Skip Duplicate (default)</option>
            <option value="import">Import New Records (tanpa menimpa data lama)</option>
            <option value="review">Review Manually</option>
          </select>
        </label>
        <p>Duplikat diperiksa berdasarkan nomor telepon ternormalisasi atau email. Nama yang sama saja tidak dianggap duplikat.</p>
      </div>

      <div className="smart-import-preview-heading">
        <div><h3>Preview data</h3><p>{selectedCount.toLocaleString()} baris dipilih untuk impor</p></div>
        <div className="smart-import-page-controls">
          <button type="button" className="secondary-action" aria-label="Halaman sebelumnya" disabled={previewPage === 0} onClick={() => setPreviewPage(page => page - 1)}><ChevronLeft size={15} /></button>
          <span>{previewPage + 1} / {pageCount}</span>
          <button type="button" className="secondary-action" aria-label="Halaman berikutnya" disabled={previewPage >= pageCount - 1} onClick={() => setPreviewPage(page => page + 1)}><ChevronRight size={15} /></button>
        </div>
      </div>

      <div className="smart-import-table-wrap">
        <table className="smart-import-table">
          <thead><tr><th>Pilih</th><th>Nama</th><th>Nomor Telepon</th><th>Email</th><th>Perusahaan</th><th>Status</th><th>Keterangan validasi</th><th>Aksi</th></tr></thead>
          <tbody>{visibleRows.map(row => {
            const duplicate = row.duplicateReasons.length > 0;
            const selectable = row.errors.length === 0 && (policy !== "skip" || !duplicate);
            return <tr key={row.sourceRow} className={row.errors.length ? "is-invalid" : duplicate ? "is-duplicate" : ""}>
              <td><input type="checkbox" aria-label={`Pilih baris ${row.sourceRow}`} checked={row.selected} disabled={!selectable || phase === "importing"} onChange={event => selectRow(row.sourceRow, event.target.checked)} /></td>
              <td><input aria-label={`Nama baris ${row.sourceRow}`} value={row.name} onChange={event => editRow(row.sourceRow, "name", event.target.value)} disabled={phase === "importing"} /></td>
              <td><input aria-label={`Nomor telepon baris ${row.sourceRow}`} value={row.phone} onChange={event => editRow(row.sourceRow, "phone", event.target.value)} disabled={phase === "importing"} /></td>
              <td><input aria-label={`Email baris ${row.sourceRow}`} value={row.email} onChange={event => editRow(row.sourceRow, "email", event.target.value)} disabled={phase === "importing"} /></td>
              <td><input aria-label={`Perusahaan baris ${row.sourceRow}`} value={row.company} onChange={event => editRow(row.sourceRow, "company", event.target.value)} disabled={phase === "importing"} /></td>
              <td>{row.status || "New"}</td>
              <td>{row.errors.length ? row.errors.join(" ") : duplicate ? row.duplicateReasons.join(" ") : "Valid"}</td>
              <td><button type="button" className="smart-import-delete" aria-label={`Hapus baris ${row.sourceRow}`} disabled={phase === "importing"} onClick={() => removeRow(row.sourceRow)}><Trash2 size={15} /></button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="smart-import-empty">Semua baris telah dihapus dari daftar impor.</p>}

      {phase === "importing" && <div className="smart-import-progress" role="status">
        <div><strong>Mengimpor data…</strong><span>{importProgress.attempted} / {importProgress.total}</span></div>
        <progress max={Math.max(importProgress.total, 1)} value={importProgress.attempted} aria-label="Progres impor" />
      </div>}
      <footer className="smart-import-actions">
        <button type="button" className="secondary-action" onClick={cancelBeforeSave} disabled={phase === "importing"}>Cancel</button>
        <button type="button" className="primary-action" onClick={() => void confirmImport()} disabled={phase === "importing" || selectedCount === 0}>
          {phase === "importing" ? <LoaderCircle size={15} className="smart-import-spinner" /> : <Check size={15} />}
          {phase === "importing" ? "Mengimpor…" : `Confirm Import (${selectedCount})`}
        </button>
      </footer>
    </>}

    {report && <section className="smart-import-report" aria-label="Ringkasan hasil impor">
      <h3>Ringkasan hasil import</h3>
      <div>{[
        ["Berhasil", report.imported],
        ["Gagal", report.failed.length],
        ["Dilewati", report.skipped],
        ["Duplikat", report.duplicates],
        ["Belum diproses", report.notAttempted],
      ].map(([label, count]) => <span className="smart-import-report-stat" key={label}>
        <span>{label}</span><strong>{count}</strong>
      </span>)}</div>
      {report.failed.length > 0 && <details>
        <summary>Baris gagal ({report.failed.length})</summary>
        <ul>{report.failed.slice(0, 30).map(failure => <li key={`${failure.sourceRow}-${failure.message}`}>Baris {failure.sourceRow}: {failure.message}</li>)}</ul>
        {report.failed.length > 30 && <p>{report.failed.length - 30} baris gagal lainnya.</p>}
      </details>}
      {(report.failed.length > 0 || report.notAttemptedSourceRows.length > 0) && phase === "ready" && <button
        type="button"
        className="secondary-action"
        onClick={() => void confirmImport([
          ...report.failed.map(failure => failure.sourceRow),
          ...report.notAttemptedSourceRows,
        ])}
      >
        Lanjutkan baris yang belum berhasil
      </button>}
      {report.notAttempted > 0 && <p>Workspace aktif berubah saat impor. Baris yang belum diproses tidak dikirim.</p>}
      <p>Jika halaman terputus, pilih ulang file yang sama. Kontak yang sudah tersimpan akan terdeteksi sebagai duplikat sebelum melanjutkan.</p>
    </section>}

    {phase === "idle" && <div className="smart-import-types">{["XLSX / XLS", "CSV", "PDF", "JPG / JPEG / PNG"].map(type => <span key={type}>{type}</span>)}</div>}
  </section>;
}
