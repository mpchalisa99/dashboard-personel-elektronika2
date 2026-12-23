import { Personnel } from "../mockData";

export type KosekUnitType = "satrad" | "makosek" | "posek";

export interface SatradMetadata {
  id: string;
  name: string;
  code: string;
  lokasi: string;
  kosek: string;
  kotama: string;
  type?: KosekUnitType;
}

export interface KosekUnitMetadata extends SatradMetadata {
  type: KosekUnitType;
  roleDesc?: string;
}

export const MAKOSEK_LIST: KosekUnitMetadata[] = [
  { id: "Makosek I", name: "Makosek I", code: "Mks1", lokasi: "Medan, Sumatera Utara", kosek: "Kosek I", kotama: "Koopsud I", type: "makosek", roleDesc: "Markas Komando Sektor I (Skomlek / Askomlek)" },
  { id: "Makosek II", name: "Makosek II", code: "Mks2", lokasi: "Makassar, Sulawesi Selatan", kosek: "Kosek II", kotama: "Koopsud II", type: "makosek", roleDesc: "Markas Komando Sektor II (Skomlek / Askomlek)" },
  { id: "Makosek III", name: "Makosek III", code: "Mks3", lokasi: "Biak, Papua", kosek: "Kosek III", kotama: "Koopsud III", type: "makosek", roleDesc: "Markas Komando Sektor III (Skomlek / Askomlek)" },
  { id: "Makosek IV", name: "Makosek IV", code: "Mks4", lokasi: "Halim Perdanakusuma, Jakarta Timur", kosek: "Kosek IV", kotama: "Koopsudnas", type: "makosek", roleDesc: "Markas Komando Sektor IV (Skomlek / Askomlek)" },
];

export const POSEK_LIST: KosekUnitMetadata[] = [
  { id: "Posek I", name: "Posek I", code: "Psk1", lokasi: "Medan, Sumatera Utara", kosek: "Kosek I", kotama: "Koopsud I", type: "posek", roleDesc: "Pos Operasi Sektor I (Pusat Komando Hanud Sektor)" },
  { id: "Posek II", name: "Posek II", code: "Psk2", lokasi: "Makassar, Sulawesi Selatan", kosek: "Kosek II", kotama: "Koopsud II", type: "posek", roleDesc: "Pos Operasi Sektor II (Pusat Komando Hanud Sektor)" },
  { id: "Posek III", name: "Posek III", code: "Psk3", lokasi: "Biak, Papua", kosek: "Kosek III", kotama: "Koopsud III", type: "posek", roleDesc: "Pos Operasi Sektor III (Pusat Komando Hanud Sektor)" },
  { id: "Posek IV", name: "Posek IV", code: "Psk4", lokasi: "Halim Perdanakusuma, Jakarta Timur", kosek: "Kosek IV", kotama: "Koopsudnas", type: "posek", roleDesc: "Pos Operasi Sektor IV (Pusat Komando Hanud Sektor)" },
];

export const SATRAD_LIST: SatradMetadata[] = [
  // Kosek I
  { id: "Satrad 101", name: "Satrad 101", code: "Sab", lokasi: "Sabang, Aceh", kosek: "Kosek I", kotama: "Koopsud I", type: "satrad" },
  { id: "Satrad 102", name: "Satrad 102", code: "Lse", lokasi: "Lhokseumawe, Aceh", kosek: "Kosek I", kotama: "Koopsud I", type: "satrad" },
  { id: "Satrad 103", name: "Satrad 103", code: "Sbg", lokasi: "Sibolga, Sumatera Utara", kosek: "Kosek I", kotama: "Koopsud I", type: "satrad" },
  { id: "Satrad 104", name: "Satrad 104", code: "Dmi", lokasi: "Dumai, Riau", kosek: "Kosek I", kotama: "Koopsud I", type: "satrad" },
  { id: "Satrad 106", name: "Satrad 106", code: "Tpi", lokasi: "Tanjung Pinang, Kep. Riau", kosek: "Kosek I", kotama: "Koopsud I", type: "satrad" },

  // Kosek II
  { id: "Satrad 201", name: "Satrad 201", code: "Rni", lokasi: "Ranai, Natuna", kosek: "Kosek II", kotama: "Koopsud II", type: "satrad" },
  { id: "Satrad 204", name: "Satrad 204", code: "Trk", lokasi: "Tarakan, Kalimantan Utara", kosek: "Kosek II", kotama: "Koopsud II", type: "satrad" },
  { id: "Satrad 205", name: "Satrad 205", code: "Bpp", lokasi: "Balikpapan, Kalimantan Timur", kosek: "Kosek II", kotama: "Koopsud II", type: "satrad" },
  { id: "Satrad 207", name: "Satrad 207", code: "Kwd", lokasi: "Kwandang, Gorontalo", kosek: "Kosek II", kotama: "Koopsud II", type: "satrad" },

  // Kosek III
  { id: "Satrad 301", name: "Satrad 301", code: "Tjw", lokasi: "Tanjung Warari, Biak", kosek: "Kosek III", kotama: "Koopsud III", type: "satrad" },
  { id: "Satrad 302", name: "Satrad 302", code: "Tmi", lokasi: "Timika, Papua", kosek: "Kosek III", kotama: "Koopsud III", type: "satrad" },
  { id: "Satrad 303", name: "Satrad 303", code: "Mre", lokasi: "Merauke, Papua Selatan", kosek: "Kosek III", kotama: "Koopsud III", type: "satrad" },
  { id: "Satrad 308", name: "Satrad 308", code: "Smi", lokasi: "Saumlaki, Maluku Tenggara", kosek: "Kosek III", kotama: "Koopsud III", type: "satrad" },
  { id: "Satrad 309", name: "Satrad 309", code: "Brn", lokasi: "Bula / Seram, Maluku", kosek: "Kosek III", kotama: "Koopsud III", type: "satrad" },

  // Kosek IV
  { id: "Satrad 401", name: "Satrad 401", code: "Tkt", lokasi: "Tanjung Kait, Banten", kosek: "Kosek IV", kotama: "Koopsudnas", type: "satrad" },
  { id: "Satrad 402", name: "Satrad 402", code: "Cbl", lokasi: "Cibalimbing, Sukabumi", kosek: "Kosek IV", kotama: "Koopsudnas", type: "satrad" },
  { id: "Satrad 403", name: "Satrad 403", code: "Tga", lokasi: "Tegal, Jawa Tengah", kosek: "Kosek IV", kotama: "Koopsudnas", type: "satrad" },
  { id: "Satrad 404", name: "Satrad 404", code: "Cgt", lokasi: "Congot, Kulon Progo, DIY", kosek: "Kosek IV", kotama: "Koopsudnas", type: "satrad" },
  { id: "Satrad 405", name: "Satrad 405", code: "Plo", lokasi: "Ploso, Jombang, Jawa Timur", kosek: "Kosek IV", kotama: "Koopsudnas", type: "satrad" },
  { id: "Satrad 406", name: "Satrad 406", code: "Nli", lokasi: "Ngliyep, Malang, Jawa Timur", kosek: "Kosek IV", kotama: "Koopsudnas", type: "satrad" }
];

export interface KosekHierarchyItem {
  kosekName: string;
  lokasi: string;
  kotama: string;
  makosek: KosekUnitMetadata;
  posek: KosekUnitMetadata;
  satrads: SatradMetadata[];
}

export const KOSEK_HIERARCHY: KosekHierarchyItem[] = [
  {
    kosekName: "Kosek I",
    lokasi: "Medan, Sumatera Utara",
    kotama: "Koopsud I",
    makosek: MAKOSEK_LIST[0],
    posek: POSEK_LIST[0],
    satrads: SATRAD_LIST.filter(s => s.kosek === "Kosek I")
  },
  {
    kosekName: "Kosek II",
    lokasi: "Makassar, Sulawesi Selatan",
    kotama: "Koopsud II",
    makosek: MAKOSEK_LIST[1],
    posek: POSEK_LIST[1],
    satrads: SATRAD_LIST.filter(s => s.kosek === "Kosek II")
  },
  {
    kosekName: "Kosek III",
    lokasi: "Biak, Papua",
    kotama: "Koopsud III",
    makosek: MAKOSEK_LIST[2],
    posek: POSEK_LIST[2],
    satrads: SATRAD_LIST.filter(s => s.kosek === "Kosek III")
  },
  {
    kosekName: "Kosek IV",
    lokasi: "Halim P., Jakarta Timur",
    kotama: "Koopsudnas",
    makosek: MAKOSEK_LIST[3],
    posek: POSEK_LIST[3],
    satrads: SATRAD_LIST.filter(s => s.kosek === "Kosek IV")
  }
];

export const ALL_KOSEK_UNITS: KosekUnitMetadata[] = [
  ...MAKOSEK_LIST,
  ...POSEK_LIST,
  ...(SATRAD_LIST as KosekUnitMetadata[])
];

export function isPersonnelInUnit(unitName: string, p: Personnel): boolean {
  if (!unitName || !p) return false;
  const uNorm = unitName.trim().toLowerCase();
  const s = String(p.SATUAN || "").toLowerCase();
  const j = String(p.JABATAN || "").toLowerCase();
  const k = String(p.KOTAS || "").toLowerCase();
  const kt = String(p.KOTAMA || "").toLowerCase();
  const full = `${s} ${j} ${k} ${kt}`.toLowerCase();

  const isSatrad = s.includes("satrad") || j.includes("satrad") || s.includes("satrudal") || j.includes("satrudal");
  const isPosek = s.includes("posek") || j.includes("posek");

  // Makosek (Markas Komando Sektor)
  if (uNorm.startsWith("makosek") || uNorm.startsWith("mako kosek")) {
    if (isSatrad || isPosek) return false;
    
    const isKosekRelated = s.includes("kosek") || j.includes("kosek") || k.includes("kosek") || s.includes("mako");
    if (!isKosekRelated) return false;

    if (uNorm.includes("iv") || uNorm.includes("4")) {
      return s.includes("kosek iv") || s.includes("kosek 4") || s.includes("jkt") || s.includes("ikn") || full.includes("halim") || full.includes("jakarta") || s === "kosek iv";
    }
    if (uNorm.includes("iii") || uNorm.includes("3")) {
      return (s.includes("kosek iii") || s.includes("kosek 3") || s.includes("bik") || full.includes("biak") || s === "kosek iii") && !s.includes("mdn");
    }
    if (uNorm.includes("ii") || uNorm.includes("2")) {
      return s.includes("kosek ii") || s.includes("kosek 2") || s.includes("mks") || full.includes("makassar") || s === "kosek ii";
    }
    // Makosek I
    return (s.includes("kosek i") || s.includes("kosek 1") || s.includes("mdn") || full.includes("medan") || s === "kosek i") && !s.includes("kosek iv") && !s.includes("kosek ii") && !s.includes("kosek iii");
  }

  // Posek (Pos Operasi Sektor)
  if (uNorm.startsWith("posek")) {
    if (!isPosek) return false;
    if (uNorm.includes("iv") || uNorm.includes("4")) {
      return j.includes("jkt") || j.includes("ikn") || full.includes("jakarta") || full.includes("halim") || full.includes("kosek iv") || full.includes("kosek 4") || (j.includes("hanudnas i") && j.includes("jkt"));
    }
    if (uNorm.includes("iii") || uNorm.includes("3")) {
      return (j.includes("bik") || full.includes("biak") || full.includes("kosek iii") || full.includes("kosek 3")) && !j.includes("mdn");
    }
    if (uNorm.includes("ii") || uNorm.includes("2")) {
      return j.includes("mks") || full.includes("makassar") || full.includes("kosek ii") || full.includes("kosek 2");
    }
    // Posek I
    return j.includes("mdn") || full.includes("medan") || full.includes("kosek i") || full.includes("kosek 1") || (j.includes("hanudnas iii") && j.includes("mdn"));
  }

  // Satrad matching
  if (s === uNorm || s.includes(uNorm)) return true;
  const num = uNorm.match(/\d+/);
  if (num && (s.includes(num[0]) || j.includes(num[0])) && isSatrad) {
    return true;
  }
  return false;
}

export function filterPersonnelForUnit(unitName: string, personnelList: Personnel[]): Personnel[] {
  return personnelList.filter(p => isPersonnelInUnit(unitName, p));
}

export interface SatradOrgOfficials {
  dansatrad: Personnel | null;
  kadisops: Personnel | null;
  kadishar: Personnel | null;
  kasiMatud: Personnel | null;
  kasikomPernika: Personnel | null;
  kasiAntTx: Personnel | null;
  kasiRp: Personnel | null;
  kasiKom: Personnel | null;
  kasiBantek: Personnel | null;
  kasikompDisplay: Personnel | null;
  kaurdal: Personnel | null;
  kaurtu: Personnel | null;
  kasuburBmn: Personnel | null;
  kaTb: Personnel | null;
  kalamja: Personnel | null;
  kakes: Personnel | null;
}

// Calculate rank priority score for choosing primary officials
function getRankScore(pangkatStr: string): number {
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

export function parseSatradOfficials(satradName: string, personnelList: Personnel[]): SatradOrgOfficials {
  const sNorm = satradName.trim().toLowerCase();
  const isMakosek = sNorm.startsWith("makosek");
  const isPosek = sNorm.startsWith("posek");
  
  // Filter personnel belonging to this unit using strict unit matching
  const pool = filterPersonnelForUnit(satradName, personnelList);

  const candidates: Record<keyof SatradOrgOfficials, { person: Personnel; score: number }[]> = {
    dansatrad: [],
    kadisops: [],
    kadishar: [],
    kasiMatud: [],
    kasikomPernika: [],
    kasiAntTx: [],
    kasiRp: [],
    kasiKom: [],
    kasiBantek: [],
    kasikompDisplay: [],
    kaurdal: [],
    kaurtu: [],
    kasuburBmn: [],
    kaTb: [],
    kalamja: [],
    kakes: []
  };

  pool.forEach(p => {
    const j = String(p.JABATAN || "").toUpperCase();
    const rankScore = getRankScore(String(p.PANGKAT || ""));

    if (isMakosek) {
      if (j.includes("ASKOMLEK")) {
        candidates.dansatrad.push({ person: p, score: 200 + rankScore });
      }
      if (j.includes("OPSKOMLEK") && (j.includes("BANDYA") || j.includes("PABANDYA"))) {
        candidates.kadisops.push({ person: p, score: 180 + rankScore });
      }
      if (j.includes("HARKOMLEK") && (j.includes("BANDYA") || j.includes("PABANDYA"))) {
        candidates.kadishar.push({ person: p, score: 180 + rankScore });
      }
      if (j.includes("DANSATKOMLEK")) {
        candidates.kasiMatud.push({ person: p, score: 160 + rankScore });
      }
      if (j.includes("KASIHARKOMLEK") || (j.includes("SIHAR") && j.includes("SATKOMLEK"))) {
        candidates.kasikomPernika.push({ person: p, score: 140 + rankScore });
      }
      if (j.includes("KASIOPSKOMLEK") || (j.includes("SIOPS") && j.includes("SATKOMLEK"))) {
        candidates.kasiAntTx.push({ person: p, score: 140 + rankScore });
      }
      if (j.includes("PABANDA") && j.includes("OPS")) {
        candidates.kasiRp.push({ person: p, score: 120 + rankScore });
      }
      if (j.includes("PABANDA") && j.includes("HAR")) {
        candidates.kasikompDisplay.push({ person: p, score: 120 + rankScore });
      }
      if (j.includes("KOMLEK") && !j.includes("ASKOMLEK")) {
        candidates.kasiKom.push({ person: p, score: 80 + rankScore });
      }
      if (j.includes("SISTA") || j.includes("BANTEK")) {
        candidates.kasiBantek.push({ person: p, score: 80 + rankScore });
      }
    } else if (isPosek) {
      if (j.includes("KAPOSEK")) {
        candidates.dansatrad.push({ person: p, score: 200 + rankScore });
      }
      if (j.includes("SIOPS") && (j.includes("KASIOPS") || j.includes("PS. KASIOPS") || j.includes("KEPALA SEKSI OPERASI"))) {
        candidates.kadisops.push({ person: p, score: 180 + rankScore });
      }
      if (j.includes("SIHAR") && (j.includes("KASIHAR") || j.includes("PS. KASIHAR") || j.includes("KEPALA SEKSI PEMELIHARAAN"))) {
        candidates.kadishar.push({ person: p, score: 180 + rankScore });
      }
      if (j.includes("GCI")) {
        candidates.kasiMatud.push({ person: p, score: 150 + rankScore });
      }
      if (j.includes("IDENT")) {
        candidates.kasikomPernika.push({ person: p, score: 150 + rankScore });
      }
      if (j.includes("FILTER")) {
        candidates.kasiAntTx.push({ person: p, score: 150 + rankScore });
      }
      if (j.includes("JIANTA")) {
        candidates.kasiRp.push({ person: p, score: 150 + rankScore });
      }
      if (j.includes("HARKOMP")) {
        candidates.kasikompDisplay.push({ person: p, score: 140 + rankScore });
      }
      if (j.includes("HARKOMLEK") || j.includes("HARKOMPLEK")) {
        candidates.kasiKom.push({ person: p, score: 140 + rankScore });
      }
      if (j.includes("OPERATOR") || j.includes("BAMIN") || j.includes("BA SI")) {
        candidates.kasiBantek.push({ person: p, score: 90 + rankScore });
      }
    } else {

    // 1. DANSATRAD
    if (j.includes("DANSATRAD") || j.includes("KOMANDAN SATRAD")) {
      const titleScore = j.startsWith("DANSATRAD") ? 100 : 80;
      candidates.dansatrad.push({ person: p, score: titleScore + rankScore });
    }

    // 2. KADISOPS
    if (j.includes("DISOPS") && (j.includes("KADIS") || j.includes("KEPALA DINAS"))) {
      const titleScore = j.includes("PS. KADIS") ? 80 : 100;
      candidates.kadisops.push({ person: p, score: titleScore + rankScore });
    }

    // 3. KADISHAR
    if ((j.includes("DISHAR") || j.includes("SIHAR") || j.includes("KASIHAR")) && (j.includes("KADIS") || j.includes("KEPALA DINAS") || j.includes("KASIHAR"))) {
      const titleScore = j.includes("PS. KADIS") ? 80 : 100;
      candidates.kadishar.push({ person: p, score: titleScore + rankScore });
    }

    // 4. KASI MATUD
    if (j.includes("MATUD") || j.includes("MATERIIL UDARA")) {
      let titleScore = 40;
      if (j.includes("KASIMATUD") || j.includes("KASI MATUD")) titleScore = 100;
      else if (j.includes("PS. KASIMATUD") || j.includes("PS. KASI MATUD")) titleScore = 90;
      else if (j.includes("KASUBSI")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasiMatud.push({ person: p, score: titleScore + rankScore });
    }

    // 5. KASIKOM PERNIKA
    if (j.includes("PERNIKA") || j.includes("KOMPERNIKA")) {
      let titleScore = 40;
      if (j.includes("KASIKOMPERNIKA") || j.includes("KASIKOM PERNIKA")) titleScore = 100;
      else if (j.includes("PS. KASIKOMPERNIKA") || j.includes("PS. KASIKOM PERNIKA")) titleScore = 90;
      else if (j.includes("KASUBSI")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasikomPernika.push({ person: p, score: titleScore + rankScore });
    }

    // 6. KASI ANT/TX
    if (j.includes("ANT/TX") || j.includes("ANT / TX") || (j.includes("ANT") && j.includes("TX")) || j.includes("ANTENA")) {
      let titleScore = 40;
      if (j.includes("KASI ANT/TX") || j.includes("KASI ANT")) titleScore = 100;
      else if (j.includes("PS. KASI ANT/TX") || j.includes("PS. KASI")) titleScore = 90;
      else if (j.includes("KASUBSI")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasiAntTx.push({ person: p, score: titleScore + rankScore });
    }

    // 7. KASI R/P
    if (j.includes("R/P") || j.includes("R / P") || j.includes("RADAR/P") || j.includes("RECEIVER/PROCESSOR")) {
      let titleScore = 40;
      if (j.includes("KASI R/P") || j.includes("KASI RADAR")) titleScore = 100;
      else if (j.includes("PS. KASI R/P")) titleScore = 90;
      else if (j.includes("KASUBSI")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasiRp.push({ person: p, score: titleScore + rankScore });
    }

    // 8. KASIKOMP DISPLAY
    if (j.includes("DISPLAY") || j.includes("KOMPDISPLAY") || j.includes("KOMP DISPLAY")) {
      let titleScore = 40;
      if (j.includes("KASIKOMPDISPLAY") || j.includes("KASIKOMP DISPLAY") || j.includes("KASIKOMDISPLAY")) titleScore = 100;
      else if (j.includes("PS. KASIKOMPDISPLAY")) titleScore = 90;
      else if (j.includes("KASUBSI")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasikompDisplay.push({ person: p, score: titleScore + rankScore });
    }

    // 9. KASI KOM (Must not be Pernika or Display)
    if (!j.includes("PERNIKA") && !j.includes("DISPLAY") && (j.includes("SIKOM") || j.includes("SI KOM") || j.includes("KASIKOM") || (j.includes("KOMUNIKASI") && !j.includes("DISKOMLEK")))) {
      let titleScore = 40;
      if (j.includes("KASIKOM DISHAR") || j.includes("KASIKOM SATRAD") || j.includes("KASI KOM")) titleScore = 100;
      else if (j.includes("PS. KASIKOM")) titleScore = 90;
      else if (j.includes("KASUBSIKOM") || j.includes("KASUBSI KOM")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasiKom.push({ person: p, score: titleScore + rankScore });
    }

    // 10. KASI BANTEK
    if (j.includes("BANTEK") || j.includes("BANTUAN TEKNIK") || j.includes("BANTUAN TEKNIS")) {
      let titleScore = 40;
      if (j.includes("KASIBANTEK") || j.includes("KASI BANTEK")) titleScore = 100;
      else if (j.includes("PS. KASIBANTEK")) titleScore = 90;
      else if (j.includes("KASUBSI")) titleScore = 70;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kasiBantek.push({ person: p, score: titleScore + rankScore });
    }
    }

    // 11. KAURDAL
    if (j.includes("URDAL") || j.includes("URUSAN DALAM")) {
      // Must not be subur BMN or TB if Urdal chief exists
      if (!j.includes("BMN") && !j.includes("TB")) {
        let titleScore = 40;
        if (j.includes("KAURDAL") || j.includes("KAUR DAL") || j.includes("KEPALA URUSAN DALAM")) titleScore = 100;
        else if (j.includes("PS. KAURDAL")) titleScore = 90;
        else if (j.includes("PAUR")) titleScore = 60;
        candidates.kaurdal.push({ person: p, score: titleScore + rankScore });
      }
    }

    // 12. KAURTU
    if (j.includes("URTU") || j.includes("UR TATA USAHA") || j.includes("TATA USAHA")) {
      let titleScore = 40;
      if (j.includes("KAURTU") || j.includes("KAUR TU") || j.includes("KEPALA URUSAN TATA")) titleScore = 100;
      else if (j.includes("PS. KAURTU")) titleScore = 90;
      else if (j.includes("PAUR")) titleScore = 60;
      candidates.kaurtu.push({ person: p, score: titleScore + rankScore });
    }

    // 13. KASUBUR BMN
    if (j.includes("BMN") || j.includes("SUBUR BMN") || j.includes("BARANG MILIK NEGARA")) {
      let titleScore = 40;
      if (j.includes("KASUBUR BMN") || j.includes("KASUBURBMN")) titleScore = 100;
      else if (j.includes("PS. KASUBUR BMN")) titleScore = 90;
      else if (j.includes("PAUR")) titleScore = 70;
      else if (j.includes("BA BMN")) titleScore = 50;
      candidates.kasuburBmn.push({ person: p, score: titleScore + rankScore });
    }

    // 14. KA TB
    if ((j.includes(" TB ") || j.includes("/TB") || j.includes("KA TB") || j.includes("PEMBEKALAN TB") || j.includes("URDAL TB") || j.includes("TB URDAL") || j.includes("TB SATRAD")) && !j.includes("BMN")) {
      let titleScore = 40;
      if (j.includes("KA TB") || j.includes("PS. KA TB")) titleScore = 100;
      else if (j.includes("PEMBEKALAN TB") || j.includes("TB URDAL")) titleScore = 80;
      candidates.kaTb.push({ person: p, score: titleScore + rankScore });
    }

    // 15. KALAMJA
    if (j.includes("LAMJA") || j.includes("LAMBANGJA") || j.includes("KESELAMATAN TERBANG")) {
      let titleScore = 40;
      if (j.includes("KALAMJA") || j.includes("KA LAMJA") || j.includes("KEPALA LAMJA")) titleScore = 100;
      else if (j.includes("PS. KALAMJA")) titleScore = 90;
      else if (j.includes("PAUR LAMJA") || j.includes("PERWIRA LAMJA")) titleScore = 70;
      candidates.kalamja.push({ person: p, score: titleScore + rankScore });
    }

    // 16. KAKES
    if (j.includes("KES") && (j.includes("KAKES") || j.includes("PAKES") || j.includes("KESEHATAN") || j.includes("DOKTER"))) {
      let titleScore = 40;
      if (j.includes("KAKES") || j.includes("KEPALA KESEHATAN")) titleScore = 100;
      else if (j.includes("PS. KAKES")) titleScore = 90;
      else if (j.includes("PAKES") || j.includes("DOKTER")) titleScore = 70;
      candidates.kakes.push({ person: p, score: titleScore + rankScore });
    }
  });

  // Fallback: If top leader is still unassigned and we have officers in pool, pick the highest-ranking officer
  if (candidates.dansatrad.length === 0 && pool.length > 0) {
    const sortedByRank = [...pool].sort((a, b) => getRankScore(b.PANGKAT) - getRankScore(a.PANGKAT));
    candidates.dansatrad.push({ person: sortedByRank[0], score: 50 + getRankScore(sortedByRank[0].PANGKAT) });
  }

  // Pick top candidate for each role
  const result: SatradOrgOfficials = {
    dansatrad: null,
    kadisops: null,
    kadishar: null,
    kasiMatud: null,
    kasikomPernika: null,
    kasiAntTx: null,
    kasiRp: null,
    kasiKom: null,
    kasiBantek: null,
    kasikompDisplay: null,
    kaurdal: null,
    kaurtu: null,
    kasuburBmn: null,
    kaTb: null,
    kalamja: null,
    kakes: null
  };

  (Object.keys(candidates) as Array<keyof SatradOrgOfficials>).forEach(role => {
    const list = candidates[role];
    if (list && list.length > 0) {
      list.sort((a, b) => b.score - a.score);
      result[role] = list[0].person;
    }
  });

  return result;
}
