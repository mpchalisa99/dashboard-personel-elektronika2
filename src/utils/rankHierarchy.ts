// Referensi Golongan Kepangkatan Militer TNI AU
// Golongan: Perwira (Pati, Pamen, Pama), Bintara, Tamtama
// Disertai Tanda Pangkat / Insignia resmi

export type GolonganType = "Perwira" | "Bintara" | "Tamtama";
export type SubGolonganType = 
  | "Pati" 
  | "Pamen" 
  | "Pama" 
  | "Bintara Tinggi" 
  | "Bintara" 
  | "Tamtama Kepala" 
  | "Tamtama";

export interface RankDefinition {
  id: string;
  code: string;
  fullName: string;
  altNames: string[];
  golongan: GolonganType;
  subGolongan: SubGolonganType;
  insignia: string;
  insigniaType: "bintang" | "melati" | "balok" | "garis_emas" | "sudut_emas" | "sudut_merah" | "garis_merah";
  order: number; // 1 (tertinggi) sampai 22 (terendah)
  colorTheme: {
    text: string;
    border: string;
    bg: string;
    badgeBg: string;
    hex: string;
  };
}

export const RANK_HIERARCHY: RankDefinition[] = [
  // --- KATEGORI GOLONGAN PERWIRA ---
  // Perwira Tinggi (Pati) - Tanda Pangkat Bintang
  {
    id: "marsekal",
    code: "Marsekal",
    fullName: "Marsekal",
    altNames: ["marsekal", "marsekal tni", "jenderal bintang 4"],
    golongan: "Perwira",
    subGolongan: "Pati",
    insignia: "",
    insigniaType: "bintang",
    order: 1,
    colorTheme: {
      text: "text-amber-300",
      border: "border-amber-400/50",
      bg: "bg-amber-950/40",
      badgeBg: "bg-amber-500/20 text-amber-300 border-amber-400/40",
      hex: "#fbbf24",
    },
  },
  {
    id: "marsdya",
    code: "Marsdya",
    fullName: "Marsekal Madya",
    altNames: ["marsdya", "marsekal madya", "marsdya tni"],
    golongan: "Perwira",
    subGolongan: "Pati",
    insignia: "",
    insigniaType: "bintang",
    order: 2,
    colorTheme: {
      text: "text-amber-400",
      border: "border-amber-500/50",
      bg: "bg-amber-950/30",
      badgeBg: "bg-amber-500/20 text-amber-400 border-amber-500/40",
      hex: "#f59e0b",
    },
  },
  {
    id: "marsda",
    code: "Marsda",
    fullName: "Marsekal Muda",
    altNames: ["marsda", "marsekal muda", "marsda tni"],
    golongan: "Perwira",
    subGolongan: "Pati",
    insignia: "",
    insigniaType: "bintang",
    order: 3,
    colorTheme: {
      text: "text-amber-400",
      border: "border-amber-500/40",
      bg: "bg-amber-950/30",
      badgeBg: "bg-amber-500/20 text-amber-400 border-amber-500/40",
      hex: "#f59e0b",
    },
  },
  {
    id: "marsma",
    code: "Marsma",
    fullName: "Marsekal Pertama",
    altNames: ["marsma", "marsekal pertama", "marsma tni"],
    golongan: "Perwira",
    subGolongan: "Pati",
    insignia: "",
    insigniaType: "bintang",
    order: 4,
    colorTheme: {
      text: "text-amber-400",
      border: "border-amber-500/40",
      bg: "bg-amber-950/30",
      badgeBg: "bg-amber-500/20 text-amber-400 border-amber-500/40",
      hex: "#f59e0b",
    },
  },

  // Perwira Menengah (Pamen) - Tanda Pangkat Melati
  {
    id: "kolonel",
    code: "Kolonel",
    fullName: "Kolonel",
    altNames: ["kolonel", "kol", "kolonel lek", "kolonel tni"],
    golongan: "Perwira",
    subGolongan: "Pamen",
    insignia: "",
    insigniaType: "melati",
    order: 5,
    colorTheme: {
      text: "text-yellow-400",
      border: "border-yellow-500/40",
      bg: "bg-yellow-950/20",
      badgeBg: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
      hex: "#eab308",
    },
  },
  {
    id: "letkol",
    code: "Letkol",
    fullName: "Letnan Kolonel",
    altNames: ["letkol", "letnan kolonel", "letkol lek"],
    golongan: "Perwira",
    subGolongan: "Pamen",
    insignia: "",
    insigniaType: "melati",
    order: 6,
    colorTheme: {
      text: "text-yellow-400",
      border: "border-yellow-500/40",
      bg: "bg-yellow-950/20",
      badgeBg: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
      hex: "#eab308",
    },
  },
  {
    id: "mayor",
    code: "Mayor",
    fullName: "Mayor",
    altNames: ["mayor", "may", "mayor lek"],
    golongan: "Perwira",
    subGolongan: "Pamen",
    insignia: "",
    insigniaType: "melati",
    order: 7,
    colorTheme: {
      text: "text-yellow-400",
      border: "border-yellow-500/40",
      bg: "bg-yellow-950/20",
      badgeBg: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
      hex: "#eab308",
    },
  },

  // Perwira Pertama (Pama) - Tanda Pangkat Balok
  {
    id: "kapten",
    code: "Kapten",
    fullName: "Kapten",
    altNames: ["kapten", "kpt", "kapten lek"],
    golongan: "Perwira",
    subGolongan: "Pama",
    insignia: "",
    insigniaType: "balok",
    order: 8,
    colorTheme: {
      text: "text-yellow-400",
      border: "border-yellow-500/40",
      bg: "bg-yellow-950/20",
      badgeBg: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
      hex: "#facc15",
    },
  },
  {
    id: "lettu",
    code: "Lettu",
    fullName: "Letnan Satu",
    altNames: ["lettu", "letnan satu", "lettu lek"],
    golongan: "Perwira",
    subGolongan: "Pama",
    insignia: "",
    insigniaType: "balok",
    order: 9,
    colorTheme: {
      text: "text-yellow-400",
      border: "border-yellow-500/40",
      bg: "bg-yellow-950/20",
      badgeBg: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
      hex: "#facc15",
    },
  },
  {
    id: "letda",
    code: "Letda",
    fullName: "Letnan Dua",
    altNames: ["letda", "letnan dua", "letda lek"],
    golongan: "Perwira",
    subGolongan: "Pama",
    insignia: "",
    insigniaType: "balok",
    order: 10,
    colorTheme: {
      text: "text-yellow-400",
      border: "border-yellow-500/40",
      bg: "bg-yellow-950/20",
      badgeBg: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
      hex: "#facc15",
    },
  },

  // --- KATEGORI GOLONGAN BINTARA ---
  {
    id: "peltu",
    code: "Peltu",
    fullName: "Pembantu Letnan Satu",
    altNames: ["peltu", "pembantu letnan satu", "peltu lek"],
    golongan: "Bintara",
    subGolongan: "Bintara Tinggi",
    insignia: "",
    insigniaType: "garis_emas",
    order: 11,
    colorTheme: {
      text: "text-zinc-100",
      border: "border-zinc-500/40",
      bg: "bg-zinc-800/50",
      badgeBg: "bg-zinc-800 text-zinc-100 border-zinc-600/50",
      hex: "#ffffff",
    },
  },
  {
    id: "pelda",
    code: "Pelda",
    fullName: "Pembantu Letnan Dua",
    altNames: ["pelda", "pembantu letnan dua", "pelda lek", "peldau"],
    golongan: "Bintara",
    subGolongan: "Bintara Tinggi",
    insignia: "",
    insigniaType: "garis_emas",
    order: 12,
    colorTheme: {
      text: "text-zinc-100",
      border: "border-zinc-500/40",
      bg: "bg-zinc-800/50",
      badgeBg: "bg-zinc-800 text-zinc-100 border-zinc-600/50",
      hex: "#ffffff",
    },
  },
  {
    id: "serma",
    code: "Serma",
    fullName: "Sersan Mayor",
    altNames: ["serma", "sersan mayor", "serma lek"],
    golongan: "Bintara",
    subGolongan: "Bintara",
    insignia: "",
    insigniaType: "sudut_emas",
    order: 13,
    colorTheme: {
      text: "text-zinc-200",
      border: "border-zinc-500/40",
      bg: "bg-zinc-800/50",
      badgeBg: "bg-zinc-800 text-zinc-200 border-zinc-600/50",
      hex: "#ffffff",
    },
  },
  {
    id: "serka",
    code: "Serka",
    fullName: "Sersan Kepala",
    altNames: ["serka", "sersan kepala", "serka lek"],
    golongan: "Bintara",
    subGolongan: "Bintara",
    insignia: "",
    insigniaType: "sudut_emas",
    order: 14,
    colorTheme: {
      text: "text-zinc-200",
      border: "border-zinc-500/40",
      bg: "bg-zinc-800/50",
      badgeBg: "bg-zinc-800 text-zinc-200 border-zinc-600/50",
      hex: "#ffffff",
    },
  },
  {
    id: "sertu",
    code: "Sertu",
    fullName: "Sersan Satu",
    altNames: ["sertu", "sersan satu", "sertu lek", "sertu (w)", "sertu(w)"],
    golongan: "Bintara",
    subGolongan: "Bintara",
    insignia: "",
    insigniaType: "sudut_emas",
    order: 15,
    colorTheme: {
      text: "text-zinc-200",
      border: "border-zinc-500/40",
      bg: "bg-zinc-800/50",
      badgeBg: "bg-zinc-800 text-zinc-200 border-zinc-600/50",
      hex: "#ffffff",
    },
  },
  {
    id: "serda",
    code: "Serda",
    fullName: "Sersan Dua",
    altNames: ["serda", "sersan dua", "serda lek"],
    golongan: "Bintara",
    subGolongan: "Bintara",
    insignia: "",
    insigniaType: "sudut_emas",
    order: 16,
    colorTheme: {
      text: "text-zinc-200",
      border: "border-zinc-500/40",
      bg: "bg-zinc-800/50",
      badgeBg: "bg-zinc-800 text-zinc-200 border-zinc-600/50",
      hex: "#ffffff",
    },
  },

  // --- KATEGORI GOLONGAN TAMTAMA ---
  {
    id: "kopka",
    code: "Kopka",
    fullName: "Kopral Kepala",
    altNames: ["kopka", "kopral kepala", "kopka lek"],
    golongan: "Tamtama",
    subGolongan: "Tamtama Kepala",
    insignia: "",
    insigniaType: "sudut_merah",
    order: 17,
    colorTheme: {
      text: "text-red-400",
      border: "border-red-500/40",
      bg: "bg-red-950/20",
      badgeBg: "bg-red-950/30 text-red-400 border-red-500/30",
      hex: "#ef4444",
    },
  },
  {
    id: "koptu",
    code: "Koptu",
    fullName: "Kopral Satu",
    altNames: ["koptu", "kopral satu", "koptu lek"],
    golongan: "Tamtama",
    subGolongan: "Tamtama Kepala",
    insignia: "",
    insigniaType: "sudut_merah",
    order: 18,
    colorTheme: {
      text: "text-red-400",
      border: "border-red-500/40",
      bg: "bg-red-950/20",
      badgeBg: "bg-red-950/30 text-red-400 border-red-500/30",
      hex: "#ef4444",
    },
  },
  {
    id: "kopda",
    code: "Kopda",
    fullName: "Kopral Dua",
    altNames: ["kopda", "kopral dua", "kopda lek"],
    golongan: "Tamtama",
    subGolongan: "Tamtama Kepala",
    insignia: "",
    insigniaType: "sudut_merah",
    order: 19,
    colorTheme: {
      text: "text-red-400",
      border: "border-red-500/40",
      bg: "bg-red-950/20",
      badgeBg: "bg-red-950/30 text-red-400 border-red-500/30",
      hex: "#ef4444",
    },
  },
  {
    id: "praka",
    code: "Praka",
    fullName: "Prajurit Kepala",
    altNames: ["praka", "prajurit kepala", "praka lek"],
    golongan: "Tamtama",
    subGolongan: "Tamtama",
    insignia: "",
    insigniaType: "garis_merah",
    order: 20,
    colorTheme: {
      text: "text-red-400",
      border: "border-red-500/40",
      bg: "bg-red-950/20",
      badgeBg: "bg-red-950/30 text-red-400 border-red-500/30",
      hex: "#ef4444",
    },
  },
  {
    id: "pratu",
    code: "Pratu",
    fullName: "Prajurit Satu",
    altNames: ["pratu", "prajurit satu", "pratu lek"],
    golongan: "Tamtama",
    subGolongan: "Tamtama",
    insignia: "",
    insigniaType: "garis_merah",
    order: 21,
    colorTheme: {
      text: "text-red-400",
      border: "border-red-500/40",
      bg: "bg-red-950/20",
      badgeBg: "bg-red-950/30 text-red-400 border-red-500/30",
      hex: "#ef4444",
    },
  },
  {
    id: "prada",
    code: "Prada",
    fullName: "Prajurit Dua",
    altNames: ["prada", "prajurit dua", "prada lek"],
    golongan: "Tamtama",
    subGolongan: "Tamtama",
    insignia: "",
    insigniaType: "garis_merah",
    order: 22,
    colorTheme: {
      text: "text-red-400",
      border: "border-red-500/40",
      bg: "bg-red-950/20",
      badgeBg: "bg-red-950/30 text-red-400 border-red-500/30",
      hex: "#ef4444",
    },
  },
];

// List of all standard rank codes in hierarchical order
export const STANDARD_RANK_CODES = RANK_HIERARCHY.map((r) => r.code);

// Perwira Ranks
export const PERWIRA_RANKS = RANK_HIERARCHY.filter((r) => r.golongan === "Perwira").map((r) => r.code);

// Bintara Ranks
export const BINTARA_RANKS = RANK_HIERARCHY.filter((r) => r.golongan === "Bintara").map((r) => r.code);

// Tamtama Ranks
export const TAMTAMA_RANKS = RANK_HIERARCHY.filter((r) => r.golongan === "Tamtama").map((r) => r.code);

/**
 * Normalizes input rank string to find matching rank definition
 */
export function findRankDefinition(pangkatStr: string): RankDefinition | undefined {
  if (!pangkatStr) return undefined;
  const clean = pangkatStr
    .toLowerCase()
    .replace(/\s+tni.*$/i, "")
    .replace(/\s+lek.*$/i, "")
    .replace(/\(w\)/i, "")
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // 1. Exact match on ID, Code, FullName, or altNames
  const directMatch = RANK_HIERARCHY.find(
    (r) =>
      r.id === clean ||
      r.code.toLowerCase() === clean ||
      r.fullName.toLowerCase() === clean ||
      r.altNames.some((alt) => alt === clean)
  );
  if (directMatch) return directMatch;

  // 2. Whole-word match prioritizing longest altNames first (e.g. "letnan kolonel" before "kol")
  const candidates: Array<{ rank: RankDefinition; term: string }> = [];
  for (const r of RANK_HIERARCHY) {
    const terms = new Set([r.id, r.code.toLowerCase(), r.fullName.toLowerCase(), ...r.altNames]);
    for (const term of terms) {
      if (term) candidates.push({ rank: r, term });
    }
  }
  candidates.sort((a, b) => b.term.length - a.term.length);

  for (const { rank, term } of candidates) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const wordRegex = new RegExp(`(?:^|\\b)${escaped}(?:\\b|$)`, "i");
    if (wordRegex.test(clean)) {
      return rank;
    }
  }

  // 3. Fallback substring check (longest term first)
  for (const { rank, term } of candidates) {
    if (clean.includes(term) || term.includes(clean)) {
      return rank;
    }
  }

  return undefined;
}

/**
 * Returns Golongan Kepangkatan: 'Perwira' | 'Bintara' | 'Tamtama'
 */
export function getGolonganKepangkatan(pangkatStr: string): GolonganType | "Lainnya" {
  const def = findRankDefinition(pangkatStr);
  return def ? def.golongan : "Lainnya";
}

/**
 * Returns rank order number (1 = Marsekal, 22 = Prada, 999 = unknown)
 */
export function getRankOrder(pangkatStr: string): number {
  const def = findRankDefinition(pangkatStr);
  return def ? def.order : 999;
}

/**
 * Membandingkan NRP secara ascending (NRP terkecil lebih dulu).
 * Nilai kosong ditempatkan paling belakang.
 */
export function compareNrpAscending(nrpA: unknown, nrpB: unknown): number {
  const strA = String(nrpA ?? "").trim();
  const strB = String(nrpB ?? "").trim();
  if (!strA && !strB) return 0;
  if (!strA) return 1;
  if (!strB) return -1;

  const digitsA = strA.replace(/\D+/g, "");
  const digitsB = strB.replace(/\D+/g, "");
  if (digitsA && digitsB && digitsA.length <= 15 && digitsB.length <= 15) {
    const numA = Number(digitsA);
    const numB = Number(digitsB);
    if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
      return numA - numB;
    }
  }
  return strA.localeCompare(strB, "id", { numeric: true, sensitivity: "base" });
}

/**
 * Pembanding utama hasil pencarian & daftar personel:
 * 1. Prioritas urutan pangkat tertinggi (Marsekal -> Prada)
 * 2. Jika pangkat sama, NRP terkecil lebih dulu
 * 3. Fallback nama abjad
 */
export function comparePersonnelByRankAndNrp(
  a: { PANGKAT?: unknown; pangkat?: unknown; NRP?: unknown; nrp?: unknown; NAMA?: unknown; nama?: unknown },
  b: { PANGKAT?: unknown; pangkat?: unknown; NRP?: unknown; nrp?: unknown; NAMA?: unknown; nama?: unknown },
  rankDirection: "asc" | "desc" = "asc"
): number {
  const rankA = getRankOrder(String(a.PANGKAT ?? a.pangkat ?? ""));
  const rankB = getRankOrder(String(b.PANGKAT ?? b.pangkat ?? ""));
  if (rankA !== rankB) {
    return rankDirection === "asc" ? rankA - rankB : rankB - rankA;
  }

  const nrpCmp = compareNrpAscending(a.NRP ?? a.nrp, b.NRP ?? b.nrp);
  if (nrpCmp !== 0) return nrpCmp;

  const nameA = String(a.NAMA ?? a.nama ?? "").trim();
  const nameB = String(b.NAMA ?? b.nama ?? "").trim();
  return nameA.localeCompare(nameB, "id", { sensitivity: "base" });
}

/**
 * Returns standardized short code (e.g. 'Sersan Mayor' -> 'Serma')
 */
export function getStandardRankCode(pangkatStr: string): string {
  const def = findRankDefinition(pangkatStr);
  return def ? def.code : pangkatStr;
}

/**
 * Returns military insignia label (e.g. 'Bintang 4', 'Melati 3', 'Balok 1')
 */
export function getRankInsignia(pangkatStr: string): string {
  return "";
}

/**
 * Returns color class string for table styling
 */
export function getRankColorClass(pangkatStr: string): string {
  const def = findRankDefinition(pangkatStr);
  if (!def) return "text-zinc-300";
  if (def.golongan === "Perwira") return "text-yellow-400";
  if (def.golongan === "Tamtama") return "text-red-500";
  return "text-white";
}

/**
 * Visual badge config for Golongan Kepangkatan
 */
export function getGolonganBadge(golongan: GolonganType | string) {
  switch (golongan) {
    case "Perwira":
      return {
        label: "Perwira",
        sub: "Pati / Pamen / Pama",
        bg: "bg-amber-950/40",
        border: "border-amber-500/40",
        text: "text-amber-400",
        badge: "bg-amber-500/20 text-amber-300 border-amber-500/30",
        indicator: "bg-amber-400",
      };
    case "Bintara":
      return {
        label: "Bintara",
        sub: "Bintara Tinggi / Bintara",
        bg: "bg-slate-900/60",
        border: "border-slate-600/40",
        text: "text-zinc-100",
        badge: "bg-zinc-800 text-zinc-200 border-zinc-600/40",
        indicator: "bg-white",
      };
    case "Tamtama":
      return {
        label: "Tamtama",
        sub: "Tamtama Kepala / Tamtama",
        bg: "bg-red-950/40",
        border: "border-red-500/40",
        text: "text-red-400",
        badge: "bg-red-950/40 text-red-300 border-red-500/30",
        indicator: "bg-red-500",
      };
    default:
      return {
        label: "Lainnya",
        sub: "-",
        bg: "bg-zinc-900",
        border: "border-zinc-800",
        text: "text-zinc-400",
        badge: "bg-zinc-800 text-zinc-400 border-zinc-700",
        indicator: "bg-zinc-500",
      };
  }
}
