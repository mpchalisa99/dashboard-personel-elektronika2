import * as XLSX from "xlsx";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { extractDocxText } from "./smartMultiFormatReader";
import { parseExcelMatrixWithSubheaders } from "./excelMatrixParser";
import {
  detectPersonnelSchema,
  inferSemanticColumnMappings,
  type DetectedPersonnelSchema,
} from "./semanticColumnProfiler";
import { extractAutonomousRegulationDate } from "./regulationResolver";
import type {
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
  PersonnelCategory,
  RegulationType,
} from "./localHubDb";
import {
  cleanTextField,
  mergeNormalizedPersonnel,
  normalizeKategoriByPangkat,
  normalizeNrp,
  normalizePersonnelList,
  normalizePersonnelRecord,
  parseFlexibleDate,
} from "./personnelNormalizer";

export type SmartUploadCategory =
  | "perwira"
  | "bintara"
  | "tamtama"
  | "kaporlap"
  | "regulasi";

export interface SmartUploadStageBatch {
  id: string;
  sourceLabel: string;
  fileName: string;
  sheetName?: string;
  category: SmartUploadCategory;
  detectedSchema?: DetectedPersonnelSchema;
  totalDetectedColumns?: number;
  extraColumnCount?: number;
  mergedHeaderCells?: number;
  confidence: number; // 0..100
  mapperUsed: "Lokal Instan" | "Hybrid AI";
  detectedHeaders: string[];
  columnMappings: Record<string, string>;
  rawRows: Record<string, any>[];
  personnelRecords: LocalPersonnelRecord[];
  kaporlapRecords: LocalKaporlapRecord[];
  regulationDocs: LocalRegulationDoc[];
  stats: {
    totalInputRows: number;
    validCount: number;
    newCount: number;
    updatedCount: number;
    duplicateInBatchCount: number;
    skippedCount: number;
    missingTtlCount: number;
  };
  warnings: string[];
}

export interface SmartUploadAnalysisResult {
  batches: SmartUploadStageBatch[];
  usedAiFallbackNotice?: string;
}

interface RawParsedPart {
  id: string;
  sourceLabel: string;
  fileName: string;
  sheetName?: string;
  kind: "tabular" | "text_doc" | "json_backup";
  headers: string[];
  rows: Record<string, any>[];
  totalCols?: number;
  mergedHeaderCells?: number;
  textSnippet?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentDataUrl?: string;
  attachmentSizeBytes?: number;
  isScannedPdf?: boolean;
  pdfPageCount?: number;
  directRegulations?: LocalRegulationDoc[];
  directKaporlap?: LocalKaporlapRecord[];
}

const KNOWN_PERSONNEL_HEADER_TOKENS = new Set([
  "NRP",
  "N_R_P",
  "NO_NRP",
  "NIP",
  "NAMA",
  "NAMA_LENGKAP",
  "PANGKAT",
  "PKT",
  "JABATAN",
  "JAB",
  "SATUAN",
  "KESATUAN",
  "KOTAMA",
  "TGL_LAHIR",
  "TANGGAL_LAHIR",
  "TMP_LAHIR",
  "TEMPAT_LAHIR",
  "TTL",
  "TMT_PANGKAT",
  "TMT_PKT",
  "TMT_JABATAN",
  "TGL_SKEP",
  "PENDIDIKAN",
  "DIKUM",
  "DIKBANG",
  "SUB_KORPS",
  "PROFESI",
]);

function normalizeColKey(key: string): string {
  return key
    .replace(/^\uFEFF/, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function findHeaderRowIndex(matrix: any[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(matrix.length, 10);
  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    let score = 0;
    let nonEmpty = 0;
    for (const cell of row) {
      const s = String(cell ?? "").trim();
      if (!s) continue;
      nonEmpty++;
      const ck = normalizeColKey(s);
      if (KNOWN_PERSONNEL_HEADER_TOKENS.has(ck)) score += 3;
      if (/(NRP|NAMA|PANGKAT|JABATAN|BAJU|SEPATU|CELANA|PDL|PDH|REGULASI|JUDUL)/.test(ck)) {
        score += 2;
      }
    }
    const weighted = score * 10 + nonEmpty;
    if (score >= 2 && weighted > bestScore) {
      bestScore = weighted;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function sheetToSmartRows(sheet: XLSX.WorkSheet) {
  return parseExcelMatrixWithSubheaders(sheet);
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

export const SCANNED_PDF_NOTICE =
  "PDF terdeteksi sebagai scan/gambar — silakan isi judul & nomor regulasi manual atau tempel ringkasan teks";

const RAW_PDF_GARBAGE_PATTERNS: RegExp[] = [
  /^\s*%PDF-\d\.\d/i,
  /%PDF-\d\.\d/i,
  /\/Type\s*\/\s*(?:Catalog|Pages?|Page|Font|ExtGState|XObject|Metadata|StructTreeRoot|Outlines|Action)\b/i,
  /\/(?:FlateDecode|ASCIIHexDecode|ASCII85Decode|LZWDecode|DCTDecode|FontDescriptor|BaseFont|ToUnicode|MediaBox|CropBox|ProcSet)\b/i,
  /\b\d+\s+\d+\s+obj\b/,
  /\bendobj\b/,
  /\bendstream\b/,
  /\bstartxref\b/,
  /(?:^|\s)xref(?:\s|$)/,
  /(?:^|\s)trailer(?:\s|$)/,
  /\d{10}\s+\d{5}\s+[nf]\b/,
  /<<\s*\/[A-Za-z]+/,
];

/**
 * Mendeteksi apakah string mengandung struktur/kode internal PDF mentah
 * seperti %PDF-1.7, /Type/Catalog, endobj, xref, atau stream.
 */
export function isRawPdfGarbage(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  const s = String(value).trim();
  if (!s) return false;
  for (const rx of RAW_PDF_GARBAGE_PATTERNS) {
    if (rx.test(s)) return true;
  }
  if (/\bstream\b[\s\S]{0,120}\bendstream\b/i.test(s)) return true;
  // Cek kepadatan operator PDF (/Root /Pages /Kids /Length)
  const pdfOperatorHits = (s.match(/\/(?:Root|Pages|Kids|Parent|Resources|Contents|Length|Filter|Font|Info|Size|Prev)\b/g) || []).length;
  if (pdfOperatorHits >= 2) return true;
  return false;
}

/**
 * Mengembalikan teks bersih untuk judul/nomor/ringkasan regulasi.
 * Jika mengandung kode PDF mentah atau terlalu banyak karakter biner, mengembalikan "".
 */
export function sanitizeCleanRegulationText(value: unknown): string {
  const s = cleanTextField(value);
  if (!s) return "";
  if (isRawPdfGarbage(s)) return "";
  const controlMatches = (s.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g) || []).length;
  if (controlMatches > Math.max(3, s.length * 0.05)) return "";
  return s;
}

let pdfWorkerInitialized = false;
function ensurePdfJsWorker() {
  if (!pdfWorkerInitialized && typeof window !== "undefined") {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    pdfWorkerInitialized = true;
  }
}

async function extractReadablePdfText(
  buffer: ArrayBuffer
): Promise<{ text: string; pageCount: number; isScanned: boolean }> {
  try {
    ensurePdfJsWorker();
    const copy = new Uint8Array(buffer.slice(0));
    const loadingTask = pdfjsLib.getDocument({
      data: copy,
      useWorkerFetch: false,
      verbosity: 0,
    });
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages || 0;
    const pagesToRead = Math.min(totalPages, 25);
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = "";
      let lastY: number | null = null;

      for (const item of textContent.items as Array<{
        str?: string;
        hasEOL?: boolean;
        transform?: number[];
      }>) {
        const piece = typeof item?.str === "string" ? item.str : "";
        if (!piece) {
          if (item?.hasEOL && currentLine.trim()) {
            lines.push(currentLine.trim());
            currentLine = "";
          }
          continue;
        }
        const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4 && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = piece;
        } else {
          currentLine = currentLine ? `${currentLine} ${piece}` : piece;
        }
        if (item.hasEOL && currentLine.trim()) {
          lines.push(currentLine.trim());
          currentLine = "";
        }
        lastY = y;
      }
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      const pageJoined = lines.join("\n").trim();
      if (pageJoined && !isRawPdfGarbage(pageJoined)) {
        pageTexts.push(pageJoined);
      }
    }

    try {
      await loadingTask.destroy();
    } catch {
      // abaikan
    }

    const joined = pageTexts
      .join("\n\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 8000);

    const sanitized = isRawPdfGarbage(joined) ? "" : joined;
    const readableWords = (sanitized.match(/[A-Za-zÀ-ÿ]{2,}/g) || []).length;
    const isScanned = !sanitized || sanitized.length < 15 || readableWords < 3;

    return {
      text: isScanned ? "" : sanitized,
      pageCount: totalPages,
      isScanned,
    };
  } catch {
    return {
      text: "",
      pageCount: 0,
      isScanned: true,
    };
  }
}

function parseTabularPaste(text: string): { headers: string[]; rows: Record<string, any>[] } | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const first = lines[0];
  const delimiter = first.includes("\t") ? "\t" : first.includes(";") ? ";" : first.includes(",") ? "," : null;
  if (!delimiter) return null;

  const wb = XLSX.read(text, { type: "string" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return null;
  return sheetToSmartRows(wb.Sheets[sheetName]);
}

export function normalizeKaporlapRow(
  raw: Record<string, any>,
  columnOverrides?: Record<string, string>
): LocalKaporlapRecord | null {
  const enriched = applyColumnOverrides(raw, columnOverrides);
  const lookup = new Map<string, unknown>();
  for (const [k, v] of Object.entries(enriched)) {
    const ck = normalizeColKey(k);
    if (!ck) continue;
    if (!lookup.has(ck) || (lookup.get(ck) === "" && v !== "")) {
      lookup.set(ck, v);
    }
  }

  const nrp = normalizeNrp(
    lookup.get("NRP") ?? lookup.get("NO_NRP") ?? lookup.get("NIP") ?? ""
  );
  const nama = cleanTextField(
    lookup.get("NAMA") ?? lookup.get("NAMA_LENGKAP") ?? lookup.get("NAME") ?? ""
  );
  if (!nrp) return null;

  const num = (keys: string[], def = 0): number => {
    for (const k of keys) {
      const v = lookup.get(k);
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        const n = Number(String(v).replace(/[^\d.-]/g, ""));
        if (Number.isFinite(n) && n >= 0) return n;
      }
    }
    return def;
  };

  return {
    nrp,
    nama: nama || `Personel ${nrp}`,
    pangkat: cleanTextField(lookup.get("PANGKAT") ?? lookup.get("PKT") ?? ""),
    subKorps: cleanTextField(lookup.get("SUBKORPS") ?? lookup.get("SUB_KORPS") ?? lookup.get("PROFESI") ?? "Elektronika"),
    satuan: cleanTextField(lookup.get("SATUAN") ?? lookup.get("KESATUAN") ?? ""),
    kotama: cleanTextField(lookup.get("KOTAMA") ?? ""),
    ukuranBajuHuruf: cleanTextField(
      lookup.get("UKURANBAJUHURUF") ?? lookup.get("UKURAN_BAJU_HURUF") ?? lookup.get("UKURAN_BAJU") ?? lookup.get("BAJU") ?? "L"
    ).toUpperCase() || "L",
    ukuranKemejaNomor: num(["UKURANKEMEJANOMOR", "UKURAN_KEMEJA_NOMOR", "UKURAN_KEMEJA", "KEMEJA"], 15.5),
    ukuranCelana: num(["UKURANCELANA", "UKURAN_CELANA", "CELANA"], 32),
    ukuranSepatuPdl: num(["UKURANSEPATUPDL", "UKURAN_SEPATU_PDL", "SEPATU_PDL", "SEPATU"], 42),
    ukuranSepatuPdh: num(["UKURANSEPATUPDH", "UKURAN_SEPATU_PDH", "SEPATU_PDH"], 42),
    lingkarKepala: num(["LINGKARKEPALA", "LINGKAR_KEPALA", "TOPI", "BARET", "PET"], 57),
    qtyPdlSet: num(["QTYPDLSET", "QTY_PDL_SET", "PDL"], 1),
    qtyPdhSet: num(["QTYPDHSET", "QTY_PDH_SET", "PDH"], 1),
    qtyKaosDalam: num(["QTYKAOSDALAM", "QTY_KAOS_DALAM", "KAOS_DALAM"], 2),
    qtyKaosKaki: num(["QTYKAOSKAKI", "QTY_KAOS_KAKI", "KAOS_KAKI"], 2),
    qtyIkatPinggang: num(["QTYIKATPINGGANG", "QTY_IKAT_PINGGANG", "IKAT_PINGGANG"], 1),
    qtyRansel: num(["QTYRANSEL", "QTY_RANSEL", "RANSEL"], 1),
    catatan: cleanTextField(lookup.get("CATATAN") ?? lookup.get("KETERANGAN") ?? ""),
    updatedAt: new Date().toISOString(),
    updatedBy: "Administrator",
  };
}

export function buildRegulationFromText(params: {
  fileName: string;
  text: string;
  aiMeta?: {
    jenis?: RegulationType;
    nomorDokumen?: string;
    judul?: string;
    tanggalTerbit?: string;
    ringkasan?: string;
  };
  attachmentName?: string;
  attachmentMime?: string;
  attachmentDataUrl?: string;
  attachmentSizeBytes?: number;
  isScannedPdf?: boolean;
}): LocalRegulationDoc {
  const baseName = params.fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  const safeText = isRawPdfGarbage(params.text) ? "" : String(params.text || "").trim();
  const fullText = `${baseName}\n${safeText}`;

  let jenis: RegulationType = params.aiMeta?.jenis || "Peraturan";
  if (!params.aiMeta?.jenis) {
    if (/\b(kep|keputusan|skep)\b/i.test(fullText)) jenis = "Keputusan";
    else if (/\b(se\/|surat edaran)\b/i.test(fullText)) jenis = "Surat Edaran";
    else if (/\b(ins\/|instruksi)\b/i.test(fullText)) jenis = "Instruksi";
    else if (/\b(juknis|jukmin|petunjuk teknis|petunjuk administrasi)\b/i.test(fullText)) {
      jenis = "Juknis/Jukmin";
    }
  }

  let nomorDokumen = sanitizeCleanRegulationText(params.aiMeta?.nomorDokumen);
  if (!nomorDokumen) {
    const numMatch = /(?:Perpres|Perpang|Perkasau|Kep|Skep|SE|Ins|Nomor|No\.?)\s*[:.]?\s*([A-Za-z0-9/.\- ]{3,40})/i.exec(
      fullText
    );
    const candidate = numMatch ? numMatch[0].trim().slice(0, 60) : baseName.slice(0, 50);
    nomorDokumen = !isRawPdfGarbage(candidate) && candidate ? candidate : `DOC-${Date.now()}`;
  }

  const firstCleanLine = safeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 10 && !isRawPdfGarbage(l))
    ?.slice(0, 140);

  const judul =
    sanitizeCleanRegulationText(params.aiMeta?.judul) ||
    sanitizeCleanRegulationText(firstCleanLine) ||
    baseName ||
    "Dokumen Regulasi Baru";

  const autoDate = extractAutonomousRegulationDate(fullText, nomorDokumen, params.aiMeta?.tanggalTerbit);
  const tahun = autoDate.tahun;
  const tanggalTerbit = autoDate.isoDate;

  const isScannedPdf = Boolean(params.isScannedPdf) || (!safeText && params.attachmentMime === "application/pdf");
  const cleanRingkasan =
    sanitizeCleanRegulationText(params.aiMeta?.ringkasan) ||
    sanitizeCleanRegulationText(safeText.replace(/\s+/g, " ").slice(0, 320)) ||
    (isScannedPdf
      ? SCANNED_PDF_NOTICE
      : `Dokumen regulasi diimpor melalui Smart Auto-Upload dari ${params.fileName}.`);

  const slug = `${nomorDokumen}-${judul}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  return {
    id: `reg-${slug || Date.now()}`,
    jenis,
    nomorDokumen,
    judul,
    tanggalTerbit,
    effectiveDate: tanggalTerbit,
    tahun,
    status: "Berlaku",
    version: 1,
    ringkasan: cleanRingkasan,
    lampiranNama: params.attachmentName || params.fileName,
    lampiranMime: params.attachmentMime,
    lampiranDataUrl: params.attachmentDataUrl || undefined,
    lampiranSizeBytes: params.attachmentSizeBytes,
    isScannedPdf,
    lampiranText: safeText ? safeText.slice(0, 5000) : undefined,
    isSeedData: false,
    updatedAt: new Date().toISOString(),
    updatedBy: "Administrator",
  };
}

function deterministicClassify(part: RawParsedPart): {
  category: SmartUploadCategory;
  confidence: number;
  columnMappings: Record<string, string>;
  needsAiAssist: boolean;
} {
  if (part.kind === "text_doc") {
    const hasCleanSnippet =
      Boolean(part.textSnippet) &&
      !isRawPdfGarbage(part.textSnippet) &&
      String(part.textSnippet || "").trim().length >= 20;
    return {
      category: "regulasi",
      confidence: 88,
      columnMappings: {},
      needsAiAssist: hasCleanSnippet, // AI hanya dipanggil bila teks bersih tersedia
    };
  }

  const labelLower = `${part.fileName} ${part.sheetName || ""}`.toLowerCase();
  const colKeys = part.headers.map(normalizeColKey);
  const joinedCols = colKeys.join(" ");

  // Cek regulasi berbasis JSON/Excel
  if (
    colKeys.some((c) => ["NOMOR_DOKUMEN", "NOMORDOKUMEN", "JENIS", "RINGKASAN", "EFFECTIVE_DATE"].includes(c)) &&
    !colKeys.includes("NRP")
  ) {
    return {
      category: "regulasi",
      confidence: 94,
      columnMappings: {},
      needsAiAssist: false,
    };
  }

  // Cek Kaporlap
  const kaporlapHits = colKeys.filter((c) =>
    /(BAJU|KEMEJA|CELANA|SEPATU|PDL|PDH|LINGKAR_KEPALA|RANSEL|KAOS|KAPORLAP|UKURAN)/.test(c)
  ).length;
  if (kaporlapHits >= 2 || labelLower.includes("kaporlap")) {
    return {
      category: "kaporlap",
      confidence: 95,
      columnMappings: {},
      needsAiAssist: kaporlapHits < 2,
    };
  }

  // Klasifikasi & pemetaan semantik otonom dari header + distribusi isi baris
  const semantic = inferSemanticColumnMappings(part.headers, part.rows);
  const mappedFields = new Set(Object.values(semantic.columnMappings));

  // Cek kolom personel & pangkat sampel (pakai hasil pemetaan semantik jika header non-standar)
  let perwiraCount = 0;
  let bintaraCount = 0;
  let tamtamaCount = 0;

  for (const row of part.rows.slice(0, 40)) {
    const mapped = applyColumnOverrides(row, semantic.columnMappings);
    const pkt = String(
      mapped.PANGKAT ?? mapped.pangkat ?? mapped.PKT ?? mapped.pkt ?? mapped.RANK ?? ""
    ).trim();
    if (!pkt) continue;
    const cat = normalizeKategoriByPangkat(pkt);
    if (cat === "perwira") perwiraCount++;
    else if (cat === "tamtama") tamtamaCount++;
    else bintaraCount++;
  }

  let category: PersonnelCategory = "perwira";
  if (perwiraCount > bintaraCount && perwiraCount > tamtamaCount) {
    category = "perwira";
  } else if (tamtamaCount > bintaraCount && tamtamaCount > perwiraCount) {
    category = "tamtama";
  } else if (bintaraCount > 0) {
    category = "bintara";
  } else if (labelLower.includes("tamtama")) {
    category = "tamtama";
  } else if (labelLower.includes("bintara") || labelLower.includes("bata")) {
    category = "bintara";
  } else if (labelLower.includes("perwira") || /\bpa\b/.test(labelLower)) {
    category = "perwira";
  }

  const hasNrpMapped =
    mappedFields.has("NRP") ||
    colKeys.some((c) => ["NRP", "N_R_P", "NO_NRP", "NIP", "KODE_PERS"].includes(c));
  const hasNamaMapped =
    mappedFields.has("NAMA") ||
    colKeys.some((c) => ["NAMA", "NAMA_LENGKAP", "NAMA_PERSONEL", "NAMA_PERSONIL", "NAME", "ANGGOTA"].includes(c));
  const knownCount = Math.max(
    colKeys.filter((c) => KNOWN_PERSONNEL_HEADER_TOKENS.has(c)).length,
    mappedFields.size
  );

  const confidence = hasNrpMapped && hasNamaMapped ? Math.min(98, 76 + knownCount * 3) : 62;
  const needsAiAssist =
    !hasNrpMapped ||
    !hasNamaMapped ||
    knownCount < 3 ||
    (!mappedFields.has("PANGKAT") && !/(KORPS|PANGKAT)/.test(joinedCols));

  return {
    category,
    confidence,
    columnMappings: semantic.columnMappings,
    needsAiAssist,
  };
}

function applyColumnOverrides(
  row: Record<string, any>,
  columnOverrides?: Record<string, string>
): Record<string, any> {
  if (!columnOverrides || Object.keys(columnOverrides).length === 0) return row;
  const out: Record<string, any> = { ...row };
  for (const [src, target] of Object.entries(columnOverrides)) {
    if (!src || !target) continue;
    const val = row[src];
    if (val !== undefined && val !== null && String(val).trim() !== "" && (out[target] === undefined || out[target] === "")) {
      out[target] = val;
    }
  }
  return out;
}

export function buildStageBatchFromPart(params: {
  part: RawParsedPart;
  category: SmartUploadCategory;
  confidence: number;
  mapperUsed: "Lokal Instan" | "Hybrid AI";
  columnMappings: Record<string, string>;
  aiRegulationMeta?: {
    jenis?: RegulationType;
    nomorDokumen?: string;
    judul?: string;
    tanggalTerbit?: string;
    ringkasan?: string;
  };
  existingPersonnelMap: Map<string, LocalPersonnelRecord>;
  existingKaporlapMap: Map<string, LocalKaporlapRecord>;
  existingRegMap: Map<string, LocalRegulationDoc>;
}): SmartUploadStageBatch {
  const { part, category, confidence, mapperUsed, columnMappings } = params;
  const warnings: string[] = [];

  if (category === "regulasi") {
    let regs: LocalRegulationDoc[] = [];
    if (part.directRegulations && part.directRegulations.length > 0) {
      regs = part.directRegulations;
    } else if (part.kind === "text_doc") {
      regs = [
        buildRegulationFromText({
          fileName: part.fileName,
          text: part.textSnippet || "",
          aiMeta: params.aiRegulationMeta,
          attachmentName: part.attachmentName,
          attachmentMime: part.attachmentMime,
          attachmentDataUrl: part.attachmentDataUrl,
          attachmentSizeBytes: part.attachmentSizeBytes,
          isScannedPdf: part.isScannedPdf,
        }),
      ];
    } else {
      regs = part.rows
        .filter((r) => r.judul || r.JUDUL || r.nomorDokumen || r.NOMOR_DOKUMEN)
        .map((r) =>
          buildRegulationFromText({
            fileName: part.fileName,
            text: String(r.ringkasan || r.RINGKASAN || ""),
            aiMeta: {
              jenis: (r.jenis || r.JENIS) as RegulationType,
              nomorDokumen: String(r.nomorDokumen || r.NOMOR_DOKUMEN || ""),
              judul: String(r.judul || r.JUDUL || ""),
              tanggalTerbit: String(r.tanggalTerbit || r.TANGGAL_TERBIT || ""),
              ringkasan: String(r.ringkasan || r.RINGKASAN || ""),
            },
          })
        );
    }

    if (part.isScannedPdf || regs.some((r) => r.isScannedPdf)) {
      warnings.push(SCANNED_PDF_NOTICE);
    }

    let newCount = 0;
    let updatedCount = 0;
    for (const r of regs) {
      if (params.existingRegMap.has(r.id)) updatedCount++;
      else newCount++;
    }

    return {
      id: part.id,
      sourceLabel: part.sourceLabel,
      fileName: part.fileName,
      sheetName: part.sheetName,
      category,
      confidence,
      mapperUsed,
      detectedHeaders: part.headers,
      columnMappings,
      rawRows: part.rows,
      personnelRecords: [],
      kaporlapRecords: [],
      regulationDocs: regs,
      stats: {
        totalInputRows: Math.max(1, part.rows.length || regs.length),
        validCount: regs.length,
        newCount,
        updatedCount,
        duplicateInBatchCount: 0,
        skippedCount: 0,
        missingTtlCount: 0,
      },
      warnings,
    };
  }

  if (category === "kaporlap") {
    const rawList = part.directKaporlap && part.directKaporlap.length > 0
      ? part.directKaporlap
      : part.rows
          .map((r) => normalizeKaporlapRow(r, columnMappings))
          .filter((r): r is LocalKaporlapRecord => r !== null);

    const kMap = new Map<string, LocalKaporlapRecord>();
    let duplicateInBatchCount = 0;
    for (const k of rawList) {
      if (kMap.has(k.nrp)) duplicateInBatchCount++;
      kMap.set(k.nrp, k);
    }
    const deduped = Array.from(kMap.values());
    let newCount = 0;
    let updatedCount = 0;
    for (const k of deduped) {
      if (params.existingKaporlapMap.has(k.nrp)) updatedCount++;
      else newCount++;
    }
    const skippedCount = Math.max(0, part.rows.length - rawList.length);
    if (duplicateInBatchCount > 0) warnings.push(`${duplicateInBatchCount} NRP ganda di dalam berkas digabung otomatis.`);
    if (skippedCount > 0) warnings.push(`${skippedCount} baris tanpa NRP valid dilewati.`);

    return {
      id: part.id,
      sourceLabel: part.sourceLabel,
      fileName: part.fileName,
      sheetName: part.sheetName,
      category,
      confidence,
      mapperUsed,
      detectedHeaders: part.headers,
      columnMappings,
      rawRows: part.rows,
      personnelRecords: [],
      kaporlapRecords: deduped,
      regulationDocs: [],
      stats: {
        totalInputRows: part.rows.length || deduped.length,
        validCount: deduped.length,
        newCount,
        updatedCount,
        duplicateInBatchCount,
        skippedCount,
        missingTtlCount: 0,
      },
      warnings,
    };
  }

  // Personnel (perwira | bintara | tamtama)
  const pCategory = category as PersonnelCategory;
  const collected: LocalPersonnelRecord[] = [];
  let skippedCount = 0;
  let duplicateInBatchCount = 0;
  const seenNrps = new Set<string>();

  for (const rawRow of part.rows) {
    const mappedRow = applyColumnOverrides(rawRow, columnMappings);
    const normalized = normalizePersonnelRecord(mappedRow, {
      categoryHint: pCategory,
      sourceLabel: part.sourceLabel,
      requireName: true,
    });
    if (!normalized) {
      skippedCount++;
      continue;
    }
    if (seenNrps.has(normalized.NRP)) {
      duplicateInBatchCount++;
    } else {
      seenNrps.add(normalized.NRP);
    }
    collected.push({
      ...normalized,
      kategori: normalizeKategoriByPangkat(normalized.PANGKAT) || pCategory,
      updatedAt: new Date().toISOString(),
      updatedBy: "Administrator",
    });
  }

  const deduped = normalizePersonnelList(collected, {
    categoryHint: pCategory,
    sourceLabel: part.sourceLabel,
  }) as LocalPersonnelRecord[];

  let newCount = 0;
  let updatedCount = 0;
  let missingTtlCount = 0;
  const extraKeySet = new Set<string>();

  for (const rec of deduped) {
    if (params.existingPersonnelMap.has(rec.NRP)) updatedCount++;
    else newCount++;
    if (!rec.TGL_LAHIR) missingTtlCount++;
    if (rec.extraFields && typeof rec.extraFields === "object") {
      for (const ek of Object.keys(rec.extraFields)) extraKeySet.add(ek);
    }
  }

  const detectedSchema = detectPersonnelSchema(
    part.headers,
    part.rows,
    columnMappings,
    part.sourceLabel
  );
  const totalDetectedColumns = part.totalCols || part.headers.length;
  const extraColumnCount = extraKeySet.size;

  if (duplicateInBatchCount > 0) {
    warnings.push(`${duplicateInBatchCount} NRP ganda dalam berkas telah digabung (non-destructive coalesce).`);
  }
  if (skippedCount > 0) {
    warnings.push(`${skippedCount} baris kosong/tanpa NRP & Nama dilewati.`);
  }
  if (missingTtlCount > 0) {
    warnings.push(`${missingTtlCount} personel memiliki Tanggal Lahir kosong pada berkas sumber (nilai lama tetap aman bila di-merge).`);
  }

  return {
    id: part.id,
    sourceLabel: part.sourceLabel,
    fileName: part.fileName,
    sheetName: part.sheetName,
    category,
    detectedSchema,
    totalDetectedColumns,
    extraColumnCount,
    mergedHeaderCells: part.mergedHeaderCells || 0,
    confidence,
    mapperUsed,
    detectedHeaders: part.headers,
    columnMappings,
    rawRows: part.rows,
    personnelRecords: deduped,
    kaporlapRecords: [],
    regulationDocs: [],
    stats: {
      totalInputRows: part.rows.length,
      validCount: deduped.length,
      newCount,
      updatedCount,
      duplicateInBatchCount,
      skippedCount,
      missingTtlCount,
    },
    warnings,
  };
}

async function parseSingleFileToParts(file: File): Promise<RawParsedPart[]> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".json")) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const parts: RawParsedPart[] = [];

    if (Array.isArray(parsed)) {
      const headers = parsed[0] && typeof parsed[0] === "object" ? Object.keys(parsed[0]) : [];
      parts.push({
        id: `part-${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceLabel: file.name,
        fileName: file.name,
        kind: "tabular",
        headers,
        rows: parsed,
      });
      return parts;
    }

    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.personnel) && parsed.personnel.length > 0) {
        parts.push({
          id: `part-${file.name}-pers-${Math.random().toString(36).slice(2, 6)}`,
          sourceLabel: `${file.name} (Personel)`,
          fileName: file.name,
          sheetName: "Personel",
          kind: "tabular",
          headers: Object.keys(parsed.personnel[0] || {}),
          rows: parsed.personnel,
        });
      }
      if (Array.isArray(parsed.data) && parsed.data.length > 0) {
        parts.push({
          id: `part-${file.name}-data-${Math.random().toString(36).slice(2, 6)}`,
          sourceLabel: file.name,
          fileName: file.name,
          kind: "tabular",
          headers: Object.keys(parsed.data[0] || {}),
          rows: parsed.data,
        });
      }
      if (Array.isArray(parsed.kaporlap) && parsed.kaporlap.length > 0) {
        parts.push({
          id: `part-${file.name}-kap-${Math.random().toString(36).slice(2, 6)}`,
          sourceLabel: `${file.name} (Kaporlap)`,
          fileName: file.name,
          sheetName: "Kaporlap",
          kind: "tabular",
          headers: Object.keys(parsed.kaporlap[0] || {}),
          rows: parsed.kaporlap,
        });
      }
      if (Array.isArray(parsed.regulations) && parsed.regulations.length > 0) {
        parts.push({
          id: `part-${file.name}-reg-${Math.random().toString(36).slice(2, 6)}`,
          sourceLabel: `${file.name} (Regulasi)`,
          fileName: file.name,
          sheetName: "Regulasi",
          kind: "tabular",
          headers: Object.keys(parsed.regulations[0] || {}),
          rows: parsed.regulations,
        });
      }
      if (parts.length > 0) return parts;

      // Single object
      return [
        {
          id: `part-${file.name}-obj-${Math.random().toString(36).slice(2, 6)}`,
          sourceLabel: file.name,
          fileName: file.name,
          kind: parsed.judul || parsed.nomorDokumen ? "text_doc" : "tabular",
          headers: Object.keys(parsed),
          rows: [parsed],
          textSnippet: JSON.stringify(parsed, null, 2).slice(0, 3000),
        },
      ];
    }
    return [];
  }

  if (lower.endsWith(".txt")) {
    const text = await file.text();
    const tabular = parseTabularPaste(text);
    if (tabular && tabular.rows.length > 0) {
      return [
        {
          id: `part-${file.name}-${Math.random().toString(36).slice(2, 6)}`,
          sourceLabel: file.name,
          fileName: file.name,
          kind: "tabular",
          headers: tabular.headers,
          rows: tabular.rows,
        },
      ];
    }
    return [
      {
        id: `part-${file.name}-txt-${Math.random().toString(36).slice(2, 6)}`,
        sourceLabel: file.name,
        fileName: file.name,
        kind: "text_doc",
        headers: [],
        rows: [],
        textSnippet: text.slice(0, 5000),
        attachmentName: file.name,
        attachmentMime: "text/plain",
      },
    ];
  }

  if (lower.endsWith(".pdf")) {
    const buffer = await file.arrayBuffer();
    const extracted = await extractReadablePdfText(buffer);
    const dataUrl = file.size <= 1_200_000 ? await fileToDataUrl(file) : "";
    return [
      {
        id: `part-${file.name}-pdf-${Math.random().toString(36).slice(2, 6)}`,
        sourceLabel: file.name,
        fileName: file.name,
        kind: "text_doc",
        headers: [],
        rows: [],
        textSnippet: extracted.text,
        attachmentName: file.name,
        attachmentMime: "application/pdf",
        attachmentSizeBytes: file.size,
        attachmentDataUrl: dataUrl || undefined,
        isScannedPdf: extracted.isScanned,
        pdfPageCount: extracted.pageCount,
      },
    ];
  }

  if (lower.endsWith(".docx")) {
    const buffer = await file.arrayBuffer();
    const docText = await extractDocxText(buffer);
    const dataUrl = file.size <= 1_200_000 ? await fileToDataUrl(file) : "";
    return [
      {
        id: `part-${file.name}-docx-${Math.random().toString(36).slice(2, 6)}`,
        sourceLabel: file.name,
        fileName: file.name,
        kind: "text_doc",
        headers: [],
        rows: [],
        textSnippet: docText,
        attachmentName: file.name,
        attachmentMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        attachmentSizeBytes: file.size,
        attachmentDataUrl: dataUrl || undefined,
      },
    ];
  }

  if (lower.match(/\.(jpg|jpeg|png|webp)$/)) {
    const dataUrl = await fileToDataUrl(file);
    return [
      {
        id: `part-${file.name}-img-${Math.random().toString(36).slice(2, 6)}`,
        sourceLabel: file.name,
        fileName: file.name,
        kind: "text_doc",
        headers: [],
        rows: [],
        textSnippet: "[Gambar / Dokumen Scan — Memerlukan ekstraksi AI Vision atau input manual]",
        attachmentName: file.name,
        attachmentMime: file.type || "image/jpeg",
        attachmentSizeBytes: file.size,
        attachmentDataUrl: dataUrl || undefined,
        isScannedPdf: true,
      },
    ];
  }

  // .xlsx / .xls / .csv
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const parts: RawParsedPart[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const { headers, rows, meta } = sheetToSmartRows(sheet);
    if (rows.length === 0) continue;
    parts.push({
      id: `part-${file.name}-${sheetName}-${Math.random().toString(36).slice(2, 6)}`,
      sourceLabel: workbook.SheetNames.length > 1 ? `${file.name} [${sheetName}]` : file.name,
      fileName: file.name,
      sheetName,
      kind: "tabular",
      headers,
      rows,
      totalCols: meta.totalCols,
      mergedHeaderCells: meta.mergedHeaderCells,
    });
  }
  return parts;
}

export async function analyzeSmartAutoUpload(params: {
  files: File[];
  pastedText?: string;
  existingPersonnel: LocalPersonnelRecord[];
  existingKaporlap: LocalKaporlapRecord[];
  existingRegulations: LocalRegulationDoc[];
}): Promise<SmartUploadAnalysisResult> {
  const parts: RawParsedPart[] = [];

  for (const file of params.files) {
    try {
      const fileParts = await parseSingleFileToParts(file);
      parts.push(...fileParts);
    } catch {
      // Lewati file rusak tanpa error crash
    }
  }

  const paste = (params.pastedText || "").trim();
  if (paste) {
    if (paste.startsWith("[") || paste.startsWith("{")) {
      try {
        const fakeFile = new File([paste], "tempel-data.json", { type: "application/json" });
        const jsonParts = await parseSingleFileToParts(fakeFile);
        parts.push(...jsonParts);
      } catch {
        parts.push({
          id: `part-paste-${Date.now()}`,
          sourceLabel: "Teks Tempelan (Regulasi)",
          fileName: "Teks Regulasi Tempelan",
          kind: "text_doc",
          headers: [],
          rows: [],
          textSnippet: paste.slice(0, 5000),
        });
      }
    } else {
      const tabular = parseTabularPaste(paste);
      if (tabular && tabular.rows.length > 0) {
        parts.push({
          id: `part-paste-tab-${Date.now()}`,
          sourceLabel: "Data Tabel Tempelan",
          fileName: "Tabel Tempelan",
          kind: "tabular",
          headers: tabular.headers,
          rows: tabular.rows,
        });
      } else {
        parts.push({
          id: `part-paste-txt-${Date.now()}`,
          sourceLabel: "Teks Tempelan (Regulasi)",
          fileName: "Teks Regulasi Tempelan",
          kind: "text_doc",
          headers: [],
          rows: [],
          textSnippet: paste.slice(0, 5000),
        });
      }
    }
  }

  const existingPersonnelMap = new Map<string, LocalPersonnelRecord>();
  for (const p of params.existingPersonnel) existingPersonnelMap.set(normalizeNrp(p.NRP), p);

  const existingKaporlapMap = new Map<string, LocalKaporlapRecord>();
  for (const k of params.existingKaporlap) existingKaporlapMap.set(normalizeNrp(k.nrp), k);

  const existingRegMap = new Map<string, LocalRegulationDoc>();
  for (const r of params.existingRegulations) existingRegMap.set(r.id, r);

  // Step A: Klasifikasi deterministik instan pada perangkat
  const localDecisions = parts.map((p) => ({
    part: p,
    decision: deterministicClassify(p),
  }));

  // Step B: Panggil Hybrid AI Classifier hanya jika online & ada sheet/dokumen ambigu
  const aiCandidates = localDecisions.filter((d) => d.decision.needsAiAssist);
  const aiResultsMap = new Map<
    string,
    {
      category: SmartUploadCategory;
      confidence: number;
      columnMappings: Record<string, string>;
      regulationMeta?: any;
    }
  >();

  let usedAiFallbackNotice: string | undefined;
  const isOnline = typeof navigator === "undefined" ? true : navigator.onLine;

  if (aiCandidates.length > 0 && isOnline) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 9500);
      const resp = await fetch("/api/smart-upload/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          items: aiCandidates.slice(0, 12).map((c) => ({
            id: c.part.id,
            sourceName: c.part.fileName,
            sheetName: c.part.sheetName,
            headers: c.part.headers.slice(0, 50),
            sampleRows: c.part.rows.slice(0, 10),
            textSnippet: c.part.textSnippet?.slice(0, 3000),
          })),
        }),
      });
      window.clearTimeout(timeout);

      if (resp.ok) {
        const json = await resp.json();
        if (json?.ok && Array.isArray(json.classifications)) {
          for (const item of json.classifications) {
            if (!item?.id || !item?.category || item.category === "unknown") continue;
            const colMap: Record<string, string> = {};
            if (Array.isArray(item.columnMappings)) {
              for (const cm of item.columnMappings) {
                if (cm?.sourceColumn && cm?.targetField) {
                  colMap[String(cm.sourceColumn)] = String(cm.targetField);
                }
              }
            }
            aiResultsMap.set(String(item.id), {
              category: item.category as SmartUploadCategory,
              confidence: Math.round(Number(item.confidence || 85)),
              columnMappings: colMap,
              regulationMeta: item.regulationMeta,
            });
          }
        } else if (json?.fallback) {
          usedAiFallbackNotice = "Mode Pemetaan Lokal Instan aktif (AI tidak tersedia).";
        }
      } else {
        usedAiFallbackNotice = "Mode Pemetaan Lokal Instan aktif (endpoint AI fallback).";
      }
    } catch {
      usedAiFallbackNotice = "Mode Pemetaan Lokal Instan aktif (perangkat/server tidak merespons AI).";
    }
  } else if (aiCandidates.length > 0 && !isOnline) {
    usedAiFallbackNotice = "Perangkat offline — menggunakan Pemetaan Lokal Instan.";
  }

  // Step C: Bangun staging batches dengan normalizer Bagian A
  const batches: SmartUploadStageBatch[] = localDecisions.map(({ part, decision }) => {
    const ai = aiResultsMap.get(part.id);
    const effectiveCategory = ai ? ai.category : decision.category;
    const effectiveConfidence = ai ? Math.max(ai.confidence, decision.confidence) : decision.confidence;
    const effectiveMappings = ai ? { ...decision.columnMappings, ...ai.columnMappings } : decision.columnMappings;

    return buildStageBatchFromPart({
      part,
      category: effectiveCategory,
      confidence: effectiveConfidence,
      mapperUsed: ai ? "Hybrid AI" : "Lokal Instan",
      columnMappings: effectiveMappings,
      aiRegulationMeta: ai?.regulationMeta,
      existingPersonnelMap,
      existingKaporlapMap,
      existingRegMap,
    });
  });

  return { batches, usedAiFallbackNotice };
}

/**
 * Helper untuk menghitung ulang batch apabila Kasubdis mengubah kategori di UI Staging Review.
 */
export function reclassifyStageBatch(params: {
  batch: SmartUploadStageBatch;
  newCategory: SmartUploadCategory;
  existingPersonnel: LocalPersonnelRecord[];
  existingKaporlap: LocalKaporlapRecord[];
  existingRegulations: LocalRegulationDoc[];
}): SmartUploadStageBatch {
  const existingPersonnelMap = new Map<string, LocalPersonnelRecord>();
  for (const p of params.existingPersonnel) existingPersonnelMap.set(normalizeNrp(p.NRP), p);

  const existingKaporlapMap = new Map<string, LocalKaporlapRecord>();
  for (const k of params.existingKaporlap) existingKaporlapMap.set(normalizeNrp(k.nrp), k);

  const existingRegMap = new Map<string, LocalRegulationDoc>();
  for (const r of params.existingRegulations) existingRegMap.set(r.id, r);

  const prevReg = params.batch.regulationDocs[0];
  const prevCleanText = sanitizeCleanRegulationText(prevReg?.lampiranText);
  const syntheticPart: RawParsedPart = {
    id: params.batch.id,
    sourceLabel: params.batch.sourceLabel,
    fileName: params.batch.fileName,
    sheetName: params.batch.sheetName,
    kind: params.batch.rawRows.length > 0 ? "tabular" : "text_doc",
    headers: params.batch.detectedHeaders,
    rows: params.batch.rawRows,
    totalCols: params.batch.totalDetectedColumns,
    mergedHeaderCells: params.batch.mergedHeaderCells,
    textSnippet: prevCleanText,
    attachmentName: prevReg?.lampiranNama,
    attachmentMime: prevReg?.lampiranMime,
    attachmentDataUrl: prevReg?.lampiranDataUrl,
    attachmentSizeBytes: prevReg?.lampiranSizeBytes,
    isScannedPdf: prevReg?.isScannedPdf,
  };

  return buildStageBatchFromPart({
    part: syntheticPart,
    category: params.newCategory,
    confidence: 100,
    mapperUsed: params.batch.mapperUsed,
    columnMappings: params.batch.columnMappings,
    existingPersonnelMap,
    existingKaporlapMap,
    existingRegMap,
  });
}

export { mergeNormalizedPersonnel };
