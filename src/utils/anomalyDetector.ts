import type { Personnel } from "../mockData";
import type { LocalKaporlapRecord } from "./localHubDb";
import {
  getSafeBirthAge,
  normalizeNrp,
  parseFlexibleDate,
} from "./personnelNormalizer";

export type AnomalyCategory =
  | "ttl_incomplete"
  | "tmt_missing"
  | "pendidikan_missing"
  | "kaporlap_incomplete";

export type AnomalyFilterMode = "none" | "all" | AnomalyCategory;

export interface PersonnelAnomalySummary {
  nrp: string;
  categories: AnomalyCategory[];
  labels: string[];
}

export interface AnomalyDatasetReport {
  totalScanned: number;
  totalAnomalousPersonnel: number;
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
    shortLabel: "Pendidikan Kosong",
    label: "Pendidikan Terakhir Kosong",
    description: "Kolom pendidikan umum/terakhir belum terisi.",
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
 * Memindai kelengkapan data personel secara ketat dan anti false-positive 100%.
 * Membaca objek hasil normalizer/coalesce yang sama dengan profil & UKP:
 * - Tempat/Tanggal lahir + TTL gabungan (TEMPAT_LAHIR, TMP_LAHIR, TGL_LAHIR)
 * - TMT Pangkat & TMT Jabatan / TGL_SKEP
 * - Pendidikan Terakhir / Dikum (PENDIDIKAN)
 * - Kaporlap record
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

    // 3. Pendidikan Terakhir kosong
    const pendidikanStr = p.PENDIDIKAN || (p as any).DIKUMTI || (p as any).dikumti || (p as any).DIKMILTI || (p as any).dikmilti || (p as any).DIKBANGUM || (p as any).dikbangum;
    if (isBlankValue(pendidikanStr)) {
      categories.push("pendidikan_missing");
      labels.push("Pendidikan Kosong");
    }

    // 4. Data Kaporlap kosong atau belum lengkap
    const kaporlap = kaporlapMap.get(nrp);
    if (!isKaporlapRecordComplete(kaporlap)) {
      categories.push("kaporlap_incomplete");
      labels.push(kaporlap ? "Kaporlap Belum Lengkap" : "Kaporlap Kosong");
    }

    if (categories.length > 0) {
      byNrp.set(nrp, { nrp, categories, labels });
      for (const cat of categories) {
        counts[cat] += 1;
      }
    }
  }

  return {
    totalScanned: personnel?.length || 0,
    totalAnomalousPersonnel: byNrp.size,
    counts,
    byNrp,
  };
}
