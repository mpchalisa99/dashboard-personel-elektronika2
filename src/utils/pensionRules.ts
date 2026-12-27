import type { ActiveRegulationRuleSet } from "./regulationResolver";
import { parseFlexibleDate } from "./personnelNormalizer";

/**
 * Aturan Batas Usia Pensiun (BUP)
 * Prioritas utama: parameter hasil Smart Parser dari dokumen regulasi aktif di Google Drive.
 * Fallback bawaan: SE/23/VIII/2025 tentang Implementasi UU No 3 Tahun 2025.
 */

export interface BUPCalculationResult {
  tglPensiun: string;       // Format: YYYY-MM-DD
  bupAge: number;           // Usia BUP (e.g. 58, 60, 61, 62, 63, 53, 54, 55)
  keteranganBUP: string;    // Penjelasan aturan
}

let activeBupRuleSet: ActiveRegulationRuleSet | undefined;

export function setActiveBupRuleOverrides(ruleSet?: ActiveRegulationRuleSet): void {
  activeBupRuleSet = ruleSet;
}

export function getActiveBupRuleOverrides(): ActiveRegulationRuleSet | undefined {
  return activeBupRuleSet;
}

export function calculateBUPAndPensionDate(
  cleanTglLahir: string | undefined | null,
  pangkat: string | undefined | null,
  ruleSetOverride?: ActiveRegulationRuleSet
): BUPCalculationResult {
  if (!cleanTglLahir) return { tglPensiun: "", bupAge: 0, keteranganBUP: "" };

  const ruleSet = ruleSetOverride ?? activeBupRuleSet;
  const bupParams = ruleSet?.parameters?.bupAges;
  const bupSourceFor = (key: string) => {
    const src = ruleSet?.parameterSources?.[`bupAges.${key}`];
    return src ? ` [Drive: ${src}]` : "";
  };

  let birthYear = 0;
  let month = 1;
  let day = 1;

  const healedIso =
    parseFlexibleDate(cleanTglLahir, { context: "birth_date" }) ||
    parseFlexibleDate(cleanTglLahir, { context: "general" });

  if (healedIso) {
    const parts = healedIso.split("-").map(Number);
    birthYear = parts[0] || 0;
    month = parts[1] || 1;
    day = parts[2] || 1;
  }

  if (!birthYear || isNaN(birthYear) || birthYear < 1920 || birthYear > 2100) {
    return { tglPensiun: "", bupAge: 0, keteranganBUP: "" };
  }

  const p = (pangkat || "").toLowerCase().trim();
  let bupAge = 58;
  let keteranganBUP = "";

  // 1. Perwira Tinggi (Pati)
  if (p.includes("marsekal") && !p.includes("pertama") && !p.includes("madya") && !p.includes("muda") && !p.includes("marsma") && !p.includes("marsda") && !p.includes("marsdya")) {
    bupAge = bupParams?.marsekal ?? 63;
    keteranganBUP = `Pati Bintang 4 / Marsekal (BUP ${bupAge} thn, dapat diperpanjang maks 2x Keppres)${bupSourceFor("marsekal")}`;
  }
  else if (p.includes("marsdya") || (p.includes("marsekal") && p.includes("madya"))) {
    bupAge = bupParams?.marsdya ?? 62;
    keteranganBUP = `Pati Bintang 3 / Marsdya (BUP ${bupAge} thn)${bupSourceFor("marsdya")}`;
  }
  else if (p.includes("marsda") || (p.includes("marsekal") && p.includes("muda"))) {
    bupAge = bupParams?.marsda ?? 61;
    keteranganBUP = `Pati Bintang 2 / Marsda (BUP ${bupAge} thn)${bupSourceFor("marsda")}`;
  }
  else if (p.includes("marsma") || (p.includes("marsekal") && p.includes("pertama"))) {
    const marsmaCeiling = bupParams?.marsmaMax ?? 60;
    if (marsmaCeiling !== 60 && bupParams?.marsmaMax !== undefined) {
      bupAge = marsmaCeiling;
      keteranganBUP = `Pati Bintang 1 / Marsma (BUP ${bupAge} thn)${bupSourceFor("marsmaMax")}`;
    } else if (birthYear <= 1967) {
      bupAge = 58;
      keteranganBUP = `Pati Bintang 1 / Marsma Masa Transisi Kelahiran <= 1967 (BUP 58 thn)${bupSourceFor("marsmaMax")}`;
    } else if (birthYear === 1968) {
      const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
      bupAge = isBeforeMar27 ? 58 : 59;
      keteranganBUP = `Pati Bintang 1 / Marsma Masa Transisi Kelahiran 1968 (BUP ${bupAge} thn)${bupSourceFor("marsmaMax")}`;
    } else if (birthYear === 1969) {
      const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
      bupAge = isBeforeMar27 ? 59 : 60;
      keteranganBUP = `Pati Bintang 1 / Marsma Masa Transisi Kelahiran 1969 (BUP ${bupAge} thn)${bupSourceFor("marsmaMax")}`;
    } else {
      bupAge = 60;
      keteranganBUP = `Pati Bintang 1 / Marsma Kelahiran >= 1970 (BUP 60 thn)${bupSourceFor("marsmaMax")}`;
    }
  } else {
    // 2. Perwira Pertama & Menengah (Pama, Pamen s.d. Kolonel)
    const isOfficer = ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel"].some(r => p.includes(r));
    if (isOfficer) {
      bupAge = bupParams?.pamenPama ?? 58;
      keteranganBUP = `Perwira Pama/Pamen s.d. Kolonel (BUP ${bupAge} thn)${bupSourceFor("pamenPama")}`;
    } else {
      // 3. Bintara dan Tamtama
      const baTaMax = bupParams?.bintaraTamtamaMax ?? 55;
      if (baTaMax !== 55 && bupParams?.bintaraTamtamaMax !== undefined) {
        bupAge = baTaMax;
        keteranganBUP = `Bintara/Tamtama (BUP ${bupAge} thn)${bupSourceFor("bintaraTamtamaMax")}`;
      } else if (birthYear <= 1972) {
        bupAge = 53;
        keteranganBUP = `Bintara/Tamtama Kelahiran <= 1972 (Pensiun 2025, BUP 53 thn)${bupSourceFor("bintaraTamtamaMax")}`;
      } else if (birthYear === 1973) {
        const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
        if (isBeforeMar27) {
          bupAge = 53;
          keteranganBUP = `Bintara/Tamtama Kelahiran 1 Jan - 26 Mar 1973 (Pensiun 2026, BUP 53 thn)${bupSourceFor("bintaraTamtamaMax")}`;
        } else {
          bupAge = 54;
          keteranganBUP = `Bintara/Tamtama Kelahiran 27 Mar - 31 Des 1973 (Pensiun 2027, BUP 54 thn)${bupSourceFor("bintaraTamtamaMax")}`;
        }
      } else if (birthYear === 1974) {
        const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
        if (isBeforeMar27) {
          bupAge = 54;
          keteranganBUP = `Bintara/Tamtama Kelahiran 1 Jan - 26 Mar 1974 (Pensiun 2028, BUP 54 thn)${bupSourceFor("bintaraTamtamaMax")}`;
        } else {
          bupAge = 55;
          keteranganBUP = `Bintara/Tamtama Kelahiran 27 Mar - 31 Des 1974 (Pensiun 2029, BUP 55 thn)${bupSourceFor("bintaraTamtamaMax")}`;
        }
      } else {
        bupAge = 55;
        keteranganBUP = `Bintara/Tamtama Kelahiran >= 1975 (Pensiun 2030+, BUP 55 thn)${bupSourceFor("bintaraTamtamaMax")}`;
      }
    }
  }

  const pensionYear = birthYear + bupAge;
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const tglPensiun = `${pensionYear}-${mm}-${dd}`;

  return { tglPensiun, bupAge, keteranganBUP };
}

export function getBUPAge(pangkat: string, tglLahir?: string, ruleSetOverride?: ActiveRegulationRuleSet): number {
  return calculateBUPAndPensionDate(tglLahir || "1980-01-01", pangkat, ruleSetOverride).bupAge;
}
