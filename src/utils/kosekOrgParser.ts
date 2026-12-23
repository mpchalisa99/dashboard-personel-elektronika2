import { Personnel } from "../mockData";

export interface KosekMetadata {
  id: string; // "Kosek I", "Kosek II", "Kosek III", "Kosek IV"
  number: string; // "I", "II", "III", "IV"
  code: string; // "K-1", "K-2", "K-3", "K-4"
  name: string;
  lokasi: string;
  kotama: string;
  kotas: string;
  pangkalan: string;
  kota: string;
}

export const KOSEK_METADATA_LIST: KosekMetadata[] = [
  {
    id: "Kosek I",
    number: "I",
    code: "K-1",
    name: "Komando Sektor I",
    lokasi: "Medan, Sumatera Utara",
    kota: "Medan",
    pangkalan: "Lanud Soewondo",
    kotama: "Koopudnas",
    kotas: "Koopsau",
  },
  {
    id: "Kosek II",
    number: "II",
    code: "K-2",
    name: "Komando Sektor II",
    lokasi: "Makassar, Sulawesi Selatan",
    kota: "Makassar",
    pangkalan: "Lanud Sultan Hasanuddin",
    kotama: "Koopudnas",
    kotas: "Koopsau",
  },
  {
    id: "Kosek III",
    number: "III",
    code: "K-3",
    name: "Komando Sektor III",
    lokasi: "Biak Numfor, Papua",
    kota: "Biak",
    pangkalan: "Lanud Manuhua",
    kotama: "Koopudnas",
    kotas: "Koopsau",
  },
  {
    id: "Kosek IV",
    number: "IV",
    code: "K-4",
    name: "Komando Sektor IV",
    lokasi: "Halim Perdanakusuma, DKI Jakarta",
    kota: "Jakarta",
    pangkalan: "Lanud Halim Perdanakusuma",
    kotama: "Koopudnas",
    kotas: "Koopsau",
  },
];

export interface MakosekOfficials {
  // Jajaran Staf Komlek (Skomlek Kosek / Askomlek Kosek)
  askomlek: Personnel | null;
  pabandyaOps: Personnel | null;
  pabandyaHar: Personnel | null;
  pabandaOps: Personnel | null;
  pabandaHar: Personnel | null;
  kaurtu: Personnel | null;

  // Jajaran Satuan Komunikasi dan Elektronika (Satkomlek Kosek)
  dansatkomlek: Personnel | null;
  kasiopsSatkomlek: Personnel | null;
  kasiharSatkomlek: Personnel | null;
}

export interface PosekOfficials {
  // Pimpinan Posek
  kaposek: Personnel | null;

  // Jajaran Seksi Operasi (Siops Posek)
  kasiops: Personnel | null;
  kasubsiGci: Personnel | null;
  kasubsiIdent: Personnel | null;
  kasubsiJianta: Personnel | null;
  kasubsiFilter: Personnel | null;
  kasubsiOpskomp: Personnel | null;

  // Jajaran Seksi Pemeliharaan (Sihar Posek)
  kasihar: Personnel | null;
  kasubsiHarKom: Personnel | null;
  kasubsiHarKomp: Personnel | null;
}

export function getKosekNumber(unitOrKosekName: string): string {
  const s = unitOrKosekName.toUpperCase();
  if (/\b(IV|4|IKN)\b/.test(s)) return "IV";
  if (/\b(III|3)\b/.test(s)) return "III";
  if (/\b(II|2)\b/.test(s)) return "II";
  if (/\b(I|1)\b/.test(s)) return "I";
  return "I";
}

export function getRankScore(pangkatStr: string): number {
  const p = (pangkatStr || "").toLowerCase();
  if (p.includes("marsekal") || p.includes("mars")) return 100;
  if (p.includes("kolonel") || p.includes("kol")) return 90;
  if (p.includes("letkol")) return 85;
  if (p.includes("mayor")) return 80;
  if (p.includes("kapten") || p.includes("kpt")) return 70;
  if (p.includes("lettu")) return 60;
  if (p.includes("letda")) return 50;
  if (p.includes("peltu") || p.includes("pelda")) return 40;
  if (p.includes("serma") || p.includes("serka")) return 30;
  if (p.includes("sertu") || p.includes("serda")) return 20;
  return 10;
}

export function getStrictKosekRegex(kosekNum: string): RegExp {
  if (kosekNum === "IV") {
    return /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:iv\b|4\b|ikn\b)/i;
  } else if (kosekNum === "III") {
    return /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:iii\b|3\b)/i;
  } else if (kosekNum === "II") {
    return /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:ii\b|2\b)/i;
  } else {
    // Kosek I: must explicitly match 'i' or '1' as whole word, not followed by i/v
    return /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:i\b|1\b)/i;
  }
}

/**
 * Filter personnel belonging strictly to a specific Kosek and sub-unit type
 */
export function filterKosekPersonnel(
  kosekNum: string,
  unitType: "makosek" | "posek" | "all",
  allPersonnel: Personnel[]
): Personnel[] {
  const kRegex = getStrictKosekRegex(kosekNum);
  const targetKotas = `Kosek ${kosekNum}`.toLowerCase();
  const targetMako = `Makosek ${kosekNum}`.toLowerCase();
  const targetPosek = `Posek ${kosekNum}`.toLowerCase();

  return allPersonnel.filter((p) => {
    const s = (p.SATUAN || "").trim().toLowerCase();
    const j = (p.JABATAN || "").trim().toLowerCase();
    const k = (p.KOTAS || "").trim().toLowerCase();
    const combined = `${s} ${j} ${k}`;

    // Exclude Satrad and Satrudal (they have their own organigram)
    if (combined.includes("satrad") || combined.includes("satrudal")) {
      return false;
    }

    // Exclude personnel that explicitly belong to a different Kosek
    const otherNums = ["IV", "III", "II", "I"].filter((n) => n !== kosekNum);
    for (const otherNum of otherNums) {
      if (k === `kosek ${otherNum.toLowerCase()}`) return false;
      if (s === `kosek ${otherNum.toLowerCase()}`) return false;
      if (s === `makosek ${otherNum.toLowerCase()}` || s === `posek ${otherNum.toLowerCase()}`) {
        return false;
      }
    }

    const matches =
      k === targetKotas ||
      s === targetKotas ||
      s === targetMako ||
      s === targetPosek ||
      kRegex.test(combined);

    if (!matches) return false;

    // Double check that the JABATAN does not belong to another Kosek
    for (const otherNum of otherNums) {
      const otherRegex = getStrictKosekRegex(otherNum);
      if (otherRegex.test(j) && !kRegex.test(j)) {
        return false;
      }
    }

    const isPosek = s.includes("posek") || j.includes("posek");

    if (unitType === "posek") {
      return isPosek;
    }

    if (unitType === "makosek") {
      return !isPosek;
    }

    // "all" = both Makosek and Posek
    return true;
  });
}

/**
 * Parse key leadership & officials for Makosek (Jajaran Askomlek & Satkomlek Kosek)
 */
export function parseMakosekOfficials(
  kosekNum: string,
  personnelList: Personnel[]
): MakosekOfficials {
  const pool = filterKosekPersonnel(kosekNum, "makosek", personnelList);
  const kRegex = getStrictKosekRegex(kosekNum);

  const candidates: Record<keyof MakosekOfficials, { person: Personnel; score: number }[]> = {
    askomlek: [],
    pabandyaOps: [],
    pabandyaHar: [],
    pabandaOps: [],
    pabandaHar: [],
    kaurtu: [],
    dansatkomlek: [],
    kasiopsSatkomlek: [],
    kasiharSatkomlek: [],
  };

  pool.forEach((p) => {
    const j = (p.JABATAN || "").toUpperCase();
    const rankScore = getRankScore(p.PANGKAT);
    const mentionsThisKosek = kRegex.test(j);

    // 1. ASKOMLEK KOSEK (MUST strictly match this Kosek)
    if (j.includes("ASKOMLEK") || j.includes("ASISTEN KOMUNIKASI")) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.askomlek.push({ person: p, score });
    }

    // 2. PABANDYA OPSKOMLEK SKOMLEK
    if (
      (j.includes("PABANDYAOPSKOMLEK") || (j.includes("PABANDYA") && j.includes("OPSKOMLEK"))) &&
      !j.includes("SOPS")
    ) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.pabandyaOps.push({ person: p, score });
    }

    // 3. PABANDYA HARKOMLEK SKOMLEK
    if (
      j.includes("PABANDYAHARKOMLEK") ||
      (j.includes("PABANDYA") && j.includes("HARKOMLEK") && !j.includes("KOPASGAT"))
    ) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.pabandyaHar.push({ person: p, score });
    }

    // 4. PABANDA OPSKOMLEKSISTA SKOMLEK
    if (
      j.includes("PABANDAOPSKOMLEKSISTA") ||
      (j.includes("PABANDA") && j.includes("OPSKOMLEK") && !j.includes("PABANDYA"))
    ) {
      let score = 90 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.pabandaOps.push({ person: p, score });
    }

    // 5. PABANDA HARKOMLEKSISTA SKOMLEK
    if (
      j.includes("PABANDAHARKOMLEKSISTA") ||
      (j.includes("PABANDA") && j.includes("HARKOMLEK") && !j.includes("PABANDYA"))
    ) {
      let score = 90 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.pabandaHar.push({ person: p, score });
    }

    // 6. KAURTU SKOMLEK KOSEK
    if (j.includes("KAURTU") && j.includes("SKOMLEK")) {
      let score = 90 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kaurtu.push({ person: p, score });
    } else if (j.includes("KAURTU") && !j.includes("SOPS") && !j.includes("SLOG")) {
      let score = 60 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kaurtu.push({ person: p, score });
    }

    // 7. DANSATKOMLEK KOSEK
    if (j.includes("DANSATKOMLEK") || (j.includes("KOMANDAN") && j.includes("SATKOMLEK"))) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.dansatkomlek.push({ person: p, score });
    }

    // 8. KASIOPS SATKOMLEK KOSEK
    if (j.includes("SATKOMLEK") && (j.includes("KASIOPS") || j.includes("KASIOPSKOMLEK"))) {
      let score = 90 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasiopsSatkomlek.push({ person: p, score });
    }

    // 9. KASIHAR SATKOMLEK KOSEK
    if (j.includes("SATKOMLEK") && (j.includes("KASIHAR") || j.includes("KASIHARKOMLEK"))) {
      let score = 90 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasiharSatkomlek.push({ person: p, score });
    }
  });

  const pickBest = (key: keyof MakosekOfficials): Personnel | null => {
    const list = candidates[key];
    if (!list || list.length === 0) return null;
    list.sort((a, b) => b.score - a.score);
    return list[0].person;
  };

  return {
    askomlek: pickBest("askomlek"),
    pabandyaOps: pickBest("pabandyaOps"),
    pabandyaHar: pickBest("pabandyaHar"),
    pabandaOps: pickBest("pabandaOps"),
    pabandaHar: pickBest("pabandaHar"),
    kaurtu: pickBest("kaurtu"),
    dansatkomlek: pickBest("dansatkomlek"),
    kasiopsSatkomlek: pickBest("kasiopsSatkomlek"),
    kasiharSatkomlek: pickBest("kasiharSatkomlek"),
  };
}

/**
 * Parse key leadership & officials for Posek (Siops Posek & Sihar Posek)
 */
export function parsePosekOfficials(
  kosekNum: string,
  personnelList: Personnel[]
): PosekOfficials {
  const pool = filterKosekPersonnel(kosekNum, "posek", personnelList);
  const kRegex = getStrictKosekRegex(kosekNum);

  const candidates: Record<keyof PosekOfficials, { person: Personnel; score: number }[]> = {
    kaposek: [],
    kasiops: [],
    kasubsiGci: [],
    kasubsiIdent: [],
    kasubsiJianta: [],
    kasubsiFilter: [],
    kasubsiOpskomp: [],
    kasihar: [],
    kasubsiHarKom: [],
    kasubsiHarKomp: [],
  };

  pool.forEach((p) => {
    const j = (p.JABATAN || "").toUpperCase();
    const rankScore = getRankScore(p.PANGKAT);
    const mentionsThisKosek = kRegex.test(j);

    // 1. KAPOSEK
    if (j.includes("KAPOSEK") || j.includes("KEPALA POSEK")) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kaposek.push({ person: p, score });
    }

    // 2. KASIOPS POSEK
    if (j.includes("KASIOPS POSEK") || (j.includes("KASIOPS") && j.includes("POSEK"))) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasiops.push({ person: p, score });
    }

    // 3. KASUBSI GCI SIOPS POSEK
    if (j.includes("GCI")) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiGci.push({ person: p, score });
    }

    // 4. KASUBSI IDENT SIOPS POSEK
    if (j.includes("IDENT")) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiIdent.push({ person: p, score });
    }

    // 5. KASUBSI JIANTA SIOPS POSEK
    if (j.includes("JIANTA")) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiJianta.push({ person: p, score });
    }

    // 6. KASUBSI FILTER SIOPS POSEK
    if (j.includes("FILTER")) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiFilter.push({ person: p, score });
    }

    // 7. KASUBSI OPSKOMP / OPSKOM SIOPS POSEK
    if (
      (j.includes("KASUBSIOPSKOM") || j.includes("KASUBSIOPSKOMP") || j.includes("OPSKOMP") || (j.includes("OPSKOM") && j.includes("POSEK"))) &&
      !j.includes("PABANDYA") &&
      !j.includes("PABANDA")
    ) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiOpskomp.push({ person: p, score });
    }

    // 8. KASIHAR POSEK
    if (j.includes("KASIHAR POSEK") || (j.includes("KASIHAR") && j.includes("POSEK") && !j.includes("SATKOMLEK"))) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasihar.push({ person: p, score });
    }

    // 9. KASUBSI HARKOMLEK SIHAR POSEK
    if (
      (j.includes("KASUBSIHARKOMLEK") || j.includes("KASUBSIHARKOMPLEK") || (j.includes("HARKOMLEK") && j.includes("POSEK"))) &&
      !j.includes("SATKOMLEK") &&
      !j.includes("HARKOMP")
    ) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiHarKom.push({ person: p, score });
    }

    // 10. KASUBSI HARKOMP SIHAR POSEK
    if (
      j.includes("KASUBSIHARKOMP") ||
      (j.includes("HARKOMP") && j.includes("POSEK"))
    ) {
      let score = 100 + rankScore;
      if (mentionsThisKosek) score += 50;
      candidates.kasubsiHarKomp.push({ person: p, score });
    }
  });

  const pickBest = (key: keyof PosekOfficials): Personnel | null => {
    const list = candidates[key];
    if (!list || list.length === 0) return null;
    list.sort((a, b) => b.score - a.score);
    return list[0].person;
  };

  return {
    kaposek: pickBest("kaposek"),
    kasiops: pickBest("kasiops"),
    kasubsiGci: pickBest("kasubsiGci"),
    kasubsiIdent: pickBest("kasubsiIdent"),
    kasubsiJianta: pickBest("kasubsiJianta"),
    kasubsiFilter: pickBest("kasubsiFilter"),
    kasubsiOpskomp: pickBest("kasubsiOpskomp"),
    kasihar: pickBest("kasihar"),
    kasubsiHarKom: pickBest("kasubsiHarKom"),
    kasubsiHarKomp: pickBest("kasubsiHarKomp"),
  };
}
