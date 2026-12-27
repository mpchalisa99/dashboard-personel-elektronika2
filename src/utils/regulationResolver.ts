import { isLegacyOrSeedRegulation, type LocalRegulationDoc } from "./localHubDb";
import { parseFlexibleDate } from "./personnelNormalizer";

const ROMAN_MONTH_MAP: Record<string, string> = {
  I: "01",
  II: "02",
  III: "03",
  IV: "04",
  V: "05",
  VI: "06",
  VII: "07",
  VIII: "08",
  IX: "09",
  X: "10",
  XI: "11",
  XII: "12",
};

/**
 * Mengekstrak tanggal terbit/efektif regulasi secara otonom dari metadata eksplisit,
 * kalimat penetapan/berlaku ("tanggal 15 Agustus 2025", "10-082025"), maupun angka bulan Romawi pada nomor surat ("SE/23/VIII/2025").
 */
export function extractAutonomousRegulationDate(
  text: string,
  nomorDokumen?: string,
  explicitDate?: unknown
): { isoDate: string; tahun: number } {
  const explicitIso = parseFlexibleDate(explicitDate, { context: "general" });
  if (explicitIso) {
    return { isoDate: explicitIso, tahun: Number(explicitIso.slice(0, 4)) };
  }

  const combined = `${nomorDokumen || ""}\n${text || ""}`;

  // 1. Cari tanggal eksplisit setelah kata kunci hukum Indonesia
  const keywordDateRx =
    /(?:ditetapkan(?:\s+di\s+[A-Za-z.\s]{2,25})?\s+(?:pada\s+)?tanggal|berlaku\s+(?:mulai|efektif)(?:\s+tanggal)?|pada\s+tanggal|tanggal|tgl\.?|tmt)\s*[:.]?\s*([^\n.;,()]{4,32})/gi;
  let m: RegExpExecArray | null;
  while ((m = keywordDateRx.exec(combined)) !== null) {
    const cand = parseFlexibleDate(m[1], { context: "general" });
    if (cand && Number(cand.slice(0, 4)) >= 1950) {
      return { isoDate: cand, tahun: Number(cand.slice(0, 4)) };
    }
  }

  // 2. Cari format tanggal bulan teks Indonesia di bagian awal dokumen ("15 Agustus 2025", "10 Ags 25")
  const headText = combined.slice(0, 2200);
  const textDateRx =
    /\b(\d{1,2}[\s\-.,]*(?:januari|jan|februari|pebruari|feb|peb|maret|mar|april|apr|mei|may|juni|jun|juli|jul|agustus|agust|agst|ags|agt|agu|september|sept|sep|oktober|okt|november|nopember|nov|nop|desember|des)[a-z]*[\s\-.,]*\d{2,4})\b/gi;
  while ((m = textDateRx.exec(headText)) !== null) {
    const cand = parseFlexibleDate(m[1], { context: "general" });
    if (cand && Number(cand.slice(0, 4)) >= 1950) {
      return { isoDate: cand, tahun: Number(cand.slice(0, 4)) };
    }
  }

  // 3. Ekstrak bulan Romawi + tahun dari nomor dokumen (mis. SE/23/VIII/2025 -> 2025-08-01)
  const romanMatch =
    /(?:^|[\s/.\-])(XII|XI|IX|VIII|VII|VI|IV|V|III|II|I|X)\s*[/\-]\s*((?:19|20)\d{2})\b/i.exec(
      `${nomorDokumen || ""} ${headText.slice(0, 500)}`
    );
  if (romanMatch) {
    const mm = ROMAN_MONTH_MAP[romanMatch[1].toUpperCase()];
    const yyyy = Number(romanMatch[2]);
    if (mm && yyyy >= 1950 && yyyy <= 2100) {
      return { isoDate: `${yyyy}-${mm}-01`, tahun: yyyy };
    }
  }

  // 4. Fallback tahun 4 digit
  const yearMatch = /\b(20\d{2}|19\d{2})\b/.exec(combined);
  const tahun = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  return { isoDate: `${tahun}-01-01`, tahun };
}

export type RegulationTopicKey =
  | "bup_pensiun"
  | "ukp_perwira"
  | "ukp_bata"
  | "setukpa"
  | "setukba"
  | "dikbangum"
  | "kaporlap"
  | "organisasi"
  | "umum";

export interface ExtractedRegulationParameters {
  bupAges?: {
    marsekal?: number;
    marsdya?: number;
    marsda?: number;
    marsmaMax?: number;
    pamenPama?: number;
    bintaraTamtamaMax?: number;
  };
  ukpMdpPerwira?: {
    lettuToKapten?: number;
    kaptenToMayor?: number;
    mayorToLetkol?: number;
    letkolToKolonel?: number;
  };
  ukpMddpBataDefaultYears?: number;
  setukpa?: {
    maxAgeSetukba?: number;
    maxAgeSemaba?: number;
    mddpIsdYears?: number;
    mddpNonIsdYears?: number;
    minEducation?: string;
  };
  setukba?: {
    maxAgeYears?: number;
    mddpKopdaYears?: number;
    minEducation?: string;
  };
  dikbangum?: {
    sekkauMaxAge?: number;
    seskoauMaxAge?: number;
    seskotniMaxAge?: number;
  };
}

export interface ParsedRegulationRules {
  topicKey: RegulationTopicKey;
  topicLabel: string;
  dedupGroupKey: string;
  canonicalNomorKey: string;
  coreRules: string[];
  parameters: ExtractedRegulationParameters;
  deadlines: string[];
  requirements: string[];
  summaryTags: string[];
}

export type EnrichedRegulationDoc = LocalRegulationDoc & {
  parsedRules: ParsedRegulationRules;
};

export interface IgnoredRegulationEntry {
  doc: LocalRegulationDoc;
  reason: string;
  supersededBy?: {
    id: string;
    nomorDokumen: string;
    judul: string;
  };
}

export interface TopicRuleSummary {
  nomorDokumen: string;
  judul: string;
  effectiveDate: string;
  topicLabel: string;
  coreRules: string[];
  deadlines: string[];
  requirements: string[];
}

export interface ActiveRegulationRuleSet {
  hasDriveRegulations: boolean;
  totalActiveDocs: number;
  sourceCitations: Array<{
    id: string;
    nomorDokumen: string;
    judul: string;
    topicLabel: string;
    effectiveDate: string;
  }>;
  parameters: ExtractedRegulationParameters;
  parameterSources: Record<string, string>;
  rulesByTopic: Record<RegulationTopicKey, TopicRuleSummary[]>;
}

export interface ResolvedRegulationState {
  activeRegulations: EnrichedRegulationDoc[];
  ignoredRegulations: IgnoredRegulationEntry[];
  aggregatedRuleSet: ActiveRegulationRuleSet;
  stats: {
    totalAccumulated: number;
    activeCount: number;
    ignoredCount: number;
    parameterCount: number;
  };
}

const TOPIC_LABELS: Record<RegulationTopicKey, string> = {
  bup_pensiun: "Batas Usia Pensiun (BUP)",
  ukp_perwira: "UKP & MDP Perwira",
  ukp_bata: "UKP Bintara & Tamtama",
  setukpa: "Seleksi & Percepatan Setukpa",
  setukba: "Seleksi & Percepatan Setukba",
  dikbangum: "Pendidikan Pengembangan (Dikbangum)",
  kaporlap: "Perlengkapan & Kaporlap",
  organisasi: "Organisasi & Satuan Baru",
  umum: "Ketentuan Pembinaan Umum",
};

function cleanLine(input: string): string {
  return String(input || "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeNomorKey(nomor: string | undefined, judul?: string): string {
  const raw = String(nomor || "").trim();
  const base = raw
    .replace(/\b(revisi|perubahan|addendum|ralat|ke-\d+|v\d+)\b/gi, "")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase();
  if (base.length >= 4) return base;
  return String(judul || "")
    .toLowerCase()
    .replace(/\b(revisi|perubahan|pengganti|terbaru|update)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function normalizeTitleSubjectSlug(judul: string | undefined): string {
  return String(judul || "")
    .toLowerCase()
    .replace(/\b(revisi|perubahan|pengganti|pencabutan|terbaru|tahun|20\d{2}|19\d{2}|v\d+)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
}

function detectTopicAndDedupGroup(
  doc: LocalRegulationDoc,
  haystack: string
): { topicKey: RegulationTopicKey; dedupGroupKey: string; summaryTags: string[] } {
  const low = haystack.toLowerCase();
  const tags: string[] = [];

  if (/(bup|batas\s+usia\s+pensiun|pensiun|purnawira|uu\s*(?:no\.?\s*)?3\s*tahun\s*2025|se\/23)/i.test(low)) {
    tags.push("BUP / Pensiun");
  }
  if (/(setukpa|sekolah\s+pembentukan\s+perwira|percepatan\s+pa|susbamenjurlek)/i.test(low)) {
    tags.push("Setukpa");
  }
  if (/(setukba|sekolah\s+pembentukan\s+bintara|percepatan\s+ba|crash\s+program|susjurlata)/i.test(low)) {
    tags.push("Setukba");
  }
  if (/(ukp|usul\s+kenaikan\s+pangkat|kenaikan\s+pangkat|mdp|mddp|se\/9|perpang)/i.test(low)) {
    tags.push("UKP");
  }
  if (/(sekkau|seskoau|sesko\s*tni|lemhannas|sesau|dikbang|dikbangum)/i.test(low)) {
    tags.push("Dikbangum");
  }
  if (/(kaporlap|seragam|pdl|pdh|sepatu|perlengkapan)/i.test(low)) {
    tags.push("Kaporlap");
  }
  if (/(perpres\s*84|validasi\s+organisasi|satuan\s+baru|dsp|alpalhan|radar\s+gci)/i.test(low)) {
    tags.push("Organisasi");
  }

  let topicKey: RegulationTopicKey = "umum";
  let dedupGroupKey = `umum:${normalizeNomorKey(doc.nomorDokumen, doc.judul) || normalizeTitleSubjectSlug(doc.judul)}`;

  if (tags.includes("BUP / Pensiun")) {
    topicKey = "bup_pensiun";
    dedupGroupKey = "topic:bup_pensiun";
  } else if (tags.includes("Setukpa") && !tags.includes("Setukba")) {
    topicKey = "setukpa";
    dedupGroupKey = "topic:setukpa";
  } else if (tags.includes("Setukba") && !tags.includes("Setukpa")) {
    topicKey = "setukba";
    dedupGroupKey = "topic:setukba";
  } else if (tags.includes("Setukpa") && tags.includes("Setukba")) {
    topicKey = "setukpa";
    dedupGroupKey = "topic:percepatan_setukpa_setukba";
  } else if (tags.includes("UKP")) {
    const isBataSpecific =
      /(bintara|tamtama|mddp|serda|sertu|serka|serma|pelda|peltu|prada|pratu|praka|kopda|koptu|kopka)/i.test(low) &&
      !/(perwira|letda|lettu|kapten|mayor|letkol|kolonel|\bmdp\b|se\/9)/i.test(low);
    if (isBataSpecific) {
      topicKey = "ukp_bata";
      dedupGroupKey = "topic:ukp_bata";
    } else {
      topicKey = "ukp_perwira";
      dedupGroupKey = "topic:ukp_perwira";
    }
  } else if (tags.includes("Dikbangum")) {
    topicKey = "dikbangum";
    const subSchools: string[] = [];
    if (/sekkau/i.test(low)) subSchools.push("sekkau");
    if (/sesko\s*au|seskoau/i.test(low)) subSchools.push("seskoau");
    if (/sesko\s*tni|seskotni/i.test(low)) subSchools.push("seskotni");
    if (/lemhannas|lemhanas/i.test(low)) subSchools.push("lemhannas");
    dedupGroupKey =
      subSchools.length === 1 ? `topic:dikbangum:${subSchools[0]}` : "topic:dikbangum:umum";
  } else if (tags.includes("Kaporlap")) {
    topicKey = "kaporlap";
    dedupGroupKey = "topic:kaporlap";
  } else if (tags.includes("Organisasi")) {
    topicKey = "organisasi";
    dedupGroupKey = `organisasi:${normalizeTitleSubjectSlug(doc.judul) || normalizeNomorKey(doc.nomorDokumen)}`;
  }

  return {
    topicKey,
    dedupGroupKey,
    summaryTags: tags.length > 0 ? tags : ["Umum"],
  };
}

function extractAgeNumber(text: string, pattern: RegExp, minAge: number, maxAge: number): number | undefined {
  const m = pattern.exec(text);
  if (!m) return undefined;
  const val = Number(String(m[1] || "").replace(",", "."));
  if (Number.isFinite(val) && val >= minAge && val <= maxAge) {
    return val;
  }
  return undefined;
}

function extractParametersFromText(text: string, topicKey: RegulationTopicKey): ExtractedRegulationParameters {
  const clean = cleanLine(text);
  const params: ExtractedRegulationParameters = {};

  if (topicKey === "bup_pensiun" || /\b(bup|pensiun|batas\s+usia)\b/i.test(clean)) {
    const marsekal = extractAgeNumber(
      clean,
      /(?:bintang\s*(?:4|empat)|marsekal(?:\s+tni)?)\D{0,55}?(\d{2})\s*(?:thn|th|tahun)/i,
      55,
      68
    );
    const marsdya = extractAgeNumber(
      clean,
      /(?:bintang\s*(?:3|tiga)|marsdya|marsekal\s+madya)\D{0,55}?(\d{2})\s*(?:thn|th|tahun)/i,
      55,
      66
    );
    const marsda = extractAgeNumber(
      clean,
      /(?:bintang\s*(?:2|dua)|marsda|marsekal\s+muda)\D{0,55}?(\d{2})\s*(?:thn|th|tahun)/i,
      55,
      65
    );
    const marsmaMax = extractAgeNumber(
      clean,
      /(?:bintang\s*(?:1|satu)|marsma|marsekal\s+pertama)\D{0,65}?(\d{2})\s*(?:thn|th|tahun)/i,
      55,
      64
    );
    const pamenPama = extractAgeNumber(
      clean,
      /(?:pamen|pama|kolonel|perwira\s+menengah|perwira\s+pertama)\D{0,65}?(?:paling\s+tinggi\s*|maks(?:imal)?\s*|usia\s*)?(\d{2})\s*(?:thn|th|tahun)/i,
      52,
      62
    );
    const bintaraTamtamaMax = extractAgeNumber(
      clean,
      /(?:bintara\s*(?:&|dan|\/)\s*tamtama|ba\s*\/\s*ta|bintara\s+tamtama)\D{0,70}?(?:maks(?:imal)?\s*|paling\s+tinggi\s*|bup\s*)?(\d{2})\s*(?:thn|th|tahun)/i,
      50,
      60
    );

    if (
      marsekal !== undefined ||
      marsdya !== undefined ||
      marsda !== undefined ||
      marsmaMax !== undefined ||
      pamenPama !== undefined ||
      bintaraTamtamaMax !== undefined
    ) {
      params.bupAges = {
        ...(marsekal !== undefined ? { marsekal } : {}),
        ...(marsdya !== undefined ? { marsdya } : {}),
        ...(marsda !== undefined ? { marsda } : {}),
        ...(marsmaMax !== undefined ? { marsmaMax } : {}),
        ...(pamenPama !== undefined ? { pamenPama } : {}),
        ...(bintaraTamtamaMax !== undefined ? { bintaraTamtamaMax } : {}),
      };
    }
  }

  if (topicKey === "ukp_perwira" || topicKey === "ukp_bata" || /\b(ukp|mdp|mddp|kenaikan\s+pangkat)\b/i.test(clean)) {
    const lettuToKapten = extractAgeNumber(
      clean,
      /lettu\s*(?:ke|menjadi|->|➔|-)\s*kapten\D{0,45}?(?:mdp|paling\s+singkat|minimal)?\D{0,15}?(\d+(?:[.,]\d+)?)\s*(?:thn|th|tahun)/i,
      2,
      12
    );
    const kaptenToMayor = extractAgeNumber(
      clean,
      /kapten\s*(?:ke|menjadi|->|➔|-)\s*mayor\D{0,50}?(?:mdp|paling\s+singkat|minimal)?\D{0,15}?(\d+(?:[.,]\d+)?)\s*(?:thn|th|tahun)/i,
      4,
      18
    );
    const mayorToLetkol = extractAgeNumber(
      clean,
      /mayor\s*(?:ke|menjadi|->|➔|-)\s*letkol\D{0,55}?(?:mdp|paling\s+singkat|minimal)?\D{0,15}?(\d+(?:[.,]\d+)?)\s*(?:thn|th|tahun)/i,
      8,
      25
    );
    const letkolToKolonel = extractAgeNumber(
      clean,
      /letkol\s*(?:ke|menjadi|->|➔|-)\s*kolonel\D{0,55}?(?:mdp|paling\s+singkat|minimal)?\D{0,15}?(\d+(?:[.,]\d+)?)\s*(?:thn|th|tahun)/i,
      12,
      28
    );
    const mddpBata = extractAgeNumber(
      clean,
      /(?:mddp\s*(?:bintara|tamtama|reguler|ukp)|ukp\s*bintara)\D{0,55}?(?:paling\s+singkat\s*|minimal\s*)?(\d+(?:[.,]\d+)?)\s*(?:thn|th|tahun)/i,
      1,
      8
    );

    if (
      lettuToKapten !== undefined ||
      kaptenToMayor !== undefined ||
      mayorToLetkol !== undefined ||
      letkolToKolonel !== undefined
    ) {
      params.ukpMdpPerwira = {
        ...(lettuToKapten !== undefined ? { lettuToKapten } : {}),
        ...(kaptenToMayor !== undefined ? { kaptenToMayor } : {}),
        ...(mayorToLetkol !== undefined ? { mayorToLetkol } : {}),
        ...(letkolToKolonel !== undefined ? { letkolToKolonel } : {}),
      };
    }
    if (mddpBata !== undefined) {
      params.ukpMddpBataDefaultYears = mddpBata;
    }
  }

  if (topicKey === "setukpa" || /\bsetukpa\b/i.test(clean)) {
    const maxAgeSetukba = extractAgeNumber(
      clean,
      /setukpa\D{0,60}?setukba\D{0,35}?(?:maks(?:imal)?\s*|usia\s*)(\d{2})\s*(?:thn|tahun)/i,
      35,
      55
    );
    const maxAgeSemaba = extractAgeNumber(
      clean,
      /setukpa\D{0,60}?(?:semaba|reguler|usia\s+maks(?:imal)?)\D{0,30}?(\d{2})\s*(?:thn|tahun)/i,
      35,
      55
    );
    const mddpIsd = extractAgeNumber(
      clean,
      /(?:bintara\s+)?isd\D{0,30}?mddp\s*(\d+(?:[.,]\d+)?)\s*(?:thn|tahun)/i,
      0,
      6
    );
    const mddpNonIsd = extractAgeNumber(
      clean,
      /non[-\s]?isd\D{0,30}?mddp\s*(\d+(?:[.,]\d+)?)\s*(?:thn|tahun)/i,
      0,
      8
    );
    const minEduMatch = /setukpa\D{0,120}?(sertu\s+berijazah\s+s-?1(?:\s+linear)?|minimal\s+sertu[^.;,]{0,40})/i.exec(clean);

    if (
      maxAgeSetukba !== undefined ||
      maxAgeSemaba !== undefined ||
      mddpIsd !== undefined ||
      mddpNonIsd !== undefined ||
      minEduMatch
    ) {
      params.setukpa = {
        ...(maxAgeSetukba !== undefined ? { maxAgeSetukba } : {}),
        ...(maxAgeSemaba !== undefined ? { maxAgeSemaba } : {}),
        ...(mddpIsd !== undefined ? { mddpIsdYears: mddpIsd } : {}),
        ...(mddpNonIsd !== undefined ? { mddpNonIsdYears: mddpNonIsd } : {}),
        ...(minEduMatch?.[1] ? { minEducation: cleanLine(minEduMatch[1]) } : {}),
      };
    }
  }

  if (topicKey === "setukba" || /\bsetukba\b/i.test(clean)) {
    const maxAgeYears = extractAgeNumber(
      clean,
      /setukba\D{0,120}?(?:usia\s+maks(?:imal)?|maks(?:imal)?\s+usia)\D{0,20}?(\d{2})\s*(?:thn|tahun)/i,
      32,
      52
    );
    const mddpKopda = extractAgeNumber(
      clean,
      /(?:tamtama\s+)?kopda\D{0,30}?mddp\s*(\d+(?:[.,]\d+)?)\s*(?:thn|tahun)/i,
      0,
      6
    );
    const minEduMatch = /setukba\D{0,120}?(praka\s+berijazah\s+d-?3\s*\/?\s*s-?1|minimal\s+praka[^.;,]{0,40})/i.exec(clean);

    if (maxAgeYears !== undefined || mddpKopda !== undefined || minEduMatch) {
      params.setukba = {
        ...(maxAgeYears !== undefined ? { maxAgeYears } : {}),
        ...(mddpKopda !== undefined ? { mddpKopdaYears: mddpKopda } : {}),
        ...(minEduMatch?.[1] ? { minEducation: cleanLine(minEduMatch[1]) } : {}),
      };
    }
  }

  if (topicKey === "dikbangum" || /\b(sekkau|seskoau|sesko\s*tni)\b/i.test(clean)) {
    const sekkauMaxAge = extractAgeNumber(
      clean,
      /sekkau\D{0,60}?(?:usia\s+maks(?:imal)?|maks(?:imal)?)\D{0,20}?(\d{2})\s*(?:thn|tahun)/i,
      32,
      46
    );
    const seskoauMaxAge = extractAgeNumber(
      clean,
      /sesko\s*au\D{0,60}?(?:usia\s+maks(?:imal)?|maks(?:imal)?)\D{0,20}?(\d{2})\s*(?:thn|tahun)/i,
      36,
      50
    );
    const seskotniMaxAge = extractAgeNumber(
      clean,
      /sesko\s*tni\D{0,60}?(?:usia\s+maks(?:imal)?|maks(?:imal)?)\D{0,20}?(\d{2})\s*(?:thn|tahun)/i,
      40,
      55
    );
    if (sekkauMaxAge !== undefined || seskoauMaxAge !== undefined || seskotniMaxAge !== undefined) {
      params.dikbangum = {
        ...(sekkauMaxAge !== undefined ? { sekkauMaxAge } : {}),
        ...(seskoauMaxAge !== undefined ? { seskoauMaxAge } : {}),
        ...(seskotniMaxAge !== undefined ? { seskotniMaxAge } : {}),
      };
    }
  }

  return params;
}

function splitCandidateClauses(text: string): string[] {
  return String(text || "")
    .split(/(?:\r?\n+|(?<=[.;])\s+)/)
    .map((s) => cleanLine(s).replace(/^[-•*\d.)]+\s*/, ""))
    .filter((s) => s.length >= 16 && s.length <= 240);
}

/**
 * Smart Parser: membaca isi dokumen regulasi dari Google Drive untuk mengekstrak
 * topik, aturan inti, parameter numerik, batas waktu, dan persyaratan terstruktur.
 */
export function parseRegulationDocumentSmart(doc: LocalRegulationDoc): ParsedRegulationRules {
  const combinedRaw = [
    doc.nomorDokumen,
    doc.judul,
    doc.ringkasan,
    doc.lampiranNama,
    doc.lampiranText,
  ]
    .filter(Boolean)
    .join("\n");

  const { topicKey, dedupGroupKey, summaryTags } = detectTopicAndDedupGroup(doc, combinedRaw);
  const canonicalNomorKey = normalizeNomorKey(doc.nomorDokumen, doc.judul);
  const clauses = splitCandidateClauses(`${doc.ringkasan || ""}\n${doc.lampiranText || ""}`);

  const coreRules: string[] = [];
  const deadlines: string[] = [];
  const requirements: string[] = [];

  const seenRules = new Set<string>();
  const seenDeadlines = new Set<string>();
  const seenReqs = new Set<string>();

  for (const clause of clauses) {
    const low = clause.toLowerCase();
    const isDeadline =
      /\b(batas|maksimal|maks\b|paling\s+(?:lambat|tinggi|lama)|tmt|berlaku\s+(?:mulai|efektif)|periode|1\s+april|1\s+oktober|tahun\s+20\d{2}|bulan|transisi)\b/i.test(
        low
      );
    const isRequirement =
      /\b(syarat|persyaratan|wajib|minimal|harus|memenuhi|berijazah|kualifikasi|pangkat|mddp|mdp|masa\s+dinas)\b/i.test(
        low
      );
    const isCoreRule =
      /\b(pasal|ketentuan|diatur|menetapkan|dipercepat|bup|ukp|setukpa|setukba|dikbang|crash\s+program|kaporlap|validasi|satuan\s+baru)\b/i.test(
        low
      ) || isRequirement;

    if (isDeadline && !seenDeadlines.has(low) && deadlines.length < 5) {
      seenDeadlines.add(low);
      deadlines.push(clause);
    }
    if (isRequirement && !seenReqs.has(low) && requirements.length < 5) {
      seenReqs.add(low);
      requirements.push(clause);
    }
    if (isCoreRule && !seenRules.has(low) && coreRules.length < 6) {
      seenRules.add(low);
      coreRules.push(clause);
    }
  }

  if (coreRules.length === 0 && doc.ringkasan) {
    coreRules.push(cleanLine(doc.ringkasan).slice(0, 220));
  }
  if (deadlines.length === 0 && (doc.effectiveDate || doc.tanggalTerbit)) {
    deadlines.push(`Berlaku efektif mulai ${doc.effectiveDate || doc.tanggalTerbit}`);
  }

  const parameters = extractParametersFromText(combinedRaw, topicKey);

  return {
    topicKey,
    topicLabel: TOPIC_LABELS[topicKey],
    dedupGroupKey,
    canonicalNomorKey,
    coreRules,
    parameters,
    deadlines,
    requirements,
    summaryTags,
  };
}

function parseDateMs(val?: string): number {
  if (!val) return 0;
  const iso = parseFlexibleDate(val, { context: "general" });
  if (iso) {
    const ms = Date.parse(`${iso}T00:00:00Z`);
    if (Number.isFinite(ms)) return ms;
  }
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractDocumentNumberSequence(nomor?: string): number {
  const m = /(?:^|[^\d])(\d{1,4})(?:\/|-)/.exec(String(nomor || ""));
  return m ? Number(m[1]) || 0 : 0;
}

function extractYearFromDoc(doc: LocalRegulationDoc): number {
  if (doc.tahun && doc.tahun >= 1950 && doc.tahun <= 2100) return doc.tahun;
  const iso = parseFlexibleDate(doc.effectiveDate || doc.tanggalTerbit, { context: "general" });
  if (iso) return Number(iso.slice(0, 4));
  const fromDate = Number(String(doc.effectiveDate || doc.tanggalTerbit || "").slice(0, 4));
  if (fromDate >= 1950 && fromDate <= 2100) return fromDate;
  const fromNum = /\b(20\d{2}|19\d{2})\b/.exec(`${doc.nomorDokumen} ${doc.judul}`);
  return fromNum ? Number(fromNum[1]) : 0;
}

function computePriorityTuple(doc: LocalRegulationDoc): number[] {
  const rawEffective = doc.effectiveDate || doc.tanggalTerbit || "";
  const isGenericJan1 = /-01-01$/.test(rawEffective) || !rawEffective;
  const autoDate = isGenericJan1
    ? extractAutonomousRegulationDate(`${doc.judul} ${doc.ringkasan}`, doc.nomorDokumen).isoDate
    : "";
  const effectiveMs =
    (autoDate && !/-01-01$/.test(autoDate) ? parseDateMs(autoDate) : 0) ||
    parseDateMs(doc.effectiveDate) ||
    parseDateMs(doc.tanggalTerbit) ||
    extractYearFromDoc(doc) * 31_536_000_000;
  const year = extractYearFromDoc(doc);
  const uploadMs = Math.max(parseDateMs(doc.uploadedAt), parseDateMs(doc.updatedAt));
  const version = Number(doc.version || 1);
  const numSeq = extractDocumentNumberSequence(doc.nomorDokumen);
  const richness =
    (doc.lampiranText ? doc.lampiranText.length : 0) +
    (doc.ringkasan ? doc.ringkasan.length : 0) +
    (doc.lampiranUrl ? 200 : 0) +
    (doc.lampiranDataUrl ? 200 : 0);

  return [effectiveMs, year, uploadMs, version, numSeq, richness];
}

function compareDocPriorityDesc(a: LocalRegulationDoc, b: LocalRegulationDoc): number {
  const ta = computePriorityTuple(a);
  const tb = computePriorityTuple(b);
  for (let i = 0; i < ta.length; i++) {
    if (tb[i] !== ta[i]) return tb[i] - ta[i];
  }
  return String(b.id || "").localeCompare(String(a.id || ""));
}

/**
 * Menentukan apakah dokumen regulasi lebih baru mencabut nomor dokumen regulasi lama secara eksplisit di teks.
 */
function doesDocExplicitlyRevokeTarget(newerDoc: LocalRegulationDoc, olderDoc: LocalRegulationDoc): boolean {
  if (olderDoc.replacedById && olderDoc.replacedById === newerDoc.id) return true;
  const olderNomor = String(olderDoc.nomorDokumen || "").trim();
  if (olderNomor.length < 4) return false;
  const newerText = `${newerDoc.judul} ${newerDoc.ringkasan} ${newerDoc.lampiranText || ""}`.toLowerCase();
  if (!/(mencabut|dicabut|menggantikan|pengganti|tidak berlaku)/i.test(newerText)) return false;
  return newerText.includes(olderNomor.toLowerCase());
}

/**
 * Mengambil seluruh akumulasi regulasi dari Google Drive, menyaring status dicabut/lama/duplikat,
 * mempertahankan HANYA versi terbaru per topik/nomor, dan membangun himpunan aturan terstruktur.
 */
export function resolveActiveRegulationsFromDrive(
  docsInput: LocalRegulationDoc[]
): ResolvedRegulationState {
  const nonSeedDocs = (docsInput || []).filter(
    (d) => d && d.id && !isLegacyOrSeedRegulation(d)
  );

  // Urutkan dari paling baru -> paling lama
  const sortedDesc = [...nonSeedDocs].sort(compareDocPriorityDesc);
  const byId = new Map<string, LocalRegulationDoc>();
  for (const d of sortedDesc) byId.set(d.id, d);

  const activeRegulations: EnrichedRegulationDoc[] = [];
  const ignoredRegulations: IgnoredRegulationEntry[] = [];

  const winnerByGroup = new Map<string, EnrichedRegulationDoc>();
  const winnerByNomor = new Map<string, EnrichedRegulationDoc>();

  for (const doc of sortedDesc) {
    // 1. Abaikan dokumen berstatus "Dicabut"
    if (doc.status === "Dicabut") {
      const rep = doc.replacedById ? byId.get(doc.replacedById) : undefined;
      ignoredRegulations.push({
        doc,
        reason: rep
          ? `Status Dicabut · digantikan oleh ${rep.nomorDokumen}`
          : "Status Dicabut (aturan lama diabaikan otomatis)",
        supersededBy: rep
          ? { id: rep.id, nomorDokumen: rep.nomorDokumen, judul: rep.judul }
          : undefined,
      });
      continue;
    }

    // 2. Abaikan dokumen yang ditandai replacedById ke dokumen aktif lain
    if (doc.replacedById && byId.has(doc.replacedById) && doc.replacedById !== doc.id) {
      const rep = byId.get(doc.replacedById)!;
      ignoredRegulations.push({
        doc,
        reason: `Digantikan oleh versi lebih baru (${rep.nomorDokumen})`,
        supersededBy: { id: rep.id, nomorDokumen: rep.nomorDokumen, judul: rep.judul },
      });
      continue;
    }

    // 3. Cek pencabutan eksplisit oleh dokumen aktif yang lebih baru
    const explicitRevoker = activeRegulations.find((newer) =>
      doesDocExplicitlyRevokeTarget(newer, doc)
    );
    if (explicitRevoker) {
      ignoredRegulations.push({
        doc,
        reason: `Dicabut/digantikan oleh ${explicitRevoker.nomorDokumen} (${explicitRevoker.tahun})`,
        supersededBy: {
          id: explicitRevoker.id,
          nomorDokumen: explicitRevoker.nomorDokumen,
          judul: explicitRevoker.judul,
        },
      });
      continue;
    }

    const parsedRules = parseRegulationDocumentSmart(doc);
    const enriched: EnrichedRegulationDoc = { ...doc, parsedRules };

    // 4. Deduplikasi berdasarkan nomor dokumen kanonik (revisi/duplikat nomor sama -> versi terbaru menang)
    if (parsedRules.canonicalNomorKey) {
      const existingByNomor = winnerByNomor.get(parsedRules.canonicalNomorKey);
      if (existingByNomor) {
        ignoredRegulations.push({
          doc,
          reason: `Versi lebih lama/duplikat dari nomor ${existingByNomor.nomorDokumen} (diprioritaskan versi ${existingByNomor.effectiveDate || existingByNomor.tahun})`,
          supersededBy: {
            id: existingByNomor.id,
            nomorDokumen: existingByNomor.nomorDokumen,
            judul: existingByNomor.judul,
          },
        });
        continue;
      }
    }

    // 5. Deduplikasi berdasarkan topik/kategori sama -> versi paling baru menang
    const existingByGroup = winnerByGroup.get(parsedRules.dedupGroupKey);
    if (existingByGroup) {
      ignoredRegulations.push({
        doc,
        reason: `Aturan topik "${parsedRules.topicLabel}" digantikan versi terbaru ${existingByGroup.nomorDokumen} (${existingByGroup.effectiveDate || existingByGroup.tahun})`,
        supersededBy: {
          id: existingByGroup.id,
          nomorDokumen: existingByGroup.nomorDokumen,
          judul: existingByGroup.judul,
        },
      });
      continue;
    }

    winnerByGroup.set(parsedRules.dedupGroupKey, enriched);
    if (parsedRules.canonicalNomorKey) {
      winnerByNomor.set(parsedRules.canonicalNomorKey, enriched);
    }
    activeRegulations.push(enriched);
  }

  // Bangun himpunan parameter terstruktur gabungan dari dokumen aktif Google Drive
  const aggregatedParameters: ExtractedRegulationParameters = {};
  const parameterSources: Record<string, string> = {};
  const rulesByTopic: Record<RegulationTopicKey, TopicRuleSummary[]> = {
    bup_pensiun: [],
    ukp_perwira: [],
    ukp_bata: [],
    setukpa: [],
    setukba: [],
    dikbangum: [],
    kaporlap: [],
    organisasi: [],
    umum: [],
  };

  let parameterCount = 0;

  for (const reg of activeRegulations) {
    const p = reg.parsedRules.parameters;
    const srcLabel = `${reg.nomorDokumen} (${reg.tahun})`;

    rulesByTopic[reg.parsedRules.topicKey].push({
      nomorDokumen: reg.nomorDokumen,
      judul: reg.judul,
      effectiveDate: reg.effectiveDate || reg.tanggalTerbit,
      topicLabel: reg.parsedRules.topicLabel,
      coreRules: reg.parsedRules.coreRules,
      deadlines: reg.parsedRules.deadlines,
      requirements: reg.parsedRules.requirements,
    });

    if (p.bupAges) {
      aggregatedParameters.bupAges = aggregatedParameters.bupAges || {};
      for (const [k, v] of Object.entries(p.bupAges)) {
        if (v !== undefined && (aggregatedParameters.bupAges as any)[k] === undefined) {
          (aggregatedParameters.bupAges as any)[k] = v;
          parameterSources[`bupAges.${k}`] = srcLabel;
          parameterCount++;
        }
      }
    }
    if (p.ukpMdpPerwira) {
      aggregatedParameters.ukpMdpPerwira = aggregatedParameters.ukpMdpPerwira || {};
      for (const [k, v] of Object.entries(p.ukpMdpPerwira)) {
        if (v !== undefined && (aggregatedParameters.ukpMdpPerwira as any)[k] === undefined) {
          (aggregatedParameters.ukpMdpPerwira as any)[k] = v;
          parameterSources[`ukpMdpPerwira.${k}`] = srcLabel;
          parameterCount++;
        }
      }
    }
    if (p.ukpMddpBataDefaultYears !== undefined && aggregatedParameters.ukpMddpBataDefaultYears === undefined) {
      aggregatedParameters.ukpMddpBataDefaultYears = p.ukpMddpBataDefaultYears;
      parameterSources["ukpMddpBataDefaultYears"] = srcLabel;
      parameterCount++;
    }
    if (p.setukpa) {
      aggregatedParameters.setukpa = aggregatedParameters.setukpa || {};
      for (const [k, v] of Object.entries(p.setukpa)) {
        if (v !== undefined && (aggregatedParameters.setukpa as any)[k] === undefined) {
          (aggregatedParameters.setukpa as any)[k] = v;
          parameterSources[`setukpa.${k}`] = srcLabel;
          parameterCount++;
        }
      }
    }
    if (p.setukba) {
      aggregatedParameters.setukba = aggregatedParameters.setukba || {};
      for (const [k, v] of Object.entries(p.setukba)) {
        if (v !== undefined && (aggregatedParameters.setukba as any)[k] === undefined) {
          (aggregatedParameters.setukba as any)[k] = v;
          parameterSources[`setukba.${k}`] = srcLabel;
          parameterCount++;
        }
      }
    }
    if (p.dikbangum) {
      aggregatedParameters.dikbangum = aggregatedParameters.dikbangum || {};
      for (const [k, v] of Object.entries(p.dikbangum)) {
        if (v !== undefined && (aggregatedParameters.dikbangum as any)[k] === undefined) {
          (aggregatedParameters.dikbangum as any)[k] = v;
          parameterSources[`dikbangum.${k}`] = srcLabel;
          parameterCount++;
        }
      }
    }
  }

  return {
    activeRegulations,
    ignoredRegulations,
    aggregatedRuleSet: {
      hasDriveRegulations: activeRegulations.length > 0,
      totalActiveDocs: activeRegulations.length,
      sourceCitations: activeRegulations.map((r) => ({
        id: r.id,
        nomorDokumen: r.nomorDokumen,
        judul: r.judul,
        topicLabel: r.parsedRules.topicLabel,
        effectiveDate: r.effectiveDate || r.tanggalTerbit,
      })),
      parameters: aggregatedParameters,
      parameterSources,
      rulesByTopic,
    },
    stats: {
      totalAccumulated: nonSeedDocs.length,
      activeCount: activeRegulations.length,
      ignoredCount: ignoredRegulations.length,
      parameterCount,
    },
  };
}
