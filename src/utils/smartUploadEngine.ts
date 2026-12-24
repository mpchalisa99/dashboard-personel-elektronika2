import * as XLSX from "xlsx";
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
  textSnippet?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentDataUrl?: string;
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

function sheetToSmartRows(sheet: XLSX.WorkSheet): {
  headers: string[];
  rows: Record<string, any>[];
} {
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });
  if (!matrix || matrix.length === 0) return { headers: [], rows: [] };

  const headerIdx = findHeaderRowIndex(matrix);
  const rawHeaderRow = matrix[headerIdx] || [];
  const headers: string[] = [];
  const seenHeaders = new Map<string, number>();

  rawHeaderRow.forEach((cell: any, colIdx: number) => {
    let base = String(cell ?? "").replace(/\s+/g, " ").trim();
    if (!base) base = `KOLOM_${colIdx + 1}`;
    const count = seenHeaders.get(base) || 0;
    seenHeaders.set(base, count + 1);
    headers.push(count > 0 ? `${base}_${count + 1}` : base);
  });

  const rows: Record<string, any>[] = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const arr = matrix[r];
    if (!Array.isArray(arr)) continue;
    let hasValue = false;
    const obj: Record<string, any> = {};
    for (let c = 0; c < headers.length; c++) {
      const val = arr[c] ?? "";
      if (val !== "" && val !== null && val !== undefined) hasValue = true;
      obj[headers[c]] = val;
    }
    if (hasValue) rows.push(obj);
  }

  return { headers, rows };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

function extractReadablePdfText(buffer: ArrayBuffer): string {
  try {
    const bytes = new Uint8Array(buffer);
    const decoded = new TextDecoder("latin1").decode(bytes);
    const chunks: string[] = [];

    // Ambil teks di dalam operator PDF (...) Tj / TJ
    const literalRegex = /\(([^()\\]{3,160}|(?:\\.|[^()\\]){4,180})\)\s*(?:Tj|'|")/g;
    let m: RegExpExecArray | null;
    while ((m = literalRegex.exec(decoded)) !== null && chunks.length < 400) {
      const cleaned = m[1]
        .replace(/\\n/g, " ")
        .replace(/\\r/g, " ")
        .replace(/\\t/g, " ")
        .replace(/\\([()\\])/g, "$1")
        .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (cleaned.length >= 3 && /[a-zA-Z0-9]/.test(cleaned)) {
        chunks.push(cleaned);
      }
    }

    if (chunks.length >= 5) {
      return chunks.join(" ").slice(0, 6000);
    }

    // Fallback: ambil sekuens kata terbaca
    const printable = decoded
      .replace(/[^\x20-\x7E\n\r]/g, " ")
      .replace(/\s+/g, " ")
      .match(/[A-Za-z0-9.,/()-]{4,}/g);
    return printable ? printable.slice(0, 350).join(" ").slice(0, 4000) : "";
  } catch {
    return "";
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

function buildRegulationFromText(params: {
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
}): LocalRegulationDoc {
  const baseName = params.fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  const fullText = `${baseName}\n${params.text || ""}`;

  let jenis: RegulationType = params.aiMeta?.jenis || "Peraturan";
  if (!params.aiMeta?.jenis) {
    if (/\b(kep|keputusan|skep)\b/i.test(fullText)) jenis = "Keputusan";
    else if (/\b(se\/|surat edaran)\b/i.test(fullText)) jenis = "Surat Edaran";
    else if (/\b(ins\/|instruksi)\b/i.test(fullText)) jenis = "Instruksi";
    else if (/\b(juknis|jukmin|petunjuk teknis|petunjuk administrasi)\b/i.test(fullText)) {
      jenis = "Juknis/Jukmin";
    }
  }

  let nomorDokumen = cleanTextField(params.aiMeta?.nomorDokumen);
  if (!nomorDokumen) {
    const numMatch = /(?:Perpres|Perpang|Perkasau|Kep|Skep|SE|Ins|Nomor|No\.?)\s*[:.]?\s*([A-Za-z0-9/.\- ]{3,40})/i.exec(
      fullText
    );
    nomorDokumen = numMatch ? numMatch[0].trim().slice(0, 60) : baseName.slice(0, 50) || `DOC-${Date.now()}`;
  }

  const judul =
    cleanTextField(params.aiMeta?.judul) ||
    cleanTextField(params.text.split(/\r?\n/).find((l) => l.trim().length > 10)?.slice(0, 140)) ||
    baseName ||
    "Dokumen Regulasi Baru";

  const parsedDate = parseFlexibleDate(params.aiMeta?.tanggalTerbit);
  const yearMatch = /\b(20\d{2}|19\d{2})\b/.exec(fullText);
  const tahun = parsedDate
    ? Number(parsedDate.slice(0, 4))
    : yearMatch
    ? Number(yearMatch[1])
    : new Date().getFullYear();
  const tanggalTerbit = parsedDate || `${tahun}-01-01`;

  const ringkasan =
    cleanTextField(params.aiMeta?.ringkasan) ||
    cleanTextField(params.text.replace(/\s+/g, " ").slice(0, 320)) ||
    `Dokumen regulasi diimpor melalui Smart Auto-Upload dari ${params.fileName}.`;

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
    ringkasan,
    lampiranNama: params.attachmentName || params.fileName,
    lampiranMime: params.attachmentMime,
    lampiranDataUrl: params.attachmentDataUrl || undefined,
    lampiranText: params.text ? params.text.slice(0, 5000) : undefined,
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
    return {
      category: "regulasi",
      confidence: 88,
      columnMappings: {},
      needsAiAssist: true, // AI dapat bantu ekstrak nomor & ringkasan regulasi jika online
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

  // Cek kolom personel & pangkat sampel
  let perwiraCount = 0;
  let bintaraCount = 0;
  let tamtamaCount = 0;

  for (const row of part.rows.slice(0, 40)) {
    const pkt = String(
      row.PANGKAT ?? row.pangkat ?? row.PKT ?? row.pkt ?? row.RANK ?? ""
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

  const hasStandardNrp = colKeys.some((c) => ["NRP", "N_R_P", "NO_NRP", "NIP"].includes(c));
  const hasStandardNama = colKeys.some((c) => ["NAMA", "NAMA_LENGKAP", "NAME"].includes(c));
  const hasCombinedTtl = colKeys.some((c) => ["TTL", "TEMPAT_TGL_LAHIR", "TEMPAT_TANGGAL_LAHIR"].includes(c));
  const knownCount = colKeys.filter((c) => KNOWN_PERSONNEL_HEADER_TOKENS.has(c)).length;

  const confidence = hasStandardNrp && hasStandardNama ? Math.min(98, 74 + knownCount * 3) : 55;
  const needsAiAssist = !hasStandardNrp || !hasStandardNama || knownCount < 3 || hasCombinedTtl || /(KORPS|PANGKAT)/.test(joinedCols) === false;

  return {
    category,
    confidence,
    columnMappings: {},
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

  for (const rec of deduped) {
    if (params.existingPersonnelMap.has(rec.NRP)) updatedCount++;
    else newCount++;
    if (!rec.TGL_LAHIR) missingTtlCount++;
  }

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
    const extracted = extractReadablePdfText(buffer);
    const dataUrl = file.size <= 1_200_000 ? await fileToDataUrl(file) : "";
    return [
      {
        id: `part-${file.name}-pdf-${Math.random().toString(36).slice(2, 6)}`,
        sourceLabel: file.name,
        fileName: file.name,
        kind: "text_doc",
        headers: [],
        rows: [],
        textSnippet: extracted || `Dokumen PDF Regulasi: ${file.name} (${Math.round(file.size / 1024)} KB)`,
        attachmentName: file.name,
        attachmentMime: "application/pdf",
        attachmentDataUrl: dataUrl || undefined,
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
    const { headers, rows } = sheetToSmartRows(sheet);
    if (rows.length === 0) continue;
    parts.push({
      id: `part-${file.name}-${sheetName}-${Math.random().toString(36).slice(2, 6)}`,
      sourceLabel: workbook.SheetNames.length > 1 ? `${file.name} [${sheetName}]` : file.name,
      fileName: file.name,
      sheetName,
      kind: "tabular",
      headers,
      rows,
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

  const syntheticPart: RawParsedPart = {
    id: params.batch.id,
    sourceLabel: params.batch.sourceLabel,
    fileName: params.batch.fileName,
    sheetName: params.batch.sheetName,
    kind: params.batch.rawRows.length > 0 ? "tabular" : "text_doc",
    headers: params.batch.detectedHeaders,
    rows: params.batch.rawRows,
    textSnippet: params.batch.regulationDocs[0]?.lampiranText || params.batch.regulationDocs[0]?.ringkasan || "",
    attachmentName: params.batch.regulationDocs[0]?.lampiranNama,
    attachmentMime: params.batch.regulationDocs[0]?.lampiranMime,
    attachmentDataUrl: params.batch.regulationDocs[0]?.lampiranDataUrl,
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
