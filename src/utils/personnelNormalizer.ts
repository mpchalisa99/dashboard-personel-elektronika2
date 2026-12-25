import type { Personnel } from "../mockData";
import { calculateBUPAndPensionDate } from "./pensionRules";
import { findRankDefinition, type GolonganType } from "./rankHierarchy";
import { extractStrictSixDigitNrp } from "./excelMatrixParser";

export interface DataVerificationIssue {
  field: string;
  rawValue: string;
  reason: string;
  type: "invalid_date" | "formula_error" | "unmapped_subkorps";
}

export interface PersonnelSourceMeta {
  detectedKeys: string[];
  matchedFields: Record<string, string>;
  sourceLabels: string[];
  rawSnapshot?: Record<string, string>;
  verificationIssues?: DataVerificationIssue[];
}

export interface NormalizedPersonnel extends Personnel {
  kategori?: "perwira" | "bintara" | "tamtama";
  updatedAt?: string;
  updatedBy?: string;
  _SOURCE_META?: PersonnelSourceMeta;
}

const EMPTY_STRINGS = new Set([
  "",
  "-",
  "--",
  "---",
  "—",
  "null",
  "undefined",
  "n/a",
  "na",
  "nan",
  "none",
  "kosong",
  "tidak ada",
]);

export function isExcelFormulaError(val: unknown): boolean {
  if (val === null || val === undefined || typeof val === "number" || val instanceof Date) {
    return false;
  }
  const s = String(val).trim();
  if (!s.startsWith("#")) return false;
  return /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|CALC!|SPILL!|GETTING_DATA|ERROR!|[A-Z0-9_/!?]+)$/i.test(s);
}

export function isEmptyField(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "number") {
    return Number.isNaN(val) || val === 0;
  }
  if (isExcelFormulaError(val)) return true;
  const s = String(val).trim().toLowerCase();
  return EMPTY_STRINGS.has(s);
}

export function cleanTextField(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (isExcelFormulaError(val)) return "";
  const s = String(val).replace(/\s+/g, " ").trim();
  if (EMPTY_STRINGS.has(s.toLowerCase())) return "";
  return s;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  pebruari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agt: 8,
  ags: 8,
  agu: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nop: 11,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

function formatIsoDate(year: number, month: number, day: number): string {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1920 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return "";
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return "";
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Mengurai berbagai format tanggal (ISO YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY,
 * nama bulan Indonesia/Inggris, atau Excel Serial Number) menjadi YYYY-MM-DD.
 */
export function parseFlexibleDate(raw: unknown): string {
  if (raw === null || raw === undefined) return "";

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return "";
    return formatIsoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  }

  // Numeric Excel serial date (e.g. 29345 -> 1980-05-04)
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 1000 || raw > 90000) return "";
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (Number.isNaN(d.getTime())) return "";
    return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }

  const s = String(raw).trim();
  if (!s || EMPTY_STRINGS.has(s.toLowerCase())) return "";

  // String angka Excel serial (misal "29345" atau "36526.0")
  if (/^\d{4,6}(\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (num >= 1000 && num <= 90000) {
      const utcMs = Math.round((num - 25569) * 86400 * 1000);
      const d = new Date(utcMs);
      if (!Number.isNaN(d.getTime())) {
        return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      }
    }
    return "";
  }

  // ISO with time or plain YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (isoMatch) {
    return formatIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (with smart MM/DD fallback if middle > 12)
  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s].*)?$/.exec(s);
  if (dmyMatch) {
    let part1 = Number(dmyMatch[1]);
    let part2 = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (part2 > 12 && part1 <= 12) {
      // MM/DD/YYYY
      return formatIsoDate(year, part1, part2);
    }
    return formatIsoDate(year, part2, part1);
  }

  // DD-MM-YY or DD/MM/YY (dua digit tahun, asumsikan 1940-2039)
  const dmyShortYear = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/.exec(s);
  if (dmyShortYear) {
    const day = Number(dmyShortYear[1]);
    const month = Number(dmyShortYear[2]);
    const yy = Number(dmyShortYear[3]);
    const year = yy >= 40 ? 1900 + yy : 2000 + yy;
    return formatIsoDate(year, month, day);
  }

  // Format teks nama bulan: "12 Mei 1980", "12-Mei-1980", "05 Ags 1985", "May 12, 1980"
  const textDmy = /^(\d{1,2})[\s\-./]+([a-zA-Z]+)[\s\-.,/]+(\d{4})$/.exec(s);
  if (textDmy) {
    const day = Number(textDmy[1]);
    const mKey = textDmy[2].toLowerCase();
    const month = MONTH_MAP[mKey];
    const year = Number(textDmy[3]);
    if (month) return formatIsoDate(year, month, day);
  }

  const textMdy = /^([a-zA-Z]+)[\s\-./]+(\d{1,2})[\s\-.,/]+(\d{4})$/.exec(s);
  if (textMdy) {
    const mKey = textMdy[1].toLowerCase();
    const month = MONTH_MAP[mKey];
    const day = Number(textMdy[2]);
    const year = Number(textMdy[3]);
    if (month) return formatIsoDate(year, month, day);
  }

  // Format kompak 8 digit YYYYMMDD atau DDMMYYYY
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (compact) {
    const yr = Number(compact[1]);
    if (yr >= 1930 && yr <= 2099) {
      return formatIsoDate(yr, Number(compact[2]), Number(compact[3]));
    }
    // Coba DDMMYYYY
    const yr2 = Number(s.slice(4, 8));
    if (yr2 >= 1930 && yr2 <= 2099) {
      return formatIsoDate(yr2, Number(s.slice(2, 4)), Number(s.slice(0, 2)));
    }
  }

  return "";
}

export function toLocalDateFromFlexible(raw: unknown): Date | null {
  const iso = parseFlexibleDate(raw);
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function isoToDDMMYYYY(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return "";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export interface ParsedDateDetailed {
  iso: string;
  display: string;
  isError: boolean;
  isFormulaError: boolean;
  rawValue: string;
  reason?: string;
}

/**
 * Mengurai berbagai format tanggal (Date, Excel serial epoch 1899-12-30, DD-MM-YYYY,
 * DD/MM/YYYY, YYYY-MM-DD, nama bulan) secara defensif tanpa melempar exception.
 * Nilai non-tanggal (mis. "Kapten" pada TMTPKT) atau error Excel (#N/A, #REF!, #VALUE!)
 * ditandai isError=true dengan iso="" agar dicatat secara senyap di log verifikasi.
 */
export function parseDateDetailed(raw: unknown): ParsedDateDetailed {
  if (raw === null || raw === undefined) {
    return { iso: "", display: "", isError: false, isFormulaError: false, rawValue: "" };
  }

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      return {
        iso: "",
        display: "",
        isError: true,
        isFormulaError: false,
        rawValue: String(raw),
        reason: "Objek tanggal tidak valid",
      };
    }
    const iso = formatIsoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    return {
      iso,
      display: iso ? isoToDDMMYYYY(iso) : "",
      isError: !iso,
      isFormulaError: false,
      rawValue: iso || String(raw),
      reason: iso ? undefined : "Tanggal di luar rentang valid (1920-2100)",
    };
  }

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw === 0) {
      return { iso: "", display: "", isError: false, isFormulaError: false, rawValue: "" };
    }
    if (raw < 1000 || raw > 90000) {
      return {
        iso: "",
        display: "",
        isError: true,
        isFormulaError: false,
        rawValue: String(raw),
        reason: "Angka serial tanggal di luar rentang valid",
      };
    }
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (Number.isNaN(d.getTime())) {
      return {
        iso: "",
        display: "",
        isError: true,
        isFormulaError: false,
        rawValue: String(raw),
        reason: "Gagal mengonversi serial tanggal Excel",
      };
    }
    const iso = formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    return {
      iso,
      display: iso ? isoToDDMMYYYY(iso) : "",
      isError: !iso,
      isFormulaError: false,
      rawValue: String(raw),
      reason: iso ? undefined : "Serial tanggal Excel menghasilkan tanggal tidak valid",
    };
  }

  const s = String(raw).trim();
  if (!s || EMPTY_STRINGS.has(s.toLowerCase())) {
    return { iso: "", display: "", isError: false, isFormulaError: false, rawValue: s };
  }

  if (isExcelFormulaError(s)) {
    return {
      iso: "",
      display: "",
      isError: true,
      isFormulaError: true,
      rawValue: s,
      reason: `Error rumus Excel (${s})`,
    };
  }

  const parsedIso = parseFlexibleDate(raw);
  if (parsedIso) {
    return {
      iso: parsedIso,
      display: isoToDDMMYYYY(parsedIso),
      isError: false,
      isFormulaError: false,
      rawValue: s,
    };
  }

  return {
    iso: "",
    display: "",
    isError: true,
    isFormulaError: false,
    rawValue: s,
    reason: `Bukan format tanggal valid ("${s}")`,
  };
}

export function formatIndonesianDateDisplay(raw: unknown): string {
  const iso = parseFlexibleDate(raw);
  if (!iso) return "-";
  return isoToDDMMYYYY(iso);
}

/**
 * Memecah kolom gabungan TTL (contoh: "Bandung, 12-05-1980", "Jakarta / 1985-04-02", "Solo 5 Mei 1979")
 */
export function splitCombinedTTL(raw: unknown): { tmpLahir: string; tglLahir: string } {
  const s = cleanTextField(raw);
  if (!s) return { tmpLahir: "", tglLahir: "" };

  // Jika seluruh string langsung berupa tanggal valid
  const wholeDate = parseFlexibleDate(s);
  if (wholeDate) {
    return { tmpLahir: "", tglLahir: wholeDate };
  }

  // Pisah berdasarkan koma atau slash atau titik koma
  const sepMatch = /^(.+?)[,;/|]+\s*(.+)$/.exec(s);
  if (sepMatch) {
    const left = cleanTextField(sepMatch[1]);
    const right = cleanTextField(sepMatch[2]);
    const parsedRight = parseFlexibleDate(right);
    if (parsedRight) {
      return { tmpLahir: left, tglLahir: parsedRight };
    }
    const parsedLeft = parseFlexibleDate(left);
    if (parsedLeft) {
      return { tmpLahir: right, tglLahir: parsedLeft };
    }
  }

  // Coba deteksi tanggal di akhir kalimat tanpa koma: "Surabaya 12-05-1980" atau "Surabaya 12 Mei 1980"
  const tailMatch = /^([A-Za-z.\s()-]{2,}?)\s+(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}\s+[A-Za-z]+\s+\d{4})$/.exec(s);
  if (tailMatch) {
    const parsedTail = parseFlexibleDate(tailMatch[2]);
    if (parsedTail) {
      return { tmpLahir: cleanTextField(tailMatch[1]), tglLahir: parsedTail };
    }
  }

  // Hanya nama tempat
  return { tmpLahir: s, tglLahir: "" };
}

export interface SafeAgeInfo {
  age: number | null;
  fractionalAge: number | null;
  isValid: boolean;
  label: string;
  shortLabel: string;
  warning?: string;
}

export function getSafeBirthAge(tglLahirRaw: unknown): SafeAgeInfo {
  const dt = toLocalDateFromFlexible(tglLahirRaw);
  if (!dt) {
    return {
      age: null,
      fractionalAge: null,
      isValid: false,
      label: "-",
      shortLabel: "-",
      warning: "Data sumber kosong",
    };
  }

  const today = new Date();
  let age = today.getFullYear() - dt.getFullYear();
  const m = today.getMonth() - dt.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dt.getDate())) {
    age--;
  }

  if (age <= 0 || age > 110) {
    return {
      age: null,
      fractionalAge: null,
      isValid: false,
      label: "-",
      shortLabel: "-",
      warning: "Data sumber tidak valid",
    };
  }

  const fractionalAge = parseFloat(
    ((today.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24 * 365.25)).toFixed(1)
  );

  return {
    age,
    fractionalAge,
    isValid: true,
    label: `${age} Tahun`,
    shortLabel: `${age} Thn`,
  };
}

function canonicalKey(key: string): string {
  return key
    .replace(/^\uFEFF/, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function buildKeyLookup(raw: Record<string, any>): {
  lookup: Map<string, { rawKey: string; value: unknown }>;
  detectedKeys: string[];
} {
  const lookup = new Map<string, { rawKey: string; value: unknown }>();
  const detectedKeys: string[] = [];

  for (const [k, v] of Object.entries(raw || {})) {
    if (k === "_SOURCE_META") continue;
    detectedKeys.push(k);
    const ck = canonicalKey(k);
    if (!ck) continue;
    const existing = lookup.get(ck);
    if (!existing || (isEmptyField(existing.value) && !isEmptyField(v))) {
      lookup.set(ck, { rawKey: k, value: v });
    }
  }

  return { lookup, detectedKeys };
}

function pickAlias(
  lookup: Map<string, { rawKey: string; value: unknown }>,
  aliases: string[]
): { value: string; matchedKey?: string } {
  for (const alias of aliases) {
    const ck = canonicalKey(alias);
    const hit = lookup.get(ck);
    if (hit && !isEmptyField(hit.value)) {
      return { value: cleanTextField(hit.value), matchedKey: hit.rawKey };
    }
  }
  return { value: "" };
}

function pickDateAlias(
  lookup: Map<string, { rawKey: string; value: unknown }>,
  aliases: string[],
  fieldLabel?: string,
  issues?: DataVerificationIssue[]
): { value: string; display: string; matchedKey?: string } {
  for (const alias of aliases) {
    const ck = canonicalKey(alias);
    const hit = lookup.get(ck);
    if (hit && hit.value !== null && hit.value !== undefined && String(hit.value).trim() !== "") {
      const detailed = parseDateDetailed(hit.value);
      if (detailed.iso) {
        return { value: detailed.iso, display: detailed.display, matchedKey: hit.rawKey };
      }
      if (detailed.isError && fieldLabel && issues) {
        issues.push({
          field: fieldLabel,
          rawValue: detailed.rawValue,
          reason: detailed.reason || "Nilai tanggal tidak valid",
          type: detailed.isFormulaError ? "formula_error" : "invalid_date",
        });
      }
      return { value: "", display: "", matchedKey: hit.rawKey };
    }
  }
  return { value: "", display: "" };
}

export function normalizeNrp(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? String(Math.trunc(raw)) : "";
  }
  const s = cleanTextField(raw)
    .replace(/\.0+$/, "")
    .replace(/[\s.]+/g, "");
  return s;
}

export function isValidStrictPersonnelNrp(raw: unknown): boolean {
  return extractStrictSixDigitNrp(raw) !== "";
}

export function detectGenderFromFields(
  pangkatRaw: string,
  korpsRaw?: string,
  sumberRaw?: string
): "Wara" | "Pria" {
  const combined = `${pangkatRaw || ""} ${korpsRaw || ""} ${sumberRaw || ""}`;
  if (/\(\s*w\s*\)|\bwara\b|\btaruni\b|\bwanita\b/i.test(combined)) {
    return "Wara";
  }
  return "Pria";
}

export function normalizeRankAndStrata(
  pangkatInput: string,
  korpsInput?: string,
  sumberInput?: string
): {
  pangkat: string;
  golongan: GolonganType;
  strata: "PATI" | "PAMEN" | "PAMA" | "Bintara" | "Tamtama";
  kategori: "perwira" | "bintara" | "tamtama";
  gender: "Wara" | "Pria";
} {
  const rawStr = cleanTextField(pangkatInput);
  const gender = detectGenderFromFields(rawStr, korpsInput, sumberInput);

  // Bersihkan sufiks TNI / Lek / (W) saat pencocokan
  const stripped = rawStr
    .replace(/\(\s*w\s*\)/gi, "")
    .replace(/\s+TNI(?:\s+AU)?$/i, "")
    .replace(/\s+Lek$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const def = findRankDefinition(stripped);
  if (def) {
    const strata: "PATI" | "PAMEN" | "PAMA" | "Bintara" | "Tamtama" =
      def.subGolongan === "Pati"
        ? "PATI"
        : def.subGolongan === "Pamen"
          ? "PAMEN"
          : def.subGolongan === "Pama"
            ? "PAMA"
            : def.golongan === "Bintara"
              ? "Bintara"
              : "Tamtama";
    const kategori: "perwira" | "bintara" | "tamtama" =
      def.golongan === "Perwira"
        ? "perwira"
        : def.golongan === "Tamtama"
          ? "tamtama"
          : "bintara";
    return {
      pangkat: def.code,
      golongan: def.golongan,
      strata,
      kategori,
      gender,
    };
  }

  const fallbackKat = normalizeKategoriByPangkat(stripped);
  return {
    pangkat: stripped || rawStr,
    golongan: fallbackKat === "perwira" ? "Perwira" : fallbackKat === "tamtama" ? "Tamtama" : "Bintara",
    strata: fallbackKat === "perwira" ? "PAMA" : fallbackKat === "tamtama" ? "Tamtama" : "Bintara",
    kategori: fallbackKat,
    gender,
  };
}

export function normalizeKategoriByPangkat(pangkat: string): "perwira" | "bintara" | "tamtama" {
  const r = String(pangkat || "").toLowerCase();
  if (
    r.includes("mars") ||
    r.includes("kol") ||
    r.includes("letkol") ||
    r.includes("mayor") ||
    r.includes("kapten") ||
    r.includes("lettu") ||
    r.includes("letda")
  ) {
    return "perwira";
  }
  if (
    r.includes("praka") ||
    r.includes("pratu") ||
    r.includes("prada") ||
    r.includes("kopka") ||
    r.includes("koptu") ||
    r.includes("kopda")
  ) {
    return "tamtama";
  }
  return "bintara";
}

export type AcademicQualificationLevel = "S3" | "S2" | "S1" | "D3" | "SMA";
export type SubKorpsCategory = "Radar" | "Komunikasi" | "Avionik" | "Belum Terpetakan";

export interface MDPInfo {
  hasValidTmt: boolean;
  years: number | null;
  wholeYears: number | null;
  tahunMulaiPa: number;
  tmtPerwiraIso: string;
  displayText: string;
  statusLabel: "Terhitung" | "Perlu Cek Berkas";
}

const ACADEMIC_RANK: Record<AcademicQualificationLevel, number> = {
  SMA: 0,
  D3: 1,
  S1: 2,
  S2: 3,
  S3: 4,
};

function classifyDegreeFromSingleText(raw: string, allowNameSuffixes = false): AcademicQualificationLevel {
  const s = cleanTextField(raw);
  if (!s) return "SMA";

  // Hilangkan spasi dan tanda hubung untuk pencocokan jenjang standar ("S-3" -> "S3", "S 2" -> "S2", "D 3" -> "D3")
  const upper = s.toUpperCase();
  const compactLevel = upper.replace(/S[\s\-]+([123])/g, "S$1").replace(/D[\s\-]+([34])/g, "D$1");

  // S3 / Doktor
  if (
    /(?:^|[\s,;/(.])(?:S3|DOKTOR|PH\.?\s*D\.?)(?=$|[\s,;/.)])/i.test(compactLevel) ||
    /(?:^|[\s,;/(.])DR\.?(?=\s|,|$)/i.test(upper)
  ) {
    return "S3";
  }

  // S2 / Magister / Gelar S2 (M.M., M.Han., M.T., M.Si., M.Kom., dll.)
  if (
    /(?:^|[\s,;/(.])(?:S2|MAGISTER|PASCA\s*SARJANA|M\.?\s*(?:M|HAN|T|SI|KOM|H|PD|SC|ENG|SOS|BA|B\.?A|I\.?KOM|TR(?:\.[A-Z]+)?|A\.?P|KEP|KES|FARM|AK)\.?)(?=$|[\s,;/.)])/i.test(
      compactLevel
    )
  ) {
    return "S2";
  }

  // S1 / D4 / Sarjana / Gelar S1 (S.T., S.Kom., S.E., S.H., S.Si., dll.)
  if (
    /(?:^|[\s,;/(.])(?:S1|D4|SARJANA|S\.?\s*(?:T|KOM|E|H|SI|SOS|PD|PSI|IP|I\.?P|I\.?K|IK|PT|FARM|KEP|KM|TR(?:\.[A-Z]+)?|SN|AG|HUM)\.?)(?=$|[\s,;/.)])/i.test(
      compactLevel
    )
  ) {
    return "S1";
  }

  // D3 / Diploma / A.Md
  if (
    /(?:^|[\s,;/(.])(?:D3|DIPLOMA\s*(?:3|III)|A\.?\s*MD\.?(?:\.[A-Z]+)?)(?=$|[\s,;/.)])/i.test(
      compactLevel
    )
  ) {
    return "D3";
  }

  // Pencocokan tambahan khusus field pendidikan yang hanya berisi singkatan tanpa spasi/tanda hubung
  if (!allowNameSuffixes) {
    const bare = upper.replace(/[\s\-_.]+/g, "");
    if (bare === "S3" || bare === "DR" || bare === "DOKTOR" || bare === "PHD") return "S3";
    if (bare === "S2" || bare === "MM" || bare === "MHAN" || bare === "MT" || bare === "MSI" || bare === "MKOM" || bare === "MH") return "S2";
    if (bare === "S1" || bare === "D4" || bare === "ST" || bare === "SKOM" || bare === "SE" || bare === "SH" || bare === "SSI") return "S1";
    if (bare === "D3" || bare === "AMD") return "D3";
  }

  return "SMA";
}

export type StandardizedDikumti = "S3" | "S2" | "S1" | "D3" | "SMA/SMK/MA" | "SMP/SLTP" | "";

/**
 * Standarisasi ketat DIKUMTI (HANYA pendidikan formal umum).
 * Tidak pernah menerima / menyalin nilai pendidikan militer (Lemhannas, Sesko TNI, Seskoau, Sekkau, Setukpa).
 */
export function normalizeDikumti(raw: unknown): {
  value: StandardizedDikumti;
  level: AcademicQualificationLevel | "";
  isFormulaError: boolean;
  rawValue: string;
} {
  if (raw === null || raw === undefined) {
    return { value: "", level: "", isFormulaError: false, rawValue: "" };
  }
  const rawStr = String(raw).trim();
  if (!rawStr || EMPTY_STRINGS.has(rawStr.toLowerCase())) {
    return { value: "", level: "", isFormulaError: false, rawValue: rawStr };
  }
  if (isExcelFormulaError(rawStr)) {
    return { value: "", level: "", isFormulaError: true, rawValue: rawStr };
  }

  const upper = rawStr.toUpperCase().replace(/\s+/g, " ").trim();
  const compact = upper
    .replace(/S[\s\-]+([123])/g, "S$1")
    .replace(/D[\s\-]+(III|3|IV|4)/g, (_m, g1) => (g1 === "III" || g1 === "3" ? "D3" : "D4"));

  // Abaikan jika isinya ternyata pendidikan militer (jangan masuk ke DIKUMTI!)
  if (/\b(LEMHANNAS|LEMHANAS|SESKO\s*TNI|SESKOTNI|SESKOAU|SESKO|SEKKAU|SETUKPA|SETUKBA|SESPIMTI|PPRA|AWC)\b/i.test(upper)) {
    return { value: "", level: "", isFormulaError: false, rawValue: rawStr };
  }

  if (/(?:^|[\s,;/(.])(S3|DOKTOR|PH\.?\s*D\.?)(?=$|[\s,;/.)])/i.test(compact) || /(?:^|[\s,;/(.])DR\.?(?=\s|,|$)/i.test(upper)) {
    return { value: "S3", level: "S3", isFormulaError: false, rawValue: rawStr };
  }
  if (/(?:^|[\s,;/(.])(S2|MAGISTER|PASCA\s*SARJANA|M\.?\s*(?:M|HAN|T|SI|KOM|H|PD|SC|ENG|SOS|BA|A\.?P)\.?)(?=$|[\s,;/.)])/i.test(compact)) {
    return { value: "S2", level: "S2", isFormulaError: false, rawValue: rawStr };
  }
  if (/(?:^|[\s,;/(.])(S1|D4|SARJANA|S\.?\s*(?:T|KOM|E|H|SI|SOS|PD|PSI|IP|IK|PT|FARM|KEP|KM|SN|AG|HUM)\.?)(?=$|[\s,;/.)])/i.test(compact)) {
    return { value: "S1", level: "S1", isFormulaError: false, rawValue: rawStr };
  }
  if (/(?:^|[\s,;/(.])(D3|DIPLOMA\s*(?:3|III)|A\.?\s*MD\.?)(?=$|[\s,;/.)])/i.test(compact)) {
    return { value: "D3", level: "D3", isFormulaError: false, rawValue: rawStr };
  }
  if (/(?:^|[\s,;/(.])(SMA|SMK|SMU|STM|MA|MAN|SLTA|PAKET\s*C)(?=$|[\s,;/.)])/i.test(upper)) {
    return { value: "SMA/SMK/MA", level: "SMA", isFormulaError: false, rawValue: rawStr };
  }
  if (/(?:^|[\s,;/(.])(SMP|MTS|SLTP|PAKET\s*B)(?=$|[\s,;/.)])/i.test(upper)) {
    return { value: "SMP/SLTP", level: "SMA", isFormulaError: false, rawValue: rawStr };
  }

  return { value: "", level: "", isFormulaError: false, rawValue: rawStr };
}

/**
 * Mengklasifikasikan kualifikasi akademik (S3, S2, S1, D3, SMA) hanya dari pendidikan umum
 * (DIKUMTI/PENDIDIKAN) dan gelar di NAMA — tidak pernah mengambil dari DIKMILTI.
 */
export function classifyAcademicQualification(
  input:
    | string
    | {
        PENDIDIKAN?: string;
        DIKUMTI?: string;
        dikumti?: string;
        NAMA?: string;
      }
    | null
    | undefined
): AcademicQualificationLevel {
  if (!input) return "SMA";
  if (typeof input === "string") {
    const norm = normalizeDikumti(input);
    return norm.level || classifyDegreeFromSingleText(input, false);
  }

  const fromDikumti = normalizeDikumti(input.DIKUMTI || input.dikumti || "").level;
  const fromPend = normalizeDikumti(input.PENDIDIKAN || "").level || classifyDegreeFromSingleText(input.PENDIDIKAN || "", false);
  const fromNama = classifyDegreeFromSingleText(input.NAMA || "", true);

  let best: AcademicQualificationLevel = fromPend || "SMA";
  if (fromDikumti && ACADEMIC_RANK[fromDikumti] > ACADEMIC_RANK[best]) best = fromDikumti;
  if (ACADEMIC_RANK[fromNama] > ACADEMIC_RANK[best]) best = fromNama;
  return best;
}

/**
 * Mengekstrak badge pendidikan militer strategis (Sekkau, Seskoau, Sesko TNI, Lemhannas)
 * dari kolom khusus maupun DIKMILTI, termasuk ekuivalen (Sespimti Polri, PPRA Lemhannas, AWC Pakistan, Lemhannas Thailand).
 */
export function extractStrategicDikbangBadges(input: {
  dikmilti?: string;
  sekkau?: string;
  seskoau?: string;
  sesko_tni?: string;
  lemhannas?: string;
}): string[] {
  const isPopulated = (val?: string) => {
    const c = cleanTextField(val);
    if (!c) return false;
    return !/^(0|tidak|belum|no|false|n\/a|-)$/i.test(c);
  };

  const dikmiltiStr = cleanTextField(input.dikmilti);
  const sekkauStr = cleanTextField(input.sekkau);
  const seskoauStr = cleanTextField(input.seskoau);
  const seskoTniStr = cleanTextField(input.sesko_tni);
  const lemhannasStr = cleanTextField(input.lemhannas);
  const combined = `${dikmiltiStr} ${sekkauStr} ${seskoauStr} ${seskoTniStr} ${lemhannasStr}`.toLowerCase();

  const badges: string[] = [];

  if (isPopulated(sekkauStr) || /\bsekkau\b/.test(combined)) {
    badges.push("Sekkau");
  }
  if (
    isPopulated(seskoauStr) ||
    /\b(seskoau|seskoad|seskoal)\b/.test(combined) ||
    (/\bsesko\b/.test(combined) && !/\bsesko\s*tni\b/.test(combined) && !isPopulated(seskoTniStr))
  ) {
    badges.push("Seskoau");
  }
  if (
    isPopulated(seskoTniStr) ||
    /\b(sesko\s*tni|seskotni|sespimti(\s*polri)?)\b/.test(combined)
  ) {
    badges.push("Sesko TNI");
  }
  if (
    isPopulated(lemhannasStr) ||
    /\b(lemhannas|lemhanas|ppra|awc\s*pakistan|lemhannas\s*thailand)\b/.test(combined)
  ) {
    badges.push("Lemhannas");
  }

  return badges;
}

const EDUCATION_KOTAMA_REGEX =
  /\b(sejursarbalek|sejursarlislek|sejursar|sejurba|sesarcab|skadik|wingdik|diktuk|dikma|dikspespa|diklapa|setukpa|setukba)\b/i;

export function normalizeKotamaAndStatusDik(rawKotama: unknown, rawSatuan?: unknown): {
  kotama: string;
  statusDikSatuan: string;
} {
  const kotamaClean = cleanTextField(rawKotama);
  const satuanClean = cleanTextField(rawSatuan);

  if (kotamaClean && EDUCATION_KOTAMA_REGEX.test(kotamaClean)) {
    return {
      kotama: "Kodiklatau",
      statusDikSatuan: kotamaClean,
    };
  }

  if (!kotamaClean && satuanClean && EDUCATION_KOTAMA_REGEX.test(satuanClean)) {
    return {
      kotama: "Kodiklatau",
      statusDikSatuan: satuanClean,
    };
  }

  return {
    kotama: kotamaClean,
    statusDikSatuan: "Aktif Satuan",
  };
}

export function normalizeSumberMasuk(raw: unknown): string {
  const s = cleanTextField(raw);
  if (!s) return "";
  const low = s.toLowerCase();
  if (low.includes("aau")) return "AAU";
  if (low.includes("setukpa")) return "Setukpa";
  if (low.includes("pa pk") || low.includes("semapa")) return "Semapa PK";
  if (low.includes("seba")) return "Semaba PK";
  if (low.includes("seta")) return "Semata PK";
  return s;
}

export type DetailedSubKorpsResult = {
  subKorps:
    | "Radar"
    | "Komunikasi"
    | "Avionik"
    | "Belum Penjurusan (Siswa)"
    | "Belum Penjurusan / Perlu Konfirmasi";
  bucket: SubKorpsCategory;
  needsConfirmation: boolean;
};

const RADAR_KEYWORDS = [
  "tekrad (ex pas)",
  "radar",
  "mondar",
  "monrad",
  "tekrad",
  "harrad",
  "radum",
  "radrat",
  "radud",
];

const KOMUNIKASI_KEYWORDS = [
  "tekponkomdata",
  "alkomalbanav",
  "monponlek",
  "komunikasi",
  "jurkom",
  "kom",
];

const AVIONIK_KEYWORDS = [
  "alnavud",
  "albanav",
  "avionik",
  "monavi",
  "avi",
];

function matchSubKorpsDictionary(text: string): "Radar" | "Komunikasi" | "Avionik" | null {
  const cleaned = text.toLowerCase().replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  // Cek frasa panjang lebih dulu agar "alkomalbanav" masuk Komunikasi (bukan Avionik "albanav")
  for (const kw of ["alkomalbanav", "tekponkomdata", "monponlek", "jurkom"]) {
    if (cleaned.includes(kw)) return "Komunikasi";
  }
  for (const kw of ["tekrad (ex pas)", "monrad", "mondar", "tekrad", "harrad", "radum", "radrat", "radud", "radar"]) {
    if (cleaned.includes(kw)) return "Radar";
  }
  for (const kw of ["alnavud", "albanav", "monavi", "avionik"]) {
    if (cleaned.includes(kw)) return "Avionik";
  }

  // Pencocokan token pendek dengan batas kata agar tidak false-positive
  if (/(?:^|[\s/.,_\-()])(kom|komunikasi|jurkom)(?=$|[\s/.,_\-()])/.test(cleaned)) {
    return "Komunikasi";
  }
  if (/(?:^|[\s/.,_\-()])(avi|avionik|av)(?=$|[\s/.,_\-()])/.test(cleaned)) {
    return "Avionik";
  }
  if (/(?:^|[\s/.,_\-()])(radar|rad|monrad|mondar|tekrad|harrad|radum|radrat|radud)(?=$|[\s/.,_\-()])/.test(cleaned)) {
    return "Radar";
  }

  return null;
}

/**
 * Resolusi lengkap Sub-Korps / Profesi (Radar, Komunikasi, Avionik, Belum Penjurusan (Siswa),
 * atau Belum Penjurusan / Perlu Konfirmasi).
 */
export function resolveSubKorpsDetailed(params: {
  rawSub?: string;
  rawKejuruan?: string;
  satuan?: string;
  kotama?: string;
  statusDikSatuan?: string;
  golongan?: string;
}): DetailedSubKorpsResult {
  const combinedRaw = [params.rawSub, params.rawKejuruan].filter(Boolean).join(" ").trim();
  const matched = matchSubKorpsDictionary(combinedRaw);
  if (matched) {
    return { subKorps: matched, bucket: matched, needsConfirmation: false };
  }

  // Jika kosong pada siswa di Sejursarbalek / Skadik / Wingdik -> bukan anomali
  const unitCtx = `${params.satuan || ""} ${params.kotama || ""} ${params.statusDikSatuan || ""}`;
  if (!combinedRaw && /\b(sejursarbalek|skadik|wingdik)\b/i.test(unitCtx)) {
    return {
      subKorps: "Belum Penjurusan (Siswa)",
      bucket: "Belum Terpetakan",
      needsConfirmation: false,
    };
  }

  // Jika nilai di luar kamus (mis. "SARLEK") atau kosong pada Perwira baru
  if (combinedRaw || String(params.golongan || "").toLowerCase() === "perwira") {
    return {
      subKorps: "Belum Penjurusan / Perlu Konfirmasi",
      bucket: "Belum Terpetakan",
      needsConfirmation: true,
    };
  }

  return {
    subKorps: "Belum Penjurusan / Perlu Konfirmasi",
    bucket: "Belum Terpetakan",
    needsConfirmation: false,
  };
}

/**
 * Mengklasifikasikan Sub Korps / Profesi personel ke bucket 4 kategori dashboard:
 * Radar, Komunikasi, Avionik, atau Belum Terpetakan.
 */
export function classifySubKorps(
  rawSubOrPerson: string | Partial<Personnel> | null | undefined,
  rawKejuruan?: string
): SubKorpsCategory {
  let primary = "";
  let secondary = "";

  if (typeof rawSubOrPerson === "string") {
    primary = rawSubOrPerson;
    secondary = rawKejuruan || "";
  } else if (rawSubOrPerson && typeof rawSubOrPerson === "object") {
    primary = [
      rawSubOrPerson.SUB_KORPS_RAW,
      rawSubOrPerson.PROFESI,
      rawSubOrPerson.SUB_KORPS,
      rawSubOrPerson.SUB_KORP,
      (rawSubOrPerson as any).KEJURUAN,
    ]
      .filter(Boolean)
      .join(" ");
    secondary = rawKejuruan || "";
  }

  const matched = matchSubKorpsDictionary(`${primary} ${secondary}`);
  return matched || "Belum Terpetakan";
}

function parseTwoOrFourDigitYear(rawText: string, maxYear: number): number {
  const s = cleanTextField(rawText);
  if (!s) return 0;

  // 1. Prioritaskan tahun 4 digit valid (1950..maxYear)
  const m4 = /\b(19\d{2}|20\d{2})\b/.exec(s);
  if (m4) {
    const yr = Number(m4[1]);
    if (yr >= 1950 && yr <= maxYear) return yr;
  }

  // 2. Ekstrak tahun 2 digit jika berada di konteks tahun/leting (mis. "98", "'08", "AAU 05", "PK-12")
  const m2 = /(?:^|['\s/\-])(\d{2})(?=$|\s|[/\-])/.exec(s);
  if (m2) {
    const yy = Number(m2[1]);
    const currentYY = maxYear % 100;
    const candidate = yy >= 50 ? 1900 + yy : yy <= currentYY ? 2000 + yy : 0;
    if (candidate >= 1950 && candidate <= maxYear) return candidate;
  }

  return 0;
}

function extractYearFromNrpIfSupported(nrpRaw: string, maxYear: number): number {
  const nrp = normalizeNrp(nrpRaw);
  if (!nrp) return 0;
  // Format eksplisit tahun di belakang NRP (mis. 526451/2001)
  const slashYr = /\/(19\d{2}|20\d{2})$/.exec(nrp);
  if (slashYr) {
    const yr = Number(slashYr[1]);
    if (yr >= 1950 && yr <= maxYear) return yr;
  }
  // Format NRP 10-12 digit dengan kode matra + 2 digit tahun masuk (11xx/21xx/31xx)
  const longNrp = /^(?:11|21|31)(\d{2})\d{4,}$/.exec(nrp);
  if (longNrp) {
    const yy = Number(longNrp[1]);
    const currentYY = maxYear % 100;
    const yr = yy >= 50 ? 1900 + yy : yy <= currentYY ? 2000 + yy : 0;
    if (yr >= 1950 && yr <= maxYear) return yr;
  }
  return 0;
}

/**
 * Menghitung Masa Dinas Perwira (MDP) secara akurat tanpa pernah mengisi tahun saat ini (2026)
 * saat TMT Perwira / TMT Letda / Tahun Lulus benar-benar kosong.
 */
export function calculateMDPInfo(person: Partial<Personnel> | Record<string, any> | null | undefined): MDPInfo {
  if (!person) {
    return {
      hasValidTmt: false,
      years: null,
      wholeYears: null,
      tahunMulaiPa: 0,
      tmtPerwiraIso: "",
      displayText: "- (Belum ada TMT Perwira)",
      statusLabel: "Perlu Cek Berkas",
    };
  }

  const now = new Date();
  const currentYear = now.getFullYear();

  const rawTmtPa =
    (person as any).TMT_PERWIRA ||
    (person as any).TMT_LETDA ||
    (person as any).TMT_PA ||
    "";
  const tmtPerwiraIso = parseFlexibleDate(rawTmtPa);

  if (tmtPerwiraIso) {
    const dt = toLocalDateFromFlexible(tmtPerwiraIso);
    if (dt && dt.getFullYear() >= 1950 && dt <= now) {
      const diffYears = Math.max(0, (now.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24 * 365.25));
      const years = Number(diffYears.toFixed(1));
      const wholeYears = Math.floor(diffYears);
      return {
        hasValidTmt: true,
        years,
        wholeYears,
        tahunMulaiPa: dt.getFullYear(),
        tmtPerwiraIso,
        displayText: `${years % 1 === 0 ? years.toFixed(0) : years.toFixed(1)} Tahun`,
        statusLabel: "Terhitung",
      };
    }
  }

  // Fallback ke Tahun Lulus / Sumber Masuk / Leting / format NRP yang mendukung
  let tahunMulaiPa = Number((person as any).TAHUN_LULUS || (person as any).tahun_lulus || 0);
  if (tahunMulaiPa < 1950 || tahunMulaiPa > currentYear) {
    tahunMulaiPa =
      parseTwoOrFourDigitYear(String((person as any).SUMBER_PA || (person as any).sumber_masuk || ""), currentYear) ||
      extractYearFromNrpIfSupported(String((person as any).NRP || ""), currentYear);
  }

  if (tahunMulaiPa >= 1950 && tahunMulaiPa <= currentYear) {
    const yrs = Math.max(0, currentYear - tahunMulaiPa);
    return {
      hasValidTmt: true,
      years: yrs,
      wholeYears: yrs,
      tahunMulaiPa,
      tmtPerwiraIso: "",
      displayText: `${yrs} Tahun`,
      statusLabel: "Terhitung",
    };
  }

  return {
    hasValidTmt: false,
    years: null,
    wholeYears: null,
    tahunMulaiPa: 0,
    tmtPerwiraIso: "",
    displayText: "- (Belum ada TMT Perwira)",
    statusLabel: "Perlu Cek Berkas",
  };
}

/**
 * Fungsi Normalizer Terpusat & Defensif (Excel, CSV, JSON, Sync, Upload)
 * - Validasi wajib NRP 5-6 digit (/^\d{5,6}$/) saat mode strict
 * - Pemetaan 22+ alias kolom fleksibel
 * - Standarisasi pangkat, golongan, strata & gender (Wara/Pria)
 * - Pemisahan ketat DIKUMTI (umum) vs DIKMILTI (militer)
 * - Pemisahan KOTAMA vs status_dik_satuan
 * - Pencatatan senyap error rumus (#N/A) & tanggal tidak valid
 */
export function normalizePersonnelRecord(
  raw: Record<string, any>,
  opts?: {
    categoryHint?: "perwira" | "bintara" | "tamtama";
    sourceLabel?: string;
    requireName?: boolean;
    strictNrp?: boolean;
  }
): NormalizedPersonnel | null {
  if (!raw || typeof raw !== "object") return null;

  const { lookup, detectedKeys } = buildKeyLookup(raw);
  const matchedFields: Record<string, string> = {};
  const verificationIssues: DataVerificationIssue[] = [];

  // 1. NRP (wajib 5-6 digit angka pada mode strict)
  const nrpRes = pickAlias(lookup, ["NRP", "NO_NRP", "NRP_6_ANGKA", "N_R_P", "NOMOR_NRP", "NIP", "ID_PERSONEL"]);
  const nrpStrict = extractStrictSixDigitNrp(nrpRes.value);
  const nrp = opts?.strictNrp ? nrpStrict : (nrpStrict || normalizeNrp(nrpRes.value));
  if (!nrp) return null;
  if (opts?.strictNrp && !/^\d{5,6}$/.test(nrp)) return null;
  if (nrpRes.matchedKey) matchedFields.NRP = nrpRes.matchedKey;

  const nrpPanjangRes = pickAlias(lookup, ["NRP_PANJANG", "NRP_16_DIGIT", "NRP16DIGIT"]);
  const nrpPanjang = cleanTextField(nrpPanjangRes.value).replace(/\.0+$/, "");

  const namaRes = pickAlias(lookup, ["NAMA", "NAMA_LENGKAP", "NAMA_PERSONEL", "NAME", "FULL_NAME"]);
  const nama = namaRes.value;
  if (opts?.requireName !== false && !nama) return null;
  if (namaRes.matchedKey) matchedFields.NAMA = namaRes.matchedKey;

  // 2. Pangkat, Korps, Sumber Masuk, Golongan, Strata & Gender
  const pangkatRes = pickAlias(lookup, ["PANGKAT", "PKT", "RANK", "PANGKAT_KORPS"]);
  const korpsRes = pickAlias(lookup, ["KORPS", "KORP"]);
  const sumberRawRes = pickAlias(lookup, [
    "LLS",
    "ASLMSK",
    "ASAL_MASUK",
    "SUMBER",
    "SUMBER_MASUK",
    "SUMBER_PA",
    "ABITUREN",
    "SUMBER_PERWIRA",
    "ASAL_DIK",
  ]);
  const sumberNormalized = normalizeSumberMasuk(sumberRawRes.value);
  if (sumberRawRes.matchedKey) matchedFields.SUMBER_PA = sumberRawRes.matchedKey;

  const rankInfo = normalizeRankAndStrata(pangkatRes.value, korpsRes.value, sumberRawRes.value);
  const pangkatRaw = rankInfo.pangkat;
  if (pangkatRes.matchedKey) matchedFields.PANGKAT = pangkatRes.matchedKey;

  // 3. Tempat & Tanggal Lahir + fallback pecah string TTL
  const tmpRes = pickAlias(lookup, [
    "TEMPAT_LAHIR",
    "TMP_LAHIR",
    "TEMPATLAHIR",
    "TMPLAHIR",
    "BIRTHPLACE",
    "BIRTH_PLACE",
    "KOTA_LAHIR",
    "LAHIR_DI",
  ]);
  const tglRes = pickDateAlias(
    lookup,
    ["TGL_LAHIR", "TGLLAHIR", "TANGGAL_LAHIR", "TANGGALLAHIR", "BIRTHDATE", "BIRTH_DATE", "DOB", "TGL_LHR"],
    "TGL_LAHIR",
    verificationIssues
  );
  const ttlRes = pickAlias(lookup, [
    "TTL",
    "TEMPAT_TGL_LAHIR",
    "TEMPAT_TANGGAL_LAHIR",
    "TEMP_TGL_LAHIR",
    "TMPT_TGL_LAHIR",
  ]);

  let tmpLahir = tmpRes.value;
  let tglLahir = tglRes.value;
  let tglLahirDisplay = tglRes.display;
  if (tmpRes.matchedKey) matchedFields.TMP_LAHIR = tmpRes.matchedKey;
  if (tglRes.matchedKey && tglRes.value) matchedFields.TGL_LAHIR = tglRes.matchedKey;

  if ((!tmpLahir || !tglLahir) && ttlRes.value) {
    const split = splitCombinedTTL(ttlRes.value);
    if (!tmpLahir && split.tmpLahir) {
      tmpLahir = split.tmpLahir;
      if (ttlRes.matchedKey) matchedFields.TMP_LAHIR = `${ttlRes.matchedKey} (split TTL)`;
    }
    if (!tglLahir && split.tglLahir) {
      tglLahir = split.tglLahir;
      tglLahirDisplay = isoToDDMMYYYY(split.tglLahir);
      if (ttlRes.matchedKey) matchedFields.TGL_LAHIR = `${ttlRes.matchedKey} (split TTL)`;
    }
  }
  if (tmpLahir && !tglLahir) {
    const split = splitCombinedTTL(tmpLahir);
    if (split.tglLahir) {
      tmpLahir = split.tmpLahir;
      tglLahir = split.tglLahir;
      tglLahirDisplay = isoToDDMMYYYY(split.tglLahir);
    }
  }

  // 4. TMT Pangkat, TMT Perwira, TMT Jabatan / SKEP (sanitasi non-tanggal & error Excel)
  const tmtPktRes = pickDateAlias(
    lookup,
    ["TMT_PKT", "TMTPKT", "TMT_PANGKAT", "TMTPANGKAT", "TMT_PANGKAT_TERAKHIR"],
    "TMT_PKT",
    verificationIssues
  );
  if (tmtPktRes.matchedKey && tmtPktRes.value) matchedFields.TMT_PANGKAT = tmtPktRes.matchedKey;

  const tmtPerwiraRes = pickDateAlias(
    lookup,
    ["TMT_PERWIRA", "TMTPERWIRA", "TMT_PA", "TMTPA", "TMT_LETDA", "TMTLETDA", "TMT_MASUK_PA", "TMT_DINAS_PA", "TMT_DIKMA"],
    "TMT_PERWIRA",
    verificationIssues
  );
  if (tmtPerwiraRes.matchedKey && tmtPerwiraRes.value) matchedFields.TMT_PERWIRA = tmtPerwiraRes.matchedKey;

  const tmtJabRes = pickDateAlias(
    lookup,
    ["TMT_JAB", "TMTJAB", "TMT_JABATAN", "TMTJABATAN", "TMT_JABATAN_TERAKHIR", "TMT_JBT"],
    "TMT_JAB",
    verificationIssues
  );
  const tglSkepRes = pickDateAlias(
    lookup,
    ["TGL_SKEP", "TGLSKEP", "TANGGAL_SKEP", "TMT_SKEP", "TGL_KEP", "TMT_KEP"],
    "TGL_SKEP",
    verificationIssues
  );
  const tmtJabatan = tmtJabRes.value || tglSkepRes.value;
  const tmtJabatanDisplay = tmtJabRes.display || tglSkepRes.display;
  const tglSkep = tglSkepRes.value || tmtJabRes.value;
  if (tmtJabRes.matchedKey && tmtJabRes.value) matchedFields.TMT_JABATAN = tmtJabRes.matchedKey;
  else if (tglSkepRes.matchedKey && tglSkepRes.value) matchedFields.TMT_JABATAN = tglSkepRes.matchedKey;
  if (tglSkepRes.matchedKey && tglSkepRes.value) matchedFields.TGL_SKEP = tglSkepRes.matchedKey;

  // 5. Pemisahan Ketat DIKUMTI (Umum) vs DIKMILTI (Militer)
  const rawDikumtiHit = (() => {
    for (const alias of ["DIKUMTI", "PENDIDIKAN_UMUM", "IJAZAH_UMUM", "DIKUM", "PENDIDIKAN_TERAKHIR", "PENDIDIKANTERAKHIR", "PENDIDIKAN", "DIK_UMUM", "IJAZAH", "EDUCATION"]) {
      const hit = lookup.get(canonicalKey(alias));
      if (hit && hit.value !== null && hit.value !== undefined && String(hit.value).trim() !== "") {
        return hit;
      }
    }
    return undefined;
  })();

  const dikumtiNorm = normalizeDikumti(rawDikumtiHit?.value);
  if (dikumtiNorm.isFormulaError) {
    verificationIssues.push({
      field: "DIKUMTI",
      rawValue: dikumtiNorm.rawValue,
      reason: `Error rumus Excel (${dikumtiNorm.rawValue})`,
      type: "formula_error",
    });
  }
  const dikumtiValue = dikumtiNorm.value; // "" jika kosong / "-" / "#N/A"
  if (rawDikumtiHit && dikumtiValue) {
    matchedFields.PENDIDIKAN = rawDikumtiHit.rawKey;
  }

  const dikmiltiRes = pickAlias(lookup, [
    "DIKMILTI",
    "DIKBANG",
    "DIKMIL",
    "PENDIDIKAN_MILITER",
    "DIKBANGUM",
    "DIKMIL_TI",
    "DIK_MIL",
    "DIKBANGSPES",
    "KURSUS_DIKLAT",
    "DIKLAT",
    "TRAINING",
  ]);
  const sekkauRes = pickAlias(lookup, ["SEKKAU", "SEKKAU2"]);
  const seskoauRes = pickAlias(lookup, ["SESKOAU", "SESKO"]);
  const seskoTniRes = pickAlias(lookup, ["SESKO_TNI", "SESKOTNI"]);
  const lemhannasRes = pickAlias(lookup, ["LEMHANNAS", "LEMHANAS", "PPRA"]);

  const strategicBadges = extractStrategicDikbangBadges({
    dikmilti: dikmiltiRes.value,
    sekkau: sekkauRes.value,
    seskoau: seskoauRes.value,
    sesko_tni: seskoTniRes.value,
    lemhannas: lemhannasRes.value,
  });

  const dikbangMergedParts = Array.from(
    new Set([
      ...strategicBadges,
      ...(dikmiltiRes.value ? [dikmiltiRes.value] : []),
    ])
  );
  const effectiveDikbang = dikbangMergedParts.join(", ");
  if (dikmiltiRes.matchedKey) matchedFields.DIKBANG = dikmiltiRes.matchedKey;

  // 6. Jabatan, Gol Jab, Satuan, Kotama vs status_dik_satuan
  const jabatanRes = pickAlias(lookup, [
    "JABATAN",
    "JAB",
    "JAB_TERAKHIR",
    "JABATAN_TERAKHIR",
    "JAB_SEKARANG",
    "JABATAN_SAAT_INI",
    "POSISI",
  ]);
  if (jabatanRes.matchedKey) matchedFields.JABATAN = jabatanRes.matchedKey;

  const golJabRes = pickAlias(lookup, ["GOL_JAB", "GOLJAB", "GOLONGAN_JABATAN"]);
  const satuanRes = pickAlias(lookup, ["SATUAN", "SAT", "KESATUAN", "SATKER", "UNIT", "LANUD", "SKADRON"]);
  if (satuanRes.matchedKey) matchedFields.SATUAN = satuanRes.matchedKey;

  const kotamaRes = pickAlias(lookup, ["KOTAMA", "KOMANDO_UTAMA", "KOTAMA_OPS"]);
  const { kotama: effectiveKotama, statusDikSatuan } = normalizeKotamaAndStatusDik(
    kotamaRes.value,
    satuanRes.value
  );
  const kotasRes = pickAlias(lookup, ["KOTAS", "SATUAN_ATAS", "KOPASGAT_KOOPS"]);

  // 7. Sub-Korps / Profesi (kamus penuh Radar / Komunikasi / Avionik + siswa vs perlu konfirmasi)
  const subKorpsRawRes = pickAlias(lookup, [
    "JUR",
    "JURUSAN",
    "KEJURUAN",
    "SUB_KORPS",
    "SUB_KORP",
    "SUBKORPS",
    "PROFESI",
    "BIDANG",
    "SPESIALISASI",
  ]);
  const rawSubValue = subKorpsRawRes.value;
  const subKorpsDetail = resolveSubKorpsDetailed({
    rawSub: rawSubValue,
    satuan: satuanRes.value,
    kotama: effectiveKotama,
    statusDikSatuan,
    golongan: rankInfo.golongan,
  });
  if (subKorpsDetail.needsConfirmation && rawSubValue) {
    verificationIssues.push({
      field: "SUB_KORPS",
      rawValue: rawSubValue,
      reason: `Nilai Sub-Korps "${rawSubValue}" di luar kamus Radar/Komunikasi/Avionik`,
      type: "unmapped_subkorps",
    });
  }
  if (subKorpsRawRes.matchedKey) matchedFields.PROFESI = subKorpsRawRes.matchedKey;

  const statusRes = pickAlias(lookup, ["STATUS_DINAS", "STATUS", "ST_DINAS"]);

  // 8. Tahun Lulus & Tahun Masuk (ekstrak 4 digit regex /(19|20)\d{2}/)
  const maxCurrentYear = new Date().getFullYear();
  const extractYearStrict = (text: string): number => {
    if (!text || isExcelFormulaError(text)) return 0;
    const m = /(19|20)\d{2}/.exec(text);
    if (!m) return 0;
    const yr = Number(m[0]);
    return yr >= 1950 && yr <= maxCurrentYear + 1 ? yr : 0;
  };

  const tahunLulusRes = pickAlias(lookup, ["THN", "THN_LULUS", "TAHUN_LULUS", "TAHUNLULUS", "LETING", "ANGKATAN", "TAHUN_PA", "TAHUN_LETDA", "TAHUN"]);
  const tahunMasukRes = pickAlias(lookup, ["THN_MASUK", "MSK_THN", "TAHUN_MASUK", "TMT_MASUK"]);

  const tmtPerwiraYear = tmtPerwiraRes.value ? Number(tmtPerwiraRes.value.slice(0, 4)) : 0;
  const parsedTahunLulus =
    extractYearStrict(tahunLulusRes.value) ||
    parseTwoOrFourDigitYear(tahunLulusRes.value, maxCurrentYear) ||
    tmtPerwiraYear ||
    extractYearStrict(sumberRawRes.value) ||
    extractYearFromNrpIfSupported(nrp, maxCurrentYear);
  const tahunLulus =
    parsedTahunLulus >= 1950 && parsedTahunLulus <= maxCurrentYear + 1 ? parsedTahunLulus : 0;

  const thnMasuk = extractYearStrict(tahunMasukRes.value) || 0;
  if (tahunLulusRes.matchedKey && tahunLulus > 0) matchedFields.TAHUN_LULUS = tahunLulusRes.matchedKey;
  else if (tmtPerwiraYear > 0 && tmtPerwiraRes.matchedKey) matchedFields.TAHUN_LULUS = tmtPerwiraRes.matchedKey;

  // 9. Estimasi Pensiun & UKP Eligible
  const tglPensiunRes = pickDateAlias(lookup, ["TGL_PENSIUN", "TANGGAL_PENSIUN", "PENSIUN", "TMT_PENSIUN"]);
  const bupCalculated = tglLahir ? calculateBUPAndPensionDate(tglLahir, pangkatRaw) : null;
  const effectiveTglPensiun = tglPensiunRes.value || bupCalculated?.tglPensiun || "";
  const rawBupAge = Number(lookup.get("BUP_AGE")?.value || 0) || bupCalculated?.bupAge || undefined;
  const rawKetBup = cleanTextField(lookup.get("KETERANGAN_BUP")?.value) || bupCalculated?.keteranganBUP || undefined;

  const ukpDateRes = pickDateAlias(lookup, ["UKP_ELIGIBLE_DATE", "TMT_UKP", "ESTIMASI_UKP"]);
  const rawMdpDibutuhkan = Number(lookup.get("MDP_DIBUTUHKAN")?.value || 0);

  const kategori =
    opts?.categoryHint ||
    (raw.kategori as "perwira" | "bintara" | "tamtama" | undefined) ||
    rankInfo.kategori;

  const prevMeta = raw._SOURCE_META as PersonnelSourceMeta | undefined;
  const sourceLabels = Array.from(
    new Set([
      ...(prevMeta?.sourceLabels || []),
      ...(opts?.sourceLabel ? [opts.sourceLabel] : []),
    ])
  );

  const rawSnapshot: Record<string, string> = { ...(prevMeta?.rawSnapshot || {}) };
  for (const k of detectedKeys.slice(0, 40)) {
    const val = raw[k];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      rawSnapshot[k] = String(val).slice(0, 80);
    }
  }

  const existingIssues = Array.isArray(prevMeta?.verificationIssues) ? prevMeta!.verificationIssues : [];
  const existingDataIssues = Array.isArray(raw.DATA_VERIFICATION_ISSUES) ? raw.DATA_VERIFICATION_ISSUES : [];
  const mergedIssuesMap = new Map<string, DataVerificationIssue>();
  for (const iss of [...existingIssues, ...existingDataIssues, ...verificationIssues]) {
    if (iss && iss.field) {
      mergedIssuesMap.set(`${iss.field}::${iss.rawValue}`, iss);
    }
  }
  const finalIssues = Array.from(mergedIssuesMap.values());

  return {
    NRP: nrp,
    NRP_PANJANG: nrpPanjang || undefined,
    NAMA: nama || "-",
    PANGKAT: pangkatRaw,
    GOLONGAN: rankInfo.golongan,
    STRATA: rankInfo.strata,
    GENDER: rankInfo.gender,
    gender: rankInfo.gender,
    KORPS: korpsRes.value || "Lek",
    SUB_KORPS: subKorpsDetail.subKorps,
    SUB_KORP: subKorpsDetail.subKorps,
    SUB_KORPS_RAW: rawSubValue || undefined,
    PROFESI: subKorpsDetail.subKorps,
    JABATAN: jabatanRes.value || "-",
    GOL_JAB: golJabRes.value || undefined,
    KOTAMA: effectiveKotama || undefined,
    KOTAS: kotasRes.value || undefined,
    SATUAN: satuanRes.value || undefined,
    status_dik_satuan: statusDikSatuan,
    STATUS_DINAS: statusRes.value || "Struktural",
    TMP_LAHIR: tmpLahir || undefined,
    TEMPAT_LAHIR: tmpLahir || undefined,
    TGL_LAHIR: tglLahir,
    TGL_LAHIR_DISPLAY: tglLahirDisplay || undefined,
    TMT_PANGKAT: tmtPktRes.value,
    TMT_PANGKAT_DISPLAY: tmtPktRes.display || undefined,
    TMT_PERWIRA: tmtPerwiraRes.value || undefined,
    TMT_LETDA: tmtPerwiraRes.value || undefined,
    TMT_JABATAN: tmtJabatan || undefined,
    TMT_JABATAN_DISPLAY: tmtJabatanDisplay || undefined,
    TGL_SKEP: tglSkep || undefined,
    SUMBER_PA: sumberNormalized,
    sumber_masuk: sumberNormalized,
    TAHUN_LULUS: tahunLulus,
    tahun_lulus: tahunLulus,
    THN_MASUK: thnMasuk || undefined,
    DIKBANG: effectiveDikbang,
    DIKMILTI: dikmiltiRes.value || undefined,
    DIKUMTI: dikumtiValue,
    SEKKAU: sekkauRes.value || undefined,
    SESKOAU: seskoauRes.value || undefined,
    SESKO_TNI: seskoTniRes.value || undefined,
    LEMHANNAS: lemhannasRes.value || undefined,
    dikbangum: strategicBadges,
    PENDIDIKAN: dikumtiValue,
    TGL_PENSIUN: effectiveTglPensiun || undefined,
    BUP_AGE: rawBupAge,
    KETERANGAN_BUP: rawKetBup,
    UKP_ELIGIBLE_DATE: ukpDateRes.value || undefined,
    MDP_DIBUTUHKAN: rawMdpDibutuhkan > 0 || raw.MDP_DIBUTUHKAN === 0 ? raw.MDP_DIBUTUHKAN : undefined,
    kategori,
    updatedAt: cleanTextField(raw.updatedAt) || new Date().toISOString(),
    updatedBy: cleanTextField(raw.updatedBy) || undefined,
    DATA_VERIFICATION_ISSUES: finalIssues.length > 0 ? finalIssues : undefined,
    _SOURCE_META: {
      detectedKeys: Array.from(new Set([...(prevMeta?.detectedKeys || []), ...detectedKeys])),
      matchedFields: { ...(prevMeta?.matchedFields || {}), ...matchedFields },
      sourceLabels,
      rawSnapshot,
      verificationIssues: finalIssues.length > 0 ? finalIssues : undefined,
    },
  };
}

function coalesceText(preferred: unknown, fallback: unknown, allowPlaceholderDash = false): string {
  const p = cleanTextField(preferred);
  if (p && (allowPlaceholderDash || p !== "-")) return p;
  const f = cleanTextField(fallback);
  if (f && (allowPlaceholderDash || f !== "-")) return f;
  return "";
}

function coalesceDate(preferred: unknown, fallback: unknown): string {
  const p = parseFlexibleDate(preferred);
  if (p) return p;
  const f = parseFlexibleDate(fallback);
  if (f) return f;
  return "";
}

function countPopulatedFields(rec: NormalizedPersonnel): number {
  let count = 0;
  const checkKeys: Array<keyof NormalizedPersonnel> = [
    "NAMA", "PANGKAT", "SUB_KORPS_RAW", "JABATAN", "GOL_JAB", "SATUAN", "KOTAMA",
    "TGL_LAHIR", "TMT_PANGKAT", "TMT_PERWIRA", "TMT_JABATAN", "SUMBER_PA",
    "TAHUN_LULUS", "THN_MASUK", "DIKUMTI", "DIKMILTI", "SEKKAU", "SESKOAU",
    "SESKO_TNI", "LEMHANNAS", "NRP_PANJANG",
  ];
  for (const k of checkKeys) {
    const v = rec[k];
    if (v !== undefined && v !== null && v !== "" && v !== "-" && v !== 0) {
      count++;
    }
  }
  return count;
}

/**
 * Penggabungan Non-Destruktif (Coalesce) untuk record NRP yang sama.
 * Jika kedua record sama-sama valid, record dengan kolom terisi paling lengkap diprioritaskan
 * sebagai basis utama, sementara field yang kosong diisi dari pasangan duplikatnya.
 */
export function mergeNormalizedPersonnel(
  existingRaw: Record<string, any> | undefined,
  incomingRaw: Record<string, any>,
  opts?: {
    categoryHint?: "perwira" | "bintara" | "tamtama";
    sourceLabel?: string;
    updatedBy?: string;
    strictNrp?: boolean;
  }
): NormalizedPersonnel | null {
  const incoming = normalizePersonnelRecord(incomingRaw, {
    categoryHint: opts?.categoryHint,
    sourceLabel: opts?.sourceLabel,
    requireName: false,
    strictNrp: opts?.strictNrp,
  });
  if (!incoming) {
    return existingRaw
      ? normalizePersonnelRecord(existingRaw, { requireName: false, strictNrp: opts?.strictNrp })
      : null;
  }

  if (!existingRaw) {
    return incoming.NAMA && incoming.NAMA !== "-" ? incoming : null;
  }

  const existing = normalizePersonnelRecord(existingRaw, {
    requireName: false,
    strictNrp: opts?.strictNrp,
  });
  if (!existing) return incoming;

  // Prioritaskan baris dengan kolom terisi paling lengkap sebagai preferred
  const incomingScore = countPopulatedFields(incoming);
  const existingScore = countPopulatedFields(existing);
  const preferred = incomingScore >= existingScore ? incoming : existing;
  const fallback = incomingScore >= existingScore ? existing : incoming;

  const tmpLahir = coalesceText(
    preferred.TEMPAT_LAHIR || preferred.TMP_LAHIR,
    fallback.TEMPAT_LAHIR || fallback.TMP_LAHIR
  );
  const tglLahir = coalesceDate(preferred.TGL_LAHIR, fallback.TGL_LAHIR);
  const pangkat = coalesceText(preferred.PANGKAT, fallback.PANGKAT);
  const korps = coalesceText(preferred.KORPS, fallback.KORPS) || "Lek";
  const sumberPa = normalizeSumberMasuk(
    coalesceText(preferred.SUMBER_PA || preferred.sumber_masuk, fallback.SUMBER_PA || fallback.sumber_masuk)
  );
  const rankInfo = normalizeRankAndStrata(pangkat, korps, sumberPa);

  const nama = coalesceText(preferred.NAMA, fallback.NAMA) || "-";
  const jabatan = coalesceText(preferred.JABATAN, fallback.JABATAN) || "-";
  const golJab = coalesceText(preferred.GOL_JAB, fallback.GOL_JAB);
  const satuan = coalesceText(preferred.SATUAN, fallback.SATUAN);
  const kotamaRaw = coalesceText(preferred.KOTAMA, fallback.KOTAMA);
  const { kotama, statusDikSatuan } = normalizeKotamaAndStatusDik(
    preferred.status_dik_satuan && preferred.status_dik_satuan !== "Aktif Satuan"
      ? preferred.status_dik_satuan
      : fallback.status_dik_satuan && fallback.status_dik_satuan !== "Aktif Satuan"
        ? fallback.status_dik_satuan
        : kotamaRaw,
    satuan
  );
  const kotas = coalesceText(preferred.KOTAS, fallback.KOTAS);
  const tmtPangkat = coalesceDate(preferred.TMT_PANGKAT, fallback.TMT_PANGKAT);
  const tmtPerwira = coalesceDate(
    preferred.TMT_PERWIRA || preferred.TMT_LETDA,
    fallback.TMT_PERWIRA || fallback.TMT_LETDA
  );
  const tmtJabatan = coalesceDate(
    preferred.TMT_JABATAN || preferred.TGL_SKEP,
    fallback.TMT_JABATAN || fallback.TGL_SKEP
  );
  const tglSkep = coalesceDate(
    preferred.TGL_SKEP || preferred.TMT_JABATAN,
    fallback.TGL_SKEP || fallback.TMT_JABATAN
  );

  // Strict separation: DIKUMTI hanya dari DIKUMTI/PENDIDIKAN umum, tidak pernah dari DIKMILTI!
  const dikumti = normalizeDikumti(
    coalesceText(preferred.DIKUMTI || preferred.PENDIDIKAN, fallback.DIKUMTI || fallback.PENDIDIKAN)
  ).value;
  const dikmilti = coalesceText(preferred.DIKMILTI, fallback.DIKMILTI);
  const sekkau = coalesceText(preferred.SEKKAU, fallback.SEKKAU);
  const seskoau = coalesceText(preferred.SESKOAU, fallback.SESKOAU);
  const seskoTni = coalesceText(preferred.SESKO_TNI, fallback.SESKO_TNI);
  const lemhannas = coalesceText(preferred.LEMHANNAS, fallback.LEMHANNAS);

  const strategicBadges = extractStrategicDikbangBadges({
    dikmilti: dikmilti || coalesceText(preferred.DIKBANG, fallback.DIKBANG),
    sekkau,
    seskoau,
    sesko_tni: seskoTni,
    lemhannas,
  });
  const dikbang = Array.from(
    new Set([
      ...strategicBadges,
      ...(dikmilti ? [dikmilti] : []),
    ])
  ).join(", ");

  const tahunLulus =
    (preferred.TAHUN_LULUS || preferred.tahun_lulus || 0) > 0
      ? Number(preferred.TAHUN_LULUS || preferred.tahun_lulus)
      : (fallback.TAHUN_LULUS || fallback.tahun_lulus || 0) > 0
        ? Number(fallback.TAHUN_LULUS || fallback.tahun_lulus)
        : tmtPerwira
          ? Number(tmtPerwira.slice(0, 4))
          : 0;
  const thnMasuk = preferred.THN_MASUK || fallback.THN_MASUK || undefined;
  const statusDinas = coalesceText(preferred.STATUS_DINAS, fallback.STATUS_DINAS) || "Struktural";

  const subKorpsRaw = coalesceText(preferred.SUB_KORPS_RAW, fallback.SUB_KORPS_RAW);
  const subDetail = resolveSubKorpsDetailed({
    rawSub: subKorpsRaw || coalesceText(preferred.SUB_KORPS, fallback.SUB_KORPS),
    satuan,
    kotama,
    statusDikSatuan,
    golongan: rankInfo.golongan,
  });

  const bupCalculated = tglLahir ? calculateBUPAndPensionDate(tglLahir, rankInfo.pangkat) : null;
  const tglPensiun =
    coalesceDate(preferred.TGL_PENSIUN, fallback.TGL_PENSIUN) || bupCalculated?.tglPensiun || "";
  const bupAge =
    Number(preferred.BUP_AGE || fallback.BUP_AGE || bupCalculated?.bupAge || 0) || undefined;
  const ketBup =
    coalesceText(preferred.KETERANGAN_BUP, fallback.KETERANGAN_BUP) ||
    bupCalculated?.keteranganBUP ||
    undefined;

  const ukpDate = coalesceDate(preferred.UKP_ELIGIBLE_DATE, fallback.UKP_ELIGIBLE_DATE);
  const mdpDibutuhkan =
    preferred.MDP_DIBUTUHKAN !== undefined
      ? preferred.MDP_DIBUTUHKAN
      : fallback.MDP_DIBUTUHKAN;

  const issuesMap = new Map<string, DataVerificationIssue>();
  for (const iss of [
    ...(fallback._SOURCE_META?.verificationIssues || []),
    ...(preferred._SOURCE_META?.verificationIssues || []),
  ]) {
    if (iss && iss.field) issuesMap.set(`${iss.field}::${iss.rawValue}`, iss);
  }
  const mergedIssues = Array.from(issuesMap.values());

  const mergedMeta: PersonnelSourceMeta = {
    detectedKeys: Array.from(
      new Set([
        ...(existing._SOURCE_META?.detectedKeys || []),
        ...(incoming._SOURCE_META?.detectedKeys || []),
      ])
    ),
    matchedFields: {
      ...(fallback._SOURCE_META?.matchedFields || {}),
      ...(preferred._SOURCE_META?.matchedFields || {}),
    },
    sourceLabels: Array.from(
      new Set([
        ...(existing._SOURCE_META?.sourceLabels || []),
        ...(incoming._SOURCE_META?.sourceLabels || []),
        ...(opts?.sourceLabel ? [opts.sourceLabel] : []),
      ])
    ),
    rawSnapshot: {
      ...(fallback._SOURCE_META?.rawSnapshot || {}),
      ...(preferred._SOURCE_META?.rawSnapshot || {}),
    },
    verificationIssues: mergedIssues.length > 0 ? mergedIssues : undefined,
  };

  return {
    NRP: existing.NRP || incoming.NRP,
    NRP_PANJANG: coalesceText(preferred.NRP_PANJANG, fallback.NRP_PANJANG) || undefined,
    NAMA: nama,
    PANGKAT: rankInfo.pangkat,
    GOLONGAN: rankInfo.golongan,
    STRATA: rankInfo.strata,
    GENDER: rankInfo.gender,
    gender: rankInfo.gender,
    KORPS: korps,
    SUB_KORPS: subDetail.subKorps,
    SUB_KORP: subDetail.subKorps,
    SUB_KORPS_RAW: subKorpsRaw || undefined,
    PROFESI: subDetail.subKorps,
    JABATAN: jabatan,
    GOL_JAB: golJab || undefined,
    KOTAMA: kotama || undefined,
    KOTAS: kotas || undefined,
    SATUAN: satuan || undefined,
    status_dik_satuan: statusDikSatuan,
    STATUS_DINAS: statusDinas,
    TMP_LAHIR: tmpLahir || undefined,
    TEMPAT_LAHIR: tmpLahir || undefined,
    TGL_LAHIR: tglLahir,
    TGL_LAHIR_DISPLAY: tglLahir ? isoToDDMMYYYY(tglLahir) : undefined,
    TMT_PANGKAT: tmtPangkat,
    TMT_PANGKAT_DISPLAY: tmtPangkat ? isoToDDMMYYYY(tmtPangkat) : undefined,
    TMT_PERWIRA: tmtPerwira || undefined,
    TMT_LETDA: tmtPerwira || undefined,
    TMT_JABATAN: tmtJabatan || undefined,
    TMT_JABATAN_DISPLAY: tmtJabatan ? isoToDDMMYYYY(tmtJabatan) : undefined,
    TGL_SKEP: tglSkep || undefined,
    SUMBER_PA: sumberPa,
    sumber_masuk: sumberPa,
    TAHUN_LULUS: tahunLulus,
    tahun_lulus: tahunLulus,
    THN_MASUK: thnMasuk,
    DIKBANG: dikbang,
    DIKMILTI: dikmilti || undefined,
    DIKUMTI: dikumti,
    SEKKAU: sekkau || undefined,
    SESKOAU: seskoau || undefined,
    SESKO_TNI: seskoTni || undefined,
    LEMHANNAS: lemhannas || undefined,
    dikbangum: strategicBadges,
    PENDIDIKAN: dikumti,
    TGL_PENSIUN: tglPensiun || undefined,
    BUP_AGE: bupAge,
    KETERANGAN_BUP: ketBup,
    UKP_ELIGIBLE_DATE: ukpDate || undefined,
    MDP_DIBUTUHKAN: mdpDibutuhkan,
    kategori: opts?.categoryHint || rankInfo.kategori,
    updatedAt: incoming.updatedAt || new Date().toISOString(),
    updatedBy: opts?.updatedBy || incoming.updatedBy || existing.updatedBy,
    DATA_VERIFICATION_ISSUES: mergedIssues.length > 0 ? mergedIssues : undefined,
    _SOURCE_META: mergedMeta,
  };
}

/**
 * Normalisasi seluruh daftar personel dengan filter wajib NRP 5-6 digit (default strictNrp=true)
 * dan deduplikasi cerdas berdasarkan kelengkapan kolom.
 */
export function normalizePersonnelList(
  list: Record<string, any>[],
  opts?: { sourceLabel?: string; categoryHint?: "perwira" | "bintara" | "tamtama"; strictNrp?: boolean }
): NormalizedPersonnel[] {
  const strict = opts?.strictNrp !== false;
  const map = new Map<string, NormalizedPersonnel>();
  for (const row of list || []) {
    const rawNrpCandidate =
      row?.NRP ??
      row?.["NRP 6 ANGKA"] ??
      row?.["NO NRP"] ??
      row?.["N R P"] ??
      row?.NO_NRP ??
      row?.nrp ??
      row?.NIP;
    const nrp = strict ? extractStrictSixDigitNrp(rawNrpCandidate) : normalizeNrp(rawNrpCandidate);
    if (!nrp) continue;
    const prev = map.get(nrp);
    const merged = mergeNormalizedPersonnel(prev, row, {
      categoryHint: opts?.categoryHint,
      sourceLabel: opts?.sourceLabel,
      strictNrp: strict,
    });
    if (merged) {
      map.set(nrp, merged);
    }
  }
  return Array.from(map.values());
}

/**
 * Menghapus field metadata debug internal (_SOURCE_META) sebelum ditulis ke Firestore
 * agar payload cloud tetap ringkas dan aman terhadap kuota dokumen.
 */
export function stripSourceMeta<T extends Record<string, any>>(record: T): Omit<T, "_SOURCE_META"> {
  if (!record || typeof record !== "object") return record;
  const { _SOURCE_META: _omit, ...rest } = record;
  return rest as Omit<T, "_SOURCE_META">;
}
