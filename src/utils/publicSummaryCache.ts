import type { Personnel } from "../mockData";
import type {
  LocalRegulationDoc,
  RegulationStatus,
  RegulationType,
} from "./localHubDb";
import { resolveActiveRegulationsFromDrive } from "./regulationResolver";
import {
  classifyAcademicQualification,
  classifySubKorps,
} from "./personnelNormalizer";
import {
  RANK_HIERARCHY,
  findRankDefinition,
  getGolonganKepangkatan,
} from "./rankHierarchy";

export const PUBLIC_SUMMARY_STORAGE_KEY = "diskomlekau_public_summary_v1";

export interface PublicRegulationItem {
  id: string;
  jenis: RegulationType;
  nomorDokumen: string;
  judul: string;
  tanggalTerbit: string;
  effectiveDate: string;
  tahun: number;
  status: RegulationStatus;
  version: number;
  ringkasan: string;
  lampiranNama?: string;
  lampiranUrl?: string;
  updatedAt: string;
}

export interface PublicRankCount {
  rank: string;
  golongan: string;
  count: number;
}

export interface PublicAggregateSummary {
  updatedAt: string;
  source: "cache" | "server" | "empty";
  totalPersonnel: number;
  golongan: {
    perwira: number;
    bintara: number;
    tamtama: number;
    lainnya: number;
  };
  subKorps: {
    radar: number;
    komunikasi: number;
    avionik: number;
    belumTerpetakan: number;
  };
  educationSummary: {
    s3: number;
    s2: number;
    s1: number;
    d3: number;
    sltaOrOther: number;
  };
  rankDistribution: PublicRankCount[];
  totalRegulations: number;
  publicRegulations: PublicRegulationItem[];
}

function sanitizeHttpUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function buildEmptyPublicSummary(): PublicAggregateSummary {
  return {
    updatedAt: "",
    source: "empty",
    totalPersonnel: 0,
    golongan: { perwira: 0, bintara: 0, tamtama: 0, lainnya: 0 },
    subKorps: { radar: 0, komunikasi: 0, avionik: 0, belumTerpetakan: 0 },
    educationSummary: { s3: 0, s2: 0, s1: 0, d3: 0, sltaOrOther: 0 },
    rankDistribution: [],
    totalRegulations: 0,
    publicRegulations: [],
  };
}

/**
 * Menghitung ringkasan agregat NON-PII (tanpa nama, NRP, tanggal lahir, atau identitas individu)
 * dari data aktif setelah operator/admin terotentikasi menyinkronkan data.
 */
export function computePublicAggregateSummary(
  personnel: Personnel[],
  regulations: LocalRegulationDoc[],
  updatedAt?: string
): PublicAggregateSummary {
  const safePersonnel = Array.isArray(personnel) ? personnel : [];
  const resolvedRegs = resolveActiveRegulationsFromDrive(
    Array.isArray(regulations) ? regulations : []
  );
  const activeRegulations = resolvedRegs.activeRegulations;

  const golongan = { perwira: 0, bintara: 0, tamtama: 0, lainnya: 0 };
  const subKorps = { radar: 0, komunikasi: 0, avionik: 0, belumTerpetakan: 0 };
  const educationSummary = { s3: 0, s2: 0, s1: 0, d3: 0, sltaOrOther: 0 };
  const rankMap = new Map<string, { golongan: string; count: number; order: number }>();

  for (const p of safePersonnel) {
    const gol = getGolonganKepangkatan(p.PANGKAT || "");
    if (gol === "Perwira") golongan.perwira++;
    else if (gol === "Bintara") golongan.bintara++;
    else if (gol === "Tamtama") golongan.tamtama++;
    else golongan.lainnya++;

    const sk = classifySubKorps(p);
    if (sk === "Radar") subKorps.radar++;
    else if (sk === "Komunikasi") subKorps.komunikasi++;
    else if (sk === "Avionik") subKorps.avionik++;
    else subKorps.belumTerpetakan++;

    const edu = classifyAcademicQualification({
      PENDIDIKAN: p.PENDIDIKAN,
      DIKUMTI: (p as any).DIKUMTI || (p as any).dikumti,
      NAMA: p.NAMA,
    });
    if (edu === "S3") educationSummary.s3++;
    else if (edu === "S2") educationSummary.s2++;
    else if (edu === "S1") educationSummary.s1++;
    else if (edu === "D3") educationSummary.d3++;
    else educationSummary.sltaOrOther++;

    const rankDef = findRankDefinition(p.PANGKAT || "");
    if (rankDef) {
      const prev = rankMap.get(rankDef.code);
      if (prev) {
        prev.count += 1;
      } else {
        const orderIdx = RANK_HIERARCHY.findIndex((r) => r.code === rankDef.code);
        rankMap.set(rankDef.code, {
          golongan: rankDef.golongan,
          count: 1,
          order: orderIdx >= 0 ? orderIdx : 999,
        });
      }
    }
  }

  const rankDistribution: PublicRankCount[] = Array.from(rankMap.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([rank, info]) => ({
      rank,
      golongan: info.golongan,
      count: info.count,
    }));

  // Hanya regulasi aktif versi terbaru yang secara eksplisit diberi tanda Umum/Publik (isPublic === true)
  const publicRegulations: PublicRegulationItem[] = activeRegulations
    .filter((r) => r.isPublic === true)
    .map((r) => ({
      id: r.id,
      jenis: r.jenis,
      nomorDokumen: r.nomorDokumen,
      judul: r.judul,
      tanggalTerbit: r.tanggalTerbit,
      effectiveDate: r.effectiveDate || r.tanggalTerbit,
      tahun: r.tahun,
      status: r.status,
      version: r.version || 1,
      ringkasan: r.ringkasan || r.parsedRules?.coreRules?.[0] || "",
      lampiranNama: r.lampiranNama,
      lampiranUrl: sanitizeHttpUrl(r.lampiranUrl),
      updatedAt: r.updatedAt,
    }));

  return {
    updatedAt: updatedAt || new Date().toISOString(),
    source: "cache",
    totalPersonnel: safePersonnel.length,
    golongan,
    subKorps,
    educationSummary,
    rankDistribution,
    totalRegulations: activeRegulations.length,
    publicRegulations,
  };
}

export function savePublicAggregateSummary(summary: PublicAggregateSummary): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(PUBLIC_SUMMARY_STORAGE_KEY, JSON.stringify(summary));
  } catch {
    // Abaikan jika kuota localStorage penuh
  }
}

export function loadCachedPublicSummary(): PublicAggregateSummary | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(PUBLIC_SUMMARY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicAggregateSummary>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.totalPersonnel !== "number") {
      return null;
    }
    return {
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
      source: "cache",
      totalPersonnel: parsed.totalPersonnel,
      golongan: {
        perwira: Number(parsed.golongan?.perwira || 0),
        bintara: Number(parsed.golongan?.bintara || 0),
        tamtama: Number(parsed.golongan?.tamtama || 0),
        lainnya: Number(parsed.golongan?.lainnya || 0),
      },
      subKorps: {
        radar: Number(parsed.subKorps?.radar || 0),
        komunikasi: Number(parsed.subKorps?.komunikasi || 0),
        avionik: Number(parsed.subKorps?.avionik || 0),
        belumTerpetakan: Number(parsed.subKorps?.belumTerpetakan || 0),
      },
      educationSummary: {
        s3: Number(parsed.educationSummary?.s3 || 0),
        s2: Number(parsed.educationSummary?.s2 || 0),
        s1: Number(parsed.educationSummary?.s1 || 0),
        d3: Number(parsed.educationSummary?.d3 || 0),
        sltaOrOther: Number(parsed.educationSummary?.sltaOrOther || 0),
      },
      rankDistribution: Array.isArray(parsed.rankDistribution)
        ? parsed.rankDistribution.filter((x) => x && typeof x.rank === "string" && typeof x.count === "number")
        : [],
      totalRegulations: Number(parsed.totalRegulations || 0),
      publicRegulations: Array.isArray(parsed.publicRegulations)
        ? parsed.publicRegulations.map((r) => ({
            ...r,
            lampiranUrl: sanitizeHttpUrl(r.lampiranUrl),
          }))
        : [],
    };
  } catch {
    return null;
  }
}
