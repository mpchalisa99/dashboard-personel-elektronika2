import type { Personnel } from "../mockData";
import type { LocalKaporlapRecord } from "./localHubDb";
import {
  getSafeBirthAge,
  normalizeNrp,
  parseFlexibleDate,
} from "./personnelNormalizer";

export type AnomalyCategory =
  | "source_verification"
  | "ttl_incomplete"
  | "tmt_missing"
  | "pendidikan_missing"
  | "kaporlap_incomplete";

export type AnomalyFilterMode = "none" | "all" | AnomalyCategory;

export interface PersonnelAnomalySummary {
  nrp: string;
  categories: AnomalyCategory[];
  labels: string[];
  sourceIssueDetails?: string[];
}

export interface AnomalyDatasetReport {
  totalScanned: number;
  totalAnomalousPersonnel: number;
  totalSourceVerificationIssues: number;
  counts: Record<AnomalyCategory, number>;
  byNrp: Map<string, PersonnelAnomalySummary>;
}

export const ANOMALY_CATEGORY_META: Record<
  AnomalyCategory,
  {
    shortLabel: string;
    label: string;
    description: string;
  }
> = {
  source_verification: {
    shortLabel: "Perlu Verifikasi",
    label: "Perlu Verifikasi Data Sumber",
    description:
      "Error rumus Excel (#N/A, #REF!, #VALUE!), teks non-tanggal di kolom TMT/tanggal (mis. \"Kapten\" pada TMTPKT), atau kode Sub-Korps di luar kamus.",
  },
  ttl_incomplete: {
    shortLabel: "TTL / Usia Kosong",
    label: "Tempat Lahir Ada / Tgl Lahir & Usia Kosong",
    description:
      "Tempat lahir terisi tetapi tanggal lahir kosong/tidak valid atau usia terhitung 0.",
  },
  tmt_missing: {
    shortLabel: "TMT Pkt / Jab Kosong",
    label: "TMT Pangkat atau TMT Jabatan Kosong",
    description: "TMT Pangkat atau TMT Jabatan (SKEP) kosong atau format tanggal tidak valid.",
  },
  pendidikan_missing: {
    shortLabel: "DIKUMTI Kosong",
    label: "Pendidikan Umum (DIKUMTI) Kosong",
    description: "Kolom pendidikan umum formal (DIKUMTI) belum terisi.",
  },
  kaporlap_incomplete: {
    shortLabel: "Kaporlap Belum Lengkap",
    label: "Data Kaporlap Kosong / Belum Lengkap",
    description:
      "Belum memiliki catatan ukuran Kaporlap atau ukuran baju/celana/sepatu PDL belum lengkap.",
  },
};

function isBlankValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  const s = String(val).trim();
  if (!s || s === "-" || s === "—" || s === "0" || s === "0000-00-00") return true;
  if (/^(null|undefined|nan|n\/a|kosong|data sumber kosong)$/i.test(s)) return true;
  return false;
}

export function isKaporlapRecordComplete(rec?: LocalKaporlapRecord | null): boolean {
  if (!rec) return false;
  if (isBlankValue(rec.ukuranBajuHuruf)) return false;
  const celana = Number(rec.ukuranCelana);
  const sepatuPdl = Number(rec.ukuranSepatuPdl);
  if (!Number.isFinite(celana) || celana <= 0) return false;
  if (!Number.isFinite(sepatuPdl) || sepatuPdl <= 0) return false;
  return true;
}

/**
 * Memindai kelengkapan dan kevalidan data sumber personel secara ketat & anti false-positive:
 * - Memisahkan anomali data sumber asli ("Perlu Verifikasi": error rumus #N/A, TMTPKT non-tanggal, Sub-Korps di luar kamus)
 * - Tidak pernah menganggap Siswa ("Belum Penjurusan (Siswa)") sebagai anomali
 * - Tidak mencampur DIKMILTI ke dalam pengecekan DIKUMTI (umum)
 */
export function detectPersonnelAnomalies(
  personnel: Personnel[],
  kaporlapList: LocalKaporlapRecord[]
): AnomalyDatasetReport {
  const kaporlapMap = new Map<string, LocalKaporlapRecord>();
  for (const k of kaporlapList || []) {
    const key = normalizeNrp(k.nrp);
    if (key) kaporlapMap.set(key, k);
  }

  const counts: Record<AnomalyCategory, number> = {
    source_verification: 0,
    ttl_incomplete: 0,
    tmt_missing: 0,
    pendidikan_missing: 0,
    kaporlap_incomplete: 0,
  };
  const byNrp = new Map<string, PersonnelAnomalySummary>();

  for (const p of personnel || []) {
    const nrp = normalizeNrp(p.NRP);
    if (!nrp) continue;

    const categories: AnomalyCategory[] = [];
    const labels: string[] = [];

    // 0. Perlu Verifikasi Data Sumber (error rumus Excel, teks non-tanggal di kolom TMT, Sub-Korps di luar kamus)
    const rawIssues =
      p.DATA_VERIFICATION_ISSUES ||
      (p as any)._SOURCE_META?.verificationIssues ||
      [];
    const sourceIssueDetails: string[] = [];
    if (Array.isArray(rawIssues) && rawIssues.length > 0) {
      for (const iss of rawIssues) {
        if (iss && iss.field) {
          sourceIssueDetails.push(`${iss.field}: ${iss.reason || iss.rawValue}`);
        }
      }
      if (sourceIssueDetails.length > 0) {
        categories.push("source_verification");
        labels.push(`Perlu Verifikasi (${sourceIssueDetails.length})`);
      }
    }

    // 1. TTL / Usia: Tempat lahir ada tetapi tanggal lahir kosong/tidak valid atau usia terhitung 0
    const tmpLahir = p.TEMPAT_LAHIR || p.TMP_LAHIR || "";
    const hasBirthPlace = !isBlankValue(tmpLahir);
    const hasBirthDateRaw = !isBlankValue(p.TGL_LAHIR);
    const parsedBirthDate = parseFlexibleDate(p.TGL_LAHIR);
    const ageInfo = getSafeBirthAge(p.TGL_LAHIR);
    const hasValidAge = Boolean(parsedBirthDate) && ageInfo.isValid && (ageInfo.age ?? 0) > 0;

    if ((hasBirthPlace && !hasValidAge) || (hasBirthDateRaw && !hasValidAge)) {
      categories.push("ttl_incomplete");
      labels.push("TTL / Usia Kosong");
    }

    // 2. TMT Pangkat atau TMT Jabatan kosong / tidak valid
    const tmtPktStr = p.TMT_PANGKAT;
    const tmtJabStr = p.TMT_JABATAN || p.TGL_SKEP;
    const hasValidTmtPangkat = !isBlankValue(tmtPktStr) && Boolean(parseFlexibleDate(tmtPktStr));
    const hasValidTmtJabatan = !isBlankValue(tmtJabStr) && Boolean(parseFlexibleDate(tmtJabStr));

    if (!hasValidTmtPangkat || !hasValidTmtJabatan) {
      categories.push("tmt_missing");
      labels.push(
        !hasValidTmtPangkat && !hasValidTmtJabatan
          ? "TMT Pkt & Jab Kosong"
          : !hasValidTmtPangkat
            ? "TMT Pangkat Kosong"
            : "TMT Jabatan Kosong"
      );
    }

    // 3. Pendidikan Umum (DIKUMTI) kosong — JANGAN campur dengan DIKMILTI!
    const dikumtiStr = (p as any).DIKUMTI || (p as any).dikumti || p.PENDIDIKAN || "";
    if (isBlankValue(dikumtiStr)) {
      categories.push("pendidikan_missing");
      labels.push("DIKUMTI Kosong");
    }

    // 4. Data Kaporlap kosong atau belum lengkap
    const kaporlap = kaporlapMap.get(nrp);
    if (!isKaporlapRecordComplete(kaporlap)) {
      categories.push("kaporlap_incomplete");
      labels.push(kaporlap ? "Kaporlap Belum Lengkap" : "Kaporlap Kosong");
    }

    if (categories.length > 0) {
      byNrp.set(nrp, {
        nrp,
        categories,
        labels,
        sourceIssueDetails: sourceIssueDetails.length > 0 ? sourceIssueDetails : undefined,
      });
      for (const cat of categories) {
        counts[cat] += 1;
      }
    }
  }

  return {
    totalScanned: personnel?.length || 0,
    totalAnomalousPersonnel: byNrp.size,
    totalSourceVerificationIssues: counts.source_verification,
    counts,
    byNrp,
  };
}
