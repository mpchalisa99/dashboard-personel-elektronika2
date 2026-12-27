import { Personnel } from "../mockData";
import { calculateBUPAndPensionDate } from "./pensionRules";
import type { ActiveRegulationRuleSet } from "./regulationResolver";
import {
  calculateMDPInfo,
  getSafeBirthAge,
  parseFlexibleDate,
  toLocalDateFromFlexible,
} from "./personnelNormalizer";

let activeCriteriaRuleSet: ActiveRegulationRuleSet | undefined;

export function setActiveCriteriaRuleOverrides(ruleSet?: ActiveRegulationRuleSet): void {
  activeCriteriaRuleSet = ruleSet;
}

export function getActiveCriteriaRuleOverrides(): ActiveRegulationRuleSet | undefined {
  return activeCriteriaRuleSet;
}

function getCriteriaSourceTag(ruleSet: ActiveRegulationRuleSet | undefined, key: string): string {
  const src = ruleSet?.parameterSources?.[key];
  return src ? ` [Drive: ${src}]` : "";
}

// Helper: Calculate age from birthdate (supports ISO, DD/MM/YYYY, DD-MM-YYYY, Excel serial)
export function calculateAge(birthDateStr: string | null | undefined): number {
  const safe = getSafeBirthAge(birthDateStr);
  return safe.isValid && safe.age !== null ? safe.age : 0;
}

// Helper: Calculate Masa Dinas Dalam Pangkat (MDDP) in years from TMT_PANGKAT
export function calculateMDDP(tmtPangkatStr: string | null | undefined, birthDateRaw?: string | null): number {
  const birthIso = birthDateRaw ? parseFlexibleDate(birthDateRaw, { context: "birth_date" }) : undefined;
  const tmt = toLocalDateFromFlexible(tmtPangkatStr, { context: "tmt", birthDateIso: birthIso || undefined });
  if (!tmt) return 0;
  const today = new Date();
  const diffTime = today.getTime() - tmt.getTime();
  if (diffTime <= 0) return 0;
  const diffYears = diffTime / (1000 * 60 * 60 * 24 * 365.25);
  return parseFloat(diffYears.toFixed(2));
}

// Helper: Calculate Masa Jabatan / Durasi SKEP in years dynamically (real-time: Tanggal Saat Ini - Tanggal SKEP)
export function calculateMasaJabatan(tmtJabatanStr: string | null | undefined, fallbackTmtPangkat?: string | null | undefined): number {
  const targetDate =
    toLocalDateFromFlexible(tmtJabatanStr, { context: "tmt" }) ||
    toLocalDateFromFlexible(fallbackTmtPangkat, { context: "tmt" });
  if (!targetDate) return 0;

  const today = new Date();
  const diffTime = today.getTime() - targetDate.getTime();
  if (diffTime <= 0) return 0;

  const diffYears = diffTime / (1000 * 60 * 60 * 24 * 365.25);
  return parseFloat(diffYears.toFixed(1));
}

// Interface for Eligibility Result
export interface EligibilityReport {
  isEligible: boolean;
  criteriaName: string;
  checklist: {
    label: string;
    status: "pass" | "fail" | "warning";
    statusLabel?: string;
    value: string;
    required: string;
  }[];
  details?: string;
}

// 1. SETUKPA Checker (Dik 4 Bulan)
export function checkSetukpaEligibility(
  person: Personnel,
  isPapua = false,
  ruleSetOverride?: ActiveRegulationRuleSet
): EligibilityReport {
  const ruleSet = ruleSetOverride ?? activeCriteriaRuleSet;
  const setukpaParams = ruleSet?.parameters?.setukpa;
  const age = calculateAge(person.TGL_LAHIR);
  const mddp = calculateMDDP(person.TMT_PANGKAT);
  const p = person.PANGKAT.trim().toLowerCase();
  const dikbang = String(person.DIKBANG || "").toLowerCase();
  
  const checklist: EligibilityReport["checklist"] = [];
  let isEligible = true;

  // Check if already completed SETUKPA or higher
  const hasDoneSetukpa = dikbang.includes("setukpa") || ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya"].some(r => p.includes(r));
  checklist.push({
    label: "Belum Pernah Melaksanakan Setukpa",
    status: !hasDoneSetukpa ? "pass" : "fail",
    value: person.DIKBANG || person.PANGKAT,
    required: "Belum pernah mengikuti pendidikan Setukpa"
  });
  if (hasDoneSetukpa) isEligible = false;

  // Rule 1: Must be Bintara (Sertu, Serka, Serma, Pelda, Peltu)
  const allowedRanks = ["sertu", "serka", "serma", "pelda", "peltu"];
  const isAllowedRank = allowedRanks.some(r => p.includes(r));
  checklist.push({
    label: "Pangkat Bintara (Sertu ke atas)",
    status: isAllowedRank ? "pass" : "fail",
    value: person.PANGKAT,
    required: "Sertu, Serka, Serma, Pelda, atau Peltu"
  });
  if (!isAllowedRank) isEligible = false;

  // Rule 2: Usia Maksimum (prioritaskan parameter hasil parsing Google Drive bila tersedia)
  const isSetukbaGrad = String(person.DIKBANG || "").toLowerCase().includes("setukba") || 
                        String(person.SUMBER_PA || "").toLowerCase().includes("setukba");
  const maxAge = isSetukbaGrad
    ? (setukpaParams?.maxAgeSetukba ?? 49)
    : (setukpaParams?.maxAgeSemaba ?? 47);
  const ageSrc = isSetukbaGrad
    ? getCriteriaSourceTag(ruleSet, "setukpa.maxAgeSetukba")
    : getCriteriaSourceTag(ruleSet, "setukpa.maxAgeSemaba");
  const isAgeValid = age <= maxAge && age > 0;
  const ttlSetukpa = person.TEMPAT_LAHIR || person.TMP_LAHIR ? `${person.TEMPAT_LAHIR || person.TMP_LAHIR}, ` : "";
  checklist.push({
    label: `Usia Maksimum (${isSetukbaGrad ? "Lulusan Setukba" : "Lulusan Semaba"})`,
    status: isAgeValid ? "pass" : (age > 0 ? "fail" : "warning"),
    value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlSetukpa}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
    required: `Maks ${maxAge} Tahun (TTL Valid)${ageSrc}`
  });
  if (!isAgeValid) isEligible = false;

  // Rule 3: Masa Dinas Dalam Pangkat (MDDP) for Sertu, Serka, etc.
  if (isAllowedRank) {
    if (p.includes("sertu")) {
      const edu = String(person.PENDIDIKAN || "").toUpperCase();
      const dikbang = String(person.DIKBANG || "").toLowerCase();

      let requiredMddp = setukpaParams?.mddpNonIsdYears ?? 4.0;
      let categoryText = "Bintara Non-Spesifik";

      if (edu.includes("S1") || edu.includes("S2") || edu.includes("S3")) {
        if (person.STATUS_DINAS.toLowerCase().includes("dinas") || person.JABATAN.toLowerCase().includes("dinas")) {
          requiredMddp = isPapua ? 0 : 0.5;
          categoryText = "S1/D4 Biaya Dinas";
        } else {
          requiredMddp = isPapua ? 0.5 : 1.0;
          categoryText = "S1 Biaya Sendiri";
        }
      } else if (edu.includes("D3")) {
        if (person.STATUS_DINAS.toLowerCase().includes("dinas") || person.JABATAN.toLowerCase().includes("dinas")) {
          requiredMddp = isPapua ? 1.0 : 1.5;
          categoryText = "D3 Biaya Dinas";
        } else {
          requiredMddp = isPapua ? 2.0 : 2.5;
          categoryText = "D3 Biaya Sendiri";
        }
      } else if (dikbang.includes("itc") || dikbang.includes("sekolah mekanik")) {
        requiredMddp = isPapua ? 1.0 : 1.5;
        categoryText = "ITC (Tanpa D2)";
      } else if (dikbang.includes("sbitl")) {
        requiredMddp = isPapua ? 1.5 : 2.0;
        categoryText = "SBITL";
      } else if (dikbang.includes("isd") || dikbang.includes("sbit")) {
        const baseIsd = setukpaParams?.mddpIsdYears ?? 3.0;
        requiredMddp = isPapua ? Math.max(0, baseIsd - 0.5) : baseIsd;
        categoryText = "ISD/SBIT";
      } else if (isSetukbaGrad) {
        requiredMddp = isPapua ? 4.5 : 5.0;
        categoryText = "Setukba Tanpa D2";
      } else {
        const baseNonIsd = setukpaParams?.mddpNonIsdYears ?? 4.0;
        requiredMddp = isPapua ? Math.max(0, baseNonIsd - 0.5) : baseNonIsd;
        categoryText = "Bintara Non-ISD (Semaba)";
      }

      const isMddpValid = mddp >= requiredMddp;
      checklist.push({
        label: `Masa Dinas Sertu (${categoryText} - ${isPapua ? "Papua/Perbatasan" : "Reguler"})`,
        status: isMddpValid ? "pass" : "fail",
        value: `${mddp} Tahun`,
        required: `Min ${requiredMddp} Tahun`
      });
      if (!isMddpValid) isEligible = false;
    } else {
      // Serka, Serma, Pelda, Peltu are automatically eligible for MDDP check for Setukpa
      checklist.push({
        label: "Kualifikasi Pangkat untuk Setukpa",
        status: "pass",
        value: `${person.PANGKAT} (Telah melewati Sertu)`,
        required: "Melewati Pangkat Sertu"
      });
    }
  }

  return {
    isEligible,
    criteriaName: `SETUKPA (DIK 4 BULAN) - ${isPapua ? "WILAYAH PAPUA/PERBATASAN" : "REGULER"}`,
    checklist,
    details: isEligible 
      ? "Memenuhi semua syarat administratif & masa dinas untuk mendaftar seleksi Setukpa."
      : "Belum memenuhi kriteria administratif untuk seleksi Setukpa."
  };
}

// 2. UKP (Usul Kenaikan Pangkat) Bintara & Tamtama Checker
export function checkUKPBataEligibility(
  person: Personnel,
  ruleSetOverride?: ActiveRegulationRuleSet
): EligibilityReport {
  const ruleSet = ruleSetOverride ?? activeCriteriaRuleSet;
  const customBataDefault = ruleSet?.parameters?.ukpMddpBataDefaultYears;
  const customBataSrc = getCriteriaSourceTag(ruleSet, "ukpMddpBataDefaultYears");
  const mddp = calculateMDDP(person.TMT_PANGKAT);
  const p = person.PANGKAT.trim().toLowerCase();
  const edu = String(person.PENDIDIKAN || "").toUpperCase();
  const dikbang = String(person.DIKBANG || "").toLowerCase();

  const checklist: EligibilityReport["checklist"] = [];
  let isEligible = true;
  let requiredMddp = customBataDefault ?? 4.0;
  let targetRank = "";

  const isBantama = ["peltu", "pelda", "serma", "serka", "sertu", "serda", "kopka", "koptu", "kopda", "praka", "pratu", "prada"].some(r => p.includes(r));

  if (!isBantama) {
    return {
      isEligible: false,
      criteriaName: "UKP BINTARA & TAMTAMA",
      checklist: [{
        label: "Pangkat Golongan Bintara/Tamtama",
        status: "fail",
        value: person.PANGKAT,
        required: "Bintara atau Tamtama"
      }],
      details: "Hanya berlaku untuk golongan Bintara dan Tamtama."
    };
  }

  // PELTU - LETDA
  if (p === "peltu") {
    requiredMddp = 5;
    targetRank = "Letda (UKP)";
  }
  // PELDA - PELTU
  else if (p === "pelda") {
    requiredMddp = 4;
    targetRank = "Peltu";
  }
  // SERMA - PELDA
  else if (p === "serma") {
    requiredMddp = 5;
    targetRank = "Pelda";
  }
  // SERKA - SERMA
  else if (p === "serka") {
    targetRank = "Serma";
    if (dikbang.includes("itc") || edu.includes("D3") || dikbang.includes("d3")) {
      requiredMddp = 4;
    } else if (edu.includes("D2") || dikbang.includes("d2")) {
      requiredMddp = 5;
    } else if (dikbang.includes("setukba")) {
      requiredMddp = 6;
    } else {
      requiredMddp = 7; // Non D-2
    }
  }
  // SERTU - SERKA
  else if (p === "sertu") {
    requiredMddp = 5;
    targetRank = "Serka";
  }
  // SERDA - SERTU
  else if (p === "serda") {
    targetRank = "Sertu";
    if (dikbang.includes("isd") || dikbang.includes("sbit")) {
      requiredMddp = 4;
    } else {
      requiredMddp = 5; // Non ISD
    }
  }
  // KOPKA - SERDA
  else if (p === "kopka") {
    requiredMddp = 5;
    targetRank = "Serda (UKP)";
  }
  // KOPTU - KOPKA
  else if (p === "koptu") {
    targetRank = "Kopka";
    if (edu.includes("D1") || edu.includes("D-1") || dikbang.includes("d1")) {
      requiredMddp = 5;
    } else {
      requiredMddp = 6;
    }
  }
  // KOPDA - KOPTU
  else if (p === "kopda") {
    targetRank = "Koptu";
    if (edu.includes("D1") || edu.includes("D-1") || dikbang.includes("d1")) {
      requiredMddp = 5;
    } else {
      requiredMddp = 8;
    }
  }
  // PRAKA - KOPDA
  else if (p === "praka") {
    targetRank = "Kopda";
    if (edu.includes("D1") || edu.includes("D-1") || dikbang.includes("d1")) {
      requiredMddp = 4;
    } else {
      requiredMddp = 5;
    }
  }
  // PRATU - PRAKA
  else if (p === "pratu") {
    requiredMddp = 4;
    targetRank = "Praka";
  }
  // PRADA - PRATU
  else if (p === "prada") {
    requiredMddp = 3;
    targetRank = "Pratu";
  }

  if (customBataDefault !== undefined) {
    requiredMddp = customBataDefault;
  }

  const isMddpValid = mddp >= requiredMddp;
  checklist.push({
    label: `Masa Dinas Dalam Pangkat (MDDP) untuk kenaikan ke ${targetRank}`,
    status: isMddpValid ? "pass" : "fail",
    value: `${mddp} Tahun`,
    required: `Min ${requiredMddp} Tahun${customBataSrc}`
  });
  if (!isMddpValid) isEligible = false;

  // Verifikasi Berkas Administrasi: Tempat, Tanggal Lahir (TTL) & Usia
  const birthPlaceBata = person.TEMPAT_LAHIR || person.TMP_LAHIR || "";
  const parsedTglBata = parseFlexibleDate(person.TGL_LAHIR, { context: "birth_date" });
  const ttlBata = [birthPlaceBata, parsedTglBata || person.TGL_LAHIR].filter(Boolean).join(", ");
  const ageInfoBata = getSafeBirthAge(person.TGL_LAHIR);
  checklist.push({
    label: "Kelengkapan Berkas Tempat, Tanggal Lahir (TTL) & Usia",
    status: ageInfoBata.isValid ? "pass" : "warning",
    statusLabel: ageInfoBata.isValid
      ? birthPlaceBata
        ? "LULUS"
        : "LULUS (Tempat lahir belum diisi)"
      : "DITINJAU",
    value: ageInfoBata.isValid
      ? birthPlaceBata
        ? `${ttlBata} (${ageInfoBata.shortLabel})`
        : `${parsedTglBata || person.TGL_LAHIR} (${ageInfoBata.shortLabel}) · Tempat lahir belum diisi`
      : ttlBata
        ? `${ttlBata} (Data Tgl Lahir tidak valid)`
        : "- (Data sumber kosong)",
    required: "Data Tanggal Lahir & Usia Terverifikasi Valid",
  });

  return {
    isEligible,
    criteriaName: `UKP BINTARA/TAMTAMA: ${person.PANGKAT.toUpperCase()} ➔ ${targetRank.toUpperCase()}`,
    checklist,
    details: isEligible
      ? `Memenuhi syarat masa dinas minimal (${requiredMddp} Th) untuk usulan kenaikan pangkat ke ${targetRank}.`
      : `Belum memenuhi syarat masa dinas minimal (${requiredMddp} Th, kurang ${(requiredMddp - mddp).toFixed(2)} Th) untuk usulan kenaikan pangkat ke ${targetRank}.`
  };
}

// 3. SUSBAMENJURLEK (D2) Checker
export function checkSusbamenjurlekEligibility(person: Personnel): EligibilityReport {
  const age = calculateAge(person.TGL_LAHIR);
  const p = person.PANGKAT.trim().toLowerCase();
  const dikbang = String(person.DIKBANG || "").toLowerCase();

  const checklist: EligibilityReport["checklist"] = [];
  let isEligible = true;

  // Check if already completed SUSBAMENJURLEK or higher (like Setukpa/Perwira)
  const hasDoneSusbamen = dikbang.includes("susbamen") || dikbang.includes("setukpa") || ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya"].some(r => p.includes(r));
  checklist.push({
    label: "Belum Pernah Melaksanakan Susbamenjurlek",
    status: !hasDoneSusbamen ? "pass" : "fail",
    value: person.DIKBANG || person.PANGKAT,
    required: "Belum pernah mengikuti pendidikan Susbamen"
  });
  if (hasDoneSusbamen) isEligible = false;

  // Rule 1: Pangkat minimal Sertu (Sertu, Serka, Serma, Pelda, Peltu)
  const allowedRanks = ["sertu", "serka", "serma", "pelda", "peltu"];
  const isAllowedRank = allowedRanks.some(r => p.includes(r));
  checklist.push({
    label: "Pangkat minimal Sertu",
    status: isAllowedRank ? "pass" : "fail",
    value: person.PANGKAT,
    required: "Sertu, Serka, Serma, Pelda, atau Peltu"
  });
  if (!isAllowedRank) isEligible = false;

  // Rule 2: Lulusan Sejurba/SBIT
  const isSejurbaGrad = dikbang.includes("sejurba") || dikbang.includes("sbit") || dikbang.includes("ba");
  checklist.push({
    label: "Lulusan Sejurba/SBIT",
    status: isSejurbaGrad ? "pass" : "warning",
    value: person.DIKBANG || "Tidak terdata",
    required: "Lulusan Sejurba / SBIT (Ditinjau)"
  });

  // Rule 3: Usia maksimal 38 tahun
  const isAgeValid = age <= 38 && age > 0;
  const ttlSusba = person.TEMPAT_LAHIR || person.TMP_LAHIR ? `${person.TEMPAT_LAHIR || person.TMP_LAHIR}, ` : "";
  checklist.push({
    label: "Usia Maksimal Pendidikan",
    status: isAgeValid ? "pass" : (age > 0 ? "fail" : "warning"),
    value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlSusba}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
    required: "Maks 38 Tahun (TTL Valid)"
  });
  if (!isAgeValid) isEligible = false;

  return {
    isEligible,
    criteriaName: "SUSBAMENJURLEK (D2 - GOLONGAN BINTARA)",
    checklist,
    details: isEligible
      ? "Memenuhi semua kriteria untuk mengikuti pendidikan Susbamenjurlek (D2) khusus Golongan Bintara."
      : "Belum memenuhi kriteria administratif untuk pendidikan Susbamenjurlek (D2) Golongan Bintara."
  };
}

// 4. SUSJURLATA (D1) Checker
export function checkSusjurlataEligibility(person: Personnel): EligibilityReport {
  const age = calculateAge(person.TGL_LAHIR);
  const p = person.PANGKAT.trim().toLowerCase();
  const mddp = calculateMDDP(person.TMT_PANGKAT);
  const dikbang = String(person.DIKBANG || "").toLowerCase();

  const checklist: EligibilityReport["checklist"] = [];
  let isEligible = true;

  // Check if already completed SUSJURLATA or higher (Bintara/Perwira)
  const hasDoneSusjurlata = dikbang.includes("susjurlata") || dikbang.includes("susjurlat") || dikbang.includes("susbamen") || dikbang.includes("setukba") || dikbang.includes("setukpa") || ["sertu", "serka", "serma", "pelda", "peltu", "letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya"].some(r => p.includes(r));
  checklist.push({
    label: "Belum Pernah Melaksanakan Susjurlata",
    status: !hasDoneSusjurlata ? "pass" : "fail",
    value: person.DIKBANG || person.PANGKAT,
    required: "Belum pernah mengikuti pendidikan Susjurlata"
  });
  if (hasDoneSusjurlata) isEligible = false;

  // Rule 1: Golongan Tamtama & Pangkat minimal Pratu (MDDP 2 Th)
  let isPangkatValid = false;
  let currentRankStatus = "";
  
  // Tamtama ranks: prada, pratu, praka, kopda, koptu, kopka
  const isTamtama = ["prada", "pratu", "praka", "kopda", "koptu", "kopka"].some(r => p.includes(r));
  
  if (!isTamtama) {
    isPangkatValid = false;
    currentRankStatus = `${person.PANGKAT} (Bukan Golongan Tamtama)`;
  } else if (p === "pratu") {
    if (mddp >= 2.0) {
      isPangkatValid = true;
      currentRankStatus = "Pratu (MDDP " + mddp + " Th)";
    } else {
      currentRankStatus = "Pratu (MDDP " + mddp + " Th < 2 Th)";
    }
  } else {
    const betterTamtamaRanks = ["praka", "kopda", "koptu", "kopka"];
    isPangkatValid = betterTamtamaRanks.some(r => p.includes(r));
    currentRankStatus = person.PANGKAT;
  }

  checklist.push({
    label: "Golongan Tamtama & Pangkat minimal Pratu (MDDP 2 Th)",
    status: isPangkatValid ? "pass" : "fail",
    value: currentRankStatus,
    required: "Tamtama (Pratu MDDP >= 2 Th, Praka, Kopda, Koptu, Kopka)"
  });
  if (!isPangkatValid) isEligible = false;

  // Rule 2: Lulusan Sejursarta
  const isSejursartaGrad = dikbang.includes("sejursarta") || dikbang.includes("sarta") || dikbang.includes("tam");
  checklist.push({
    label: "Lulusan Sejursarta",
    status: isSejursartaGrad ? "pass" : "warning",
    value: person.DIKBANG || "Tidak terdata",
    required: "Lulusan Sejursarta"
  });

  // Rule 3: Usia maksimal 38 tahun
  const isAgeValid = age <= 38 && age > 0;
  const ttlSusjur = person.TEMPAT_LAHIR || person.TMP_LAHIR ? `${person.TEMPAT_LAHIR || person.TMP_LAHIR}, ` : "";
  checklist.push({
    label: "Usia Maksimal Pendidikan",
    status: isAgeValid ? "pass" : (age > 0 ? "fail" : "warning"),
    value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlSusjur}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
    required: "Maks 38 Tahun (TTL Valid)"
  });
  if (!isAgeValid) isEligible = false;

  return {
    isEligible,
    criteriaName: "SUSJURLATA (D1 - GOLONGAN TAMTAMA)",
    checklist,
    details: isEligible
      ? "Memenuhi syarat administratif untuk mengikuti pendidikan Susjurlata (D1) khusus Golongan Tamtama."
      : "Belum memenuhi kriteria administratif untuk pendidikan Susjurlata (D1) Golongan Tamtama."
  };
}

// 5. SETUKBA (DIK 2 BLN) Checker
export function checkSetukbaEligibility(
  person: Personnel,
  isPapua = false,
  ruleSetOverride?: ActiveRegulationRuleSet
): EligibilityReport {
  const ruleSet = ruleSetOverride ?? activeCriteriaRuleSet;
  const setukbaParams = ruleSet?.parameters?.setukba;
  const age = calculateAge(person.TGL_LAHIR);
  const p = person.PANGKAT.trim().toLowerCase();
  const mddp = calculateMDDP(person.TMT_PANGKAT);
  const edu = String(person.PENDIDIKAN || "").toUpperCase();
  const dikbang = String(person.DIKBANG || "").toLowerCase();

  const checklist: EligibilityReport["checklist"] = [];
  let isEligible = true;

  // Check if already completed SETUKBA or higher (Bintara/Perwira)
  const hasDoneSetukba = dikbang.includes("setukba") || dikbang.includes("setukpa") || ["sertu", "serka", "serma", "pelda", "peltu", "letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya"].some(r => p.includes(r));
  checklist.push({
    label: "Belum Pernah Melaksanakan Setukba",
    status: !hasDoneSetukba ? "pass" : "fail",
    value: person.DIKBANG || person.PANGKAT,
    required: "Belum pernah mengikuti pendidikan Setukba"
  });
  if (hasDoneSetukba) isEligible = false;

  // Rule 1: Pangkat Praka atau Kopda
  const allowedRanks = ["praka", "kopda"];
  const isAllowedRank = allowedRanks.some(r => p.includes(r));
  checklist.push({
    label: "Pangkat Praka atau Kopda",
    status: isAllowedRank ? "pass" : "fail",
    value: person.PANGKAT,
    required: "Praka atau Kopda"
  });
  if (!isAllowedRank) isEligible = false;

  // Rule 2: Usia Maksimum (prioritas parameter Drive)
  const maxSetukbaAge = setukbaParams?.maxAgeYears ?? 45;
  const setukbaAgeSrc = getCriteriaSourceTag(ruleSet, "setukba.maxAgeYears");
  const isAgeValid = age <= maxSetukbaAge && age > 0;
  const ttlSetukba = person.TEMPAT_LAHIR || person.TMP_LAHIR ? `${person.TEMPAT_LAHIR || person.TMP_LAHIR}, ` : "";
  checklist.push({
    label: "Usia Maksimal Saat Pembukaan Dik",
    status: isAgeValid ? "pass" : (age > 0 ? "fail" : "warning"),
    value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlSetukba}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
    required: `Maks ${maxSetukbaAge} Tahun 0 Bulan (TTL Valid)${setukbaAgeSrc}`
  });
  if (!isAgeValid) isEligible = false;

  // Rule 3: Masa Dinas Praka / Kopda
  if (isAllowedRank) {
    let requiredMddp = 0;
    let catText = "";

    if (p.includes("praka")) {
      if (isPapua) {
        if (edu.includes("SLTP") || edu.includes("SMP")) {
          requiredMddp = 3.0;
          catText = "Praka SLTP & D1 (Papua)";
        } else {
          requiredMddp = 0;
          catText = "Praka SLTA & D1 (Papua)";
        }
      } else {
        if (edu.includes("S1") || edu.includes("D3") || edu.includes("D4")) {
          requiredMddp = 0;
          catText = "Praka S1/D3/D4";
        } else {
          requiredMddp = 1.0;
          catText = "Praka SLTA & D1 (Reguler)";
        }
      }
    } else if (p.includes("kopda")) {
      requiredMddp = setukbaParams?.mddpKopdaYears ?? 0;
      catText = "Kopda " + edu;
    }

    const isMddpValid = mddp >= requiredMddp;
    checklist.push({
      label: `Masa Dinas Pangkat (${catText})`,
      status: isMddpValid ? "pass" : "fail",
      value: `${mddp} Tahun`,
      required: `Min ${requiredMddp} Tahun`
    });
    if (!isMddpValid) isEligible = false;
  }

  return {
    isEligible,
    criteriaName: `SETUKBA (DIK 2 BLN) - ${isPapua ? "WILAYAH PAPUA/PERBATASAN" : "REGULER"}`,
    checklist,
    details: isEligible
      ? "Memenuhi syarat administratif untuk mendaftar seleksi Setukba (DIK 2 BLN)."
      : "Belum memenuhi kriteria administratif untuk seleksi Setukba."
  };
}

// 6. DIKBANGUM Checker
export interface DikbangumReport {
  LEMHANNAS: EligibilityReport;
  SESKOTNI: EligibilityReport;
  SESKOAU: EligibilityReport;
  SESAU: EligibilityReport;
  SEKKAU: EligibilityReport;
  SUSPAJEMEN: EligibilityReport;
}

export function checkDikbangumEligibility(
  person: Personnel,
  ruleSetOverride?: ActiveRegulationRuleSet
): DikbangumReport {
  const ruleSet = ruleSetOverride ?? activeCriteriaRuleSet;
  const dikbangParams = ruleSet?.parameters?.dikbangum;
  const sekkauMaxAge = dikbangParams?.sekkauMaxAge ?? 40;
  const seskoauMaxAge = dikbangParams?.seskoauMaxAge ?? 43;
  const seskotniMaxAge = dikbangParams?.seskotniMaxAge ?? 49;

  const age = calculateAge(person.TGL_LAHIR);
  const mddp = calculateMDDP(person.TMT_PANGKAT);
  const p = person.PANGKAT.trim().toLowerCase();
  const dikbang = String(person.DIKBANG || "").toLowerCase();

  // Retirement Age (BUP) mengikuti parameter regulasi aktif Google Drive bila tersedia
  const bupResult = calculateBUPAndPensionDate(person.TGL_LAHIR, person.PANGKAT, ruleSet);
  const retirementAge = bupResult.bupAge || 58;
  const pensiunDateObj = toLocalDateFromFlexible(person.TGL_PENSIUN || bupResult.tglPensiun);
  const yearsToRetire = pensiunDateObj
    ? Math.max(0, (pensiunDateObj.getTime() - Date.now()) / (365.25 * 24 * 3600 * 1000))
    : age > 0
      ? Math.max(0, retirementAge - age)
      : 0;
  const ttlDikum = person.TEMPAT_LAHIR || person.TMP_LAHIR ? `${person.TEMPAT_LAHIR || person.TMP_LAHIR}, ` : "";

  // LEMHANNAS
  const hasDoneLemhannas = dikbang.includes("lemhannas") || dikbang.includes("lemhanas");
  const lemhannasChecklist: EligibilityReport["checklist"] = [
    {
      label: "Belum Pernah Lemhannas",
      status: !hasDoneLemhannas ? "pass" : "fail",
      value: person.DIKBANG || "Belum Terdata",
      required: "Belum pernah mengikuti pendidikan Lemhannas"
    },
    {
      label: "Strata Perwira Menengah/Pati",
      status: ["kolonel", "marsma", "marsda", "marsdya"].some(r => p.includes(r)) ? "pass" : "fail",
      value: person.PANGKAT,
      required: "Kolonel atau Perwira Tinggi"
    },
    {
      label: "Masa Dinas Sebelum Pensiun",
      status: yearsToRetire >= 5.0 ? "pass" : "fail",
      value: `${yearsToRetire.toFixed(1)} Tahun (TTL: ${ttlDikum}${person.TGL_LAHIR || "-"})`,
      required: "Min 5 Tahun sebelum pensiun (TTL Valid)"
    }
  ];
  const isLemhannasEligible = lemhannasChecklist.every(c => c.status === "pass");

  // SESKO TNI
  const hasDoneSeskotni = dikbang.includes("sesko tni") || dikbang.includes("seskotni") || hasDoneLemhannas;
  const seskotniChecklist: EligibilityReport["checklist"] = [
    {
      label: "Belum Pernah Sesko TNI",
      status: !hasDoneSeskotni ? "pass" : "fail",
      value: person.DIKBANG || "Belum Terdata",
      required: "Belum pernah mengikuti pendidikan Sesko TNI"
    },
    {
      label: "Pangkat Kolonel",
      status: p === "kolonel" ? "pass" : "fail",
      value: person.PANGKAT,
      required: "Kolonel"
    },
    {
      label: "Usia Maksimum",
      status: age <= seskotniMaxAge && age > 0 ? "pass" : "fail",
      value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlDikum}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
      required: `Maks ${seskotniMaxAge} Tahun (TTL Valid)${getCriteriaSourceTag(ruleSet, "dikbangum.seskotniMaxAge")}`
    },
    {
      label: "Lulusan Sesko Angkatan",
      status: dikbang.includes("seskoau") || dikbang.includes("sesko") ? "pass" : "warning",
      value: person.DIKBANG || "Tidak terdata",
      required: "Lulusan Sesko Angkatan Min 3 Th"
    }
  ];
  const isSeskotniEligible = seskotniChecklist.every(c => c.status === "pass");

  // SESKOAU
  const isMayorOrLetkol = p === "mayor" || p === "letkol";
  const hasDoneSeskoau = dikbang.includes("seskoau") || dikbang.includes("sesko au") || hasDoneSeskotni;
  const seskoauChecklist: EligibilityReport["checklist"] = [
    {
      label: "Belum Pernah Seskoau",
      status: !hasDoneSeskoau ? "pass" : "fail",
      value: person.DIKBANG || "Belum Terdata",
      required: "Belum pernah mengikuti pendidikan Seskoau"
    },
    {
      label: "Pangkat Mayor / Letkol",
      status: isMayorOrLetkol ? "pass" : "fail",
      value: person.PANGKAT,
      required: "Mayor atau Letkol"
    },
    {
      label: "Usia Maksimum",
      status: age <= seskoauMaxAge && age > 0 ? "pass" : (age <= seskoauMaxAge + 2 ? "warning" : "fail"),
      value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlDikum}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
      required: `Maks ${seskoauMaxAge} Tahun (Spesialis ${seskoauMaxAge + 2} Tahun, TTL Valid)${getCriteriaSourceTag(ruleSet, "dikbangum.seskoauMaxAge")}`
    },
    {
      label: "Lulusan Sekkau",
      status: dikbang.includes("sekkau") ? "pass" : "warning",
      value: person.DIKBANG || "Tidak terdata",
      required: "Lulusan Sekkau / Setingkat"
    }
  ];
  const isSeskoauEligible = seskoauChecklist.every(c => c.status === "pass" || c.status === "warning") && isMayorOrLetkol && age <= seskoauMaxAge && !hasDoneSeskoau;

  // SESAU
  const hasDoneSesau = dikbang.includes("sesau") || hasDoneSeskoau;
  const sesauChecklist: EligibilityReport["checklist"] = [
    {
      label: "Belum Pernah Sesau",
      status: !hasDoneSesau ? "pass" : "fail",
      value: person.DIKBANG || "Belum Terdata",
      required: "Belum pernah mengikuti pendidikan Sesau"
    },
    {
      label: "Pangkat Mayor / Letkol",
      status: isMayorOrLetkol ? "pass" : "fail",
      value: person.PANGKAT,
      required: "Mayor atau Letkol"
    },
    {
      label: "Usia Maksimum",
      status: age <= 49 && age > 0 ? "pass" : "fail",
      value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlDikum}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
      required: "Maks 49 Tahun (TTL Valid)"
    },
    {
      label: "Lulusan Sekkau / Setara",
      status: dikbang.includes("sekkau") ? "pass" : "warning",
      value: person.DIKBANG || "Tidak terdata",
      required: "Lulusan Sekkau"
    }
  ];
  const isSesauEligible = sesauChecklist.every(c => c.status === "pass" || c.status === "warning") && isMayorOrLetkol && age <= 49 && !hasDoneSesau;

  // SEKKAU
  const hasDoneSekkau = dikbang.includes("sekkau") || hasDoneSesau;
  const sekkauChecklist: EligibilityReport["checklist"] = [
    {
      label: "Belum Pernah Sekkau",
      status: !hasDoneSekkau ? "pass" : "fail",
      value: person.DIKBANG || "Belum Terdata",
      required: "Belum pernah mengikuti pendidikan Sekkau"
    },
    {
      label: "Pangkat Kapten",
      status: p === "kapten" ? "pass" : "fail",
      value: person.PANGKAT,
      required: "Kapten"
    },
    {
      label: "Masa Dinas Perwira (MDP)",
      status: mddp >= 0 ? "pass" : "fail",
      value: `${mddp} Tahun pangkat Kapten`,
      required: "Min MDP 5 Tahun (MDDP Kapten Min 0 Th)"
    },
    {
      label: "Usia Maksimum",
      status: age <= sekkauMaxAge && age > 0 ? "pass" : (age <= sekkauMaxAge + 3 ? "warning" : "fail"),
      value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlDikum}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
      required: `Maks ${sekkauMaxAge} Tahun (Spesialis ${sekkauMaxAge + 3} Tahun, TTL Valid)${getCriteriaSourceTag(ruleSet, "dikbangum.sekkauMaxAge")}`
    },
    {
      label: "Lulusan Sesarcab",
      status: dikbang.includes("sesarcab") ? "pass" : "warning",
      value: person.DIKBANG || "Tidak terdata",
      required: "Lulusan Sesarcab / Setingkat"
    }
  ];
  const isSekkauEligible = sekkauChecklist.every(c => c.status === "pass" || c.status === "warning") && p === "kapten" && age <= sekkauMaxAge && !hasDoneSekkau;

  // SUSPAJEMEN
  const hasDoneSuspajemen = dikbang.includes("suspajemen") || hasDoneSekkau;
  const suspajemenChecklist: EligibilityReport["checklist"] = [
    {
      label: "Belum Pernah Suspajemen",
      status: !hasDoneSuspajemen ? "pass" : "fail",
      value: person.DIKBANG || "Belum Terdata",
      required: "Belum pernah mengikuti pendidikan Suspajemen"
    },
    {
      label: "Pangkat Kapten",
      status: p === "kapten" ? "pass" : "fail",
      value: person.PANGKAT,
      required: "Kapten (Diutamakan Mayor yg belum Sekkau)"
    },
    {
      label: "Usia Pendidikan",
      status: age >= 41 && age <= 57 ? "pass" : "fail",
      value: age > 0 ? `${age.toFixed(1)} Thn (TTL: ${ttlDikum}${person.TGL_LAHIR || "-"})` : "Data Tgl Lahir tidak valid",
      required: "Rentang 41 - 57 Tahun (TTL Valid)"
    },
    {
      label: "Kualifikasi Jabatan & Lulusan",
      status: dikbang.includes("setukpa") || dikbang.includes("sesarcab") ? "pass" : "warning",
      value: person.DIKBANG || "Tidak terdata",
      required: "Lulusan Setukpa / Sesarcab"
    }
  ];
  const isSuspajemenEligible = suspajemenChecklist.every(c => c.status === "pass" || c.status === "warning") && p === "kapten" && age >= 41 && age <= 57 && !hasDoneSuspajemen;

  return {
    LEMHANNAS: {
      isEligible: isLemhannasEligible,
      criteriaName: "LEMHANNAS",
      checklist: lemhannasChecklist,
      details: isLemhannasEligible ? "Memenuhi kriteria untuk Lembaga Ketahanan Nasional." : "Belum memenuhi kriteria."
    },
    SESKOTNI: {
      isEligible: isSeskotniEligible,
      criteriaName: "SESKO TNI",
      checklist: seskotniChecklist,
      details: isSeskotniEligible ? "Memenuhi kriteria untuk Sekolah Staf Komando TNI." : "Belum memenuhi kriteria."
    },
    SESKOAU: {
      isEligible: isSeskoauEligible,
      criteriaName: "SESKOAU",
      checklist: seskoauChecklist,
      details: isSeskoauEligible ? "Memenuhi kriteria untuk Sekolah Staf dan Komando AU." : "Belum memenuhi kriteria."
    },
    SESAU: {
      isEligible: isSesauEligible,
      criteriaName: "SESAU",
      checklist: sesauChecklist,
      details: isSesauEligible ? "Memenuhi kriteria untuk Sekolah Staf Angkatan Udara." : "Belum memenuhi kriteria."
    },
    SEKKAU: {
      isEligible: isSekkauEligible,
      criteriaName: "SEKKAU",
      checklist: sekkauChecklist,
      details: isSekkauEligible ? "Memenuhi kriteria untuk Sekolah Komando Kesatuan AU." : "Belum memenuhi kriteria."
    },
    SUSPAJEMEN: {
      isEligible: isSuspajemenEligible,
      criteriaName: "SUSPAJEMEN",
      checklist: suspajemenChecklist,
      details: isSuspajemenEligible ? "Memenuhi kriteria untuk Suspajemen." : "Belum memenuhi kriteria."
    }
  };
}

// Helper: Interface for detailed UKP calculations based on SE/9/IV/2025 & Perpang TNI No 15 Tahun 2025
export interface UKPEligibilityDetail {
  mdpDibutuhkan: number;
  eligibleDate: string;
  isTransisi: boolean;
  percepatanTahun?: number;
  keterangan: string;
}

/**
 * Menghitung detail kelayakan UKP Perwira berdasarkan Surat Edaran Nomor SE/9/IV/2025
 * tentang Pemberlakuan Peraturan Panglima TNI Nomor 15 Tahun 2025 tentang Kepangkatan Prajurit TNI.
 * Aturan ini berlaku untuk SEMUA PERWIRA (AAU, Semapa PK, Setukpa, dll.) secara transisi gradual mulai 1 Oktober 2025.
 */
export function calculateUKPEligibilityDetails(
  pangkat: string,
  sumber: string = "",
  tahunLulus: number = 0,
  dikbang: string = "",
  tmtPangkat?: string,
  ruleSetOverride?: ActiveRegulationRuleSet
): UKPEligibilityDetail {
  const ruleSet = ruleSetOverride ?? activeCriteriaRuleSet;
  const ukpOfficerOverrides = ruleSet?.parameters?.ukpMdpPerwira;
  const p = (pangkat || "").trim().toLowerCase();
  const d = (dikbang || "").toLowerCase();
  const thn = Number(tahunLulus) || 0;

  // Override langsung dari dokumen regulasi aktif di Google Drive (jika tersedia untuk jenjang terkait)
  if (ukpOfficerOverrides && thn >= 1950 && thn <= new Date().getFullYear()) {
    const overrideMap: Array<{ rank: string; val?: number; key: string }> = [
      { rank: "lettu", val: ukpOfficerOverrides.lettuToKapten, key: "ukpMdpPerwira.lettuToKapten" },
      { rank: "kapten", val: ukpOfficerOverrides.kaptenToMayor, key: "ukpMdpPerwira.kaptenToMayor" },
      { rank: "mayor", val: ukpOfficerOverrides.mayorToLetkol, key: "ukpMdpPerwira.mayorToLetkol" },
      { rank: "letkol", val: ukpOfficerOverrides.letkolToKolonel, key: "ukpMdpPerwira.letkolToKolonel" },
    ];
    const matched = overrideMap.find((o) => p === o.rank && o.val !== undefined);
    if (matched && matched.val !== undefined) {
      return {
        mdpDibutuhkan: matched.val,
        eligibleDate: `${thn + matched.val}-10-01`,
        isTransisi: false,
        keterangan: `MDP ${matched.val} Tahun${getCriteriaSourceTag(ruleSet, matched.key)}`,
      };
    }
  }

  // Perwira Tinggi (Pati) tidak bergantung tahun lulus (0 Tahun / Jabatan)
  const isPatiEarly = ["marsma", "marsda", "marsdya", "marsekal"].some((r) => p.includes(r));
  if (isPatiEarly) {
    return {
      mdpDibutuhkan: 0,
      eligibleDate: tmtPangkat || "2025-04-01",
      isTransisi: false,
      keterangan: "Kenaikan Pangkat Pati Berdasarkan Jabatan Struktural (0 Tahun)"
    };
  }

  // Jika Perwira belum memiliki TMT Perwira / Tahun Lulus valid (thn <= 0), JANGAN hitung tanggal fiktif seperti 2047-10-01
  const isNonPatiPerwira = ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel"].some((r) => p === r || p.includes(r));
  if (isNonPatiPerwira && (thn < 1950 || thn > new Date().getFullYear())) {
    const defaultReq =
      p === "letda"
        ? 3
        : p === "lettu"
          ? (ukpOfficerOverrides?.lettuToKapten ?? 5)
          : p === "kapten"
            ? (ukpOfficerOverrides?.kaptenToMayor ?? 8)
            : p === "mayor"
              ? (ukpOfficerOverrides?.mayorToLetkol ?? 14)
              : p === "letkol"
                ? (ukpOfficerOverrides?.letkolToKolonel ?? 17)
                : 21;
    return {
      mdpDibutuhkan: defaultReq,
      eligibleDate: "",
      isTransisi: false,
      keterangan: "Perlu Cek Berkas (Belum ada TMT Perwira)"
    };
  }

  // 1. Letda -> Lettu (Sesarcab/setingkat)
  // SE/9/IV/2025 Tabel b:
  // 2021: 1-10-2025 (MDP 4 thn)
  // 2022: 1-10-2025 (MDP 3 thn, percepatan 1 thn)
  // 2023: 1-10-2026 (MDP 3 thn, percepatan 1 thn)
  // 2024 dst: MDP 3 thn
  if (p === "letda") {
    if (thn >= 2024) {
      return {
        mdpDibutuhkan: 3,
        eligibleDate: `${thn + 3}-10-01`,
        isTransisi: false,
        keterangan: "Aturan Baru MDP 3 Tahun (Perpang TNI 15/2025)"
      };
    }
    if (thn === 2023) {
      return {
        mdpDibutuhkan: 3,
        eligibleDate: "2026-10-01",
        isTransisi: true,
        percepatanTahun: 1,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 3 Thn)"
      };
    }
    if (thn === 2022) {
      return {
        mdpDibutuhkan: 3,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 1,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 3 Thn)"
      };
    }
    if (thn === 2021) {
      return {
        mdpDibutuhkan: 4,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 0,
        keterangan: "Transisi SE/9/IV/2025 (MDP 4 Thn)"
      };
    }
    // Lulusan < 2021 (tertinggal UKP sesuai poin 4 SE/9/IV/2025): menggunakan aturan MDP baru 3 tahun
    return {
      mdpDibutuhkan: 3,
      eligibleDate: "2025-10-01",
      isTransisi: false,
      keterangan: "Aturan Baru MDP 3 Tahun (Eligible / Tertinggal)"
    };
  }

  // 2. Lettu -> Kapten (Sesarcab/setingkat)
  // SE/9/IV/2025 Tabel c:
  // 2016: 1-10-2025 (MDP 9 thn)
  // 2017: 1-10-2025 (MDP 8 thn, percepatan 1 thn)
  // 2018: 1-10-2025 (MDP 7 thn, percepatan 2 thn)
  // 2019: 1-10-2025 (MDP 6 thn, percepatan 3 thn)
  // 2020: 1-10-2025 (MDP 5 thn, percepatan 4 thn)
  // 2021: 1-10-2026 (MDP 5 thn, percepatan 4 thn)
  // 2022 dst: MDP 5 thn
  if (p === "lettu") {
    if (thn >= 2022) {
      return {
        mdpDibutuhkan: 5,
        eligibleDate: `${thn + 5}-10-01`,
        isTransisi: false,
        keterangan: "Aturan Baru MDP 5 Tahun (Perpang TNI 15/2025)"
      };
    }
    if (thn === 2021) {
      return {
        mdpDibutuhkan: 5,
        eligibleDate: "2026-10-01",
        isTransisi: true,
        percepatanTahun: 4,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 4 Thn, MDP 5 Thn)"
      };
    }
    if (thn === 2020) {
      return {
        mdpDibutuhkan: 5,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 4,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 4 Thn, MDP 5 Thn)"
      };
    }
    if (thn === 2019) {
      return {
        mdpDibutuhkan: 6,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 3,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 6 Thn)"
      };
    }
    if (thn === 2018) {
      return {
        mdpDibutuhkan: 7,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 2,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 2 Thn, MDP 7 Thn)"
      };
    }
    if (thn === 2017) {
      return {
        mdpDibutuhkan: 8,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 1,
        keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 8 Thn)"
      };
    }
    if (thn === 2016) {
      return {
        mdpDibutuhkan: 9,
        eligibleDate: "2025-10-01",
        isTransisi: true,
        percepatanTahun: 0,
        keterangan: "Transisi SE/9/IV/2025 (MDP 9 Thn)"
      };
    }
    return {
      mdpDibutuhkan: 5,
      eligibleDate: "2025-10-01",
      isTransisi: false,
      keterangan: "Aturan Baru MDP 5 Tahun (Eligible / Tertinggal)"
    };
  }

  // 3. Kapten -> Mayor
  // SE/9/IV/2025 Tabel d:
  // Jalur Sekkau/Diklapa: MDP Baru 8 tahun
  // 2011: 1-4-2025 (MDP 14 thn)
  // 2012: 1-10-2025 (MDP 13 thn, percepatan 1 thn)
  // 2013: 1-10-2025 (MDP 12 thn, percepatan 2 thn)
  // 2014: 1-10-2026 (MDP 12 thn, percepatan 2 thn)
  // 2015: 1-10-2026 (MDP 11 thn, percepatan 3 thn)
  // 2016: 1-10-2026 (MDP 10 thn, percepatan 4 thn)
  // 2017: 1-10-2026 (MDP 9 thn, percepatan 5 thn)
  // 2018: 1-10-2026 (MDP 8 thn, percepatan 6 thn)
  // 2019: 1-10-2027 (MDP 8 thn, percepatan 6 thn)
  // 2020 dst: MDP 8 thn
  // Jalur Dikbangspes/Suspajemen: MDP 16 thn
  // Jalur Sesarcab: MDP 18 thn
  if (p === "kapten") {
    const hasSekkau = d.includes("sekkau") || d.includes("diklapa") || d.includes("setingkat");
    const hasDikbangspes = d.includes("suspajemen") || d.includes("dikbangspes") || d.includes("dikbangiptek") || d.includes("s2") || d.includes("s-2");

    if (hasSekkau || (!hasDikbangspes && !d.includes("sesarcab"))) {
      if (thn >= 2020) {
        return {
          mdpDibutuhkan: 8,
          eligibleDate: `${thn + 8}-10-01`,
          isTransisi: false,
          keterangan: "Aturan Baru MDP 8 Tahun (Sekkau/Diklapa)"
        };
      }
      if (thn === 2019) {
        return {
          mdpDibutuhkan: 8,
          eligibleDate: "2027-10-01",
          isTransisi: true,
          percepatanTahun: 6,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 6 Thn, MDP 8 Thn)"
        };
      }
      if (thn === 2018) {
        return {
          mdpDibutuhkan: 8,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 6,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 6 Thn, MDP 8 Thn)"
        };
      }
      if (thn === 2017) {
        return {
          mdpDibutuhkan: 9,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 5 Thn, MDP 9 Thn)"
        };
      }
      if (thn === 2016) {
        return {
          mdpDibutuhkan: 10,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 4,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 4 Thn, MDP 10 Thn)"
        };
      }
      if (thn === 2015) {
        return {
          mdpDibutuhkan: 11,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 3,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 11 Thn)"
        };
      }
      if (thn === 2014) {
        return {
          mdpDibutuhkan: 12,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 2,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 2 Thn, MDP 12 Thn)"
        };
      }
      if (thn === 2013) {
        return {
          mdpDibutuhkan: 12,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 2,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 2 Thn, MDP 12 Thn)"
        };
      }
      if (thn === 2012) {
        return {
          mdpDibutuhkan: 13,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 1,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 13 Thn)"
        };
      }
      if (thn === 2011) {
        return {
          mdpDibutuhkan: 14,
          eligibleDate: "2025-04-01",
          isTransisi: true,
          percepatanTahun: 0,
          keterangan: "Transisi SE/9/IV/2025 (MDP 14 Thn)"
        };
      }
      return {
        mdpDibutuhkan: 8,
        eligibleDate: "2025-04-01",
        isTransisi: false,
        keterangan: "Aturan Baru MDP 8 Tahun (Eligible / Tertinggal)"
      };
    } else if (hasDikbangspes) {
      return {
        mdpDibutuhkan: 16,
        eligibleDate: `${thn + 16}-10-01`,
        isTransisi: false,
        keterangan: "Sesarcab & Dikbangspes/Suspajemen (MDP 16 Thn)"
      };
    } else {
      return {
        mdpDibutuhkan: 18,
        eligibleDate: `${thn + 18}-10-01`,
        isTransisi: false,
        keterangan: "Sesarcab/setingkat (MDP 18 Thn)"
      };
    }
  }

  // 4. Mayor -> Letkol
  // SE/9/IV/2025 Tabel e:
  // Jalur Sesko Angkatan: MDP Baru 14 tahun
  // 2006: 1-4-2025 (MDP 18 thn)
  // 2007: 1-10-2025 (MDP 17 thn, percepatan 1 thn)
  // 2008: 1-10-2025 (MDP 16 thn, percepatan 2 thn)
  // 2009: 1-10-2025 (MDP 15 thn, percepatan 3 thn)
  // 2010: 1-4-2026 (MDP 15 thn, percepatan 3 thn)
  // 2011: 1-4-2026 (MDP 14.5 thn, percepatan 3.5 thn)
  // 2012: 1-10-2026 (MDP 14 thn, percepatan 4 thn)
  // 2013: 1-10-2027 (MDP 14 thn, percepatan 4 thn)
  // 2014 dst: MDP 14 thn
  // Jalur Diklapa + Dikbangspes/Sesau/S2: MDP 21 thn
  // Jalur Sekkau murni: MDP 23 thn
  if (p === "mayor") {
    const hasSeskoau = d.includes("seskoau") || d.includes("sesko");
    const hasSesauOrS2 = d.includes("sesau") || d.includes("s2") || d.includes("s-2") || d.includes("dikbangspes");
    const hasSekkau = d.includes("sekkau") || d.includes("diklapa");

    if (hasSeskoau || (!hasSesauOrS2 && !hasSekkau)) {
      if (thn >= 2014) {
        return {
          mdpDibutuhkan: 14,
          eligibleDate: `${thn + 14}-10-01`,
          isTransisi: false,
          keterangan: "Aturan Baru MDP 14 Tahun (Sesko Angkatan)"
        };
      }
      if (thn === 2013) {
        return {
          mdpDibutuhkan: 14,
          eligibleDate: "2027-10-01",
          isTransisi: true,
          percepatanTahun: 4,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 4 Thn, MDP 14 Thn)"
        };
      }
      if (thn === 2012) {
        return {
          mdpDibutuhkan: 14,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 4,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 4 Thn, MDP 14 Thn)"
        };
      }
      if (thn === 2011) {
        return {
          mdpDibutuhkan: 14.5,
          eligibleDate: "2026-04-01",
          isTransisi: true,
          percepatanTahun: 3.5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3.5 Thn, MDP 14.5 Thn)"
        };
      }
      if (thn === 2010) {
        return {
          mdpDibutuhkan: 15,
          eligibleDate: "2026-04-01",
          isTransisi: true,
          percepatanTahun: 3,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 15 Thn)"
        };
      }
      if (thn === 2009) {
        return {
          mdpDibutuhkan: 15,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 3,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 15 Thn)"
        };
      }
      if (thn === 2008) {
        return {
          mdpDibutuhkan: 16,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 2,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 2 Thn, MDP 16 Thn)"
        };
      }
      if (thn === 2007) {
        return {
          mdpDibutuhkan: 17,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 1,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 17 Thn)"
        };
      }
      if (thn === 2006) {
        return {
          mdpDibutuhkan: 18,
          eligibleDate: "2025-04-01",
          isTransisi: true,
          percepatanTahun: 0,
          keterangan: "Transisi SE/9/IV/2025 (MDP 18 Thn)"
        };
      }
      return {
        mdpDibutuhkan: 14,
        eligibleDate: "2025-04-01",
        isTransisi: false,
        keterangan: "Aturan Baru MDP 14 Tahun (Eligible / Tertinggal)"
      };
    } else if (hasSesauOrS2) {
      return {
        mdpDibutuhkan: 21,
        eligibleDate: `${thn + 21}-10-01`,
        isTransisi: false,
        keterangan: "Diklapa & Dikbangspes/Sesau/S2 (MDP 21 Thn)"
      };
    } else {
      return {
        mdpDibutuhkan: 23,
        eligibleDate: `${thn + 23}-10-01`,
        isTransisi: false,
        keterangan: "Diklapa/Sekkau (MDP 23 Thn)"
      };
    }
  }

  // 5. Letkol -> Kolonel
  // SE/9/IV/2025 Tabel f:
  // Jalur Sesko Angkatan: MDP Baru 17 tahun
  // 2002: 1-4-2025 (MDP 22 thn)
  // 2003: 1-10-2025 (MDP 21.5 thn, percepatan 6 bln)
  // 2004: 1-10-2025 (MDP 20.5 thn, percepatan 1.5 thn)
  // 2005: 1-10-2025 (MDP 19.5 thn, percepatan 2.5 thn)
  // 2006: 1-4-2026 (MDP 19 thn, percepatan 3 thn)
  // 2007: 1-10-2026 (MDP 18.5 thn, percepatan 3.5 thn)
  // 2008: 1-10-2026 (MDP 17.5 thn, percepatan 4.5 thn)
  // 2009: 1-4-2027 (MDP 17 thn, percepatan 5 thn)
  // 2010: 1-10-2027 (MDP 17 thn, percepatan 5 thn)
  // 2011 dst: MDP 17 thn
  // Jalur Spesialis Kedokteran: MDP Baru 24 thn
  // Jalur Diklapa + Dikbangspes/Sesau/S2: MDP Baru 32 thn (naik dari 25 thn)
  if (p === "letkol") {
    const hasSeskoau = d.includes("seskoau") || d.includes("sesko");
    const hasSpesialis = d.includes("spesialis") || d.includes("kedokteran");
    const hasSesauOrS2 = d.includes("sesau") || d.includes("s2") || d.includes("s-2") || d.includes("dikbangspes");

    if (hasSeskoau || (!hasSpesialis && !hasSesauOrS2)) {
      if (thn >= 2011) {
        return {
          mdpDibutuhkan: 17,
          eligibleDate: `${thn + 17}-10-01`,
          isTransisi: false,
          keterangan: "Aturan Baru MDP 17 Tahun (Sesko Angkatan)"
        };
      }
      if (thn === 2010) {
        return {
          mdpDibutuhkan: 17,
          eligibleDate: "2027-10-01",
          isTransisi: true,
          percepatanTahun: 5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 5 Thn, MDP 17 Thn)"
        };
      }
      if (thn === 2009) {
        return {
          mdpDibutuhkan: 17,
          eligibleDate: "2027-04-01",
          isTransisi: true,
          percepatanTahun: 5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 5 Thn, MDP 17 Thn)"
        };
      }
      if (thn === 2008) {
        return {
          mdpDibutuhkan: 17.5,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 4.5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 4.5 Thn, MDP 17.5 Thn)"
        };
      }
      if (thn === 2007) {
        return {
          mdpDibutuhkan: 18.5,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 3.5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3.5 Thn, MDP 18.5 Thn)"
        };
      }
      if (thn === 2006) {
        return {
          mdpDibutuhkan: 19,
          eligibleDate: "2026-04-01",
          isTransisi: true,
          percepatanTahun: 3,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 19 Thn)"
        };
      }
      if (thn === 2005) {
        return {
          mdpDibutuhkan: 19.5,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 2.5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 2.5 Thn, MDP 19.5 Thn)"
        };
      }
      if (thn === 2004) {
        return {
          mdpDibutuhkan: 20.5,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 1.5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 1.5 Thn, MDP 20.5 Thn)"
        };
      }
      if (thn === 2003) {
        return {
          mdpDibutuhkan: 21.5,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 0.5,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 6 Bulan, MDP 21.5 Thn)"
        };
      }
      if (thn === 2002) {
        return {
          mdpDibutuhkan: 22,
          eligibleDate: "2025-04-01",
          isTransisi: true,
          percepatanTahun: 0,
          keterangan: "Transisi SE/9/IV/2025 (MDP 22 Thn)"
        };
      }
      return {
        mdpDibutuhkan: 17,
        eligibleDate: "2025-04-01",
        isTransisi: false,
        keterangan: "Aturan Baru MDP 17 Tahun (Eligible / Tertinggal)"
      };
    } else if (hasSpesialis) {
      return {
        mdpDibutuhkan: 24,
        eligibleDate: `${thn + 24}-10-01`,
        isTransisi: false,
        keterangan: "Diklapa & Dik Spesialis Kedokteran (MDP 24 Thn)"
      };
    } else {
      return {
        mdpDibutuhkan: 32,
        eligibleDate: `${thn + 32}-10-01`,
        isTransisi: false,
        keterangan: "Diklapa & Dikbangspes/Sesau/S2 (MDP Baru 32 Thn)"
      };
    }
  }

  // 6. Kolonel -> Pati (Bintang Satu / Marsma)
  // SE/9/IV/2025 Tabel g:
  // Jalur Sesko TNI / Lemhannas: MDP Baru 21 tahun
  // 2000: 2025 (MDP 25 thn)
  // 2001: 2025 (MDP 24 thn, percepatan 1 thn)
  // 2002: 2026 (MDP 24 thn, percepatan 1 thn)
  // 2003: 2026 (MDP 23 thn, percepatan 2 thn)
  // 2004: 2026 (MDP 22 thn, percepatan 3 thn)
  // 2005: 2027 (MDP 22 thn, percepatan 3 thn)
  // 2006: 2027 (MDP 21 thn, percepatan 4 thn)
  // 2007 dst: MDP 21 thn
  // Jalur Sesko Angkatan: MDP 25 thn
  // Jalur Spesialis Kedokteran: MDP 28 thn
  if (p === "kolonel") {
    const hasSeskoTni = d.includes("sesko tni") || d.includes("lemhannas") || d.includes("seskotni");
    const hasSeskoau = d.includes("seskoau") || d.includes("sesko");
    const hasSpesialis = d.includes("spesialis") || d.includes("kedokteran");

    if (hasSeskoTni) {
      if (thn >= 2007) {
        return {
          mdpDibutuhkan: 21,
          eligibleDate: `${thn + 21}-10-01`,
          isTransisi: false,
          keterangan: "Aturan Baru MDP 21 Tahun (Sesko TNI / Lemhannas)"
        };
      }
      if (thn === 2006) {
        return {
          mdpDibutuhkan: 21,
          eligibleDate: "2027-10-01",
          isTransisi: true,
          percepatanTahun: 4,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 4 Thn, MDP 21 Thn)"
        };
      }
      if (thn === 2005) {
        return {
          mdpDibutuhkan: 22,
          eligibleDate: "2027-10-01",
          isTransisi: true,
          percepatanTahun: 3,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 22 Thn)"
        };
      }
      if (thn === 2004) {
        return {
          mdpDibutuhkan: 22,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 3,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 3 Thn, MDP 22 Thn)"
        };
      }
      if (thn === 2003) {
        return {
          mdpDibutuhkan: 23,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 2,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 2 Thn, MDP 23 Thn)"
        };
      }
      if (thn === 2002) {
        return {
          mdpDibutuhkan: 24,
          eligibleDate: "2026-10-01",
          isTransisi: true,
          percepatanTahun: 1,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 24 Thn)"
        };
      }
      if (thn === 2001) {
        return {
          mdpDibutuhkan: 24,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 1,
          keterangan: "Transisi SE/9/IV/2025 (Percepatan 1 Thn, MDP 24 Thn)"
        };
      }
      if (thn === 2000) {
        return {
          mdpDibutuhkan: 25,
          eligibleDate: "2025-10-01",
          isTransisi: true,
          percepatanTahun: 0,
          keterangan: "Transisi SE/9/IV/2025 (MDP 25 Thn)"
        };
      }
      return {
        mdpDibutuhkan: 21,
        eligibleDate: "2025-10-01",
        isTransisi: false,
        keterangan: "Aturan Baru MDP 21 Tahun (Eligible / Tertinggal)"
      };
    } else if (hasSeskoau) {
      return {
        mdpDibutuhkan: 25,
        eligibleDate: `${thn + 25}-10-01`,
        isTransisi: false,
        keterangan: "Sesko Angkatan / Seskoau (MDP 25 Thn)"
      };
    } else if (hasSpesialis) {
      return {
        mdpDibutuhkan: 28,
        eligibleDate: `${thn + 28}-10-01`,
        isTransisi: false,
        keterangan: "Diklapa & Dik Spesialis Kedokteran (MDP 28 Thn)"
      };
    } else {
      return {
        mdpDibutuhkan: 25,
        eligibleDate: `${thn + 25}-10-01`,
        isTransisi: false,
        keterangan: "Sesko Angkatan (MDP 25 Thn)"
      };
    }
  }

  // 7. Perwira Tinggi (Pati): Marsma -> Marsda -> Marsdya -> Marsekal (0 Tahun / Berdasarkan Jabatan)
  const isPatiRank = ["marsma", "marsda", "marsdya", "marsekal"].some(r => p.includes(r));
  if (isPatiRank) {
    return {
      mdpDibutuhkan: 0,
      eligibleDate: tmtPangkat || "2025-04-01",
      isTransisi: false,
      keterangan: "Kenaikan Pangkat Pati Berdasarkan Jabatan Struktural (0 Tahun)"
    };
  }

  // 8. Golongan Bintara & Tamtama (MDDP)
  let mddpReq = 4;
  if (p === "peltu") mddpReq = 5;
  else if (p === "pelda") mddpReq = 4;
  else if (p === "serma") mddpReq = 5;
  else if (p === "serka") {
    if (d.includes("itc") || d.includes("d3") || d.includes("d-3")) mddpReq = 4;
    else if (d.includes("d2") || d.includes("d-2")) mddpReq = 5;
    else if (d.includes("setukba")) mddpReq = 6;
    else mddpReq = 7;
  }
  else if (p === "sertu") mddpReq = 5;
  else if (p === "serda") {
    if (d.includes("isd") || d.includes("sbit")) mddpReq = 4;
    else mddpReq = 5;
  }
  else if (p === "kopka") mddpReq = 5;
  else if (p === "koptu") mddpReq = (d.includes("d1") || d.includes("d-1")) ? 5 : 6;
  else if (p === "kopda") mddpReq = (d.includes("d1") || d.includes("d-1")) ? 5 : 8;
  else if (p === "praka") mddpReq = (d.includes("d1") || d.includes("d-1")) ? 4 : 5;
  else if (p === "pratu") mddpReq = 4;
  else if (p === "prada") mddpReq = 3;

  let computedDate = "";
  if (tmtPangkat) {
    const tmtDate = toLocalDateFromFlexible(tmtPangkat);
    if (tmtDate) {
      const eligibleDate = new Date(tmtDate);
      eligibleDate.setFullYear(tmtDate.getFullYear() + Math.floor(mddpReq));
      eligibleDate.setMonth(tmtDate.getMonth() + Math.round((mddpReq % 1) * 12));
      computedDate = `${eligibleDate.getFullYear()}-${String(eligibleDate.getMonth() + 1).padStart(2, "0")}-${String(eligibleDate.getDate()).padStart(2, "0")}`;
    }
  }

  return {
    mdpDibutuhkan: mddpReq,
    eligibleDate: computedDate,
    isTransisi: false,
    keterangan: `MDDP ${mddpReq} Tahun (Golongan Bintara/Tamtama)`
  };
}

/**
 * Helper: Calculate required MDP according to SE/9/IV/2025 & Perpang TNI No 15 Tahun 2025
 */
export function calculateRequiredMDP(pangkat: string, sumber: string, tahun: number, dikbang: string): number {
  return calculateUKPEligibilityDetails(pangkat, sumber, tahun, dikbang).mdpDibutuhkan;
}

// 7. General UKP (Usul Kenaikan Pangkat) Checker covering all ranks (Perwira, Bintara, Tamtama)
export function checkGeneralUKPEligibility(
  person: Personnel,
  ruleSet: ActiveRegulationRuleSet | undefined = activeCriteriaRuleSet
): EligibilityReport {
  const mddp = calculateMDDP(person.TMT_PANGKAT, person.TGL_LAHIR);
  const p = person.PANGKAT.trim().toLowerCase();
  const dikbang = String(person.DIKBANG || "").toLowerCase();
  const mdpInfo = calculateMDPInfo(person);

  const checklist: EligibilityReport["checklist"] = [];
  let isEligible = true;
  let requiredValue = calculateRequiredMDP(
    person.PANGKAT,
    person.SUMBER_PA || person.sumber_masuk || "",
    mdpInfo.tahunMulaiPa,
    person.DIKBANG || ""
  );
  let targetRank = "";
  
  // Calculate Target Rank
  const isPati = ["marsma", "marsda", "marsdya", "marsekal"].some(r => p.includes(r));
  const isPerwira = ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya", "marsekal"].some(r => p.includes(r));
  
  if (isPati) {
    requiredValue = 0;
  }

  if (isPerwira) {
    if (p.includes("letda")) {
      targetRank = "Lettu";
    } else if (p.includes("lettu")) {
      targetRank = "Kapten";
    } else if (p.includes("kapten")) {
      targetRank = "Mayor";
    } else if (p.includes("mayor")) {
      targetRank = "Letkol";
    } else if (p.includes("letkol")) {
      targetRank = "Kolonel";
    } else if (p.includes("kolonel")) {
      targetRank = "Marsma";
    } else if (p.includes("marsma")) {
      targetRank = "Marsda";
    } else if (p.includes("marsda")) {
      targetRank = "Marsdya";
    } else if (p.includes("marsdya")) {
      targetRank = "Marsekal";
    } else if (p.includes("marsekal")) {
      targetRank = "Marsekal Besar / Kehormatan";
    } else {
      targetRank = "Setingkat Lebih Tinggi";
    }
  } else {
    // Non Perwira (Bintara & Tamtama)
    if (p === "peltu") {
      targetRank = "Letda (UKP)";
    } else if (p === "pelda") {
      targetRank = "Peltu";
    } else if (p === "serma") {
      targetRank = "Pelda";
    } else if (p === "serka") {
      targetRank = "Serma";
    } else if (p === "sertu") {
      targetRank = "Serka";
    } else if (p === "serda") {
      targetRank = "Sertu";
    } else if (p === "kopka") {
      targetRank = "Serda (UKP)";
    } else if (p === "koptu") {
      targetRank = "Kopka";
    } else if (p === "kopda") {
      targetRank = "Koptu";
    } else if (p === "praka") {
      targetRank = "Kopda";
    } else if (p === "pratu") {
      targetRank = "Praka";
    } else if (p === "prada") {
      targetRank = "Pratu";
    } else {
      targetRank = "Setingkat Lebih Tinggi";
    }
  }

  if (isPati) {
    // Kenaikan pangkat Perwira Tinggi (Pati): 0 Tahun (Berdasarkan Jabatan)
    checklist.push({
      label: "Masa Dinas Perwira Tinggi (Pati)",
      status: "pass",
      value: "0 Tahun",
      required: "0 Tahun (Kenaikan Pangkat Berdasarkan Jabatan)"
    });
  } else if (isPerwira) {
    // For Perwira, eligibility is based on Masa Dinas Perwira (MDP) according to SE/9/IV/2025
    if (!mdpInfo.hasValidTmt || mdpInfo.years === null) {
      checklist.push({
        label: "Masa Dinas Perwira (MDP) - SE/9/IV/2025",
        status: "warning",
        statusLabel: "Perlu Cek Berkas",
        value: "- (Belum ada TMT Perwira)",
        required: `Lengkapi TMT Perwira / TMT Letda / Tahun Lulus (Min ${requiredValue} Thn)`
      });
      isEligible = false;
    } else {
      const ukpDetail = calculateUKPEligibilityDetails(
        person.PANGKAT,
        person.SUMBER_PA || person.sumber_masuk || "",
        mdpInfo.tahunMulaiPa,
        person.DIKBANG || "",
        person.TMT_PANGKAT
      );
      const reqMdp = ukpDetail.mdpDibutuhkan;
      const isMdpValid = mdpInfo.years >= reqMdp;

      checklist.push({
        label: "Masa Dinas Perwira (MDP) - SE/9/IV/2025",
        status: isMdpValid ? "pass" : "fail",
        value: `${mdpInfo.displayText} (${ukpDetail.keterangan})`,
        required: `Minimal ${reqMdp} Tahun (TMT Eligible: ${ukpDetail.eligibleDate || "-"})`
      });
      if (!isMdpValid) isEligible = false;
    }

    // Poin 3.a SE/9/IV/2025: MDDP Perwira Letda s.d. Kolonel minimal 1 tahun (2 periode)
    const isMddpValid = mddp >= 1.0;
    checklist.push({
      label: "Masa Dinas Dalam Pangkat (MDDP) Perwira",
      status: isMddpValid ? "pass" : "fail",
      value: `${mddp} Tahun`,
      required: "Minimal 1.0 Tahun (2 Periode) - SE/9/IV/2025 Poin 3.a"
    });
    if (!isMddpValid) isEligible = false;
  } else {
    // For Bintara & Tamtama, eligibility is based on Masa Dinas Dalam Pangkat (MDDP)
    const isMddpValid = mddp >= requiredValue;
    checklist.push({
      label: "Masa Dinas Dalam Pangkat (MDDP)",
      status: isMddpValid ? "pass" : "fail",
      value: `${mddp} Tahun`,
      required: `Minimal ${requiredValue} Tahun`
    });
    if (!isMddpValid) isEligible = false;
  }

  if (isPerwira) {
    if (p === "kapten") {
      const hasSekkau = dikbang.includes("sekkau") || dikbang.includes("setingkat");
      checklist.push({
        label: "Pendidikan Pengembangan Spesialisasi (Sekkau)",
        status: hasSekkau ? "pass" : "warning",
        value: person.DIKBANG || "Belum Ada",
        required: "Sekkau / Setingkat (Untuk syarat murni UKP 8 Tahun)"
      });
    } else if (p === "mayor") {
      const hasSeskoau = dikbang.includes("seskoau");
      checklist.push({
        label: "Pendidikan Pengembangan Umum (Seskoau)",
        status: hasSeskoau ? "pass" : "warning",
        value: person.DIKBANG || "Belum Ada",
        required: "Seskoau (Untuk syarat murni UKP 14 Tahun)"
      });
    } else if (p === "letkol") {
      const hasSeskoau = dikbang.includes("seskoau");
      checklist.push({
        label: "Pendidikan Seskoau / Setingkat",
        status: hasSeskoau ? "pass" : "warning",
        value: person.DIKBANG || "Belum Ada",
        required: "Seskoau (Untuk syarat murni UKP 17 Tahun)"
      });
    } else if (p === "kolonel") {
      const hasSeskoTni = dikbang.includes("sesko tni") || dikbang.includes("seskotni");
      checklist.push({
        label: "Pendidikan Sesko TNI",
        status: hasSeskoTni ? "pass" : "warning",
        value: person.DIKBANG || "Belum Ada",
        required: "Sesko TNI (Untuk syarat murni UKP 21 Tahun)"
      });
    } else if (isPati) {
      checklist.push({
        label: "Kualifikasi Perwira Tinggi (Pati)",
        status: "pass",
        value: person.DIKBANG || "Memenuhi Kualifikasi",
        required: "0 Tahun Masa Dinas (Kenaikan Pangkat Berdasarkan Jabatan)"
      });
    }
  }

  const parsedTglUkp = parseFlexibleDate(person.TGL_LAHIR, { context: "birth_date" });
  const effectivePensiunIso =
    parseFlexibleDate(person.TGL_PENSIUN, { context: "pensiun" }) ||
    (parsedTglUkp ? calculateBUPAndPensionDate(parsedTglUkp, person.PANGKAT, ruleSet).tglPensiun : "");
  if (effectivePensiunIso) {
    const pensiunDate = toLocalDateFromFlexible(effectivePensiunIso, { context: "pensiun" });
    const now = new Date();
    if (pensiunDate) {
      const remainsActive = pensiunDate > now;
      checklist.push({
        label: "Status Dinas Aktif",
        status: remainsActive ? "pass" : "fail",
        value: effectivePensiunIso,
        required: "Aktif sebelum TMT Pensiun"
      });
      if (!remainsActive) isEligible = false;
    }
  }

  // Verifikasi Berkas Administrasi: Tempat, Tanggal Lahir (TTL) & Usia
  const birthPlaceUkp = person.TEMPAT_LAHIR || person.TMP_LAHIR || "";
  const ttlUkp = [birthPlaceUkp, parsedTglUkp || person.TGL_LAHIR].filter(Boolean).join(", ");
  const ageInfoUkp = getSafeBirthAge(person.TGL_LAHIR);
  checklist.push({
    label: "Kelengkapan Berkas Tempat, Tanggal Lahir (TTL) & Usia",
    status: ageInfoUkp.isValid ? "pass" : "warning",
    statusLabel: ageInfoUkp.isValid
      ? birthPlaceUkp
        ? "LULUS"
        : "LULUS (Tempat lahir belum diisi)"
      : "DITINJAU",
    value: ageInfoUkp.isValid
      ? birthPlaceUkp
        ? `${ttlUkp} (${ageInfoUkp.shortLabel})`
        : `${parsedTglUkp || person.TGL_LAHIR} (${ageInfoUkp.shortLabel}) · Tempat lahir belum diisi`
      : ttlUkp
        ? `${ttlUkp} (Data Tgl Lahir tidak valid)`
        : "- (Data sumber kosong)",
    required: "Data Tanggal Lahir & Usia Terverifikasi Valid",
  });

  return {
    isEligible,
    criteriaName: `KELAYAKAN UKP: ${person.PANGKAT.toUpperCase()} ➔ ${targetRank.toUpperCase()}`,
    checklist,
    details: isEligible 
      ? (isPati
          ? `Telah memenuhi syarat kenaikan pangkat Perwira Tinggi (0 Tahun) dari ${person.PANGKAT.toUpperCase()} ke ${targetRank.toUpperCase()} berdasarkan penetapan/pengangkatan jabatan struktural Pati.`
          : `Telah memenuhi persyaratan administratif Masa Dinas Perwira (MDP) setingkat di atasnya yaitu pangkat ${targetRank}.`)
      : `Belum memenuhi persyaratan administratif ${isPerwira ? "Masa Dinas Perwira (MDP)" : "Masa Dinas Dalam Pangkat (MDDP)"} untuk kenaikan pangkat ke ${targetRank}.`
  };
}

/**
 * Memeriksa apakah personel memiliki status kelulusan pendidikan strategis Sesko TNI di datanya
 */
export function isLulusanSeskoTNI(person: any): boolean {
  if (!person) return false;
  if (person.isSeskoTni === true) return true;
  const dikbangumStr = Array.isArray(person.dikbangum) ? person.dikbangum.join(" ") : String(person.dikbangum || "");
  const fields = [
    person.DIKBANG,
    person.DIKMILTI,
    person.DIKBANGUM,
    dikbangumStr,
    person.TRAINING,
    person["KURSUS / DIKLAT"],
    person.STATUS_KELULUSAN
  ];
  const combined = fields.filter(Boolean).join(" ").toLowerCase();
  return (
    combined.includes("sesko tni") ||
    combined.includes("seskotni") ||
    combined.includes("sesko-tni")
  );
}

/**
 * Memeriksa apakah personel memiliki status kelulusan pendidikan strategis Lemhannas di datanya
 */
export function isLulusanLemhannas(person: any): boolean {
  if (!person) return false;
  if (person.isLemhannas === true) return true;
  const dikbangumStr = Array.isArray(person.dikbangum) ? person.dikbangum.join(" ") : String(person.dikbangum || "");
  const fields = [
    person.DIKBANG,
    person.DIKMILTI,
    person.DIKBANGUM,
    dikbangumStr,
    person.TRAINING,
    person["KURSUS / DIKLAT"],
    person.STATUS_KELULUSAN
  ];
  const combined = fields.filter(Boolean).join(" ").toLowerCase();
  return (
    combined.includes("lemhannas") ||
    combined.includes("lemhanas") ||
    combined.includes("ppra") ||
    combined.includes("ppsa")
  );
}

