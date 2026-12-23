import { Personnel } from "../mockData";
import { JABATAN_KOSONG_DSP, JabatanKosong } from "../data/jabatanKosongData";
import {
  getStandardRankCode,
  getGolonganKepangkatan,
  findRankDefinition,
} from "./rankHierarchy";

export type PeriodeMutasi = "April" | "Oktober";
export type StrataMutasiFilter = "Perwira" | "Bintara" | "Tamtama" | "Semua";

export interface MutationRecommendation {
  personel: Personnel;
  pangkatStandar: string;
  golongan: "Perwira" | "Bintara" | "Tamtama" | "Lainnya";
  spesialisasi: "Radar" | "Avionik" | "Komunikasi" | string;
  satuanLama: string;
  jabatanLama: string;
  tmtJabatan: string;
  masaJabatanTahun: number;
  masaJabatanFormatted: string;
  tipeRekomendasi: "TOD" | "TOA" | "MENUNGGU_DSP";
  jabatanBaru?: JabatanKosong;
  catatanValidasi: string;
}

/**
 * Normalizes unit / satuan strings for accurate matching
 */
function normalizeUnit(unit: string | undefined): string {
  if (!unit) return "";
  return unit
    .toLowerCase()
    .replace(/^staf\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Checks if two units are genuinely the same military unit (for TOD)
 */
function isSameMilitaryUnit(unitA: string | undefined, unitB: string | undefined): boolean {
  const a = normalizeUnit(unitA);
  const b = normalizeUnit(unitB);
  if (!a || !b) return false;
  if (a === b) return true;

  // Generic unspecified 'lanud' or 'lain-lain' should not falsely match a specific Lanud
  if (a === "lanud" || b === "lanud" || a === "lain-lain" || b === "lain-lain") return false;

  // Specific Diskomlekau
  if (a.includes("diskomlek") && b.includes("diskomlek")) return true;

  // Specific Satrad number (e.g. Satrad 104 === Satrad 104)
  const matchA = a.match(/satrad\s*\d+/);
  const matchB = b.match(/satrad\s*\d+/);
  if (matchA && matchB) {
    return matchA[0].replace(/\s+/g, "") === matchB[0].replace(/\s+/g, "");
  }

  // Specific Depohar
  const depA = a.match(/depohar\s*\d+/);
  const depB = b.match(/depohar\s*\d+/);
  if (depA && depB) {
    return depA[0].replace(/\s+/g, "") === depB[0].replace(/\s+/g, "");
  }

  // Specific Sathar
  const satA = a.match(/sathar\s*\d+/);
  const satB = b.match(/sathar\s*\d+/);
  if (satA && satB) {
    return satA[0].replace(/\s+/g, "") === satB[0].replace(/\s+/g, "");
  }

  // Specific Lanud with code (e.g. Lanud Iwj === Lanud Iwj)
  if (a.startsWith("lanud ") && b.startsWith("lanud ")) {
    return a === b;
  }

  return false;
}

/**
 * Normalizes specialty string to Radar | Avionik | Komunikasi
 */
function normalizeSpecialty(subKorps: string | undefined): "Radar" | "Avionik" | "Komunikasi" {
  const s = String(subKorps || "").toLowerCase();
  if (s.includes("rad")) return "Radar";
  if (s.includes("avi")) return "Avionik";
  return "Komunikasi";
}

/**
 * Calculates duration in years between TMT and Target Period Date
 */
export function calculateMasaJabatan(tmtDateStr: string, periode: PeriodeMutasi, tahun = 2026): {
  years: number;
  formatted: string;
} {
  if (!tmtDateStr) return { years: 0, formatted: "0 Thn" };

  const targetMonth = periode === "April" ? 3 : 9; // 0-indexed: 3 = April, 9 = Oktober
  const targetDate = new Date(tahun, targetMonth, 1);
  const tmtDate = new Date(tmtDateStr);

  if (isNaN(tmtDate.getTime())) return { years: 0, formatted: "0 Thn" };

  const diffMs = targetDate.getTime() - tmtDate.getTime();
  const diffYears = diffMs / (1000 * 60 * 60 * 24 * 365.25);
  const yearsRounded = Math.max(0, parseFloat(diffYears.toFixed(1)));

  const wholeYears = Math.floor(yearsRounded);
  const remainingMonths = Math.round((yearsRounded - wholeYears) * 12);

  let formatted = `${wholeYears} Thn`;
  if (remainingMonths > 0) {
    formatted += ` ${remainingMonths} Bln`;
  }

  return {
    years: yearsRounded,
    formatted,
  };
}

/**
 * Evaluates a single personnel for Mutation (TOA/TOD) against DSP Vacancies
 * Following Strict Military Logic:
 * 1. Filter: Masa Jabatan >= 2.0 tahun
 * 2. Validasi 1: Jabatan Kosong strata_pangkat === Personel Pangkat
 * 3. Validasi 2: Jabatan Kosong spesialisasi === Personel Spesialisasi
 * 4. Prioritas 1: TOD jika Satuan Baru === Satuan Lama
 * 5. Prioritas 2: TOA jika Satuan Baru !== Satuan Lama
 * 6. Fallback: 'Menunggu Alokasi DSP'
 */
export function analyzePersonnelMutation(
  personel: Personnel,
  vacantSlots: JabatanKosong[],
  allocatedSlotIds: Set<string>,
  periode: PeriodeMutasi = "April",
  tahun = 2026
): MutationRecommendation | null {
  const { years, formatted } = calculateMasaJabatan(personel.TMT_PANGKAT, periode, tahun);

  // LOGIKA FILTER DASAR: HANYA proses personel dengan masa jabatan >= 2.0 tahun
  if (years < 2.0) {
    return null;
  }

  const pStdRank = getStandardRankCode(personel.PANGKAT);
  const pGolongan = getGolonganKepangkatan(personel.PANGKAT);
  const pSpecialty = normalizeSpecialty(personel.SUB_KORPS);
  const pUnit = personel.SATUAN || "Diskomlekau";
  const normPUnit = normalizeUnit(pUnit);

  // Available vacant slots that haven't been claimed yet
  const availableSlots = vacantSlots.filter((slot) => !allocatedSlotIds.has(slot.id));

  // VALIDASI 1: Pangkat Jabatan DSP persis sama dengan Pangkat Personel
  // VALIDASI 2: Spesialisasi persis sama dengan Keahlian Personel
  const matchedSlots = availableSlots.filter((slot) => {
    const slotStdRank = getStandardRankCode(slot.strata_pangkat);
    const rankMatches = slotStdRank === pStdRank;
    const specialtyMatches = slot.spesialisasi === pSpecialty;
    return rankMatches && specialtyMatches;
  });

  // PRIORITAS 1: TOD (Tour of Duty) - Cek apakah ada jabatan kosong di Satuan yang SAMA
  const todSlot = matchedSlots.find((slot) => {
    return isSameMilitaryUnit(slot.satuan, pUnit);
  });

  if (todSlot) {
    allocatedSlotIds.add(todSlot.id);
    return {
      personel,
      pangkatStandar: pStdRank,
      golongan: pGolongan,
      spesialisasi: pSpecialty,
      satuanLama: pUnit,
      jabatanLama: personel.JABATAN || "-",
      tmtJabatan: personel.TMT_PANGKAT,
      masaJabatanTahun: years,
      masaJabatanFormatted: formatted,
      tipeRekomendasi: "TOD",
      jabatanBaru: todSlot,
      catatanValidasi: `Memenuhi kualifikasi ${pStdRank} [${pSpecialty}] - Rotasi Internal Satuan (${todSlot.satuan})`,
    };
  }

  // PRIORITAS 2: TOA (Tour of Area) - Cek jabatan kosong di Satuan LAIN
  const toaSlot = matchedSlots.find((slot) => {
    return !isSameMilitaryUnit(slot.satuan, pUnit);
  });

  if (toaSlot) {
    allocatedSlotIds.add(toaSlot.id);
    return {
      personel,
      pangkatStandar: pStdRank,
      golongan: pGolongan,
      spesialisasi: pSpecialty,
      satuanLama: pUnit,
      jabatanLama: personel.JABATAN || "-",
      tmtJabatan: personel.TMT_PANGKAT,
      masaJabatanTahun: years,
      masaJabatanFormatted: formatted,
      tipeRekomendasi: "TOA",
      jabatanBaru: toaSlot,
      catatanValidasi: `Memenuhi kualifikasi ${pStdRank} [${pSpecialty}] - Penugasan Pindah Satuan (${pUnit} -> ${toaSlot.satuan})`,
    };
  }

  // STATUS: Menunggu Alokasi DSP jika slot kosong belum tersedia
  return {
    personel,
    pangkatStandar: pStdRank,
    golongan: pGolongan,
    spesialisasi: pSpecialty,
    satuanLama: pUnit,
    jabatanLama: personel.JABATAN || "-",
    tmtJabatan: personel.TMT_PANGKAT,
    masaJabatanTahun: years,
    masaJabatanFormatted: formatted,
    tipeRekomendasi: "MENUNGGU_DSP",
    catatanValidasi: `Belum ada slot kosong formasi DSP dengan kualifikasi ${pStdRank} [${pSpecialty}]`,
  };
}

/**
 * Performs complete batch mutation analysis across entire personnel list
 */
export function runMutationAnalysis(
  personnelList: Personnel[],
  periode: PeriodeMutasi = "April",
  strataFilter: StrataMutasiFilter = "Semua",
  tahun = 2026,
  customVacantSlots: JabatanKosong[] = JABATAN_KOSONG_DSP
): MutationRecommendation[] {
  const allocatedSlotIds = new Set<string>();
  const recommendations: MutationRecommendation[] = [];

  for (const person of personnelList) {
    // Optional Strata Filtering
    const golongan = getGolonganKepangkatan(person.PANGKAT);
    if (strataFilter !== "Semua") {
      if (strataFilter === "Perwira" && golongan !== "Perwira") continue;
      if (strataFilter === "Bintara" && golongan !== "Bintara") continue;
      if (strataFilter === "Tamtama" && golongan !== "Tamtama") continue;
    }

    const rec = analyzePersonnelMutation(
      person,
      customVacantSlots,
      allocatedSlotIds,
      periode,
      tahun
    );

    if (rec) {
      recommendations.push(rec);
    }
  }

  // Sort: TOD first, then TOA, then Menunggu DSP, then by longest tenure
  return recommendations.sort((a, b) => {
    const rankPriority: Record<string, number> = { TOD: 1, TOA: 2, MENUNGGU_DSP: 3 };
    const prioDiff = rankPriority[a.tipeRekomendasi] - rankPriority[b.tipeRekomendasi];
    if (prioDiff !== 0) return prioDiff;
    return b.masaJabatanTahun - a.masaJabatanTahun;
  });
}
