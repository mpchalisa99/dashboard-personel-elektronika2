import * as XLSX from "xlsx";
import {
  decryptVaultPackage,
  decryptWithCryptoJsAes256CbcAsync,
} from "./googleDriveVault";
import {
  extractDocxText,
  extractPdfTextUniversal,
} from "./smartMultiFormatReader";
import {
  isRawPdfGarbage,
  normalizeKaporlapRow,
  sanitizeCleanRegulationText,
  SCANNED_PDF_NOTICE,
} from "./smartUploadEngine";
import {
  cleanTextField,
  mergeNormalizedPersonnel,
  normalizeKategoriByPangkat,
  normalizeNrp,
  normalizePersonnelList,
  parseFlexibleDate,
} from "./personnelNormalizer";
import type {
  LocalAuditEntry,
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
  RegulationType,
} from "./localHubDb";

export type DriveClassificationKind = "personel" | "kaporlap" | "regulasi" | "vault";

export interface DriveClassifiedItemReport {
  id: string;
  fileName: string;
  sheetName?: string;
  formatLabel: string;
  classification: DriveClassificationKind;
  confidence: number;
  summary: string;
  recordCount: number;
  matchedSignals: string[];
  needsPassphrase?: boolean;
  isScannedOrImage?: boolean;
  warning?: string;
}

export interface DriveBatchParseResult {
  reports: DriveClassifiedItemReport[];
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  auditLog: LocalAuditEntry[];
  needsPassphraseFiles: string[];
  mergedStats: {
    totalFiles: number;
    personnelCount: number;
    kaporlapCount: number;
    regulationCount: number;
    dedupedNrpCount: number;
  };
}

const PERSONNEL_SIGNAL_REGEX =
  /\b(NRP|NAMA|PANGKAT|PKT|SATUAN|KESATUAN|KOTAMA|TMT|TTL|TGL[_\s]?LAHIR|TMP[_\s]?LAHIR|DIKUM|DIKUMTI|DIKMILTI|DIKBANG|DIKBANGUM|JABATAN|SUB[_\s]?KORPS|PROFESI|ABITUREN|SUMBER)\b/i;

const KAPORLAP_SIGNAL_REGEX =
  /\b(KAPORLAP|UKURAN[_\s]?BAJU|UKURAN[_\s]?KEMEJA|CELANA|SEPATU[_\s]?PDL|SEPATU[_\s]?PDH|LINGKAR[_\s]?KEPALA|QTY[_\s]?PDL|RANSEL|KAOS)\b/i;

const REGULATION_SIGNAL_REGEX =
  /\b(PERPRES|PERPANG|PERMENHAN|PERKASAU|KEP\/|SKEP\/|KEPUTUSAN|PERATURAN|JUKLAK|JUKNIS|JUKMIN|SURAT\s+EDARAN|SE\/|INSTRUKSI|PASAL\s+\d+|MASA\s+DINAS|UKP|KENAIKAN\s+PANGKAT|PENSIUN|BATAS\s+USIA|BUP|SYARAT|KETENTUAN|UNDANG-UNDANG|UU\s+NO)\b/i;

function normalizeHeaderKey(key: unknown): string {
  return String(key ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function findHeaderAndSubheader(matrix: any[][]): {
  headerIdx: number;
  subHeaderIdx: number | null;
  dataStartIdx: number;
} {
  let bestHeaderIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    let score = 0;
    for (const cell of row) {
      const s = normalizeHeaderKey(cell).toUpperCase();
      if (!s) continue;
      if (PERSONNEL_SIGNAL_REGEX.test(s) || KAPORLAP_SIGNAL_REGEX.test(s)) {
        score += 3;
      }
      if (/^(NRP|NAMA|PANGKAT|JABATAN|SATUAN|DIKBANGUM|DIKMILTI|DIKUMTI)$/i.test(s)) {
        score += 4;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestHeaderIdx = i;
    }
  }

  let subHeaderIdx: number | null = null;
  let dataStartIdx = bestHeaderIdx + 1;

  if (dataStartIdx < matrix.length) {
    const nextRowJoined = (matrix[dataStartIdx] || [])
      .map((c) => normalizeHeaderKey(c).toUpperCase())
      .join(" ");
    if (
      /\b(6 ANGKA|SEKKAU2|SEKKAU|SESKOAU|SESKO TNI|LEMHANNAS)\b/.test(nextRowJoined) ||
      ((matrix[dataStartIdx] || []).slice(0, 6).some((c) => String(c).trim() === "1") &&
        (matrix[dataStartIdx] || []).slice(0, 6).some((c) => String(c).trim() === "2"))
    ) {
      subHeaderIdx = dataStartIdx;
      dataStartIdx = bestHeaderIdx + 2;
    }
  }

  return { headerIdx: bestHeaderIdx, subHeaderIdx, dataStartIdx };
}

export function parseExcelMatrixWithSubheaders(sheet: XLSX.WorkSheet): {
  headers: string[];
  rows: Record<string, any>[];
} {
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });
  if (!matrix || matrix.length === 0) return { headers: [], rows: [] };

  const { headerIdx, subHeaderIdx, dataStartIdx } = findHeaderAndSubheader(matrix);
  const rawHeaders = matrix[headerIdx] || [];
  const rawSubHeaders = subHeaderIdx !== null ? matrix[subHeaderIdx] || [] : [];

  const maxCols = Math.max(rawHeaders.length, rawSubHeaders.length);
  const headers: string[] = [];
  const seen = new Map<string, number>();

  // Track whether we are inside the merged DIKBANGUM block (SEKKAU2, SESKOAU, SESKO TNI, LEMHANNAS)
  let inDikbangumBlock = false;
  const dikbangColIndices: Array<{ idx: number; label: string }> = [];

  for (let c = 0; c < maxCols; c++) {
    const h = normalizeHeaderKey(rawHeaders[c]);
    const sub = normalizeHeaderKey(rawSubHeaders[c]);
    const hUpper = h.toUpperCase();
    const subUpper = sub.toUpperCase();

    if (hUpper.includes("DIKBANGUM")) {
      inDikbangumBlock = true;
    } else if (
      h &&
      !hUpper.startsWith("UNNAMED") &&
      !hUpper.startsWith("KOLOM_") &&
      !/(SEKKAU|SESKO|LEMHANNAS)/i.test(subUpper)
    ) {
      inDikbangumBlock = false;
    }

    if (
      inDikbangumBlock ||
      /(SEKKAU2?|SESKOAU|SESKO\s*TNI|LEMHANNAS)/i.test(subUpper)
    ) {
      let label = sub || h;
      if (/SEKKAU/i.test(label)) label = "Sekkau";
      else if (/SESKOAU/i.test(label)) label = "Seskoau";
      else if (/SESKO\s*TNI/i.test(label)) label = "Sesko TNI";
      else if (/LEMHANNAS/i.test(label)) label = "Lemhannas";
      dikbangColIndices.push({ idx: c, label });
    }

    let colName = h || sub || `KOLOM_${c + 1}`;
    const count = seen.get(colName) || 0;
    seen.set(colName, count + 1);
    if (count > 0) colName = `${colName}_${count + 1}`;
    headers.push(colName);
  }

  const rows: Record<string, any>[] = [];
  for (let r = dataStartIdx; r < matrix.length; r++) {
    const arr = matrix[r];
    if (!Array.isArray(arr)) continue;
    let hasValue = false;
    const obj: Record<string, any> = {};

    for (let c = 0; c < headers.length; c++) {
      const val = arr[c] ?? "";
      if (val !== "" && val !== null && val !== undefined) hasValue = true;
      obj[headers[c]] = val;
    }

    if (!hasValue) continue;

    // Combine 4 DIKBANGUM sub-columns if populated
    if (dikbangColIndices.length > 0) {
      const achieved: string[] = [];
      for (const dCol of dikbangColIndices) {
        const rawVal = normalizeHeaderKey(arr[dCol.idx]);
        if (
          rawVal &&
          rawVal !== "-" &&
          rawVal !== "0" &&
          !/^(tidak|belum|no|false|null)$/i.test(rawVal)
        ) {
          // If cell just has "v", "x", "1", "ya", or year/text, keep normalized label
          if (/^[vx✓✔1yYaA]+$/i.test(rawVal) || /^(19|20)\d{2}$/.test(rawVal)) {
            achieved.push(dCol.label);
          } else if (rawVal.toLowerCase().includes(dCol.label.toLowerCase())) {
            achieved.push(dCol.label);
          } else {
            achieved.push(`${dCol.label} (${rawVal})`);
          }
        }
      }

      if (achieved.length > 0) {
        const existingDik = normalizeHeaderKey(obj.DIKBANG || obj.DIKMILTI || "");
        const mergedParts = Array.from(
          new Set([
            ...achieved,
            ...(existingDik ? [existingDik] : []),
          ])
        );
        obj.DIKBANG = mergedParts.join(", ");
      }
    }

    // Also map DIKUMTI / DIKMILTI into PENDIDIKAN if PENDIDIKAN is absent
    const dikumti = normalizeHeaderKey(obj.DIKUMTI || obj.DIKUM || obj["DIKUM TI"]);
    const dikmilti = normalizeHeaderKey(obj.DIKMILTI || obj["DIKMIL TI"]);
    if (!obj.PENDIDIKAN && (dikumti || dikmilti)) {
      obj.PENDIDIKAN = dikumti || dikmilti;
    }
    if (!obj.DIKBANG && dikmilti) {
      obj.DIKBANG = dikmilti;
    }

    rows.push(obj);
  }

  return { headers, rows };
}

function buildRegulationDoc(params: {
  fileName: string;
  text: string;
  titleOverride?: string;
  nomorOverride?: string;
  jenisOverride?: RegulationType;
  isScannedPdf?: boolean;
  mime?: string;
  sizeBytes?: number;
  dataUrl?: string;
}): LocalRegulationDoc {
  const baseName = params.fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  const safeText = isRawPdfGarbage(params.text) ? "" : String(params.text || "").trim();
  const fullText = `${baseName}\n${safeText}`;

  let jenis: RegulationType = params.jenisOverride || "Peraturan";
  if (!params.jenisOverride) {
    if (/\b(kep|keputusan|skep)\b/i.test(fullText)) jenis = "Keputusan";
    else if (/\b(se\/|surat\s+edaran)\b/i.test(fullText)) jenis = "Surat Edaran";
    else if (/\b(ins\/|instruksi)\b/i.test(fullText)) jenis = "Instruksi";
    else if (/\b(juknis|jukmin|juklak|petunjuk\s+teknis|petunjuk\s+pelaksanaan)\b/i.test(fullText)) {
      jenis = "Juknis/Jukmin";
    }
  }

  const numMatch =
    /(?:Perpres|Perpang|Permenhan|Perkasau|Kep|Skep|SE|Ins|UU|Nomor|No\.?)\s*[:.]?\s*[A-Za-z0-9/.\- ]{2,45}/i.exec(
      fullText
    );
  const nomorCandidate =
    sanitizeCleanRegulationText(params.nomorOverride) ||
    sanitizeCleanRegulationText(numMatch?.[0]) ||
    baseName.slice(0, 60);
  const nomorDokumen = nomorCandidate || `DOC-${Date.now()}`;

  const firstCleanLine = safeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 10 && !isRawPdfGarbage(l))
    ?.slice(0, 140);

  const judul =
    sanitizeCleanRegulationText(params.titleOverride) ||
    sanitizeCleanRegulationText(firstCleanLine) ||
    baseName ||
    "Dokumen Regulasi Drive";

  const yearMatch = /\b(20\d{2}|19\d{2})\b/.exec(fullText);
  const tahun = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const tanggalTerbit = `${tahun}-01-01`;

  const cleanRingkasan =
    sanitizeCleanRegulationText(safeText.replace(/\s+/g, " ").slice(0, 420)) ||
    (params.isScannedPdf
      ? SCANNED_PDF_NOTICE
      : `Dokumen regulasi dimuat otomatis dari Google Drive (${params.fileName}).`);

  const slug = `${params.fileName}-${nomorDokumen}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);

  return {
    id: `reg-drive-${slug || Date.now()}`,
    jenis,
    nomorDokumen,
    judul,
    tanggalTerbit,
    effectiveDate: tanggalTerbit,
    tahun,
    status: "Berlaku",
    version: 1,
    ringkasan: cleanRingkasan,
    lampiranNama: params.fileName,
    lampiranMime: params.mime,
    lampiranDataUrl: params.dataUrl,
    lampiranSizeBytes: params.sizeBytes,
    isScannedPdf: Boolean(params.isScannedPdf),
    lampiranText: safeText ? safeText.slice(0, 12000) : undefined,
    isSeedData: false,
    updatedAt: new Date().toISOString(),
    updatedBy: "Drive Smart Classifier",
  };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

function findSignals(text: string, regex: RegExp): string[] {
  const matches = text.match(new RegExp(regex.source, "gi")) || [];
  return Array.from(new Set(matches.map((m) => m.trim().toUpperCase()))).slice(0, 8);
}

/**
 * Mencoba mengekstrak daftar baris personel dari teks bebas PDF / Word (.docx) / hasil OCR gambar
 * apabila dokumen teks berisi tabel NRP + Nama + Pangkat.
 */
function tryExtractPersonnelFromTextLines(text: string, sourceLabel: string): LocalPersonnelRecord[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const candidates: Record<string, any>[] = [];
  const rankTokens = "(Marsdya|Marsda|Marsma|Kolonel|Letkol|Mayor|Kapten|Lettu|Letda|Peltu|Pelda|Serma|Serka|Sertu|Serda|Kopka|Koptu|Kopda|Praka|Pratu|Prada)";
  const lineRx = new RegExp(`\\b${rankTokens}\\b[\\s,]+([A-Za-z.'\\- ]{3,45})[,\\s|;/]+(?:NRP[:.\\s]*)?(\\d{5,9})`, "i");
  const nrpFirstRx = new RegExp(`(\\d{5,9})[\\s|;/,]+(?:${rankTokens}\\s+)?([A-Za-z.'\\- ]{3,45})`, "i");

  for (const line of lines) {
    if (line.length > 220) continue;
    const m1 = lineRx.exec(line);
    if (m1) {
      candidates.push({
        PANGKAT: m1[1],
        NAMA: m1[2].trim(),
        NRP: m1[3],
      });
      continue;
    }
    const m2 = nrpFirstRx.exec(line);
    if (m2 && m2[2]) {
      candidates.push({
        NRP: m2[1],
        PANGKAT: m2[2],
        NAMA: m2[3].trim(),
      });
    }
  }

  if (candidates.length < 2) return [];
  return normalizePersonnelList(candidates, { sourceLabel }) as LocalPersonnelRecord[];
}

export async function inspectAndClassifyDriveFiles(params: {
  files: File[];
  passphrase?: string;
  enableImageAiVision?: boolean;
}): Promise<DriveBatchParseResult> {
  const reports: DriveClassifiedItemReport[] = [];
  const personnelMap = new Map<string, LocalPersonnelRecord>();
  const kaporlapMap = new Map<string, LocalKaporlapRecord>();
  const regMap = new Map<string, LocalRegulationDoc>();
  const auditLog: LocalAuditEntry[] = [];
  const needsPassphraseFiles: string[] = [];
  let dedupedNrpCount = 0;

  const mergePersonnel = (records: LocalPersonnelRecord[], sourceLabel: string) => {
    for (const rec of records) {
      const nrp = normalizeNrp(rec.NRP);
      if (!nrp) continue;
      const existing = personnelMap.get(nrp);
      if (existing) dedupedNrpCount++;
      const merged = mergeNormalizedPersonnel(existing, rec, {
        sourceLabel,
        updatedBy: "Drive Smart Reader",
      });
      if (merged) {
        personnelMap.set(nrp, merged as LocalPersonnelRecord);
      }
    }
  };

  for (const file of params.files) {
    const lower = file.name.toLowerCase();

    // 1. Brankas Terenkripsi AES-256-CBC (.enc / JSON { iv, encryptedData, compression? }) & AES-256-GCM (.lekenc)
    let encryptedJsonEnvelope: { iv: string; encryptedData: string; compression?: string } | null = null;
    if (lower.endsWith(".enc") || lower.endsWith(".json")) {
      try {
        const rawText = await file.text();
        const maybeObj = JSON.parse(rawText);
        if (maybeObj && typeof maybeObj.iv === "string" && typeof maybeObj.encryptedData === "string") {
          encryptedJsonEnvelope = {
            iv: maybeObj.iv,
            encryptedData: maybeObj.encryptedData,
            compression: typeof maybeObj.compression === "string" ? maybeObj.compression : undefined,
          };
        }
      } catch {
        if (lower.endsWith(".enc")) {
          throw new Error(`File terenkripsi ${file.name} bukan format JSON { iv, encryptedData } yang valid.`);
        }
      }
    }

    if (lower.endsWith(".lekenc") || lower.endsWith(".enc") || encryptedJsonEnvelope) {
      const pass = (params.passphrase || "").trim();
      const isAesCbc = lower.endsWith(".enc") || Boolean(encryptedJsonEnvelope);
      if (!pass) {
        needsPassphraseFiles.push(file.name);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: isAesCbc ? "Brankas .enc (AES-256-CBC)" : "Brankas .lekenc (AES-256-GCM)",
          classification: "vault",
          confidence: 100,
          summary: `Menunggu passphrase ${isAesCbc ? "AES-256-CBC" : "AES-256-GCM"} di memori untuk membuka data personel & regulasi.`,
          recordCount: 0,
          matchedSignals: [isAesCbc ? "AES-256-CBC" : "AES-256-GCM", "CLIENT-SIDE"],
          needsPassphrase: true,
        });
        continue;
      }

      const payload = encryptedJsonEnvelope
        ? await decryptWithCryptoJsAes256CbcAsync(encryptedJsonEnvelope, pass)
        : await decryptVaultPackage(await file.arrayBuffer(), pass);
      const cols = payload.collections || {};
      const payloadUploadedAt = String(
        payload.uploadedAt ||
          payload.exportedAt ||
          payload.meta?.uploadedAt ||
          payload.meta?.lastSyncedAt ||
          (file.lastModified ? new Date(file.lastModified).toISOString() : new Date().toISOString())
      );

      const rawPersList = (cols.personnel ||
        cols.master_perwira ||
        cols.master_perwira_records ||
        cols.master_bata_records ||
        []) as Record<string, any>[];
      const persList = (
        normalizePersonnelList(rawPersList, { sourceLabel: file.name }) as LocalPersonnelRecord[]
      ).map((p) => ({
        ...p,
        uploadedAt: p.uploadedAt || payloadUploadedAt,
      }));
      mergePersonnel(persList, file.name);

      const kapList = (cols.kaporlap || []) as LocalKaporlapRecord[];
      for (const k of kapList) {
        const key = normalizeNrp(k.nrp);
        if (key) kaporlapMap.set(key, k);
      }

      const regList = ((cols.regulations || []) as LocalRegulationDoc[]).map((r) => ({
        ...r,
        uploadedAt: r.uploadedAt || payloadUploadedAt,
      }));
      for (const r of regList) {
        if (r?.id) regMap.set(r.id, r);
      }

      if (Array.isArray(cols.audit_log)) {
        auditLog.push(...(cols.audit_log as LocalAuditEntry[]));
      }

      reports.push({
        id: `rep-${file.name}`,
        fileName: file.name,
        formatLabel: isAesCbc ? "Brankas .enc (Terdekripsi)" : "Brankas .lekenc (Terdekripsi)",
        classification: "vault",
        confidence: 100,
        summary: `Terdekripsi di memori: ${persList.length} Personel, ${kapList.length} Kaporlap, ${regList.length} Regulasi.`,
        recordCount: persList.length + kapList.length + regList.length,
        matchedSignals: [isAesCbc ? "AES-256-CBC" : "AES-256-GCM", "DATA PERSONEL", "REGULASI"],
      });
      continue;
    }

    // 2. Excel / CSV (.xlsx, .xls, .csv)
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });

      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName];
        if (!sheet) continue;
        const { headers, rows } = parseExcelMatrixWithSubheaders(sheet);
        if (rows.length === 0) continue;

        const headerJoined = headers.join(" ");
        const sampleJoined = rows
          .slice(0, 15)
          .map((r) => Object.values(r).slice(0, 12).join(" "))
          .join(" ");
        const combinedSignalText = `${file.name} ${sheetName} ${headerJoined} ${sampleJoined}`;

        const hasNrpCol = headers.some((h) => /\b(NRP|N_R_P|NO[_\s]?NRP|NIP)\b/i.test(h));
        const kaporlapHits = headers.filter((h) => KAPORLAP_SIGNAL_REGEX.test(h)).length;
        const personnelSignals = findSignals(headerJoined + " " + sampleJoined, PERSONNEL_SIGNAL_REGEX);
        const regSignals = findSignals(combinedSignalText, REGULATION_SIGNAL_REGEX);

        if (hasNrpCol && (kaporlapHits >= 2 || /kaporlap/i.test(`${file.name} ${sheetName}`))) {
          const parsedKap = rows
            .map((r) => normalizeKaporlapRow(r))
            .filter((k): k is LocalKaporlapRecord => k !== null);
          for (const k of parsedKap) {
            kaporlapMap.set(normalizeNrp(k.nrp), k);
          }
          reports.push({
            id: `rep-${file.name}-${sheetName}`,
            fileName: file.name,
            sheetName,
            formatLabel: "Spreadsheet Excel/CSV",
            classification: "kaporlap",
            confidence: 96,
            summary: `Diklasifikasikan sebagai DATA KAPORLAP (${parsedKap.length} baris ukuran seragam/sepatu).`,
            recordCount: parsedKap.length,
            matchedSignals: findSignals(headerJoined, KAPORLAP_SIGNAL_REGEX),
          });
          continue;
        }

        if (hasNrpCol || personnelSignals.length >= 2) {
          const normList = normalizePersonnelList(rows, {
            sourceLabel: wb.SheetNames.length > 1 ? `${file.name} [${sheetName}]` : file.name,
          }) as LocalPersonnelRecord[];

          if (normList.length > 0) {
            mergePersonnel(normList, file.name);
            reports.push({
              id: `rep-${file.name}-${sheetName}`,
              fileName: file.name,
              sheetName: wb.SheetNames.length > 1 ? sheetName : undefined,
              formatLabel: "Spreadsheet Excel/CSV",
              classification: "personel",
              confidence: 97,
              summary: `Diklasifikasikan sebagai DATA PERSONEL (${normList.length} personel ternormalisasi kunci NRP).`,
              recordCount: normList.length,
              matchedSignals: personnelSignals.length > 0 ? personnelSignals : ["NRP", "NAMA", "PANGKAT"],
            });
            continue;
          }
        }

        // Fallback: check if spreadsheet contains regulation text / table
        if (regSignals.length >= 1) {
          const textFromRows = rows
            .slice(0, 60)
            .map((r) => Object.values(r).filter(Boolean).join(" — "))
            .join("\n");
          const doc = buildRegulationDoc({
            fileName: wb.SheetNames.length > 1 ? `${file.name} (${sheetName})` : file.name,
            text: textFromRows,
          });
          regMap.set(doc.id, doc);
          reports.push({
            id: `rep-${file.name}-${sheetName}`,
            fileName: file.name,
            sheetName,
            formatLabel: "Spreadsheet Regulasi",
            classification: "regulasi",
            confidence: 88,
            summary: `Diklasifikasikan sebagai REGULASI (${doc.nomorDokumen}).`,
            recordCount: 1,
            matchedSignals: regSignals,
          });
        }
      }
      continue;
    }

    // 3. Word Document (.docx)
    if (lower.endsWith(".docx")) {
      const buf = await file.arrayBuffer();
      const text = await extractDocxText(buf);
      const regSignals = findSignals(`${file.name} ${text}`, REGULATION_SIGNAL_REGEX);
      const persSignals = findSignals(`${file.name} ${text}`, PERSONNEL_SIGNAL_REGEX);

      // Check if Word document actually holds a list of personnel without regulation keywords
      const extractedPers = tryExtractPersonnelFromTextLines(text, file.name);
      if (extractedPers.length >= 2 && regSignals.length === 0) {
        mergePersonnel(extractedPers, file.name);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: "Dokumen Word (.docx)",
          classification: "personel",
          confidence: 85,
          summary: `Terdeteksi daftar DATA PERSONEL (${extractedPers.length} personel) di dalam dokumen Word.`,
          recordCount: extractedPers.length,
          matchedSignals: persSignals,
        });
      } else {
        const doc = buildRegulationDoc({
          fileName: file.name,
          text,
          mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: file.size,
        });
        regMap.set(doc.id, doc);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: "Dokumen Word (.docx)",
          classification: "regulasi",
          confidence: regSignals.length > 0 ? 95 : 82,
          summary: `Diklasifikasikan sebagai REGULASI: ${doc.judul}`,
          recordCount: 1,
          matchedSignals: regSignals.length > 0 ? regSignals : ["DOKUMEN WORD", "ATURAN"],
        });
      }
      continue;
    }

    // 4. PDF Document (.pdf)
    if (lower.endsWith(".pdf")) {
      const buf = await file.arrayBuffer();
      const pdfRes = await extractPdfTextUniversal(buf);
      const cleanText = isRawPdfGarbage(pdfRes.text) ? "" : pdfRes.text;
      const regSignals = findSignals(`${file.name} ${cleanText}`, REGULATION_SIGNAL_REGEX);
      const persSignals = findSignals(`${file.name} ${cleanText}`, PERSONNEL_SIGNAL_REGEX);
      const dataUrl = file.size <= 1_200_000 ? await fileToDataUrl(file) : undefined;

      const extractedPers = !pdfRes.isScanned
        ? tryExtractPersonnelFromTextLines(cleanText, file.name)
        : [];

      if (extractedPers.length >= 3 && regSignals.length <= 1) {
        mergePersonnel(extractedPers, file.name);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: `PDF (${pdfRes.pageCount || 1} halaman)`,
          classification: "personel",
          confidence: 86,
          summary: `Terdeteksi tabel DATA PERSONEL (${extractedPers.length} personel) dari teks PDF.`,
          recordCount: extractedPers.length,
          matchedSignals: persSignals,
        });
      } else {
        const doc = buildRegulationDoc({
          fileName: file.name,
          text: cleanText,
          isScannedPdf: pdfRes.isScanned,
          mime: "application/pdf",
          sizeBytes: file.size,
          dataUrl,
        });
        regMap.set(doc.id, doc);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: pdfRes.isScanned ? "PDF Scan/Gambar" : `PDF (${pdfRes.pageCount || 1} hal)`,
          classification: "regulasi",
          confidence: pdfRes.isScanned ? 75 : 94,
          summary: pdfRes.isScanned
            ? SCANNED_PDF_NOTICE
            : `Diklasifikasikan sebagai REGULASI: ${doc.judul}`,
          recordCount: 1,
          matchedSignals: regSignals.length > 0 ? regSignals : ["DOKUMEN PDF"],
          isScannedOrImage: pdfRes.isScanned,
          warning: pdfRes.isScanned ? SCANNED_PDF_NOTICE : undefined,
        });
      }
      continue;
    }

    // 5. Image (.jpg, .jpeg, .png, .webp)
    if (/\.(jpg|jpeg|png|webp)$/i.test(lower)) {
      const dataUrl = file.size <= 3_500_000 ? await fileToDataUrl(file) : "";
      let visionText = "";
      let visionClass: "personel" | "regulasi" | null = null;

      if (
        params.enableImageAiVision &&
        dataUrl &&
        typeof navigator !== "undefined" &&
        navigator.onLine
      ) {
        try {
          const resp = await fetch("/api/drive-analyzer/extract-image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileName: file.name,
              mimeType: file.type || "image/jpeg",
              dataUrl,
            }),
          });
          if (resp.ok) {
            const json = await resp.json();
            if (json?.ok && json.extractedText) {
              visionText = String(json.extractedText);
              visionClass = json.classification === "personel" ? "personel" : "regulasi";
            }
          }
        } catch {
          // Abaikan error network, lanjut klasifikasi lokal
        }
      }

      const combined = `${file.name} ${visionText}`;
      const regSignals = findSignals(combined, REGULATION_SIGNAL_REGEX);
      const persSignals = findSignals(combined, PERSONNEL_SIGNAL_REGEX);
      const extractedPers = visionText ? tryExtractPersonnelFromTextLines(visionText, file.name) : [];

      if ((visionClass === "personel" || extractedPers.length > 0) && extractedPers.length > 0) {
        mergePersonnel(extractedPers, file.name);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: "Gambar (AI OCR)",
          classification: "personel",
          confidence: 82,
          summary: `Ekstraksi gambar mendeteksi ${extractedPers.length} personel.`,
          recordCount: extractedPers.length,
          matchedSignals: persSignals,
          isScannedOrImage: true,
        });
      } else {
        const doc = buildRegulationDoc({
          fileName: file.name,
          text: visionText,
          isScannedPdf: !visionText,
          mime: file.type || "image/jpeg",
          sizeBytes: file.size,
          dataUrl: dataUrl || undefined,
        });
        regMap.set(doc.id, doc);
        reports.push({
          id: `rep-${file.name}`,
          fileName: file.name,
          formatLabel: visionText ? "Gambar (AI OCR)" : "Gambar Scan (JPG/PNG)",
          classification: "regulasi",
          confidence: visionText ? 88 : 72,
          summary: visionText
            ? `Diklasifikasikan sebagai REGULASI via AI Vision: ${doc.judul}`
            : `Lampiran gambar regulasi tersimpan (${file.name}). Hubungkan internet untuk ekstraksi teks otomatis.`,
          recordCount: 1,
          matchedSignals: regSignals.length > 0 ? regSignals : ["GAMBAR SCAN"],
          isScannedOrImage: true,
        });
      }
      continue;
    }

    // 6. JSON Backup / Plain Text
    if (lower.endsWith(".json")) {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const persArr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.personnel)
        ? parsed.personnel
        : Array.isArray(parsed?.data)
        ? parsed.data
        : [];
      const kapArr = Array.isArray(parsed?.kaporlap) ? parsed.kaporlap : [];
      const regArr = Array.isArray(parsed?.regulations) ? parsed.regulations : [];

      if (persArr.length > 0) {
        const norm = normalizePersonnelList(persArr, { sourceLabel: file.name }) as LocalPersonnelRecord[];
        mergePersonnel(norm, file.name);
      }
      for (const k of kapArr) {
        const key = normalizeNrp(k.nrp);
        if (key) kaporlapMap.set(key, k);
      }
      for (const r of regArr) {
        if (r?.id) regMap.set(r.id, r);
      }

      reports.push({
        id: `rep-${file.name}`,
        fileName: file.name,
        formatLabel: "JSON Backup",
        classification: persArr.length > 0 ? "personel" : "regulasi",
        confidence: 98,
        summary: `JSON dimuat: ${persArr.length} Personel, ${kapArr.length} Kaporlap, ${regArr.length} Regulasi.`,
        recordCount: persArr.length + kapArr.length + regArr.length,
        matchedSignals: ["JSON"],
      });
    } else if (lower.endsWith(".txt")) {
      const text = await file.text();
      const doc = buildRegulationDoc({ fileName: file.name, text, mime: "text/plain" });
      regMap.set(doc.id, doc);
      reports.push({
        id: `rep-${file.name}`,
        fileName: file.name,
        formatLabel: "Teks (.txt)",
        classification: "regulasi",
        confidence: 85,
        summary: `Diklasifikasikan sebagai REGULASI: ${doc.judul}`,
        recordCount: 1,
        matchedSignals: findSignals(text, REGULATION_SIGNAL_REGEX),
      });
    }
  }

  const personnel = Array.from(personnelMap.values());
  const kaporlap = Array.from(kaporlapMap.values());
  const regulations = Array.from(regMap.values());

  return {
    reports,
    personnel,
    kaporlap,
    regulations,
    auditLog,
    needsPassphraseFiles,
    mergedStats: {
      totalFiles: params.files.length,
      personnelCount: personnel.length,
      kaporlapCount: kaporlap.length,
      regulationCount: regulations.length,
      dedupedNrpCount,
    },
  };
}
