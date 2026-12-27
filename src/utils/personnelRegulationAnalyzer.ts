import type { Personnel } from "../mockData";
import type { LocalKaporlapRecord, LocalRegulationDoc } from "./localHubDb";
import {
  calculateAge,
  calculateMDDP,
  checkDikbangumEligibility,
  checkSetukpaEligibility,
  checkUKPBataEligibility,
  calculateUKPEligibilityDetails,
  setActiveCriteriaRuleOverrides,
} from "./criteriaChecker";
import { calculateBUPAndPensionDate, setActiveBupRuleOverrides } from "./pensionRules";
import {
  resolveActiveRegulationsFromDrive,
  type EnrichedRegulationDoc,
  type ResolvedRegulationState,
} from "./regulationResolver";
import {
  detectPersonnelAnomalies,
  type AnomalyDatasetReport,
} from "./anomalyDetector";
import { comparePersonnelByRankAndNrp, getRankOrder } from "./rankHierarchy";
import {
  calculateMDPInfo,
  classifyAcademicQualification,
  normalizeKategoriByPangkat,
  toLocalDateFromFlexible,
} from "./personnelNormalizer";

export type RegulationDomain = "ukp" | "bup" | "dikbang" | "kaporlap" | "umum";

export interface RegulationSourceCitation {
  regId: string;
  fileName: string;
  nomorDokumen: string;
  judul: string;
  jenis: string;
  tahun: number;
  excerpt: string;
  domain: RegulationDomain;
}

export interface UkpAnalysisItem {
  person: Personnel;
  kategori: "perwira" | "bintara" | "tamtama";
  currentRank: string;
  targetRank: string;
  mddpYears: number;
  requiredMdpOrMddp: number;
  eligibleDate: string;
  status: "siap_ukp" | "mendekati_ukp" | "belum";
  keterangan: string;
}

export interface BupAnalysisItem {
  person: Personnel;
  ageYears: number;
  bupAge: number;
  tglPensiun: string;
  monthsRemaining: number;
  bracket: "le_12_months" | "13_24_months" | "25_36_months";
  keterangan: string;
}

export interface EducationStatsSummary {
  dikumCounts: {
    s3: number;
    s2: number;
    s1: number;
    d3: number;
    sltaOrOther: number;
  };
  dikbangCounts: {
    lemhannas: number;
    seskoTni: number;
    seskoau: number;
    sekkau: number;
  };
  eligibleCandidates: {
    sekkau: Personnel[];
    seskoau: Personnel[];
    seskoTni: Personnel[];
    lemhannas: Personnel[];
    setukpa: Personnel[];
  };
}

export interface FullCrossAnalysisReport {
  regulationsByDomain: {
    ukp: RegulationSourceCitation[];
    bup: RegulationSourceCitation[];
    dikbang: RegulationSourceCitation[];
    kaporlap: RegulationSourceCitation[];
    all: RegulationSourceCitation[];
  };
  resolvedRegulations: ResolvedRegulationState;
  ukpItems: UkpAnalysisItem[];
  bupItems: BupAnalysisItem[];
  education: EducationStatsSummary;
  anomalies: AnomalyDatasetReport;
  summary: {
    totalPersonnel: number;
    totalRegulations: number;
    ignoredRegulationsCount: number;
    readyUkpTotal: number;
    readyUkpOfficers: number;
    readyUkpBintaraTamtama: number;
    bupWithin12Months: number;
    bupWithin24Months: number;
    coreAnomaliesCount: number;
  };
}

function nextOfficerRank(pangkat: string): string {
  const p = pangkat.trim().toLowerCase();
  if (p === "letda") return "Lettu";
  if (p === "lettu") return "Kapten";
  if (p === "kapten") return "Mayor";
  if (p === "mayor") return "Letkol";
  if (p === "letkol") return "Kolonel";
  if (p === "kolonel") return "Marsma";
  if (p === "marsma") return "Marsda";
  if (p === "marsda") return "Marsdya";
  if (p === "marsdya") return "Marsekal";
  return "-";
}

function classifyRegulationDomains(doc: LocalRegulationDoc): RegulationDomain[] {
  const hay = `${doc.lampiranNama || ""} ${doc.nomorDokumen} ${doc.judul} ${doc.ringkasan} ${doc.lampiranText || ""}`.toLowerCase();
  const domains: RegulationDomain[] = [];
  if (/(ukp|kenaikan\s+pangkat|kepangkatan|perpang|mdp|mddp|se\/9|15\s+tahun\s+2025)/.test(hay)) {
    domains.push("ukp");
  }
  if (/(bup|pensiun|batas\s+usia|uu\s+no\s*3|uu\s*3\/2025|se\/23)/.test(hay)) {
    domains.push("bup");
  }
  if (/(dikbang|sekkau|seskoau|sesko\s*tni|lemhannas|setukpa|setukba|dikum|pendidikan|persyaratan\s+sekolah)/.test(hay)) {
    domains.push("dikbang");
  }
  if (/(kaporlap|seragam|pdl|pdh|pakaian|sepatu)/.test(hay)) {
    domains.push("kaporlap");
  }
  if (domains.length === 0) domains.push("umum");
  return domains;
}

function toCitation(doc: EnrichedRegulationDoc, domain: RegulationDomain): RegulationSourceCitation {
  const coreFirst = doc.parsedRules?.coreRules?.[0];
  const snippet = (coreFirst || doc.ringkasan || doc.lampiranText || doc.judul || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
  return {
    regId: doc.id,
    fileName: doc.driveFileName || doc.lampiranNama || doc.judul || doc.nomorDokumen,
    nomorDokumen: doc.nomorDokumen || "-",
    judul: doc.judul || doc.lampiranNama || "Dokumen Regulasi",
    jenis: doc.jenis || "Peraturan",
    tahun: doc.tahun || new Date().getFullYear(),
    excerpt: snippet,
    domain,
  };
}

export function buildCrossAnalysisReport(
  personnelInput: Personnel[],
  regulationsInput: LocalRegulationDoc[],
  kaporlapInput: LocalKaporlapRecord[]
): FullCrossAnalysisReport {
  const personnel = [...(personnelInput || [])].sort(comparePersonnelByRankAndNrp);
  const resolved = resolveActiveRegulationsFromDrive(regulationsInput || []);
  const regulations = resolved.activeRegulations;

  setActiveBupRuleOverrides(resolved.aggregatedRuleSet);
  setActiveCriteriaRuleOverrides(resolved.aggregatedRuleSet);

  // 1. Index HANYA regulasi aktif versi terbaru dari Google Drive
  const regByDomain: FullCrossAnalysisReport["regulationsByDomain"] = {
    ukp: [],
    bup: [],
    dikbang: [],
    kaporlap: [],
    all: [],
  };

  for (const doc of regulations) {
    const domains = classifyRegulationDomains(doc);
    regByDomain.all.push(toCitation(doc, domains[0]));
    for (const d of domains) {
      if (d !== "umum") {
        regByDomain[d].push(toCitation(doc, d));
      }
    }
  }

  // 2. Analyze UKP & BUP & Education
  const ukpItems: UkpAnalysisItem[] = [];
  const bupItems: BupAnalysisItem[] = [];

  const dikumCounts = { s3: 0, s2: 0, s1: 0, d3: 0, sltaOrOther: 0 };
  const dikbangCounts = { lemhannas: 0, seskoTni: 0, seskoau: 0, sekkau: 0 };
  const eligibleCandidates = {
    sekkau: [] as Personnel[],
    seskoau: [] as Personnel[],
    seskoTni: [] as Personnel[],
    lemhannas: [] as Personnel[],
    setukpa: [] as Personnel[],
  };

  const now = new Date();
  const next12m = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  let readyUkpOfficers = 0;
  let readyUkpBintaraTamtama = 0;
  let bupWithin12Months = 0;
  let bupWithin24Months = 0;

  for (const p of personnel) {
    const kategori = normalizeKategoriByPangkat(p.PANGKAT);
    const mddp = calculateMDDP(p.TMT_PANGKAT);

    // --- UKP Analysis ---
    if (kategori === "perwira") {
      const target = nextOfficerRank(p.PANGKAT);
      const pLower = p.PANGKAT.trim().toLowerCase();
      if (target !== "-" && !pLower.startsWith("mars")) {
        const mdpInfo = calculateMDPInfo(p);
        if (mdpInfo.hasValidTmt) {
          const ukpDetail = calculateUKPEligibilityDetails(
            p.PANGKAT,
            p.SUMBER_PA || p.sumber_masuk || "",
            mdpInfo.tahunMulaiPa,
            p.DIKBANG || "",
            p.TMT_PANGKAT,
            resolved.aggregatedRuleSet
          );
          const eligDate = toLocalDateFromFlexible(p.UKP_ELIGIBLE_DATE || ukpDetail.eligibleDate);
          const mdpReq = p.MDP_DIBUTUHKAN || ukpDetail.mdpDibutuhkan;
          const mddpOk = mddp >= 1.0 || !p.TMT_PANGKAT;

          let status: UkpAnalysisItem["status"] = "belum";
          if (eligDate && eligDate <= now && mddp >= 1.0) {
            status = "siap_ukp";
            readyUkpOfficers++;
          } else if (eligDate && eligDate <= next12m && mddpOk) {
            status = "mendekati_ukp";
          }

          if (status === "siap_ukp" || status === "mendekati_ukp") {
            ukpItems.push({
              person: p,
              kategori: "perwira",
              currentRank: p.PANGKAT,
              targetRank: target,
              mddpYears: mddp,
              requiredMdpOrMddp: mdpReq,
              eligibleDate: p.UKP_ELIGIBLE_DATE || ukpDetail.eligibleDate,
              status,
              keterangan: ukpDetail.keterangan,
            });
          }
        }
      }
    } else {
      const bataUkp = checkUKPBataEligibility(p, resolved.aggregatedRuleSet);
      const targetMatch = bataUkp.criteriaName.split("➔")[1]?.trim() || "-";
      const mddpCheck = bataUkp.checklist[0];
      const reqMatch = /(\d+(?:\.\d+)?)/.exec(mddpCheck?.required || "4");
      const reqYears = reqMatch ? Number(reqMatch[1]) : 4;

      if (bataUkp.isEligible) {
        readyUkpBintaraTamtama++;
        ukpItems.push({
          person: p,
          kategori,
          currentRank: p.PANGKAT,
          targetRank: targetMatch,
          mddpYears: mddp,
          requiredMdpOrMddp: reqYears,
          eligibleDate: "Memenuhi MDDP",
          status: "siap_ukp",
          keterangan: bataUkp.details || "Memenuhi syarat MDDP UKP.",
        });
      } else if (mddp > 0 && reqYears - mddp <= 1.0 && reqYears - mddp > 0) {
        ukpItems.push({
          person: p,
          kategori,
          currentRank: p.PANGKAT,
          targetRank: targetMatch,
          mddpYears: mddp,
          requiredMdpOrMddp: reqYears,
          eligibleDate: `Kurang ${(reqYears - mddp).toFixed(1)} Th`,
          status: "mendekati_ukp",
          keterangan: bataUkp.details || "Mendekati syarat MDDP UKP.",
        });
      }
    }

    // --- BUP / Pension Projection ---
    const age = calculateAge(p.TGL_LAHIR);
    const bupCalc = p.TGL_LAHIR
      ? calculateBUPAndPensionDate(p.TGL_LAHIR, p.PANGKAT, resolved.aggregatedRuleSet)
      : null;
    const tglPensiunStr = p.TGL_PENSIUN || bupCalc?.tglPensiun || "";
    const bupAge = p.BUP_AGE || bupCalc?.bupAge || 58;
    const pensiunDate = toLocalDateFromFlexible(tglPensiunStr);

    if (pensiunDate) {
      const monthsRemaining = Math.round(
        (pensiunDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24 * 30.4375)
      );
      if (monthsRemaining >= -3 && monthsRemaining <= 36) {
        const bracket: BupAnalysisItem["bracket"] =
          monthsRemaining <= 12
            ? "le_12_months"
            : monthsRemaining <= 24
            ? "13_24_months"
            : "25_36_months";
        if (monthsRemaining <= 12) bupWithin12Months++;
        if (monthsRemaining <= 24) bupWithin24Months++;

        bupItems.push({
          person: p,
          ageYears: age,
          bupAge,
          tglPensiun: tglPensiunStr,
          monthsRemaining,
          bracket,
          keterangan:
            p.KETERANGAN_BUP || bupCalc?.keteranganBUP || `BUP ${bupAge} Tahun`,
        });
      }
    }

    // --- Education & Dikbang Stats (No false-positive on non-Sesko/non-Lemhannas!) ---
    const academicLevel = classifyAcademicQualification({
      PENDIDIKAN: p.PENDIDIKAN,
      DIKUMTI: (p as any).DIKUMTI || (p as any).dikumti,
      NAMA: p.NAMA,
    });
    if (academicLevel === "S3") dikumCounts.s3++;
    else if (academicLevel === "S2") dikumCounts.s2++;
    else if (academicLevel === "S1") dikumCounts.s1++;
    else if (academicLevel === "D3") dikumCounts.d3++;
    else dikumCounts.sltaOrOther++;

    const dikbangRaw = `${p.DIKBANG || ""} ${(p as any).DIKMILTI || ""} ${(p as any).DIKBANGUM || ""}`.toLowerCase();
    if (dikbangRaw.includes("lemhannas") || dikbangRaw.includes("lemhanas")) dikbangCounts.lemhannas++;
    if (dikbangRaw.includes("sesko tni") || dikbangRaw.includes("seskotni")) dikbangCounts.seskoTni++;
    if (dikbangRaw.includes("seskoau") || dikbangRaw.includes("sesko au")) dikbangCounts.seskoau++;
    if (dikbangRaw.includes("sekkau")) dikbangCounts.sekkau++;

    if (kategori === "perwira") {
      const dikRes = checkDikbangumEligibility(p, resolved.aggregatedRuleSet);
      if (dikRes.SEKKAU.isEligible) eligibleCandidates.sekkau.push(p);
      if (dikRes.SESKOAU.isEligible) eligibleCandidates.seskoau.push(p);
      if (dikRes.SESKOTNI.isEligible) eligibleCandidates.seskoTni.push(p);
      if (dikRes.LEMHANNAS.isEligible) eligibleCandidates.lemhannas.push(p);
    } else if (kategori === "bintara") {
      const setukpaRes = checkSetukpaEligibility(p, false, resolved.aggregatedRuleSet);
      if (setukpaRes.isEligible) eligibleCandidates.setukpa.push(p);
    }
  }

  ukpItems.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "siap_ukp" ? -1 : 1;
    }
    return comparePersonnelByRankAndNrp(a.person, b.person);
  });

  bupItems.sort((a, b) => a.monthsRemaining - b.monthsRemaining);

  // 3. Anti-False-Positive Core Anomalies
  const anomalies = detectPersonnelAnomalies(personnel, kaporlapInput);

  return {
    regulationsByDomain: regByDomain,
    resolvedRegulations: resolved,
    ukpItems,
    bupItems,
    education: {
      dikumCounts,
      dikbangCounts,
      eligibleCandidates,
    },
    anomalies,
    summary: {
      totalPersonnel: personnel.length,
      totalRegulations: regulations.length,
      ignoredRegulationsCount: resolved.stats.ignoredCount,
      readyUkpTotal: readyUkpOfficers + readyUkpBintaraTamtama,
      readyUkpOfficers,
      readyUkpBintaraTamtama,
      bupWithin12Months,
      bupWithin24Months,
      coreAnomaliesCount: anomalies.totalAnomalousPersonnel,
    },
  };
}

function formatCitationsBlock(citations: RegulationSourceCitation[], fallbackLabel: string): string {
  if (!citations || citations.length === 0) {
    return `- **Rujukan Regulasi Sumber:** Belum ada file regulasi ${fallbackLabel} terdeteksi di folder Drive yang dimuat — menggunakan parameter pembinaan standar TNI AU.`;
  }
  return citations
    .slice(0, 4)
    .map(
      (c) =>
        `- **Sumber Regulasi:** \`${c.fileName}\` (${c.nomorDokumen} · ${c.judul})`
    )
    .join("\n");
}

/**
 * Mesin Tanya-Jawab Lokal Deterministik (Offline & Fallback Engine)
 * Mengembalikan analisis faktual langsung dari data Drive yang dimuat beserta rujukan file regulasi sumber.
 */
export function answerDriveQuestionLocally(
  question: string,
  report: FullCrossAnalysisReport,
  personnel: Personnel[],
  _regulations: LocalRegulationDoc[]
): {
  answerText: string;
  citedSources: RegulationSourceCitation[];
  modeUsed: string;
} {
  const q = question.toLowerCase();

  if (personnel.length === 0) {
    return {
      answerText:
        "Belum ada data personel yang dimuat dari folder Google Drive. Klik **Muat & Analisis dari Drive** untuk memuat berkas `.lekenc`, Excel/CSV, PDF, atau Word dari folder Drive.",
      citedSources: report.regulationsByDomain.all,
      modeUsed: "Analisis Lokal Deterministik",
    };
  }

  // 1. Query UKP / Kenaikan Pangkat
  if (/(ukp|kenaikan\s+pangkat|mdp|mddp|naik\s+pangkat)/.test(q)) {
    const wantOfficersOnly = /(perwira|pama|pamen|letda|lettu|kapten|mayor|letkol)/.test(q);
    const matches = report.ukpItems.filter((item) => {
      if (wantOfficersOnly && item.kategori !== "perwira") return false;
      return item.status === "siap_ukp";
    });
    const approaching = report.ukpItems.filter((item) => {
      if (wantOfficersOnly && item.kategori !== "perwira") return false;
      return item.status === "mendekati_ukp";
    });

    const cited =
      report.regulationsByDomain.ukp.length > 0
        ? report.regulationsByDomain.ukp
        : report.regulationsByDomain.all;

    const lines: string[] = [
      `### Hasil Analisis Kesiapan UKP (${matches.length} Siap · ${approaching.length} Mendekati 1 Thn)`,
      formatCitationsBlock(cited, "UKP/Kepangkatan"),
      "",
    ];

    if (matches.length === 0 && approaching.length === 0) {
      lines.push("• Tidak ditemukan personel yang memenuhi masa dinas UKP pada periode berjalan berdasarkan data TMT Pangkat yang dimuat.");
    } else {
      lines.push(`• **Siap Diusulkan UKP (${matches.length} Personel):**`);
      matches.slice(0, 15).forEach((item, idx) => {
        lines.push(
          `  - ${idx + 1}. **${item.person.PANGKAT} ${item.person.NAMA}** (NRP \`${item.person.NRP}\`) → **${item.targetRank}** · MDDP ${item.mddpYears} Thn (Syarat: ${item.requiredMdpOrMddp} Thn) · ${item.person.SATUAN || "-"}`
        );
      });
      if (matches.length > 15) {
        lines.push(`  - ...dan ${matches.length - 15} personel lainnya (lihat daftar lengkap pada tab **Kesiapan UKP**).`);
      }

      if (approaching.length > 0) {
        lines.push("");
        lines.push(`• **Mendekati UKP Dalam 12 Bulan (${approaching.length} Personel):**`);
        approaching.slice(0, 8).forEach((item, idx) => {
          lines.push(
            `  - ${idx + 1}. **${item.person.PANGKAT} ${item.person.NAMA}** (NRP \`${item.person.NRP}\`) → ${item.targetRank} (${item.eligibleDate})`
          );
        });
      }
    }

    return {
      answerText: lines.join("\n"),
      citedSources: cited,
      modeUsed: "Analisis Lokal Deterministik",
    };
  }

  // 2. Query BUP / Pensiun
  if (/(pensiun|bup|usia|mpp|purna)/.test(q)) {
    const cited =
      report.regulationsByDomain.bup.length > 0
        ? report.regulationsByDomain.bup
        : report.regulationsByDomain.all;

    const within24 = report.bupItems.filter((b) => b.monthsRemaining <= 24);
    const lines: string[] = [
      `### Proyeksi Batas Usia Pensiun (BUP): ${report.summary.bupWithin12Months} (≤1 Thn) · ${report.summary.bupWithin24Months} (≤2 Thn)`,
      formatCitationsBlock(cited, "BUP/Pensiun"),
      "",
    ];

    if (within24.length === 0) {
      lines.push("• Tidak ada personel dengan jadwal BUP dalam 24 bulan ke depan dari data tanggal lahir yang tersedia.");
    } else {
      within24.slice(0, 15).forEach((b, idx) => {
        lines.push(
          `• ${idx + 1}. **${b.person.PANGKAT} ${b.person.NAMA}** (NRP \`${b.person.NRP}\`) — Usia ${b.ageYears.toFixed(1)} Thn · BUP ${b.bupAge} Thn · Est. Pensiun \`${b.tglPensiun}\` (${b.monthsRemaining} bln lagi) · ${b.person.SATUAN || "-"}`
        );
      });
      if (within24.length > 15) {
        lines.push(`• ...dan ${within24.length - 15} personel lainnya pada tab **Proyeksi Pensiun (BUP)**.`);
      }
    }

    return {
      answerText: lines.join("\n"),
      citedSources: cited,
      modeUsed: "Analisis Lokal Deterministik",
    };
  }

  // 3. Query Pendidikan / Dikbang / Sesko / Lemhannas / Sekkau / Setukpa
  if (/(dikbang|sesko|lemhannas|sekkau|setukpa|dikum|pendidikan|s2|s1|s3)/.test(q)) {
    const cited =
      report.regulationsByDomain.dikbang.length > 0
        ? report.regulationsByDomain.dikbang
        : report.regulationsByDomain.all;
    const { dikbangCounts, dikumCounts, eligibleCandidates } = report.education;

    const lines: string[] = [
      `### Peta Pendidikan & Kandidat Dikbangum`,
      formatCitationsBlock(cited, "Dikbang/Pendidikan"),
      "",
      `• **Lulusan Dikbangum Terdata:** Lemhannas: **${dikbangCounts.lemhannas}** · Sesko TNI: **${dikbangCounts.seskoTni}** · Seskoau: **${dikbangCounts.seskoau}** · Sekkau: **${dikbangCounts.sekkau}**`,
      `• **Sebaran Pendidikan Umum:** S-3: **${dikumCounts.s3}** · S-2: **${dikumCounts.s2}** · S-1/D-4: **${dikumCounts.s1}** · D-3: **${dikumCounts.d3}** · SLTA/Lainnya: **${dikumCounts.sltaOrOther}**`,
      "",
      `• **Kandidat Memenuhi Syarat Seleksi Dikbang:**`,
      `  - Calon **Sesko TNI** (Kolonel memenuhi usia & syarat): **${eligibleCandidates.seskoTni.length} orang**`,
      `  - Calon **Seskoau** (Mayor/Letkol): **${eligibleCandidates.seskoau.length} orang**`,
      `  - Calon **Sekkau** (Kapten): **${eligibleCandidates.sekkau.length} orang**`,
      `  - Calon **Lemhannas**: **${eligibleCandidates.lemhannas.length} orang**`,
      `  - Calon **Setukpa** (Bintara memenuhi usia & MDDP): **${eligibleCandidates.setukpa.length} orang**`,
    ];

    const sampleSeskoau = eligibleCandidates.seskoau.slice(0, 6);
    if (sampleSeskoau.length > 0) {
      lines.push("");
      lines.push("• **Sampel Kandidat Seskoau Prioritas:**");
      sampleSeskoau.forEach((p, idx) => {
        lines.push(`  - ${idx + 1}. **${p.PANGKAT} ${p.NAMA}** (NRP \`${p.NRP}\`) · ${p.JABATAN || "-"}`);
      });
    }

    return {
      answerText: lines.join("\n"),
      citedSources: cited,
      modeUsed: "Analisis Lokal Deterministik",
    };
  }

  // 4. Query Anomali / Data Belum Lengkap
  if (/(anomali|lengkap|kosong|ttl|tmt|kaporlap|validasi)/.test(q)) {
    const a = report.anomalies;
    const lines: string[] = [
      `### Audit Kelengkapan Data Inti (Anti False-Positive)`,
      formatCitationsBlock(report.regulationsByDomain.all, "Umum"),
      "",
      `• Total Personel Dipindai: **${a.totalScanned}** | Personel dengan Anomali Inti: **${a.totalAnomalousPersonnel}**`,
      `  - TTL / Usia Kosong atau Tidak Valid: **${a.counts.ttl_incomplete}**`,
      `  - TMT Pangkat / TMT Jabatan Kosong: **${a.counts.tmt_missing}**`,
      `  - Pendidikan Terakhir (Dikum) Kosong: **${a.counts.pendidikan_missing}**`,
      `  - Kaporlap Belum Lengkap / Kosong: **${a.counts.kaporlap_incomplete}**`,
      "",
      `• Catatan: Personel non-Sesko/non-Lemhannas tidak dipaksa menjadi anomali kelengkapan inti.`,
    ];

    return {
      answerText: lines.join("\n"),
      citedSources: report.regulationsByDomain.all,
      modeUsed: "Analisis Lokal Deterministik",
    };
  }

  // 5. Pencarian spesifik NRP / Nama / Satuan / Sub-Korps atau ringkasan umum
  const tokens = q.split(/\s+/).filter((t) => t.length >= 3);
  const directMatches = tokens.length > 0
    ? personnel.filter((p) => {
        const hay = `${p.NRP} ${p.NAMA} ${p.PANGKAT} ${p.JABATAN} ${p.SATUAN || ""} ${p.SUB_KORPS || ""}`.toLowerCase();
        return tokens.some((tok) => hay.includes(tok));
      })
    : [];

  if (directMatches.length > 0 && directMatches.length <= 25) {
    const lines: string[] = [
      `### Ditemukan ${directMatches.length} Personel Sesuai Kata Kunci`,
      formatCitationsBlock(report.regulationsByDomain.all, "Folder Drive"),
      "",
    ];
    directMatches.slice(0, 12).forEach((p, idx) => {
      lines.push(
        `• ${idx + 1}. **${p.PANGKAT} ${p.NAMA}** (NRP \`${p.NRP}\`) — ${p.JABATAN || "-"} (${p.SATUAN || "-"}) · Sub-Korps: ${p.SUB_KORPS || "Elektronika"}`
      );
    });
    return {
      answerText: lines.join("\n"),
      citedSources: report.regulationsByDomain.all,
      modeUsed: "Analisis Lokal Deterministik",
    };
  }

  // Ringkasan Eksekutif Umum
  const perwira = personnel.filter((p) => normalizeKategoriByPangkat(p.PANGKAT) === "perwira").length;
  const bintara = personnel.filter((p) => normalizeKategoriByPangkat(p.PANGKAT) === "bintara").length;
  const tamtama = personnel.filter((p) => normalizeKategoriByPangkat(p.PANGKAT) === "tamtama").length;

  return {
    answerText: [
      `### Ringkasan Eksekutif Data Drive (${report.summary.totalPersonnel} Personel × ${report.summary.totalRegulations} Regulasi)`,
      formatCitationsBlock(report.regulationsByDomain.all, "Folder Drive"),
      "",
      `• **Kekuatan Personel:** Perwira **${perwira}** · Bintara **${bintara}** · Tamtama **${tamtama}**`,
      `• **Siap UKP Periode Ini:** **${report.summary.readyUkpTotal}** personel (**${report.summary.readyUkpOfficers}** Perwira, **${report.summary.readyUkpBintaraTamtama}** Bintara/Tamtama)`,
      `• **Proyeksi Pensiun (BUP ≤ 2 Tahun):** **${report.summary.bupWithin24Months}** personel (**${report.summary.bupWithin12Months}** dalam 12 bulan)`,
      `• **Lulusan Dikbangum:** Sesko TNI **${report.education.dikbangCounts.seskoTni}** · Lemhannas **${report.education.dikbangCounts.lemhannas}** · Seskoau **${report.education.dikbangCounts.seskoau}** · Sekkau **${report.education.dikbangCounts.sekkau}**`,
      `• **Anomali Data Inti:** **${report.summary.coreAnomaliesCount}** personel unik`,
    ].join("\n"),
    citedSources: report.regulationsByDomain.all,
    modeUsed: "Analisis Lokal Deterministik",
  };
}

/**
 * Membangun konteks ringkas & faktual (tanpa membengkakkan payload) untuk dikirim ke Gemini API /api/drive-analyzer/query.
 */
export function buildCompactDriveContextForAI(
  question: string,
  report: FullCrossAnalysisReport,
  personnel: Personnel[],
  regulations: LocalRegulationDoc[]
) {
  const q = question.toLowerCase();
  const resolved = report.resolvedRegulations || resolveActiveRegulationsFromDrive(regulations);

  const regContexts = resolved.activeRegulations.slice(0, 15).map((r) => ({
    fileName: r.driveFileName || r.lampiranNama || r.judul,
    nomorDokumen: r.nomorDokumen,
    judul: r.judul,
    jenis: r.jenis,
    tahun: r.tahun,
    effectiveDate: r.effectiveDate || r.tanggalTerbit,
    topik: r.parsedRules.topicLabel,
    aturanInti: r.parsedRules.coreRules,
    parameter: r.parsedRules.parameters,
    batasWaktu: r.parsedRules.deadlines,
    persyaratan: r.parsedRules.requirements,
    ringkasan: r.ringkasan,
    isiTeks: (r.lampiranText || "").slice(0, 2000),
  }));

  // Pilih sampel personel paling relevan berdasarkan pertanyaan
  let relevantPeople: Personnel[] = [];
  if (/(ukp|naik pangkat|mdp|mddp)/.test(q)) {
    relevantPeople = report.ukpItems.slice(0, 45).map((u) => u.person);
  } else if (/(pensiun|bup|mpp)/.test(q)) {
    relevantPeople = report.bupItems.slice(0, 45).map((b) => b.person);
  } else if (/(sesko|lemhannas|sekkau|setukpa|dikbang)/.test(q)) {
    relevantPeople = [
      ...report.education.eligibleCandidates.seskoTni.slice(0, 15),
      ...report.education.eligibleCandidates.seskoau.slice(0, 15),
      ...report.education.eligibleCandidates.sekkau.slice(0, 15),
      ...report.education.eligibleCandidates.lemhannas.slice(0, 10),
    ];
  } else {
    const tokens = q.split(/\s+/).filter((t) => t.length >= 3);
    const matched = tokens.length
      ? personnel.filter((p) => {
          const hay = `${p.NRP} ${p.NAMA} ${p.PANGKAT} ${p.JABATAN} ${p.SATUAN || ""} ${p.SUB_KORPS || ""}`.toLowerCase();
          return tokens.some((tok) => hay.includes(tok));
        })
      : [];
    relevantPeople = matched.length > 0 ? matched.slice(0, 45) : personnel.slice(0, 35);
  }

  const compactPeople = relevantPeople.map((p) => ({
    NRP: p.NRP,
    NAMA: p.NAMA,
    PANGKAT: p.PANGKAT,
    SUB_KORPS: p.SUB_KORPS,
    JABATAN: p.JABATAN,
    SATUAN: p.SATUAN || "-",
    TGL_LAHIR: p.TGL_LAHIR || "-",
    TMT_PANGKAT: p.TMT_PANGKAT || "-",
    TGL_PENSIUN: p.TGL_PENSIUN || "-",
    PENDIDIKAN: p.PENDIDIKAN || "-",
    DIKBANG: p.DIKBANG || "-",
    TAHUN_LULUS: p.TAHUN_LULUS || 0,
  }));

  const ukpPreview = report.ukpItems.slice(0, 35).map((u) => ({
    NRP: u.person.NRP,
    NAMA: u.person.NAMA,
    PANGKAT: u.currentRank,
    TARGET: u.targetRank,
    MDDP: u.mddpYears,
    SYARAT_MDP: u.requiredMdpOrMddp,
    ELIGIBLE: u.eligibleDate,
    STATUS: u.status,
  }));

  const bupPreview = report.bupItems.slice(0, 30).map((b) => ({
    NRP: b.person.NRP,
    NAMA: b.person.NAMA,
    PANGKAT: b.person.PANGKAT,
    USIA: Number(b.ageYears.toFixed(1)),
    BUP_AGE: b.bupAge,
    TGL_PENSIUN: b.tglPensiun,
    SISA_BULAN: b.monthsRemaining,
  }));

  return {
    summary: report.summary,
    sumberRegulasi: "Google Drive Aktif (Versi Terbaru)",
    jumlahAturanLamaDiabaikan: resolved.stats.ignoredCount,
    parameterAktif: resolved.aggregatedRuleSet.parameters,
    sumberParameter: resolved.aggregatedRuleSet.parameterSources,
    dikbangCounts: report.education.dikbangCounts,
    dikumCounts: report.education.dikumCounts,
    anomalyCounts: report.anomalies.counts,
    regulations: regContexts,
    ukpCandidates: ukpPreview,
    bupProjections: bupPreview,
    personnelSamples: compactPeople,
  };
}

export function getRankScoreForSort(pangkat: string): number {
  return getRankOrder(pangkat);
}
