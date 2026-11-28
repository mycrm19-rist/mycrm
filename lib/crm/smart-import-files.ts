import Papa from "papaparse";
import * as XLSX from "xlsx";
import { createWorker, type Worker } from "tesseract.js";
import {
  detectColumnMapping,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  MAX_PDF_PAGES,
  type ImportTable,
} from "./smart-import.ts";

const supportedExtensions = new Set(["xlsx", "xls", "csv", "pdf", "jpg", "jpeg", "png"]);
const phonePattern = /(?:\+|00)?\d[\d\s().-]{5,}\d/g;

export type FileReadProgress = { stage: string; progress?: number };

function extensionOf(filename: string) {
  return filename.split(".").pop()?.toLowerCase() ?? "";
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Import dibatalkan.", "AbortError");
}

function normalizeCell(value: unknown) {
  return value == null ? "" : String(value).trim();
}

export function normalizeTable(rows: unknown[][]): ImportTable {
  const nonEmptyRows = rows
    .map(row => row.map(normalizeCell))
    .filter(row => row.some(value => value !== ""));
  if (nonEmptyRows.length < 2) throw new Error("File harus memiliki baris header dan setidaknya satu baris data.");

  const headers = nonEmptyRows[0].map((value, index) => value.replace(/^\uFEFF/, "") || `Kolom ${index + 1}`);
  const dataRows = nonEmptyRows.slice(1).map(row => headers.map((_, index) => row[index] ?? ""));
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new Error(`File berisi lebih dari ${MAX_IMPORT_ROWS.toLocaleString()} baris. Pecah file menjadi beberapa bagian.`);
  }
  return { headers, rows: dataRows };
}

export function parseCsvText(text: string): ImportTable {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy", dynamicTyping: false });
  if (result.errors.some(error => error.type === "Quotes")) {
    throw new Error(`CSV tidak dapat dibaca: ${result.errors[0].message}`);
  }
  return normalizeTable(result.data);
}

export function parseSpreadsheet(buffer: ArrayBuffer): ImportTable {
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) throw new Error("File spreadsheet tidak memiliki worksheet.");
  const sheet = workbook.Sheets[firstSheet];
  return normalizeTable(XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  }));
}

type PdfTextItem = { str?: string; transform?: number[] };
type PdfPage = {
  getTextContent: () => Promise<{ items: PdfTextItem[] }>;
  getViewport: (options: { scale: number }) => { width: number; height: number };
  render: (options: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
};
type PdfDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPage>;
  destroy?: () => Promise<void>;
};

function splitPdfLines(items: PdfTextItem[]) {
  const textItems = items
    .filter(item => typeof item.str === "string" && item.str.trim())
    .map(item => ({ text: item.str!.trim(), x: item.transform?.[4] ?? 0, y: item.transform?.[5] ?? 0 }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Array<typeof textItems> = [];
  for (const item of textItems) {
    const current = lines.find(line => Math.abs(line[0].y - item.y) <= 3);
    if (current) current.push(item);
    else lines.push([item]);
  }
  return lines.map(line => {
    line.sort((a, b) => a.x - b.x);
    return line.reduce((output, item, index) => {
      if (!index) return item.text;
      const gap = item.x - line[index - 1].x;
      return `${output}${gap > 28 ? "\t" : " "}${item.text}`;
    }, "");
  }).filter(Boolean);
}

function contactRowsFromLines(lines: string[]): ImportTable {
  const firstLine = lines[0]?.split("\t").map(value => value.trim()) ?? [];
  const detected = detectColumnMapping(firstLine);
  if (detected.name && detected.phone) {
    const table = normalizeTable([firstLine, ...lines.slice(1).map(line => line.split("\t"))]);
    return table;
  }

  const headers = ["Name", "Phone", "Email", "Company"];
  const rows: string[][] = [];
  for (const line of lines) {
    const email = line.match(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/)?.[0] ?? "";
    const phone = Array.from(line.matchAll(phonePattern), match => match[0])
      .find(value => value.replace(/\D/g, "").length >= 7 && value.replace(/\D/g, "").length <= 15) ?? "";
    if (!phone) continue;
    const name = line
      .replace(phone, " ")
      .replace(email, " ")
      .replace(/(?:name|nama|phone|mobile|telephone|whatsapp|wa|email|company|perusahaan)\s*[:=-]?/gi, " ")
      .replace(/[\t,;|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    rows.push([name, phone, email, ""]);
  }
  if (rows.length) return { headers, rows };

  return {
    headers: ["Document text"],
    rows: lines.map(line => [line]),
  };
}

export async function extractPdfText(document: PdfDocument, signal?: AbortSignal): Promise<ImportTable> {
  const lines: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    throwIfAborted(signal);
    const page = await document.getPage(pageNumber);
    lines.push(...splitPdfLines((await page.getTextContent()).items));
  }
  const table = contactRowsFromLines(lines);
  if (table.rows.length > MAX_IMPORT_ROWS) {
    throw new Error(`PDF berisi lebih dari ${MAX_IMPORT_ROWS.toLocaleString()} baris hasil ekstraksi.`);
  }
  return table;
}

export function extractOcrText(text: string): ImportTable {
  const table = contactRowsFromLines(text.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  if (table.rows.length > MAX_IMPORT_ROWS) {
    throw new Error(`OCR menghasilkan lebih dari ${MAX_IMPORT_ROWS.toLocaleString()} baris.`);
  }
  return table;
}

async function createOcrWorker(onProgress?: (progress: FileReadProgress) => void) {
  return createWorker(["eng", "ind"], undefined, {
    workerPath: new URL("tesseract.js/dist/worker.min.js", import.meta.url).toString(),
    logger: message => onProgress?.({ stage: "OCR lokal: memuat model bahasa", progress: message.progress }),
  });
}

async function recognizeImage(
  image: HTMLCanvasElement,
  worker: Worker,
  signal?: AbortSignal,
) {
  throwIfAborted(signal);
  const result = await worker.recognize(image);
  throwIfAborted(signal);
  return extractOcrText(result.data.text);
}

function renderImageToCanvas(image: ImageBitmap) {
  const maxDimension = 2000;
  const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Browser tidak dapat menyiapkan kanvas untuk OCR.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function parseImage(file: File, onProgress?: (progress: FileReadProgress) => void, signal?: AbortSignal) {
  throwIfAborted(signal);
  const bitmap = await createImageBitmap(file);
  let worker: Worker | undefined;
  const abortWorker = () => { void worker?.terminate(); };
  signal?.addEventListener("abort", abortWorker, { once: true });
  try {
    const canvas = renderImageToCanvas(bitmap);
    worker = await createOcrWorker(onProgress);
    onProgress?.({ stage: "OCR lokal: membaca gambar", progress: 0 });
    const table = await recognizeImage(canvas, worker, signal);
    canvas.width = 0;
    canvas.height = 0;
    return { ...table, usedOcr: true };
  } finally {
    signal?.removeEventListener("abort", abortWorker);
    bitmap.close();
    await worker?.terminate();
  }
}

async function parsePdf(file: File, onProgress?: (progress: FileReadProgress) => void, signal?: AbortSignal) {
  throwIfAborted(signal);
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });
  const pdfDocument = await loadingTask.promise as unknown as PdfDocument;
  if (pdfDocument.numPages > MAX_PDF_PAGES) {
    await pdfDocument.destroy?.();
    throw new Error(`PDF dibatasi hingga ${MAX_PDF_PAGES} halaman agar browser tetap responsif.`);
  }
  try {
    onProgress?.({ stage: "Membaca teks PDF secara lokal", progress: 0 });
    const textTable = await extractPdfText(pdfDocument, signal);
    const mapping = detectColumnMapping(textTable.headers);
    const hasContactRows = Boolean(mapping.name && mapping.phone && textTable.rows.length);
    if (hasContactRows || textTable.headers[0] !== "Document text") return textTable;

    const worker = await createOcrWorker(onProgress);
    const abortWorker = () => { void worker.terminate(); };
    signal?.addEventListener("abort", abortWorker, { once: true });
    const rows: string[][] = [];
    try {
      for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
        throwIfAborted(signal);
        onProgress?.({ stage: `OCR lokal: halaman ${pageNumber}/${pdfDocument.numPages}`, progress: (pageNumber - 1) / pdfDocument.numPages });
        const page = await pdfDocument.getPage(pageNumber);
        const originalViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(1.5, 2000 / Math.max(originalViewport.width, originalViewport.height));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Browser tidak dapat menyiapkan kanvas PDF untuk OCR.");
        await page.render({ canvasContext: context, viewport }).promise;
        const pageTable = await recognizeImage(canvas, worker, signal);
        if (pageTable.headers[0] !== "Document text") rows.push(...pageTable.rows);
        canvas.width = 0;
        canvas.height = 0;
      }
    } finally {
      signal?.removeEventListener("abort", abortWorker);
      await worker.terminate();
    }
    if (!rows.length) return textTable;
    if (rows.length > MAX_IMPORT_ROWS) {
      throw new Error(`PDF menghasilkan lebih dari ${MAX_IMPORT_ROWS.toLocaleString()} baris OCR.`);
    }
    return { headers: ["Name", "Phone", "Email", "Company"], rows, usedOcr: true };
  } finally {
    await pdfDocument.destroy?.();
  }
}

export async function parseImportFile(
  file: File,
  onProgress?: (progress: FileReadProgress) => void,
  signal?: AbortSignal,
): Promise<ImportTable> {
  if (!supportedExtensions.has(extensionOf(file.name))) {
    throw new Error("Format tidak didukung. Pilih XLSX, XLS, CSV, PDF, JPG, JPEG, atau PNG.");
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error("Ukuran file maksimal 20 MB.");
  }
  throwIfAborted(signal);
  const extension = extensionOf(file.name);
  let table: ImportTable;
  if (extension === "csv") table = parseCsvText(await file.text());
  else if (extension === "xlsx" || extension === "xls") table = parseSpreadsheet(await file.arrayBuffer());
  else if (extension === "pdf") table = await parsePdf(file, onProgress, signal);
  else table = await parseImage(file, onProgress, signal);
  if (!table.rows.length) throw new Error("Tidak ada baris kontak yang dapat dibaca dari file ini.");
  return table;
}
