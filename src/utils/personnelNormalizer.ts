import type { Personnel } from "../mockData";
import { calculateBUPAndPensionDate } from "./pensionRules";

export interface PersonnelSourceMeta {
  detectedKeys: string[];
  matchedFields: Record<string, string>;
  sourceLabels: string[];
  rawSnapshot?: Record<string, string>;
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
  "null",
  "undefined",
  "n/a",
  "na",
  "nan",
  "none",
  "kosong",
  "tidak ada",
]);

export function isEmptyField(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "number") {
    return Number.isNaN(val) || val === 0;
  }
  const s = String(val).trim().toLowerCase();
  return EMPTY_STRINGS.has(s);
}

export function cleanTextField(val: unknown): string {
  if (val === null || val === undefined) return "";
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

export function formatIndonesianDateDisplay(raw: unknown): string {
  const dt = toLocalDateFromFlexible(raw);
  if (!dt) return "-";
  return dt.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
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
  aliases: string[]
): { value: string; matchedKey?: string } {
  for (const alias of aliases) {
    const ck = canonicalKey(alias);
    const hit = lookup.get(ck);
    if (hit && hit.value !== null && hit.value !== undefined && String(hit.value).trim() !== "") {
      const parsed = parseFlexibleDate(hit.value);
      if (parsed) {
        return { value: parsed, matchedKey: hit.rawKey };
      }
    }
  }
  return { value: "" };
}

export function normalizeNrp(raw: unknown): string {
  const s = cleanTextField(raw)
    .replace(/\.0+$/, "")
    .replace(/\s+/g, "");
  return s;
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

/**
 * Menyeragamkan klasifikasi kualifikasi akademik (S3, S2, S1, D3, SMA)
 * Baik dari kolom PENDIDIKAN/DIKUMTI maupun gelar di NAMA (mis. "Supriyadi, S.T., M.M.").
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
    return classifyDegreeFromSingleText(input, false);
  }

  const fromPend = classifyDegreeFromSingleText(input.PENDIDIKAN || "", false);
  const fromDikumti = classifyDegreeFromSingleText(input.DIKUMTI || input.dikumti || "", false);
  const fromNama = classifyDegreeFromSingleText(input.NAMA || "", true);

  let best: AcademicQualificationLevel = fromPend;
  if (ACADEMIC_RANK[fromDikumti] > ACADEMIC_RANK[best]) best = fromDikumti;
  if (ACADEMIC_RANK[fromNama] > ACADEMIC_RANK[best]) best = fromNama;
  return best;
}

/**
 * Mengklasifikasikan Sub Korps / Profesi personel ke Radar, Komunikasi, Avionik, atau Belum Terpetakan
 * dengan penanganan variasi singkatan (Rad, Kom, Komlek, Av, Avionika, Elek, dll.).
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
      rawSubOrPerson.PROFESI,
      rawSubOrPerson.SUB_KORPS,
      rawSubOrPerson.SUB_KORP,
      (rawSubOrPerson as any).KEJURUAN,
    ]
      .filter(Boolean)
      .join(" ");
    secondary = rawKejuruan || "";
  }

  const combined = `${primary} ${secondary}`.toLowerCase().trim();
  if (!combined) return "Belum Terpetakan";

  // 1. Radar (Radar, Rad, Mondar, Dalrad, Harrad, Satrad)
  if (/(?:^|[\s/.,_-])(radar|rad|mondar|dalrad|harrad|satrad)(?=$|[\s/.,_-])|radar|mondar|dalrad/.test(combined)) {
    return "Radar";
  }

  // 2. Komunikasi (Komunikasi, Kom, Komlek, Alkom, Telekom, Monrad, Ponlek, PLLU, Elek Kom)
  if (
    /(?:^|[\s/.,_-])(komunikasi|kom|komlek|alkom|telekom|monrad|ponlek|pllu|komdata)(?=$|[\s/.,_-])|komunikasi|komlek|alkom|telekom|monrad|ponlek|pllu/.test(
      combined
    )
  ) {
    return "Komunikasi";
  }

  // 3. Avionik (Avionik, Avionika, Av, Avi, Avb, Albanav, Alnavud, Alnav)
  if (
    /(?:^|[\s/.,_-])(avionik|avionika|av|avi|avb|albanav|alnavud|alnav)(?=$|[\s/.,_-])|avionik|avionika|albanav|alnavud|alnav/.test(
      combined
    )
  ) {
    return "Avionik";
  }

  return "Belum Terpetakan";
}

function normalizeProfesiAndSubKorps(rawSub: string, rawKejuruan: string): string {
  const classified = classifySubKorps(rawSub, rawKejuruan);
  if (classified !== "Belum Terpetakan") return classified;
  const clean = cleanTextField(rawSub);
  return clean || "Elektronika";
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
 * Fungsi Normalizer Terpusat (Load / Merge / Sync / Upload)
 * Mendukung seluruh alias kolom dari Master Perwira, Master Bata, Excel, CSV, JSON, & Firestore.
 */
export function normalizePersonnelRecord(
  raw: Record<string, any>,
  opts?: {
    categoryHint?: "perwira" | "bintara" | "tamtama";
    sourceLabel?: string;
    requireName?: boolean;
  }
): NormalizedPersonnel | null {
  if (!raw || typeof raw !== "object") return null;

  const { lookup, detectedKeys } = buildKeyLookup(raw);
  const matchedFields: Record<string, string> = {};

  const nrpRes = pickAlias(lookup, ["NRP", "N_R_P", "NO_NRP", "NIP", "NOMOR_NRP", "NRP_NIP", "ID_PERSONEL"]);
  const nrp = normalizeNrp(nrpRes.value);
  if (!nrp) return null;
  if (nrpRes.matchedKey) matchedFields.NRP = nrpRes.matchedKey;

  const namaRes = pickAlias(lookup, ["NAMA", "NAMA_LENGKAP", "NAME", "NAMA_PERSONEL", "FULL_NAME"]);
  const nama = namaRes.value;
  if (opts?.requireName !== false && !nama) return null;
  if (namaRes.matchedKey) matchedFields.NAMA = namaRes.matchedKey;

  const pangkatRes = pickAlias(lookup, ["PANGKAT", "PKT", "RANK", "PANGKAT_KORPS"]);
  const pangkatRaw = pangkatRes.value
    .replace(/\s+TNI.*$/i, "")
    .replace(/\s+Lek.*$/i, "")
    .trim();
  if (pangkatRes.matchedKey) matchedFields.PANGKAT = pangkatRes.matchedKey;

  // Tempat & Tanggal Lahir + fallback pecah string TTL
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
  const tglRes = pickDateAlias(lookup, [
    "TANGGAL_LAHIR",
    "TGL_LAHIR",
    "TANGGALLAHIR",
    "TGLLAHIR",
    "BIRTHDATE",
    "BIRTH_DATE",
    "DOB",
    "TGL_LHR",
  ]);
  const ttlRes = pickAlias(lookup, [
    "TTL",
    "TEMPAT_TGL_LAHIR",
    "TEMPAT_TANGGAL_LAHIR",
    "TEMP_TGL_LAHIR",
    "TMPT_TGL_LAHIR",
  ]);

  let tmpLahir = tmpRes.value;
  let tglLahir = tglRes.value;
  if (tmpRes.matchedKey) matchedFields.TMP_LAHIR = tmpRes.matchedKey;
  if (tglRes.matchedKey) matchedFields.TGL_LAHIR = tglRes.matchedKey;

  // Jika salah satu masih ada di string TTL gabungan, pecah secara cerdas
  if ((!tmpLahir || !tglLahir) && ttlRes.value) {
    const split = splitCombinedTTL(ttlRes.value);
    if (!tmpLahir && split.tmpLahir) {
      tmpLahir = split.tmpLahir;
      if (ttlRes.matchedKey) matchedFields.TMP_LAHIR = `${ttlRes.matchedKey} (split TTL)`;
    }
    if (!tglLahir && split.tglLahir) {
      tglLahir = split.tglLahir;
      if (ttlRes.matchedKey) matchedFields.TGL_LAHIR = `${ttlRes.matchedKey} (split TTL)`;
    }
  }
  // Jaga-jaga bila tempat lahir ikut membawa koma+tanggal ("Bandung, 12-05-1980")
  if (tmpLahir && !tglLahir) {
    const split = splitCombinedTTL(tmpLahir);
    if (split.tglLahir) {
      tmpLahir = split.tmpLahir;
      tglLahir = split.tglLahir;
    }
  }

  // TMT Pangkat, TMT Perwira / TMT Letda & TMT Jabatan / SKEP
  const tmtPktRes = pickDateAlias(lookup, [
    "TMT_PANGKAT",
    "TMTPANGKAT",
    "TMT_PKT",
    "TMTPKT",
    "TMT_PANGKAT_TERAKHIR",
  ]);
  if (tmtPktRes.matchedKey) matchedFields.TMT_PANGKAT = tmtPktRes.matchedKey;

  const tmtPerwiraRes = pickDateAlias(lookup, [
    "TMT_PERWIRA",
    "TMTPERWIRA",
    "TMT_PA",
    "TMTPA",
    "TMT_LETDA",
    "TMTLETDA",
    "TMT_MASUK_PA",
    "TMT_DINAS_PA",
    "TMT_DIKMA",
  ]);
  if (tmtPerwiraRes.matchedKey) matchedFields.TMT_PERWIRA = tmtPerwiraRes.matchedKey;

  const tmtJabRes = pickDateAlias(lookup, [
    "TMT_JABATAN",
    "TMTJABATAN",
    "TMT_JAB",
    "TMTJAB",
    "TMT_JABATAN_TERAKHIR",
    "TMT_JBT",
  ]);
  const tglSkepRes = pickDateAlias(lookup, [
    "TGL_SKEP",
    "TGLSKEP",
    "TANGGAL_SKEP",
    "TMT_SKEP",
    "TGL_KEP",
    "TMT_KEP",
  ]);
  const tmtJabatan = tmtJabRes.value || tglSkepRes.value;
  const tglSkep = tglSkepRes.value || tmtJabRes.value;
  if (tmtJabRes.matchedKey) matchedFields.TMT_JABATAN = tmtJabRes.matchedKey;
  else if (tglSkepRes.matchedKey) matchedFields.TMT_JABATAN = tglSkepRes.matchedKey;
  if (tglSkepRes.matchedKey) matchedFields.TGL_SKEP = tglSkepRes.matchedKey;

  // Pendidikan Terakhir (Dikum) & Dikbang — seragamkan format S3/S2/S1/D3/SMA termasuk gelar di NAMA
  const pendRes = pickAlias(lookup, [
    "PENDIDIKAN_TERAKHIR",
    "PENDIDIKANTERAKHIR",
    "PENDIDIKAN",
    "DIKUMTI",
    "DIKUM_TI",
    "DIKUM",
    "DIK_UMUM",
    "PENDIDIKAN_UMUM",
    "IJAZAH",
    "EDUCATION",
  ]);
  const dikumtiExtra = pickAlias(lookup, ["DIKUMTI", "DIKUM_TI", "DIKUM"]);
  const normalizedEdu = classifyAcademicQualification({
    PENDIDIKAN: pendRes.value,
    DIKUMTI: dikumtiExtra.value,
    NAMA: nama,
  });
  // Jika kolom pendidikan berupa singkatan standar ("S-2", "S 2", "M.M.", "D-3", "A.Md") atau kosong tapi gelar terdeteksi di nama, seragamkan
  const effectivePendidikan =
    normalizedEdu !== "SMA" &&
    (!pendRes.value ||
      classifyDegreeFromSingleText(pendRes.value, false) === normalizedEdu ||
      ACADEMIC_RANK[classifyDegreeFromSingleText(pendRes.value, false)] < ACADEMIC_RANK[normalizedEdu])
      ? normalizedEdu
      : pendRes.value;
  if (pendRes.matchedKey) matchedFields.PENDIDIKAN = pendRes.matchedKey;

  const dikbangRes = pickAlias(lookup, [
    "DIKBANG",
    "DIKBANGUM",
    "DIKMILTI",
    "DIKMIL_TI",
    "DIK_MIL",
    "DIKMIL",
    "DIKBANGSPES",
    "KURSUS_DIKLAT",
    "DIKLAT",
    "TRAINING",
  ]);
  if (dikbangRes.matchedKey) matchedFields.DIKBANG = dikbangRes.matchedKey;

  // Jabatan, Satuan, Kotama, Kotas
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

  const satuanRes = pickAlias(lookup, ["SATUAN", "KESATUAN", "SATKER", "UNIT", "LANUD", "SKADRON"]);
  if (satuanRes.matchedKey) matchedFields.SATUAN = satuanRes.matchedKey;

  const kotamaRes = pickAlias(lookup, ["KOTAMA", "KOMANDO_UTAMA"]);
  const kotasRes = pickAlias(lookup, ["KOTAS", "SATUAN_ATAS", "KOPASGAT_KOOPS"]);

  // Profesi / Sub Korps
  const subKorpsRes = pickAlias(lookup, ["PROFESI", "SUB_KORPS", "SUB_KORP", "SUBKORPS", "KORPS", "BIDANG"]);
  const kejuruanRes = pickAlias(lookup, ["KEJURUAN", "JUR", "SPESIALISASI"]);
  const normalizedSub = normalizeProfesiAndSubKorps(subKorpsRes.value, kejuruanRes.value);
  if (subKorpsRes.matchedKey) matchedFields.PROFESI = subKorpsRes.matchedKey;

  const statusRes = pickAlias(lookup, ["STATUS_DINAS", "STATUS", "ST_DINAS"]);

  // Sumber Masuk & Tahun Lulus / TMT Perwira (JANGAN pernah fallback ke tahun 2026)
  const sumberRes = pickAlias(lookup, [
    "SUMBER_PA",
    "SUMBER_MASUK",
    "SUMBER",
    "ABITUREN",
    "SUMBER_PERWIRA",
    "ASAL_DIK",
  ]);
  if (sumberRes.matchedKey) matchedFields.SUMBER_PA = sumberRes.matchedKey;

  const tahunRes = pickAlias(lookup, [
    "TAHUN_LULUS",
    "TAHUNLULUS",
    "LETING",
    "THN_LULUS",
    "ANGKATAN",
    "TAHUN_PA",
    "TAHUN_LETDA",
    "TAHUN",
  ]);
  const maxCurrentYear = new Date().getFullYear();
  const tmtPerwiraYear = tmtPerwiraRes.value
    ? Number(tmtPerwiraRes.value.slice(0, 4))
    : 0;
  const parsedTahunLulus =
    parseTwoOrFourDigitYear(tahunRes.value, maxCurrentYear) ||
    tmtPerwiraYear ||
    parseTwoOrFourDigitYear(sumberRes.value, maxCurrentYear) ||
    extractYearFromNrpIfSupported(nrp, maxCurrentYear);
  const tahunLulus =
    parsedTahunLulus >= 1950 && parsedTahunLulus <= maxCurrentYear
      ? parsedTahunLulus
      : 0;
  if (tahunRes.matchedKey && tahunLulus > 0) matchedFields.TAHUN_LULUS = tahunRes.matchedKey;
  else if (tmtPerwiraYear > 0 && tmtPerwiraRes.matchedKey) matchedFields.TAHUN_LULUS = tmtPerwiraRes.matchedKey;

  // Estimasi Pensiun & UKP Eligible
  const tglPensiunRes = pickDateAlias(lookup, ["TGL_PENSIUN", "TANGGAL_PENSIUN", "PENSIUN", "TMT_PENSIUN"]);
  const bupCalculated = tglLahir ? calculateBUPAndPensionDate(tglLahir, pangkatRaw) : null;
  const effectiveTglPensiun = tglPensiunRes.value || bupCalculated?.tglPensiun || "";
  const rawBupAge = Number(lookup.get("BUP_AGE")?.value || 0) || bupCalculated?.bupAge || undefined;
  const rawKetBup = cleanTextField(lookup.get("KETERANGAN_BUP")?.value) || bupCalculated?.keteranganBUP || undefined;

  const ukpDateRes = pickDateAlias(lookup, ["UKP_ELIGIBLE_DATE", "TMT_UKP", "ESTIMASI_UKP"]);
  const rawMdpDibutuhkan = Number(lookup.get("MDP_DIBUTUHKAN")?.value || 0);

  const kategori =
    (raw.kategori as "perwira" | "bintara" | "tamtama" | undefined) ||
    opts?.categoryHint ||
    normalizeKategoriByPangkat(pangkatRaw);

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

  return {
    NRP: nrp,
    NAMA: nama || "-",
    PANGKAT: pangkatRaw,
    SUB_KORPS: normalizedSub,
    SUB_KORP: normalizedSub,
    PROFESI: normalizedSub,
    JABATAN: jabatanRes.value || "-",
    KOTAMA: kotamaRes.value || undefined,
    KOTAS: kotasRes.value || undefined,
    SATUAN: satuanRes.value || undefined,
    STATUS_DINAS: statusRes.value || "Struktural",
    TMP_LAHIR: tmpLahir || undefined,
    TEMPAT_LAHIR: tmpLahir || undefined,
    TGL_LAHIR: tglLahir,
    TMT_PANGKAT: tmtPktRes.value,
    TMT_PERWIRA: tmtPerwiraRes.value || undefined,
    TMT_LETDA: tmtPerwiraRes.value || undefined,
    TMT_JABATAN: tmtJabatan || undefined,
    TGL_SKEP: tglSkep || undefined,
    SUMBER_PA: sumberRes.value,
    sumber_masuk: sumberRes.value,
    TAHUN_LULUS: tahunLulus,
    tahun_lulus: tahunLulus,
    DIKBANG: dikbangRes.value,
    PENDIDIKAN: effectivePendidikan,
    TGL_PENSIUN: effectiveTglPensiun || undefined,
    BUP_AGE: rawBupAge,
    KETERANGAN_BUP: rawKetBup,
    UKP_ELIGIBLE_DATE: ukpDateRes.value || undefined,
    MDP_DIBUTUHKAN: rawMdpDibutuhkan > 0 || raw.MDP_DIBUTUHKAN === 0 ? raw.MDP_DIBUTUHKAN : undefined,
    kategori,
    updatedAt: cleanTextField(raw.updatedAt) || new Date().toISOString(),
    updatedBy: cleanTextField(raw.updatedBy) || undefined,
    _SOURCE_META: {
      detectedKeys: Array.from(new Set([...(prevMeta?.detectedKeys || []), ...detectedKeys])),
      matchedFields: { ...(prevMeta?.matchedFields || {}), ...matchedFields },
      sourceLabels,
      rawSnapshot,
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

/**
 * Penggabungan Non-Destruktif (Coalesce) untuk record NRP yang sama
 * dari Master Perwira, Master Bata, IndexedDB, dan Firestore.
 * Tidak pernah menimpa nilai valid yang sudah ada dengan null, "", atau "-".
 */
export function mergeNormalizedPersonnel(
  existingRaw: Record<string, any> | undefined,
  incomingRaw: Record<string, any>,
  opts?: {
    categoryHint?: "perwira" | "bintara" | "tamtama";
    sourceLabel?: string;
    updatedBy?: string;
  }
): NormalizedPersonnel | null {
  const incoming = normalizePersonnelRecord(incomingRaw, {
    categoryHint: opts?.categoryHint,
    sourceLabel: opts?.sourceLabel,
    requireName: false,
  });
  if (!incoming) return existingRaw ? normalizePersonnelRecord(existingRaw, { requireName: false }) : null;

  if (!existingRaw) {
    return incoming.NAMA && incoming.NAMA !== "-" ? incoming : null;
  }

  const existing = normalizePersonnelRecord(existingRaw, { requireName: false });
  if (!existing) return incoming;

  const tmpLahir = coalesceText(
    incoming.TEMPAT_LAHIR || incoming.TMP_LAHIR,
    existing.TEMPAT_LAHIR || existing.TMP_LAHIR
  );
  const tglLahir = coalesceDate(incoming.TGL_LAHIR, existing.TGL_LAHIR);
  const pangkat = coalesceText(incoming.PANGKAT, existing.PANGKAT);
  const nama = coalesceText(incoming.NAMA, existing.NAMA) || "-";
  const jabatan = coalesceText(incoming.JABATAN, existing.JABATAN) || "-";
  const satuan = coalesceText(incoming.SATUAN, existing.SATUAN);
  const kotama = coalesceText(incoming.KOTAMA, existing.KOTAMA);
  const kotas = coalesceText(incoming.KOTAS, existing.KOTAS);
  const tmtPangkat = coalesceDate(incoming.TMT_PANGKAT, existing.TMT_PANGKAT);
  const tmtPerwira = coalesceDate(
    incoming.TMT_PERWIRA || incoming.TMT_LETDA,
    existing.TMT_PERWIRA || existing.TMT_LETDA
  );
  const tmtJabatan = coalesceDate(
    incoming.TMT_JABATAN || incoming.TGL_SKEP,
    existing.TMT_JABATAN || existing.TGL_SKEP
  );
  const tglSkep = coalesceDate(
    incoming.TGL_SKEP || incoming.TMT_JABATAN,
    existing.TGL_SKEP || existing.TMT_JABATAN
  );
  const pendidikan = coalesceText(incoming.PENDIDIKAN, existing.PENDIDIKAN);
  const dikbang = coalesceText(incoming.DIKBANG, existing.DIKBANG);
  const sumberPa = coalesceText(
    incoming.SUMBER_PA || incoming.sumber_masuk,
    existing.SUMBER_PA || existing.sumber_masuk
  );
  const tahunLulus =
    (incoming.TAHUN_LULUS || incoming.tahun_lulus || 0) > 0
      ? Number(incoming.TAHUN_LULUS || incoming.tahun_lulus)
      : (existing.TAHUN_LULUS || existing.tahun_lulus || 0) > 0
        ? Number(existing.TAHUN_LULUS || existing.tahun_lulus)
        : tmtPerwira
          ? Number(tmtPerwira.slice(0, 4))
          : 0;
  const statusDinas = coalesceText(incoming.STATUS_DINAS, existing.STATUS_DINAS) || "Struktural";
  const subKorps = coalesceText(
    incoming.PROFESI || incoming.SUB_KORPS,
    existing.PROFESI || existing.SUB_KORPS
  ) || "Elektronika";

  const bupCalculated = tglLahir ? calculateBUPAndPensionDate(tglLahir, pangkat) : null;
  const tglPensiun =
    coalesceDate(incoming.TGL_PENSIUN, existing.TGL_PENSIUN) || bupCalculated?.tglPensiun || "";
  const bupAge =
    Number(incoming.BUP_AGE || existing.BUP_AGE || bupCalculated?.bupAge || 0) || undefined;
  const ketBup =
    coalesceText(incoming.KETERANGAN_BUP, existing.KETERANGAN_BUP) ||
    bupCalculated?.keteranganBUP ||
    undefined;

  const ukpDate = coalesceDate(incoming.UKP_ELIGIBLE_DATE, existing.UKP_ELIGIBLE_DATE);
  const mdpDibutuhkan =
    incoming.MDP_DIBUTUHKAN !== undefined
      ? incoming.MDP_DIBUTUHKAN
      : existing.MDP_DIBUTUHKAN;

  const mergedMeta: PersonnelSourceMeta = {
    detectedKeys: Array.from(
      new Set([
        ...(existing._SOURCE_META?.detectedKeys || []),
        ...(incoming._SOURCE_META?.detectedKeys || []),
      ])
    ),
    matchedFields: {
      ...(existing._SOURCE_META?.matchedFields || {}),
      ...(incoming._SOURCE_META?.matchedFields || {}),
    },
    sourceLabels: Array.from(
      new Set([
        ...(existing._SOURCE_META?.sourceLabels || []),
        ...(incoming._SOURCE_META?.sourceLabels || []),
        ...(opts?.sourceLabel ? [opts.sourceLabel] : []),
      ])
    ),
    rawSnapshot: {
      ...(existing._SOURCE_META?.rawSnapshot || {}),
      ...(incoming._SOURCE_META?.rawSnapshot || {}),
    },
  };

  return {
    NRP: existing.NRP || incoming.NRP,
    NAMA: nama,
    PANGKAT: pangkat,
    SUB_KORPS: subKorps,
    SUB_KORP: subKorps,
    PROFESI: subKorps,
    JABATAN: jabatan,
    KOTAMA: kotama || undefined,
    KOTAS: kotas || undefined,
    SATUAN: satuan || undefined,
    STATUS_DINAS: statusDinas,
    TMP_LAHIR: tmpLahir || undefined,
    TEMPAT_LAHIR: tmpLahir || undefined,
    TGL_LAHIR: tglLahir,
    TMT_PANGKAT: tmtPangkat,
    TMT_PERWIRA: tmtPerwira || undefined,
    TMT_LETDA: tmtPerwira || undefined,
    TMT_JABATAN: tmtJabatan || undefined,
    TGL_SKEP: tglSkep || undefined,
    SUMBER_PA: sumberPa,
    sumber_masuk: sumberPa,
    TAHUN_LULUS: tahunLulus,
    tahun_lulus: tahunLulus,
    DIKBANG: dikbang,
    PENDIDIKAN: pendidikan,
    TGL_PENSIUN: tglPensiun || undefined,
    BUP_AGE: bupAge,
    KETERANGAN_BUP: ketBup,
    UKP_ELIGIBLE_DATE: ukpDate || undefined,
    MDP_DIBUTUHKAN: mdpDibutuhkan,
    kategori: opts?.categoryHint || incoming.kategori || existing.kategori || normalizeKategoriByPangkat(pangkat),
    updatedAt: incoming.updatedAt || new Date().toISOString(),
    updatedBy: opts?.updatedBy || incoming.updatedBy || existing.updatedBy,
    _SOURCE_META: mergedMeta,
  };
}

/**
 * Normalisasi seluruh daftar personel dan lakukan coalesce untuk NRP ganda.
 */
export function normalizePersonnelList(
  list: Record<string, any>[],
  opts?: { sourceLabel?: string; categoryHint?: "perwira" | "bintara" | "tamtama" }
): NormalizedPersonnel[] {
  const map = new Map<string, NormalizedPersonnel>();
  for (const row of list || []) {
    const nrp = normalizeNrp(row?.NRP ?? row?.["N R P"] ?? row?.NO_NRP ?? row?.NIP);
    if (!nrp) continue;
    const prev = map.get(nrp);
    const merged = mergeNormalizedPersonnel(prev, row, {
      categoryHint: opts?.categoryHint,
      sourceLabel: opts?.sourceLabel,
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
