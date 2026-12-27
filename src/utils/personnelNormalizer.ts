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

export interface AutoRepairEntry {
  field: string;
  rawValue: string;
  repairedValue: string;
  method: string;
}

export interface PersonnelSourceMeta {
  detectedKeys: string[];
  matchedFields: Record<string, string>;
  sourceLabels: string[];
  rawSnapshot?: Record<string, string>;
  verificationIssues?: DataVerificationIssue[];
  autoRepairs?: AutoRepairEntry[];
}

export interface NormalizedPersonnel extends Personnel {
  kategori?: "perwira" | "bintara" | "tamtama";
  TMT_PERTAMA?: string;
  TRAINING?: string;
  rawData?: Record<string, any>;
  extraFields?: Record<string, any>;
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
  janu: 1,
  januari: 1,
  january: 1,
  feb: 2,
  febr: 2,
  februari: 2,
  peb: 2,
  pebruari: 2,
  february: 2,
  mar: 3,
  mart: 3,
  maret: 3,
  march: 3,
  apr: 4,
  apri: 4,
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
  agst: 8,
  agust: 8,
  agustus: 8,
  aug: 8,
  augst: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  okto: 10,
  oktober: 10,
  oct: 10,
  octo: 10,
  october: 10,
  nop: 11,
  nov: 11,
  nopember: 11,
  november: 11,
  des: 12,
  dese: 12,
  desember: 12,
  dec: 12,
  dece: 12,
  december: 12,
};

export type DateSemanticContext = "birth_date" | "tmt" | "pensiun" | "general";

export interface DateParseContextOptions {
  context?: DateSemanticContext;
  birthDateIso?: string;
}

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

function sanitizeDirtyDateString(raw: unknown): string {
  return String(raw ?? "")
    // Hapus zero-width spaces, BOM, soft-hyphen, bidirectional marks, dan NBSP
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF\u00AD]/g, "")
    .replace(/\u00A0/g, " ")
    // Hapus karakter kontrol ASCII selain spasi
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    // Hapus awalan label umum seperti "Tgl:", "Tanggal:", "TMT:", "Lahir:"
    .replace(/^(?:tgl\.?|tanggal|tmt|lahir|ttl|skep)\s*[:=\-]?\s*/i, "")
    // Hapus sufiks zona waktu/catatan ringan di belakang
    .replace(/\s*\((?:valid|tetap|sementara|ok|wib)\)\s*$/i, "")
    .replace(/\s+(?:wib|wita|wit)\s*$/i, "")
    // Rapikan spasi di sekitar pemisah angka tanggal (mis. "10 - 08 / 1970" -> "10-08/1970")
    .replace(/\s*([-/.])\s*/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/[.,;:\s]+$/g, "")
    .trim();
}

function resolveTwoDigitYear(
  yy: number,
  context: DateSemanticContext = "general",
  birthYear?: number
): number {
  const currentYear = new Date().getFullYear();
  if (context === "birth_date") {
    const candidate2000 = 2000 + yy;
    // Untuk TGLLAHIR personel aktif (1945-2010): 2000..2012 masuk akal, selebihnya 19xx
    if (yy <= 12 && candidate2000 <= Math.min(2012, currentYear - 15)) {
      return candidate2000;
    }
    return 1900 + yy;
  }

  if (context === "tmt") {
    const c19 = 1900 + yy;
    const c20 = 2000 + yy;
    const minTmtYear = birthYear ? birthYear + 14 : 1960;
    const c20Valid = c20 <= currentYear + 2 && c20 >= minTmtYear;
    const c19Valid = c19 >= minTmtYear && c19 <= currentYear;
    if (c20Valid && !c19Valid) return c20;
    if (c19Valid && !c20Valid) return c19;
    if (yy >= 60) return c19;
    return c20 <= currentYear + 2 ? c20 : c19;
  }

  if (context === "pensiun") {
    const c20 = 2000 + yy;
    return c20 <= 2085 ? c20 : 1900 + yy;
  }

  return yy >= 40 ? 1900 + yy : 2000 + yy;
}

function scoreDateCandidate(
  iso: string,
  opts?: DateParseContextOptions
): number {
  if (!iso) return -1;
  const year = Number(iso.slice(0, 4));
  const currentYear = new Date().getFullYear();
  const context = opts?.context || "general";
  const birthYear = opts?.birthDateIso ? Number(opts.birthDateIso.slice(0, 4)) : 0;

  if (context === "birth_date") {
    if (year < 1935 || year > currentYear - 14) return -1;
    // Rentang ideal kelahiran personel aktif 1945–2010
    return year >= 1945 && year <= 2010 ? 100 : 50;
  }

  if (context === "tmt") {
    if (year < 1955 || year > currentYear + 2) return -1;
    if (opts?.birthDateIso && iso <= opts.birthDateIso) return -1;
    if (birthYear >= 1935 && year < birthYear + 14) return 10;
    return year >= 1975 && year <= currentYear + 1 ? 100 : 70;
  }

  if (context === "pensiun") {
    if (year < 1980 || year > currentYear + 45) return -1;
    if (birthYear >= 1935 && year < birthYear + 35) return -1;
    return 100;
  }

  return year >= 1930 && year <= 2095 ? 80 : 30;
}

function buildYearMonthDayIso(
  year: number,
  p1: number,
  p2: number,
  order: "dmy" | "mdy" | "auto",
  opts?: DateParseContextOptions
): { iso: string; swapped: boolean } {
  if (order === "dmy") {
    const iso = formatIsoDate(year, p2, p1);
    return { iso: scoreDateCandidate(iso, opts) >= 0 ? iso : "", swapped: false };
  }
  if (order === "mdy") {
    const iso = formatIsoDate(year, p1, p2);
    return { iso: scoreDateCandidate(iso, opts) >= 0 ? iso : "", swapped: true };
  }

  // auto: jika bulan (>12) ada di posisi pertama sedangkan posisi kedua <=12 -> MM-DD terbalik!
  if (p2 > 12 && p1 <= 12) {
    const swappedIso = formatIsoDate(year, p1, p2);
    if (scoreDateCandidate(swappedIso, opts) >= 0) {
      return { iso: swappedIso, swapped: true };
    }
    return { iso: "", swapped: false };
  }

  const dmyIso = formatIsoDate(year, p2, p1);
  if (scoreDateCandidate(dmyIso, opts) >= 0) {
    return { iso: dmyIso, swapped: false };
  }
  const mdyIso = formatIsoDate(year, p1, p2);
  if (scoreDateCandidate(mdyIso, opts) >= 0) {
    return { iso: mdyIso, swapped: true };
  }
  return { iso: "", swapped: false };
}

function parseExcelSerialCandidate(serial: number, opts?: DateParseContextOptions): string {
  if (!Number.isFinite(serial) || serial < 1000 || serial > 90000) return "";
  const utcMs = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return "";
  const iso = formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  return scoreDateCandidate(iso, opts) >= 0 ? iso : "";
}

export interface SelfHealDateResult {
  iso: string;
  display: string;
  method:
    | "date_object"
    | "excel_serial"
    | "iso_pattern"
    | "dmy_mdy_pattern"
    | "month_name"
    | "concatenated_separator"
    | "pure_digits"
    | "none";
  repaired: boolean;
  swappedMmDd: boolean;
  rawValue: string;
}

/**
 * Self-Healing Date Engine:
 * Menjalankan fallback berlapis (Date -> Excel serial tervalidasi -> regex separator & nama bulan ->
 * pola terpotong seperti "10-081970" / "10.08/70" -> ekstraksi digit murni "10081970" / "5081970")
 * dengan validasi logis bulan 1-12, hari 1-31, swap MM-DD otomatis, dan rentang tahun kontekstual.
 */
export function selfHealDate(
  raw: unknown,
  opts?: DateParseContextOptions
): SelfHealDateResult {
  const emptyResult = (rawStr = ""): SelfHealDateResult => ({
    iso: "",
    display: "",
    method: "none",
    repaired: false,
    swappedMmDd: false,
    rawValue: rawStr,
  });

  if (raw === null || raw === undefined) return emptyResult("");

  const context: DateSemanticContext = opts?.context || "general";
  const birthYear = opts?.birthDateIso ? Number(opts.birthDateIso.slice(0, 4)) : undefined;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return emptyResult(String(raw));
    const iso = formatIsoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    if (!iso || scoreDateCandidate(iso, opts) < 0) return emptyResult(iso || String(raw));
    return {
      iso,
      display: isoToDDMMYYYY(iso),
      method: "date_object",
      repaired: false,
      swappedMmDd: false,
      rawValue: iso,
    };
  }

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw === 0) return emptyResult("");
    const iso = parseExcelSerialCandidate(raw, opts);
    if (!iso) return emptyResult(String(raw));
    return {
      iso,
      display: isoToDDMMYYYY(iso),
      method: "excel_serial",
      repaired: false,
      swappedMmDd: false,
      rawValue: String(raw),
    };
  }

  const rawText = String(raw).trim();
  if (!rawText || EMPTY_STRINGS.has(rawText.toLowerCase()) || isExcelFormulaError(rawText)) {
    return emptyResult(rawText);
  }

  const s = sanitizeDirtyDateString(rawText);
  if (!s) return emptyResult(rawText);

  const isCleanIsoOriginal = /^\d{4}-\d{2}-\d{2}$/.test(rawText);

  // Metode 1: String angka serial Excel (jangan jalankan untuk string 6 digit berawalan 0 seperti "051285" atau tanggal 8 digit!)
  if (/^\d{4,6}(\.\d+)?$/.test(s) && !(s.length === 6 && s.startsWith("0"))) {
    const num = Number(s);
    const serialIso = parseExcelSerialCandidate(num, opts);
    if (serialIso) {
      return {
        iso: serialIso,
        display: isoToDDMMYYYY(serialIso),
        method: "excel_serial",
        repaired: rawText !== s,
        swappedMmDd: false,
        rawValue: rawText,
      };
    }
  }

  // Metode 2A: ISO YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD (termasuk di dalam teks kotor)
  const isoMatch = /(?:^|\D)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|\D|[T\s])/.exec(s);
  if (isoMatch) {
    const iso = formatIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    if (iso && scoreDateCandidate(iso, opts) >= 0) {
      return {
        iso,
        display: isoToDDMMYYYY(iso),
        method: "iso_pattern",
        repaired: !isCleanIsoOriginal,
        swappedMmDd: false,
        rawValue: rawText,
      };
    }
  }

  // Metode 2B: DD[-/.]MM[-/.]YYYY (mendukung pemisah campuran mis. "10.08/1970" dan auto-swap MM-DD)
  const dmyMatch = /(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?=$|\D|[T\s])/.exec(s);
  if (dmyMatch) {
    const res = buildYearMonthDayIso(
      Number(dmyMatch[3]),
      Number(dmyMatch[1]),
      Number(dmyMatch[2]),
      "auto",
      opts
    );
    if (res.iso) {
      return {
        iso: res.iso,
        display: isoToDDMMYYYY(res.iso),
        method: "dmy_mdy_pattern",
        repaired: res.swapped || rawText !== s || /[-.]/.test(dmyMatch[0]),
        swappedMmDd: res.swapped,
        rawValue: rawText,
      };
    }
  }

  // Metode 2C: DD[-/.]MM[-/.]YY (mis. "10.08/70", "10-8-70", dengan kontekstual abad & auto-swap MM-DD)
  const dmyShort = /(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})(?=$|\D)/.exec(s);
  if (dmyShort) {
    const yr = resolveTwoDigitYear(Number(dmyShort[3]), context, birthYear);
    const res = buildYearMonthDayIso(yr, Number(dmyShort[1]), Number(dmyShort[2]), "auto", opts);
    if (res.iso) {
      return {
        iso: res.iso,
        display: isoToDDMMYYYY(res.iso),
        method: "dmy_mdy_pattern",
        repaired: true,
        swappedMmDd: res.swapped,
        rawValue: rawText,
      };
    }
  }

  // Metode 2D: Pola teks nama bulan Indonesia/Inggris (4 atau 2 digit tahun, dengan/tanpa spasi, mis. "10 Ags 1970", "10Ags70")
  const textDmy = /(\d{1,2})[\s\-.,/]*([a-zA-Z]{3,12})[\s\-.,/]*(\d{2,4})/.exec(s);
  if (textDmy) {
    const mNum = MONTH_MAP[textDmy[2].toLowerCase()];
    if (mNum) {
      const yrRaw = textDmy[3];
      const yr = yrRaw.length === 2 ? resolveTwoDigitYear(Number(yrRaw), context, birthYear) : Number(yrRaw);
      const iso = formatIsoDate(yr, mNum, Number(textDmy[1]));
      if (iso && scoreDateCandidate(iso, opts) >= 0) {
        return {
          iso,
          display: isoToDDMMYYYY(iso),
          method: "month_name",
          repaired: true,
          swappedMmDd: false,
          rawValue: rawText,
        };
      }
    }
  }

  const textMdy = /([a-zA-Z]{3,12})[\s\-.,/]+(\d{1,2})[\s\-.,/]+(\d{2,4})/.exec(s);
  if (textMdy) {
    const mNum = MONTH_MAP[textMdy[1].toLowerCase()];
    if (mNum) {
      const yrRaw = textMdy[3];
      const yr = yrRaw.length === 2 ? resolveTwoDigitYear(Number(yrRaw), context, birthYear) : Number(yrRaw);
      const iso = formatIsoDate(yr, mNum, Number(textMdy[2]));
      if (iso && scoreDateCandidate(iso, opts) >= 0) {
        return {
          iso,
          display: isoToDDMMYYYY(iso),
          method: "month_name",
          repaired: true,
          swappedMmDd: false,
          rawValue: rawText,
        };
      }
    }
  }

  // Metode 3: Pemisah terpotong/setengah menempel ("10-081970", "1008-1970", "1970-0810", "10-0870")
  const halfSepPatterns: Array<{
    rx: RegExp;
    parse: (m: RegExpExecArray) => { year: number; p1: number; p2: number; order: "dmy" | "auto" };
  }> = [
    {
      // "10-081970" atau "10.081970" atau "10 081970"
      rx: /(?:^|\D)(\d{1,2})[-/.\s](\d{2})(\d{4})(?=$|\D)/,
      parse: (m) => ({ year: Number(m[3]), p1: Number(m[1]), p2: Number(m[2]), order: "auto" }),
    },
    {
      // "1008-1970" atau "1008/1970"
      rx: /(?:^|\D)(\d{2})(\d{2})[-/.\s](\d{4})(?=$|\D)/,
      parse: (m) => ({ year: Number(m[3]), p1: Number(m[1]), p2: Number(m[2]), order: "auto" }),
    },
    {
      // "1970-0810" atau "197008-10"
      rx: /(?:^|\D)(\d{4})[-/.\s](\d{2})(\d{2})(?=$|\D)/,
      parse: (m) => ({ year: Number(m[1]), p1: Number(m[3]), p2: Number(m[2]), order: "dmy" }),
    },
    {
      rx: /(?:^|\D)(\d{4})(\d{2})[-/.\s](\d{1,2})(?=$|\D)/,
      parse: (m) => ({ year: Number(m[1]), p1: Number(m[3]), p2: Number(m[2]), order: "dmy" }),
    },
    {
      // "10-0870" atau "1008-70"
      rx: /(?:^|\D)(\d{1,2})[-/.\s](\d{2})(\d{2})(?=$|\D)/,
      parse: (m) => ({
        year: resolveTwoDigitYear(Number(m[3]), context, birthYear),
        p1: Number(m[1]),
        p2: Number(m[2]),
        order: "auto",
      }),
    },
  ];

  for (const hp of halfSepPatterns) {
    const m = hp.rx.exec(s);
    if (!m) continue;
    const { year, p1, p2, order } = hp.parse(m);
    const res = buildYearMonthDayIso(year, p1, p2, order, opts);
    if (res.iso) {
      return {
        iso: res.iso,
        display: isoToDDMMYYYY(res.iso),
        method: "concatenated_separator",
        repaired: true,
        swappedMmDd: res.swapped,
        rawValue: rawText,
      };
    }
  }

  // Metode 4: Ekstraksi digit murni ("10081970", "10 08 1970", "5081970", "100870", dll.)
  // Tolak teks kalimat panjang yang bukan tanggal (mis. "Kapten Lek 2024")
  const alphaCount = (s.match(/[a-zA-Z]/g) || []).length;
  const digitsOnly = s.replace(/\D+/g, "");
  if (alphaCount === 0 && digitsOnly.length >= 6 && digitsOnly.length <= 8) {
    const candidates: Array<{ iso: string; score: number; swapped: boolean }> = [];
    const pushCand = (iso: string, swapped: boolean, bonus = 0) => {
      const sc = scoreDateCandidate(iso, opts);
      if (sc >= 0) candidates.push({ iso, score: sc + bonus, swapped });
    };

    if (digitsOnly.length === 8) {
      // YYYYMMDD
      const yFirst = Number(digitsOnly.slice(0, 4));
      if (yFirst >= 1930 && yFirst <= 2095) {
        pushCand(
          formatIsoDate(yFirst, Number(digitsOnly.slice(4, 6)), Number(digitsOnly.slice(6, 8))),
          false,
          20
        );
      }
      // DDMMYYYY & MMDDYYYY
      const yLast = Number(digitsOnly.slice(4, 8));
      const a = Number(digitsOnly.slice(0, 2));
      const b = Number(digitsOnly.slice(2, 4));
      pushCand(formatIsoDate(yLast, b, a), false, a > 12 ? 15 : 10);
      pushCand(formatIsoDate(yLast, a, b), true, b > 12 && a <= 12 ? 18 : 0);
    } else if (digitsOnly.length === 7) {
      const yLast = Number(digitsOnly.slice(3, 7));
      // D MM YYYY (mis. "5081970" -> 05-08-1970)
      pushCand(
        formatIsoDate(yLast, Number(digitsOnly.slice(1, 3)), Number(digitsOnly.slice(0, 1))),
        false,
        10
      );
      // DD M YYYY (mis. "1081970" -> 10-08-1970)
      pushCand(
        formatIsoDate(yLast, Number(digitsOnly.slice(2, 3)), Number(digitsOnly.slice(0, 2))),
        false,
        8
      );
    } else if (digitsOnly.length === 6) {
      // DDMMYY (mis. "100870" -> 10-08-1970)
      const yyLast = resolveTwoDigitYear(Number(digitsOnly.slice(4, 6)), context, birthYear);
      const a = Number(digitsOnly.slice(0, 2));
      const b = Number(digitsOnly.slice(2, 4));
      pushCand(formatIsoDate(yyLast, b, a), false, a > 12 ? 15 : 10);
      pushCand(formatIsoDate(yyLast, a, b), true, b > 12 && a <= 12 ? 18 : 0);
      // YYMMDD
      const yyFirst = resolveTwoDigitYear(Number(digitsOnly.slice(0, 2)), context, birthYear);
      pushCand(
        formatIsoDate(yyFirst, Number(digitsOnly.slice(2, 4)), Number(digitsOnly.slice(4, 6))),
        false,
        2
      );
    }

    if (candidates.length > 0) {
      candidates.sort((x, y) => y.score - x.score);
      const best = candidates[0];
      return {
        iso: best.iso,
        display: isoToDDMMYYYY(best.iso),
        method: "pure_digits",
        repaired: true,
        swappedMmDd: best.swapped,
        rawValue: rawText,
      };
    }
  }

  return emptyResult(rawText);
}

/**
 * Mengurai berbagai format tanggal (ISO YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY,
 * teks kotor seperti "10-081970", "10081970", "10.08/70", "10 Ags 1970",
 * atau Excel Serial Number) menjadi YYYY-MM-DD secara otonom.
 */
export function parseFlexibleDate(raw: unknown, opts?: DateParseContextOptions): string {
  return selfHealDate(raw, opts).iso;
}

export function toLocalDateFromFlexible(raw: unknown, opts?: DateParseContextOptions): Date | null {
  const iso = parseFlexibleDate(raw, opts);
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
  repaired?: boolean;
  repairMethod?: SelfHealDateResult["method"];
  swappedMmDd?: boolean;
  rawValue: string;
  reason?: string;
}

/**
 * Mengurai berbagai format tanggal (Date, Excel serial epoch 1899-12-30, DD-MM-YYYY,
 * teks kotor, nama bulan, atau digit rapat) secara self-healing tanpa melempar exception.
 * Nilai non-tanggal (mis. "Kapten" pada TMTPKT) atau error Excel (#N/A, #REF!, #VALUE!)
 * ditandai isError=true dengan iso="" agar dicatat di log verifikasi.
 */
export function parseDateDetailed(
  raw: unknown,
  opts?: DateParseContextOptions
): ParsedDateDetailed {
  if (raw === null || raw === undefined) {
    return { iso: "", display: "", isError: false, isFormulaError: false, rawValue: "" };
  }

  if (typeof raw === "number" && (!Number.isFinite(raw) || raw === 0)) {
    return { iso: "", display: "", isError: false, isFormulaError: false, rawValue: "" };
  }

  const s = raw instanceof Date ? String(raw) : String(raw).trim();
  if (!s || (!(raw instanceof Date) && EMPTY_STRINGS.has(s.toLowerCase()))) {
    return { iso: "", display: "", isError: false, isFormulaError: false, rawValue: s };
  }

  if (!(raw instanceof Date) && isExcelFormulaError(s)) {
    return {
      iso: "",
      display: "",
      isError: true,
      isFormulaError: true,
      rawValue: s,
      reason: `Error rumus Excel (${s})`,
    };
  }

  const healed = selfHealDate(raw, opts);
  if (healed.iso) {
    return {
      iso: healed.iso,
      display: healed.display,
      isError: false,
      isFormulaError: false,
      repaired: healed.repaired,
      repairMethod: healed.method,
      swappedMmDd: healed.swappedMmDd,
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

export function formatIndonesianDateDisplay(raw: unknown, opts?: DateParseContextOptions): string {
  const iso = parseFlexibleDate(raw, opts);
  if (!iso) return "-";
  return isoToDDMMYYYY(iso);
}

/**
 * Memecah kolom gabungan TTL (contoh: "Bandung, 12-05-1980", "Jakarta / 10-081970", "Solo 10 Ags 70")
 */
export function splitCombinedTTL(raw: unknown): { tmpLahir: string; tglLahir: string } {
  const s = cleanTextField(raw);
  if (!s) return { tmpLahir: "", tglLahir: "" };

  // Jika seluruh string langsung berupa tanggal valid (termasuk format kotor seperti "10-081970")
  const wholeDate = parseFlexibleDate(s, { context: "birth_date" });
  if (wholeDate && !/[a-zA-Z]{4,}/.test(s.replace(/\b(jan|feb|peb|mar|apr|mei|may|jun|jul|ags|agt|agst|agu|agust|aug|sep|sept|okt|oct|nop|nov|des|dec)[a-z]*\b/gi, ""))) {
    return { tmpLahir: "", tglLahir: wholeDate };
  }

  // 1. Prioritaskan deteksi tanggal utuh/kotor di akhir kalimat tanpa koma:
  //    "Solo 10/08/1988", "Surabaya 10-081970", "Surabaya 10.08/70", "Surabaya 10 Ags 1970"
  const tailMatch =
    /^([A-Za-z.\s()-]{2,}?)(?:[,;|]|\s+-\s+|\s+)\s*(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.\s]\d{4,6}|\d{6,8}|\d{1,2}[\s\-.,]*[A-Za-z]{3,12}[\s\-.,]*\d{2,4})$/.exec(
      s
    );
  if (tailMatch) {
    const parsedTail = parseFlexibleDate(tailMatch[2], { context: "birth_date" });
    if (parsedTail) {
      return { tmpLahir: cleanTextField(tailMatch[1]), tglLahir: parsedTail };
    }
  }

  // 2. Pisah berdasarkan koma, titik koma, pipe, tanda hubung berjarak, atau slash antar-teks (bukan slash di dalam angka DD/MM/YYYY)
  const sepMatch = /^(.+?)(?:[,;|]+|\s+-\s+|\s*\/\s*(?!\d{1,2}\/\d{2,4}\b))(.+)$/.exec(s);
  if (sepMatch) {
    const left = cleanTextField(sepMatch[1]);
    const right = cleanTextField(sepMatch[2]);
    // Hindari potongan seperti "Solo 10" + "08/1988" ketika slash berada di tengah tanggal
    if (!/\s\d{1,2}$/.test(left)) {
      const parsedRight = parseFlexibleDate(right, { context: "birth_date" });
      if (parsedRight) {
        return { tmpLahir: left, tglLahir: parsedRight };
      }
      const parsedLeft = parseFlexibleDate(left, { context: "birth_date" });
      if (parsedLeft) {
        return { tmpLahir: right, tglLahir: parsedLeft };
      }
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
  const dt = toLocalDateFromFlexible(tglLahirRaw, { context: "birth_date" });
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

function compactKey(key: string): string {
  return key
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[\s./_\-]+/g, "")
    .trim();
}

function buildKeyLookup(raw: Record<string, any>): {
  lookup: Map<string, { rawKey: string; value: unknown }>;
  compactLookup: Map<string, { rawKey: string; value: unknown }>;
  detectedKeys: string[];
} {
  const lookup = new Map<string, { rawKey: string; value: unknown }>();
  const compactLookup = new Map<string, { rawKey: string; value: unknown }>();
  const detectedKeys: string[] = [];

  for (const [k, v] of Object.entries(raw || {})) {
    if (k === "_SOURCE_META" || k === "rawData" || k === "extraFields") continue;
    detectedKeys.push(k);
    const ck = canonicalKey(k);
    if (ck) {
      const existing = lookup.get(ck);
      if (!existing || (isEmptyField(existing.value) && !isEmptyField(v))) {
        lookup.set(ck, { rawKey: k, value: v });
      }
    }
    const cpk = compactKey(k);
    if (cpk) {
      const existingC = compactLookup.get(cpk);
      if (!existingC || (isEmptyField(existingC.value) && !isEmptyField(v))) {
        compactLookup.set(cpk, { rawKey: k, value: v });
      }
    }
  }

  return { lookup, compactLookup, detectedKeys };
}

function lookupAliasEntry(
  lookup: Map<string, { rawKey: string; value: unknown }>,
  alias: string,
  compactLookup?: Map<string, { rawKey: string; value: unknown }>
): { rawKey: string; value: unknown } | undefined {
  const ck = canonicalKey(alias);
  const direct = lookup.get(ck);
  if (direct && !isEmptyField(direct.value)) return direct;
  if (compactLookup) {
    const cpk = compactKey(alias);
    const compactHit = compactLookup.get(cpk);
    if (compactHit && !isEmptyField(compactHit.value)) return compactHit;
    if (direct) return direct;
    if (compactHit) return compactHit;
  }
  return direct;
}

function pickAlias(
  lookup: Map<string, { rawKey: string; value: unknown }>,
  aliases: string[],
  compactLookup?: Map<string, { rawKey: string; value: unknown }>,
  matchedRawKeys?: Set<string>
): { value: string; matchedKey?: string } {
  for (const alias of aliases) {
    const hit = lookupAliasEntry(lookup, alias, compactLookup);
    if (hit && !isEmptyField(hit.value)) {
      if (matchedRawKeys) matchedRawKeys.add(hit.rawKey);
      return { value: cleanTextField(hit.value), matchedKey: hit.rawKey };
    }
  }
  return { value: "" };
}

function pickDateAlias(
  lookup: Map<string, { rawKey: string; value: unknown }>,
  aliases: string[],
  fieldLabel?: string,
  issues?: DataVerificationIssue[],
  dateOpts?: DateParseContextOptions,
  autoRepairs?: AutoRepairEntry[],
  compactLookup?: Map<string, { rawKey: string; value: unknown }>,
  matchedRawKeys?: Set<string>
): { value: string; display: string; matchedKey?: string; rawValue?: unknown } {
  for (const alias of aliases) {
    const hit = lookupAliasEntry(lookup, alias, compactLookup);
    if (hit && hit.value !== null && hit.value !== undefined && String(hit.value).trim() !== "") {
      if (matchedRawKeys) matchedRawKeys.add(hit.rawKey);
      const detailed = parseDateDetailed(hit.value, dateOpts);
      if (detailed.iso) {
        if (detailed.repaired && fieldLabel && autoRepairs) {
          autoRepairs.push({
            field: fieldLabel,
            rawValue: detailed.rawValue,
            repairedValue: detailed.iso,
            method: detailed.repairMethod || "self_heal",
          });
        }
        return { value: detailed.iso, display: detailed.display, matchedKey: hit.rawKey, rawValue: hit.value };
      }
      if (detailed.isError && fieldLabel && issues) {
        issues.push({
          field: fieldLabel,
          rawValue: detailed.rawValue,
          reason: detailed.reason || "Nilai tanggal tidak valid",
          type: detailed.isFormulaError ? "formula_error" : "invalid_date",
        });
      }
      return { value: "", display: "", matchedKey: hit.rawKey, rawValue: hit.value };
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
    .replace(/^(?:NRP|NO\.?\s*NRP)\s*[:.\-]?\s*/i, "")
    .replace(/\.0+$/, "")
    .replace(/[\s.\-]+/g, "");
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

export function normalizeSatuanName(raw: unknown): string {
  let s = cleanTextField(raw);
  if (!s) return "";
  s = s
    .replace(/\b(?:sat\.?\s*rad|satrad)\s*[-.]?\s*(\d+)/gi, "Satrad $1")
    .replace(/\b(?:lanudd|lanud|lnd)\s*[-.]?\s*/gi, "Lanud ")
    .replace(/\b(?:skadorn|skadron|skd)\s*[-.]?\s*(\d+)/gi, "Skadron $1")
    .replace(/\b(?:skatk|skatek)\s*[-.]?\s*(\d+)/gi, "Skatek $1")
    .replace(/\b(?:skadud)\s*[-.]?\s*(\d+)/gi, "Skadud $1")
    .replace(/\bdiskomlek\s*[- ]?au\b/gi, "Diskomlekau")
    .replace(/\bskomlek\s*[- ]?au\b/gi, "Skomlekau")
    .replace(/\bkoopsud\s*nas\b/gi, "Koopsudnas")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

function normalizeKotamaLabel(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\b(?:koopsoud|koopsu|koopsud)\s*[-.]?\s*(iii|ii|i|nas)\b/gi, (_m, r) =>
      r.toLowerCase() === "nas" ? "Koopsudnas" : `Koopsud ${r.toUpperCase()}`
    )
    .replace(/\bkoopsudnas\b/gi, "Koopsudnas")
    .replace(/\b(?:kodikaltau|kodiklatau)\b/gi, "Kodiklatau")
    .replace(/\b(?:kohramatau|koharmatau)\b/gi, "Koharmatau")
    .replace(/\bkopasgat\b/gi, "Kopasgat")
    .replace(/\bmabesau\b/gi, "Mabesau")
    .replace(/\bdiskomlek\s*[- ]?au\b/gi, "Diskomlekau")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDikmiltiText(raw: unknown): string {
  let s = cleanTextField(raw);
  if (!s) return "";
  s = s
    .replace(/\b(?:suspajamen|suspamen|suspa\s*manajemen|suspa-man)\b/gi, "Suspajemen")
    .replace(/\b(?:sekau|sekkau\s*2|sekkau2)\b/gi, "Sekkau")
    .replace(/\b(?:seskau|sesko\s*[- ]?\s*au)\b/gi, "Seskoau")
    .replace(/\b(?:seskotni|sesko\s*[- ]?\s*tni)\b/gi, "Sesko TNI")
    .replace(/\b(?:lemhanas|lemhannas)\b/gi, "Lemhannas")
    .replace(/\b(?:stukpa|setukpa(?:\s*au)?)\b/gi, "Setukpa")
    .replace(/\b(?:stukba|setukba(?:\s*au)?)\b/gi, "Setukba")
    .replace(/\b(?:secaba|sekolah\s*calon\s*bintara)\b/gi, "Secaba")
    .replace(/\b(?:secata|sekolah\s*calon\s*tamtama)\b/gi, "Secata")
    .replace(/\bsesar\s*cab\b/gi, "Sesarcab")
    .replace(/\bdik\s*spespa\b/gi, "Dikspespa")
    .replace(/\bdik\s*lapa\b/gi, "Diklapa")
    .replace(/\bses\s*au\b/gi, "Sesau")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

export function normalizeKotamaAndStatusDik(rawKotama: unknown, rawSatuan?: unknown): {
  kotama: string;
  statusDikSatuan: string;
} {
  const kotamaClean = normalizeKotamaLabel(cleanTextField(rawKotama));
  const satuanClean = normalizeSatuanName(rawSatuan);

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
  if (low.includes("setukpa") || low.includes("stukpa")) return "Setukpa";
  if (low.includes("pa pk") || low.includes("semapa") || low.includes("sepa pk")) return "Semapa PK";
  if (low.includes("seba") || low.includes("semaba")) return "Semaba PK";
  if (low.includes("seta") || low.includes("semata")) return "Semata PK";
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
  for (const kw of [
    "alkomalbanav",
    "tekponkomdata",
    "monponlek",
    "jurkom",
    "telekomunikasi",
    "komunikasi",
    "komnikasi",
    "komunukasi",
    "komlek",
    "telkom",
  ]) {
    if (cleaned.includes(kw)) return "Komunikasi";
  }
  for (const kw of [
    "tekrad (ex pas)",
    "monrad",
    "mondar",
    "mon rad",
    "tekrad",
    "tek rad",
    "harrad",
    "har rad",
    "radum",
    "radrat",
    "radud",
    "radarr",
    "radar",
    "radr",
  ]) {
    if (cleaned.includes(kw)) return "Radar";
  }
  for (const kw of [
    "alnavud",
    "albanav",
    "albnav",
    "alnav",
    "monavi",
    "mon avi",
    "avionika",
    "avionik",
    "avionic",
    "avonik",
  ]) {
    if (cleaned.includes(kw)) return "Avionik";
  }

  // Pencocokan token pendek dengan batas kata agar tidak false-positive
  if (/(?:^|[\s/.,_\-()])(kom|komun|komunikasi|jurkom|alkom|komud|komsat|lek[\s\-]*kom)(?=$|[\s/.,_\-()])/.test(cleaned)) {
    return "Komunikasi";
  }
  if (/(?:^|[\s/.,_\-()])(avi|avio|avnk|avionik|av|lek[\s\-]*avi)(?=$|[\s/.,_\-()])/.test(cleaned)) {
    return "Avionik";
  }
  if (/(?:^|[\s/.,_\-()])(radar|rad|radr|gci|ewr|monrad|mondar|tekrad|harrad|radum|radrat|radud|lek[\s\-]*rad)(?=$|[\s/.,_\-()])/.test(cleaned)) {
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
  jabatan?: string;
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

  // Jika kolom Sub-Korps benar-benar kosong (bukan token tak dikenal seperti "SARLEK"), coba inferensi dari Jabatan jika sangat jelas
  if (!combinedRaw && params.jabatan) {
    const jabMatch = matchSubKorpsDictionary(params.jabatan);
    if (jabMatch) {
      return { subKorps: jabMatch, bucket: jabMatch, needsConfirmation: false };
    }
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
    (person as any).TMT_PERTAMA ||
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

  const { lookup, compactLookup, detectedKeys } = buildKeyLookup(raw);
  const matchedRawKeys = new Set<string>();
  const matchedFields: Record<string, string> = {};
  const verificationIssues: DataVerificationIssue[] = [];
  const autoRepairs: AutoRepairEntry[] = [];

  // Helper lokal agar semua pemanggilan otomatis memakai compactLookup & mencatat kunci terpakai
  const pick = (aliases: string[]) => pickAlias(lookup, aliases, compactLookup, matchedRawKeys);
  const pickDate = (
    aliases: string[],
    fieldLabel?: string,
    issues?: DataVerificationIssue[],
    dateOpts?: DateParseContextOptions
  ) => pickDateAlias(lookup, aliases, fieldLabel, issues, dateOpts, autoRepairs, compactLookup, matchedRawKeys);

  // 1. NRP (wajib 5-6 digit angka pada mode strict)
  const nrpRes = pick(["NRP", "NO_NRP", "NOMOR_NRP", "NRP_6_ANGKA", "N_R_P", "NIP", "ID_PERSONEL", "ID_PERSONIL", "KODE_PERS"]);
  const nrpStrict = extractStrictSixDigitNrp(nrpRes.value);
  const nrp = opts?.strictNrp ? nrpStrict : (nrpStrict || normalizeNrp(nrpRes.value));
  if (!nrp) return null;
  if (opts?.strictNrp && !/^\d{5,6}$/.test(nrp)) return null;
  if (nrpRes.matchedKey) matchedFields.NRP = nrpRes.matchedKey;
  if (nrpRes.value && nrp !== String(nrpRes.value).trim()) {
    autoRepairs.push({ field: "NRP", rawValue: nrpRes.value, repairedValue: nrp, method: "nrp_cleanup" });
  }

  const nrpPanjangRes = pick(["NRP_PANJANG", "NRP_16_DIGIT", "NRP16DIGIT"]);
  const nrpPanjang = cleanTextField(nrpPanjangRes.value).replace(/\.0+$/, "");

  const namaRes = pick(["NAMA", "NAMA_LENGKAP", "NAMA_PERSONEL", "NAMA_PERSONIL", "NM", "NAME", "FULL_NAME", "ANGGOTA"]);
  let nama = namaRes.value;
  if (opts?.requireName !== false && !nama) return null;
  if (namaRes.matchedKey) matchedFields.NAMA = namaRes.matchedKey;

  // 2. Pangkat, Korps, Sumber Masuk, Golongan, Strata & Gender
  const pangkatRes = pick(["PANGKAT", "PKT", "PANGKAT_KORPS", "RANK", "GOL_PKT"]);
  let effectivePangkatInput = pangkatRes.value;

  // Pemecahan otonom apabila Pangkat & Nama tergabung di kolom NAMA (mis. "Mayor Budi Santoso")
  if (!effectivePangkatInput && nama) {
    const combinedRankName =
      /^(Marsdya|Marsda|Marsma|Marsekal|Kolonel|Letkol|Mayor|Kapten|Lettu|Letda|Peltu|Pelda|Serma|Serka|Sertu|Serda|Kopka|Koptu|Kopda|Praka|Pratu|Prada)\s+([A-Za-zÀ-ÿ.'\-]+(?:\s+[A-Za-zÀ-ÿ.'\-]+)+)$/i.exec(
        nama
      );
    if (combinedRankName) {
      effectivePangkatInput = combinedRankName[1];
      const extractedName = combinedRankName[2].trim();
      autoRepairs.push({
        field: "PANGKAT+NAMA",
        rawValue: nama,
        repairedValue: `${effectivePangkatInput} | ${extractedName}`,
        method: "split_rank_name",
      });
      nama = extractedName;
    }
  }

  const korpsRes = pick(["KORPS", "KORP"]);
  const sumberRawRes = pick([
    "SUMBER_PA",
    "SUMBER_BA",
    "SUMBER_TA",
    "SUMBER_MASUK",
    "SUMBER",
    "ASLMSK",
    "ASAL_MASUK",
    "ABITUREN",
    "SUMBER_PERWIRA",
    "ASAL_DIK",
  ]);
  const sumberNormalized = normalizeSumberMasuk(sumberRawRes.value);
  if (sumberRawRes.matchedKey) matchedFields.SUMBER_PA = sumberRawRes.matchedKey;

  const rankInfo = normalizeRankAndStrata(effectivePangkatInput, korpsRes.value, sumberRawRes.value);
  const pangkatRaw = rankInfo.pangkat;
  if (pangkatRes.matchedKey) matchedFields.PANGKAT = pangkatRes.matchedKey;
  if (effectivePangkatInput && pangkatRaw && pangkatRaw !== effectivePangkatInput) {
    autoRepairs.push({
      field: "PANGKAT",
      rawValue: effectivePangkatInput,
      repairedValue: pangkatRaw,
      method: "rank_normalize",
    });
  }

  // 3. Tempat & Tanggal Lahir + Self-Healing Date Engine + auto-split TTL / NRP 18-digit / scan kolom tanggal
  const tmpRes = pick([
    "TEMPAT_LAHIR",
    "TMP_LAHIR",
    "TEMPATLAHIR",
    "TMPLAHIR",
    "BIRTHPLACE",
    "BIRTH_PLACE",
    "KOTA_LAHIR",
    "LAHIR_DI",
  ]);
  const tglRes = pickDate(
    ["TGL_LAHIR", "TGLLAHIR", "TANGGAL_LAHIR", "TANGGALLAHIR", "BIRTHDATE", "BIRTH_DATE", "DOB", "TGL_LHR", "LAHIR"],
    "TGL_LAHIR",
    verificationIssues,
    { context: "birth_date" }
  );
  const ttlRes = pick([
    "TTL",
    "TMP_TGL_LAHIR",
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

  // Jika kolom TGL_LAHIR ternyata berisi gabungan kota + tanggal ("Jakarta, 10-08-1970"), pecah otomatis!
  if (tglRes.rawValue !== undefined && tglRes.rawValue !== null && (!tmpLahir || !tglLahir)) {
    const rawTglStr = cleanTextField(tglRes.rawValue);
    if (rawTglStr && /[a-zA-Z]{3,}[,;/\s]+\d/.test(rawTglStr)) {
      const splitFromTgl = splitCombinedTTL(rawTglStr);
      if (!tmpLahir && splitFromTgl.tmpLahir) {
        tmpLahir = splitFromTgl.tmpLahir;
        if (tglRes.matchedKey) matchedFields.TMP_LAHIR = `${tglRes.matchedKey} (split TTL)`;
      }
      if (!tglLahir && splitFromTgl.tglLahir) {
        tglLahir = splitFromTgl.tglLahir;
        tglLahirDisplay = isoToDDMMYYYY(splitFromTgl.tglLahir);
        if (tglRes.matchedKey) matchedFields.TGL_LAHIR = `${tglRes.matchedKey} (split TTL)`;
        autoRepairs.push({
          field: "TGL_LAHIR",
          rawValue: rawTglStr,
          repairedValue: tglLahir,
          method: "tgl_combined_ttl_split",
        });
      }
    }
  }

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
      autoRepairs.push({
        field: "TGL_LAHIR",
        rawValue: ttlRes.value,
        repairedValue: tglLahir,
        method: "ttl_split",
      });
    }
  }
  if (tmpLahir && !tglLahir) {
    const split = splitCombinedTTL(tmpLahir);
    if (split.tglLahir) {
      const rawTmp = tmpLahir;
      tmpLahir = split.tmpLahir;
      tglLahir = split.tglLahir;
      tglLahirDisplay = isoToDDMMYYYY(split.tglLahir);
      autoRepairs.push({
        field: "TGL_LAHIR",
        rawValue: rawTmp,
        repairedValue: tglLahir,
        method: "tmp_ttl_split",
      });
    }
  }

  // Fallback otonom 1: Jika TGL_LAHIR masih kosong dan NRP_PANJANG 18 digit (format NIP/ASN YYYYMMDD...), ekstrak tanggal lahirnya
  if (!tglLahir && /^\d{18}$/.test(nrpPanjang)) {
    const fromNrpPanjang = parseFlexibleDate(nrpPanjang.slice(0, 8), { context: "birth_date" });
    if (fromNrpPanjang) {
      tglLahir = fromNrpPanjang;
      tglLahirDisplay = isoToDDMMYYYY(fromNrpPanjang);
      autoRepairs.push({
        field: "TGL_LAHIR",
        rawValue: nrpPanjang,
        repairedValue: tglLahir,
        method: "nrp18_birth_prefix",
      });
    }
  }

  // Fallback otonom 2: Pindai kolom tak terpetakan yang mengandung kata kunci lahir / birth
  if (!tglLahir && !tglRes.matchedKey) {
    for (const [ck, entry] of lookup.entries()) {
      if (/(LHR|LAHIR|BIRTH|DOB)/.test(ck) && !/(TMP|TEMPAT|KOTA)/.test(ck) && !isEmptyField(entry.value)) {
        const cand = parseFlexibleDate(entry.value, { context: "birth_date" });
        if (cand) {
          tglLahir = cand;
          tglLahirDisplay = isoToDDMMYYYY(cand);
          matchedRawKeys.add(entry.rawKey);
          matchedFields.TGL_LAHIR = `${entry.rawKey} (auto-scan)`;
          autoRepairs.push({
            field: "TGL_LAHIR",
            rawValue: String(entry.value),
            repairedValue: cand,
            method: "unmapped_col_scan",
          });
          break;
        }
      }
    }
  }

  // 4. TMT Pangkat, TMT Perwira, TMT Pertama/Masuk Dinas, TMT Jabatan / SKEP
  const tmtPktRes = pickDate(
    ["TMT_PKT", "TMTPKT", "TMT_PANGKAT", "TMTPANGKAT", "TMT_PANGKAT_TERAKHIR"],
    "TMT_PKT",
    verificationIssues,
    { context: "tmt", birthDateIso: tglLahir }
  );
  if (tmtPktRes.matchedKey && tmtPktRes.value) matchedFields.TMT_PANGKAT = tmtPktRes.matchedKey;

  const tmtPerwiraRes = pickDate(
    ["TMT_PERWIRA", "TMTPERWIRA", "TMT_PA", "TMTPA", "TMT_LETDA", "TMTLETDA", "TMT_MASUK_PA", "TMT_DINAS_PA"],
    "TMT_PERWIRA",
    verificationIssues,
    { context: "tmt", birthDateIso: tglLahir }
  );
  const tmtPertamaRes = pickDate(
    ["TMT_PERTAMA", "TMT_MASUK", "TMT_DINAS", "TMT_TNI", "TMT_BA", "TMT_TA", "TMT_DIKMA"],
    "TMT_PERTAMA",
    verificationIssues,
    { context: "tmt", birthDateIso: tglLahir }
  );
  const effectiveTmtPerwira = tmtPerwiraRes.value || (rankInfo.kategori === "perwira" ? tmtPertamaRes.value : "");
  const effectiveTmtPertama = tmtPertamaRes.value || tmtPerwiraRes.value || "";
  if (tmtPerwiraRes.matchedKey && tmtPerwiraRes.value) matchedFields.TMT_PERWIRA = tmtPerwiraRes.matchedKey;
  else if (tmtPertamaRes.matchedKey && effectiveTmtPerwira) matchedFields.TMT_PERWIRA = tmtPertamaRes.matchedKey;
  if (tmtPertamaRes.matchedKey && tmtPertamaRes.value) matchedFields.TMT_PERTAMA = tmtPertamaRes.matchedKey;

  const tmtJabRes = pickDate(
    ["TMT_JAB", "TMTJAB", "TMT_JABATAN", "TMTJABATAN", "TMT_JABATAN_TERAKHIR", "TMT_JBT"],
    "TMT_JAB",
    verificationIssues,
    { context: "tmt", birthDateIso: tglLahir }
  );
  const tglSkepRes = pickDate(
    ["TGL_SKEP", "TGLSKEP", "TANGGAL_SKEP", "TMT_SKEP", "TGL_KEP", "TMT_KEP"],
    "TGL_SKEP",
    verificationIssues,
    { context: "tmt", birthDateIso: tglLahir }
  );
  const tmtJabatan = tmtJabRes.value || tglSkepRes.value;
  const tmtJabatanDisplay = tmtJabRes.display || tglSkepRes.display;
  const tglSkep = tglSkepRes.value || tmtJabRes.value;
  if (tmtJabRes.matchedKey && tmtJabRes.value) matchedFields.TMT_JABATAN = tmtJabRes.matchedKey;
  else if (tglSkepRes.matchedKey && tglSkepRes.value) matchedFields.TMT_JABATAN = tglSkepRes.matchedKey;
  if (tglSkepRes.matchedKey && tglSkepRes.value) matchedFields.TGL_SKEP = tglSkepRes.matchedKey;

  // 5. Pemisahan Ketat DIKUMTI (Umum) vs DIKMILTI (Militer) vs TRAINING
  const rawDikumtiHit = (() => {
    for (const alias of [
      "DIKUMTI",
      "DIKUM",
      "PEND_UMUM",
      "PENDIDIKAN_UMUM",
      "IJAZAH_UMUM",
      "PENDIDIKAN_TERAKHIR",
      "PENDIDIKANTERAKHIR",
      "PENDIDIKAN",
      "DIK_UMUM",
      "IJAZAH",
      "EDUCATION",
      "STRATA",
    ]) {
      const hit = lookupAliasEntry(lookup, alias, compactLookup);
      if (hit && hit.value !== null && hit.value !== undefined && String(hit.value).trim() !== "") {
        // Jangan menganggap kolom STRATA berisi PAMEN/PAMA/PATI sebagai pendidikan umum
        if (compactKey(hit.rawKey) === "strata" && /\b(pati|pamen|pama|perwira|bintara|tamtama)\b/i.test(String(hit.value))) {
          continue;
        }
        matchedRawKeys.add(hit.rawKey);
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

  const dikmiltiRes = pick([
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
    "SETUKPA",
    "SUSPAJEMEN",
    "SECABA",
    "SECATA",
  ]);
  const trainingRes = pick(["TRAINING", "KURSUS", "KUALIFIKASI", "SERTIFIKASI", "BREWET"]);
  const dikmiltiNormalized = normalizeDikmiltiText(dikmiltiRes.value);
  if (dikmiltiRes.value && dikmiltiNormalized !== dikmiltiRes.value) {
    autoRepairs.push({
      field: "DIKMILTI",
      rawValue: dikmiltiRes.value,
      repairedValue: dikmiltiNormalized,
      method: "dikmilti_typo_fix",
    });
  }
  const sekkauRes = pick(["SEKKAU", "SEKKAU2"]);
  const seskoauRes = pick(["SESKOAU", "SESKO"]);
  const seskoTniRes = pick(["SESKO_TNI", "SESKOTNI"]);
  const lemhannasRes = pick(["LEMHANNAS", "LEMHANAS", "PPRA"]);

  const strategicBadges = extractStrategicDikbangBadges({
    dikmilti: dikmiltiNormalized,
    sekkau: sekkauRes.value,
    seskoau: seskoauRes.value,
    sesko_tni: seskoTniRes.value,
    lemhannas: lemhannasRes.value,
  });

  const dikbangMergedParts = Array.from(
    new Set([
      ...strategicBadges,
      ...(dikmiltiNormalized ? [dikmiltiNormalized] : []),
    ])
  );
  const effectiveDikbang = dikbangMergedParts.join(", ");
  if (dikmiltiRes.matchedKey) matchedFields.DIKBANG = dikmiltiRes.matchedKey;
  if (trainingRes.matchedKey) matchedFields.TRAINING = trainingRes.matchedKey;

  // 6. Jabatan, Gol Jab, Satuan, Kotama vs status_dik_satuan
  const jabatanRes = pick([
    "JABATAN",
    "JAB",
    "JAB_TERAKHIR",
    "JABATAN_TERAKHIR",
    "JAB_SEKARANG",
    "JABATAN_SAAT_INI",
    "POSISI",
  ]);
  if (jabatanRes.matchedKey) matchedFields.JABATAN = jabatanRes.matchedKey;

  const golJabRes = pick(["GOL_JAB", "GOLJAB", "GOLONGAN_JABATAN", "GOL"]);
  const satuanRes = pick(["SATUAN", "SAT", "KESATUAN", "SATKER", "UNIT", "LANUD", "SKADRON"]);
  const effectiveSatuan = normalizeSatuanName(satuanRes.value);
  if (satuanRes.matchedKey) matchedFields.SATUAN = satuanRes.matchedKey;
  if (satuanRes.value && effectiveSatuan !== satuanRes.value) {
    autoRepairs.push({
      field: "SATUAN",
      rawValue: satuanRes.value,
      repairedValue: effectiveSatuan,
      method: "unit_normalize",
    });
  }

  const kotamaRes = pick(["KOTAMA", "KOMANDO_UTAMA", "KOTAMA_OPS"]);
  const { kotama: effectiveKotama, statusDikSatuan } = normalizeKotamaAndStatusDik(
    kotamaRes.value,
    effectiveSatuan
  );
  if (kotamaRes.value && effectiveKotama && effectiveKotama !== kotamaRes.value && statusDikSatuan === "Aktif Satuan") {
    autoRepairs.push({
      field: "KOTAMA",
      rawValue: kotamaRes.value,
      repairedValue: effectiveKotama,
      method: "kotama_normalize",
    });
  }
  const kotasRes = pick(["KOTAS", "SATUAN_ATAS", "KOPASGAT_KOOPS"]);

  // 7. Sub-Korps / Profesi (kamus penuh + toleransi typo + siswa vs perlu konfirmasi)
  const subKorpsRawRes = pick([
    "JUR",
    "JURUSAN",
    "KEJURUAN",
    "KECABANGAN",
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
    jabatan: jabatanRes.value,
    satuan: effectiveSatuan,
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
  if (rawSubValue && !subKorpsDetail.needsConfirmation && subKorpsDetail.subKorps.toLowerCase() !== rawSubValue.toLowerCase()) {
    autoRepairs.push({
      field: "SUB_KORPS",
      rawValue: rawSubValue,
      repairedValue: subKorpsDetail.subKorps,
      method: "subkorps_semantic_normalize",
    });
  }
  if (subKorpsRawRes.matchedKey) matchedFields.PROFESI = subKorpsRawRes.matchedKey;

  const statusRes = pick(["STATUS_DINAS", "STATUS", "ST_DINAS"]);

  // 8. Tahun Lulus & Tahun Masuk (ekstrak 4 digit regex /(19|20)\d{2}/)
  const maxCurrentYear = new Date().getFullYear();
  const extractYearStrict = (text: string): number => {
    if (!text || isExcelFormulaError(text)) return 0;
    const m = /(19|20)\d{2}/.exec(text);
    if (!m) return 0;
    const yr = Number(m[0]);
    return yr >= 1950 && yr <= maxCurrentYear + 1 ? yr : 0;
  };

  const tahunLulusRes = pick(["LLS", "THN", "THN_LULUS", "TAHUN_LULUS", "TAHUNLULUS", "LETING", "ANGKATAN", "TAHUN_PA", "TAHUN_LETDA", "TAHUN"]);
  const tahunMasukRes = pick(["THN_MASUK", "MSK_THN", "TAHUN_MASUK", "TMT_MASUK"]);

  const tmtPerwiraYear = effectiveTmtPerwira ? Number(effectiveTmtPerwira.slice(0, 4)) : 0;
  const parsedTahunLulus =
    extractYearStrict(tahunLulusRes.value) ||
    parseTwoOrFourDigitYear(tahunLulusRes.value, maxCurrentYear) ||
    tmtPerwiraYear ||
    extractYearStrict(sumberRawRes.value) ||
    extractYearFromNrpIfSupported(nrp, maxCurrentYear);
  const tahunLulus =
    parsedTahunLulus >= 1950 && parsedTahunLulus <= maxCurrentYear + 1 ? parsedTahunLulus : 0;

  const thnMasuk =
    extractYearStrict(tahunMasukRes.value) ||
    (effectiveTmtPertama ? Number(effectiveTmtPertama.slice(0, 4)) : 0) ||
    0;
  if (tahunLulusRes.matchedKey && tahunLulus > 0) matchedFields.TAHUN_LULUS = tahunLulusRes.matchedKey;
  else if (tmtPerwiraYear > 0 && (tmtPerwiraRes.matchedKey || tmtPertamaRes.matchedKey)) {
    matchedFields.TAHUN_LULUS = tmtPerwiraRes.matchedKey || tmtPertamaRes.matchedKey!;
  }

  // 9. Estimasi Pensiun & UKP Eligible
  const tglPensiunRes = pickDate(
    ["TGL_PENSIUN", "TANGGAL_PENSIUN", "PENSIUN", "TMT_PENSIUN"],
    "TGL_PENSIUN",
    undefined,
    { context: "pensiun", birthDateIso: tglLahir }
  );
  const bupCalculated = tglLahir ? calculateBUPAndPensionDate(tglLahir, pangkatRaw) : null;
  const effectiveTglPensiun = tglPensiunRes.value || bupCalculated?.tglPensiun || "";
  const rawBupAge = Number(lookup.get("BUP_AGE")?.value || 0) || bupCalculated?.bupAge || undefined;
  const rawKetBup = cleanTextField(lookup.get("KETERANGAN_BUP")?.value) || bupCalculated?.keteranganBUP || undefined;

  const ukpDateRes = pickDate(
    ["UKP_ELIGIBLE_DATE", "TMT_UKP", "ESTIMASI_UKP"],
    "UKP_ELIGIBLE_DATE",
    undefined,
    { context: "pensiun", birthDateIso: tglLahir }
  );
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

  // Simpan SELURUH kolom aktif ke rawSnapshot (tanpa batas 40 kolom / 80 karakter!)
  const rawSnapshot: Record<string, string> = { ...(prevMeta?.rawSnapshot || {}) };
  for (const k of detectedKeys) {
    const val = raw[k];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      rawSnapshot[k] = String(val);
    }
  }

  // Simpan salinan data mentah utuh (rawData) dan seluruh kolom tak terpetakan (extraFields) agar 0% informasi Excel hilang
  const rawData: Record<string, any> = {
    ...(raw.rawData && typeof raw.rawData === "object" ? raw.rawData : {}),
  };
  const extraFields: Record<string, any> = {
    ...(raw.extraFields && typeof raw.extraFields === "object" ? raw.extraFields : {}),
  };
  const INTERNAL_STD_KEYS = new Set([
    "updatedAt",
    "updatedBy",
    "kategori",
    "DATA_VERIFICATION_ISSUES",
    "BUP_AGE",
    "KETERANGAN_BUP",
    "MDP_DIBUTUHKAN",
    "status_dik_satuan",
    "TGL_LAHIR_DISPLAY",
    "TMT_PANGKAT_DISPLAY",
    "TMT_JABATAN_DISPLAY",
    "dikbangum",
    "SUB_KORPS_RAW",
    "GENDER",
    "gender",
    "STRATA",
    "GOLONGAN",
  ]);
  for (const k of detectedKeys) {
    const val = raw[k];
    if (val === undefined || val === null || String(val).trim() === "") continue;
    rawData[k] = val;
    if (!matchedRawKeys.has(k) && !INTERNAL_STD_KEYS.has(k)) {
      extraFields[k] = val;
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

  const mergedRepairsMap = new Map<string, AutoRepairEntry>();
  for (const rep of [...(prevMeta?.autoRepairs || []), ...autoRepairs]) {
    if (rep && rep.field) {
      mergedRepairsMap.set(`${rep.field}::${rep.rawValue}::${rep.repairedValue}`, rep);
    }
  }
  const finalRepairs = Array.from(mergedRepairsMap.values());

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
    SATUAN: effectiveSatuan || undefined,
    status_dik_satuan: statusDikSatuan,
    STATUS_DINAS: statusRes.value || "Struktural",
    TMP_LAHIR: tmpLahir || undefined,
    TEMPAT_LAHIR: tmpLahir || undefined,
    TGL_LAHIR: tglLahir,
    TGL_LAHIR_DISPLAY: tglLahirDisplay || undefined,
    TMT_PANGKAT: tmtPktRes.value,
    TMT_PANGKAT_DISPLAY: tmtPktRes.display || undefined,
    TMT_PERWIRA: effectiveTmtPerwira || undefined,
    TMT_LETDA: effectiveTmtPerwira || undefined,
    TMT_PERTAMA: effectiveTmtPertama || undefined,
    TMT_JABATAN: tmtJabatan || undefined,
    TMT_JABATAN_DISPLAY: tmtJabatanDisplay || undefined,
    TGL_SKEP: tglSkep || undefined,
    SUMBER_PA: sumberNormalized,
    sumber_masuk: sumberNormalized,
    TAHUN_LULUS: tahunLulus,
    tahun_lulus: tahunLulus,
    THN_MASUK: thnMasuk || undefined,
    DIKBANG: effectiveDikbang,
    DIKMILTI: dikmiltiNormalized || undefined,
    DIKUMTI: dikumtiValue,
    TRAINING: trainingRes.value || undefined,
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
    rawData: Object.keys(rawData).length > 0 ? rawData : undefined,
    extraFields: Object.keys(extraFields).length > 0 ? extraFields : undefined,
    updatedAt: cleanTextField(raw.updatedAt) || new Date().toISOString(),
    updatedBy: cleanTextField(raw.updatedBy) || undefined,
    DATA_VERIFICATION_ISSUES: finalIssues.length > 0 ? finalIssues : undefined,
    _SOURCE_META: {
      detectedKeys: Array.from(new Set([...(prevMeta?.detectedKeys || []), ...detectedKeys])),
      matchedFields: { ...(prevMeta?.matchedFields || {}), ...matchedFields },
      sourceLabels,
      rawSnapshot,
      verificationIssues: finalIssues.length > 0 ? finalIssues : undefined,
      autoRepairs: finalRepairs.length > 0 ? finalRepairs : undefined,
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
  const tmtPertama = coalesceDate(preferred.TMT_PERTAMA, fallback.TMT_PERTAMA);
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
  const dikmilti = normalizeDikmiltiText(coalesceText(preferred.DIKMILTI, fallback.DIKMILTI));
  const training = coalesceText(preferred.TRAINING, fallback.TRAINING);
  const sekkau = coalesceText(preferred.SEKKAU, fallback.SEKKAU);
  const seskoau = coalesceText(preferred.SESKOAU, fallback.SESKOAU);
  const seskoTni = coalesceText(preferred.SESKO_TNI, fallback.SESKO_TNI);
  const lemhannas = coalesceText(preferred.LEMHANNAS, fallback.LEMHANNAS);

  const strategicBadges = extractStrategicDikbangBadges({
    dikmilti: dikmilti || normalizeDikmiltiText(coalesceText(preferred.DIKBANG, fallback.DIKBANG)),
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
    jabatan,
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

  // Gabungkan rawData dan extraFields secara non-destruktif (nilai kosong tidak pernah menimpa nilai terisi)
  const mergedRawData: Record<string, any> = {
    ...(fallback.rawData || {}),
  };
  for (const [k, v] of Object.entries(preferred.rawData || {})) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      mergedRawData[k] = v;
    } else if (!(k in mergedRawData)) {
      mergedRawData[k] = v;
    }
  }
  const mergedExtraFields: Record<string, any> = {
    ...(fallback.extraFields || {}),
  };
  for (const [k, v] of Object.entries(preferred.extraFields || {})) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      mergedExtraFields[k] = v;
    } else if (!(k in mergedExtraFields)) {
      mergedExtraFields[k] = v;
    }
  }

  const issuesMap = new Map<string, DataVerificationIssue>();
  for (const iss of [
    ...(fallback._SOURCE_META?.verificationIssues || []),
    ...(preferred._SOURCE_META?.verificationIssues || []),
  ]) {
    if (iss && iss.field) issuesMap.set(`${iss.field}::${iss.rawValue}`, iss);
  }
  const mergedIssues = Array.from(issuesMap.values());

  const repairsMap = new Map<string, AutoRepairEntry>();
  for (const rep of [
    ...(fallback._SOURCE_META?.autoRepairs || []),
    ...(preferred._SOURCE_META?.autoRepairs || []),
  ]) {
    if (rep && rep.field) repairsMap.set(`${rep.field}::${rep.rawValue}::${rep.repairedValue}`, rep);
  }
  const mergedRepairs = Array.from(repairsMap.values());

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
    autoRepairs: mergedRepairs.length > 0 ? mergedRepairs : undefined,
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
    SATUAN: normalizeSatuanName(satuan) || undefined,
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
    TMT_PERTAMA: tmtPertama || undefined,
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
    TRAINING: training || undefined,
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
    rawData: Object.keys(mergedRawData).length > 0 ? mergedRawData : undefined,
    extraFields: Object.keys(mergedExtraFields).length > 0 ? mergedExtraFields : undefined,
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
    let rawNrpCandidate =
      row?.NRP ??
      row?.["NRP 6 ANGKA"] ??
      row?.["NO NRP"] ??
      row?.["N R P"] ??
      row?.NO_NRP ??
      row?.nrp ??
      row?.NIP ??
      row?.KODE_PERS;
    if ((rawNrpCandidate === undefined || rawNrpCandidate === "") && row && typeof row === "object") {
      for (const [k, v] of Object.entries(row)) {
        if (/^(nrp|nonrp|nrp6angka|nomornrp|nip|idpersonel|idpersonil|kodepers)$/.test(compactKey(k))) {
          if (v !== undefined && v !== null && String(v).trim() !== "") {
            rawNrpCandidate = v;
            break;
          }
        }
      }
    }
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
