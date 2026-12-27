import type { Personnel } from "../mockData";
import type { LocalKaporlapRecord, LocalRegulationDoc } from "./localHubDb";
import { loadPejabatPatiData, type PejabatPati } from "../data/patiData";
import {
  ALPALHAN_BARU_LIST,
  BINPROFLEK_FOOTER_TOTAL,
  ELIGIBLE_SELEKSI_ROWS,
  KEBUTUHAN_100_DIK_ROWS,
  KEBUTUHAN_100_DIK_TOTAL,
  KPI_UTAMA,
  PROYEKSI_CHART_ANNUAL,
  PROYEKSI_SKENARIO_100,
  PROYEKSI_SKENARIO_80,
  RADAR_GCI_LIST,
  RINGKASAN_BY_SCENARIO,
} from "../data/pemenuhanSatuanBaruData";
import { resolveActiveRegulationsFromDrive } from "./regulationResolver";
import {
  classifySubKorps,
  normalizeKategoriByPangkat,
} from "./personnelNormalizer";
import { calculateMasaJabatan } from "./criteriaChecker";
import { comparePersonnelByRankAndNrp, getGolonganKepangkatan } from "./rankHierarchy";
import {
  buildCrossAnalysisReport,
  type FullCrossAnalysisReport,
} from "./personnelRegulationAnalyzer";

export interface ActiveScreenSampleRow {
  nrp: string;
  nama: string;
  pangkat: string;
  subKorps: string;
  jabatan: string;
  kotama: string;
  satuan: string;
  lamaJabatanTahun: number;
  tglPensiun?: string;
}

export interface ActiveScreenContext {
  tabId: string;
  tabLabel: string;
  filterAktif: Record<string, string | string[] | boolean>;
  jumlahBarisTampil: number;
  sampelBarisTampil: ActiveScreenSampleRow[];
  catatanLayar?: string;
}

export interface RotationCandidateItem {
  nrp: string;
  nama: string;
  pangkat: string;
  subKorps: string;
  jabatan: string;
  satuan: string;
  kotama: string;
  tmtJabatan: string;
  lamaJabatanTahun: number;
  kategoriDurasi: "> 4 Tahun" | "3–4 Tahun";
}

export interface PensionCandidateItem {
  nrp: string;
  nama: string;
  pangkat: string;
  subKorps: string;
  jabatan: string;
  satuan: string;
  kotama: string;
  usia: number;
  bupAge: number;
  tglPensiun: string;
  sisaBulan: number;
}

export interface UkpCandidateItem {
  nrp: string;
  nama: string;
  pangkat: string;
  targetPangkat: string;
  subKorps: string;
  satuan: string;
  mddpTahun: number;
  syaratTahun: number;
  eligibleDate: string;
  status: "siap_ukp" | "mendekati_ukp";
}

export interface OrgCountEntry {
  nama: string;
  jumlah: number;
}

export interface AIAnalyticsContext {
  metadata: {
    waktuHitungWib: string;
    sumberData: string;
    catatanKeakuratan: string;
  };
  tampilanAktif: ActiveScreenContext;
  ringkasanKekuatan: {
    totalPersonelAktif: number;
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
  };
  prioritasRotasi: {
    jumlahLebih3Tahun: number;
    jumlah3Sampai4Tahun: number;
    jumlahLebih4Tahun: number;
    jumlahDariTampilanAktifLebih3Tahun: number;
    top15: RotationCandidateItem[];
  };
  pensiun12Bulan: {
    jumlahPensiunLe12Bulan: number;
    jumlahPensiun13Sampai24Bulan: number;
    top15: PensionCandidateItem[];
  };
  kandidatUkp: {
    siapTotal: number;
    siapPerwira: number;
    siapBintaraTamtama: number;
    mendekatiTotal: number;
    top15: UkpCandidateItem[];
  };
  sebaranOrganisasi: {
    kotama: OrgCountEntry[];
    kosek: OrgCountEntry[];
    satrad: OrgCountEntry[];
  };
  pejabatPati: {
    total: number;
    sebaranBintang: {
      bintang4: number;
      bintang3: number;
      bintang2: number;
      bintang1: number;
    };
    korpsLek: number;
    luarFormasiTniAu: number;
    sampelPatiLek: Array<{
      nrp: string;
      nama: string;
      pangkat: string;
      bintang: number;
      jabatan: string;
      satuan: string;
      lingkup: string;
    }>;
  };
  pemenuhanSatuanBaru: {
    kpiUtama: {
      alpalhankamBaru: number;
      organisasiBaru: number;
      totalKebutuhan: number;
    };
    skenario100: {
      total: number;
      pa: number;
      ba: number;
      ta: number;
      rincianProfesi: Array<{ profesi: string; pa: number; ba: number; ta: number; total: number }>;
    };
    skenario80: {
      total: number;
      pa: number;
      ba: number;
      ta: number;
      rincianProfesi: Array<{ profesi: string; pa: number; ba: number; ta: number; total: number }>;
      catatanPembulatan?: string;
    };
    selisih100Vs80: {
      total: number;
      pa: number;
      ba: number;
      ta: number;
    };
    regulasiPercepatan: Array<{
      judul: string;
      ringkasan: string;
      poin: string[];
    }>;
    kebutuhanDik100Persen: {
      perTahun: Array<{ year: string; setukpa: number; setukba: number }>;
      totalSetukpa: number;
      totalSetukba: number;
    };
    eligibleSeleksiTahunan: Array<{ year: string; setukpa: number; setukba: number }>;
    proyeksi2026_2029: {
      skenario100Tahunan: Array<{ year: string; perwira: number; bintara: number; tamtama: number; total: number }>;
      skenario80Tahunan: Array<{ year: string; perwira: number; bintara: number; tamtama: number; total: number }>;
      ringkasanJalur100: Array<{ kategori: string; jalur: string; total: number }>;
      ringkasanJalur80: Array<{ kategori: string; jalur: string; total: number }>;
    };
    alpalhanDanRadar: {
      jumlahBarisAlpalhanBaru: number;
      totalRadarGci: number;
      statusRadarGci: Record<string, number>;
      footerGabunganBinproflek: {
        dsp: { pa: number; ba: number; ta: number };
        eksisting: { pa: number; ba: number; ta: number };
        pindahanDari: { pa: number; ba: number; ta: number };
        rekrutmen: { pa: number; ba: number; ta: number };
      };
    };
  };
  anomaliDanPendidikan: {
    jumlahAnomaliInti: number;
    rincianAnomali: Record<string, number>;
    dikumti: { s3: number; s2: number; s1: number; d3: number; sltaOrOther: number };
    dikbang: { lemhannas: number; seskoTni: number; seskoau: number; sekkau: number };
    kandidatDikbangEligible: {
      sekkau: number;
      seskoau: number;
      seskoTni: number;
      lemhannas: number;
      setukpa: number;
    };
  };
  regulasiAktif: {
    sumberKebenaran: string;
    totalDokumen: number;
    jumlahAturanLamaDiabaikan: number;
    parameterTerstruktur: Record<string, any>;
    sumberParameter: Record<string, string>;
    daftar: Array<{
      fileName: string;
      nomorDokumen: string;
      judul: string;
      jenis: string;
      tahun: number;
      tanggalBerlaku: string;
      topik: string;
      ringkasan: string;
      aturanInti: string[];
      batasWaktu: string[];
      persyaratan: string[];
    }>;
  };
}

function getField(p: any, keys: string[]): string {
  for (const k of keys) {
    const val = p?.[k];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

function sortAndTakeCounts(map: Map<string, number>, limit: number): OrgCountEntry[] {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id-ID"))
    .slice(0, limit)
    .map(([nama, jumlah]) => ({ nama, jumlah }));
}

function formatWibNow(): string {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date()) + " WIB"
    );
  } catch {
    return new Date().toISOString();
  }
}

export interface BuildAnalyticsContextParams {
  personnel: Personnel[];
  regulations: LocalRegulationDoc[];
  kaporlapList?: LocalKaporlapRecord[];
  patiList?: PejabatPati[];
  activeScreen?: ActiveScreenContext;
  precomputedReport?: FullCrossAnalysisReport;
}

/**
 * Mesin hitung lokal deterministik (anti salah hitung) yang dijalankan
 * sebelum setiap pertanyaan dikirim ke asisten AI.
 */
export function buildAnalyticsContext({
  personnel,
  regulations,
  kaporlapList = [],
  patiList,
  activeScreen,
  precomputedReport,
}: BuildAnalyticsContextParams): AIAnalyticsContext {
  const safePersonnel = Array.isArray(personnel) ? personnel : [];
  const safeRegulations = Array.isArray(regulations) ? regulations : [];
  const report =
    precomputedReport ||
    buildCrossAnalysisReport(safePersonnel, safeRegulations, kaporlapList);
  const resolvedRegs =
    report.resolvedRegulations || resolveActiveRegulationsFromDrive(safeRegulations);

  const effectivePatiList: PejabatPati[] =
    patiList && patiList.length > 0 ? patiList : loadPejabatPatiData();

  // 1. Kekuatan aktif: Golongan & Sub-Korps
  const golongan = { perwira: 0, bintara: 0, tamtama: 0, lainnya: 0 };
  const subKorps = { radar: 0, komunikasi: 0, avionik: 0, belumTerpetakan: 0 };

  // 2. Sebaran Kotama / Kosek / Satrad
  const kotamaMap = new Map<string, number>();
  const kosekMap = new Map<string, number>();
  const satradMap = new Map<string, number>();

  // 3. Prioritas Rotasi (Masa Jabatan > 3 tahun)
  const rotationCandidates: RotationCandidateItem[] = [];
  let jumlah3Sampai4Tahun = 0;
  let jumlahLebih4Tahun = 0;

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

    const kotama = getField(p, ["KOTAMA", "kotama"]) || "Belum Terisi";
    kotamaMap.set(kotama, (kotamaMap.get(kotama) || 0) + 1);

    const kotas = getField(p, ["KOTAS", "kotas"]);
    const satuan = getField(p, ["SATUAN", "satuan"]);
    const jabatan = getField(p, ["JABATAN", "jabatan"]);
    const orgBlob = `${kotama} ${kotas} ${satuan} ${jabatan}`;

    const kosekMatch = orgBlob.match(/\b(kosek\s*(?:i{1,3}|iv|[1-4]|ikn|hanudnas\s*[i1-4]+))/i);
    if (kosekMatch) {
      const key = kosekMatch[1].replace(/\s+/g, " ").toUpperCase();
      kosekMap.set(key, (kosekMap.get(key) || 0) + 1);
    }

    const satradMatch = orgBlob.match(/\b(satrad\s*\d{3}[a-z]?|satrad\s+[a-z][a-z\s.]{2,20})/i);
    if (satradMatch) {
      const key = satradMatch[1].replace(/\s+/g, " ").trim().toUpperCase();
      satradMap.set(key, (satradMap.get(key) || 0) + 1);
    }

    const tmtJabatan = getField(p, ["TMT_JABATAN", "tmt_jabatan"]);
    const tmtPangkat = getField(p, ["TMT_PANGKAT", "tmt_pangkat"]);
    const lamaJab = tmtJabatan
      ? calculateMasaJabatan(tmtJabatan, undefined)
      : calculateMasaJabatan(tmtJabatan, tmtPangkat);

    if (lamaJab > 3) {
      const isOver4 = lamaJab > 4;
      if (isOver4) jumlahLebih4Tahun++;
      else jumlah3Sampai4Tahun++;

      rotationCandidates.push({
        nrp: String(p.NRP || "-"),
        nama: String(p.NAMA || "-"),
        pangkat: String(p.PANGKAT || "-"),
        subKorps: sk,
        jabatan: jabatan || "-",
        satuan: satuan || "-",
        kotama,
        tmtJabatan: tmtJabatan || (tmtPangkat ? `fallback:${tmtPangkat}` : "-"),
        lamaJabatanTahun: Number(lamaJab.toFixed(1)),
        kategoriDurasi: isOver4 ? "> 4 Tahun" : "3–4 Tahun",
      });
    }
  }

  rotationCandidates.sort((a, b) => {
    if (b.lamaJabatanTahun !== a.lamaJabatanTahun) {
      return b.lamaJabatanTahun - a.lamaJabatanTahun;
    }
    return comparePersonnelByRankAndNrp(
      { PANGKAT: a.pangkat, NRP: a.nrp } as Personnel,
      { PANGKAT: b.pangkat, NRP: b.nrp } as Personnel
    );
  });

  // 4. Pensiun <= 12 bulan (top 15)
  const pensiun12Items = report.bupItems
    .filter((b) => b.bracket === "le_12_months")
    .sort((a, b) => a.monthsRemaining - b.monthsRemaining)
    .slice(0, 15)
    .map<PensionCandidateItem>((b) => ({
      nrp: String(b.person.NRP || "-"),
      nama: String(b.person.NAMA || "-"),
      pangkat: String(b.person.PANGKAT || "-"),
      subKorps: classifySubKorps(b.person),
      jabatan: String(b.person.JABATAN || "-"),
      satuan: String(b.person.SATUAN || "-"),
      kotama: String(b.person.KOTAMA || "-"),
      usia: Number(b.ageYears.toFixed(1)),
      bupAge: b.bupAge,
      tglPensiun: b.tglPensiun,
      sisaBulan: b.monthsRemaining,
    }));

  // 5. Kandidat UKP (prioritas siap_ukp lalu mendekati_ukp, top 15)
  const ukpSorted = [...report.ukpItems].sort((a, b) => {
    if (a.status !== b.status) return a.status === "siap_ukp" ? -1 : 1;
    return comparePersonnelByRankAndNrp(a.person, b.person);
  });
  const mendekatiTotal = report.ukpItems.filter((u) => u.status === "mendekati_ukp").length;
  const ukpTop15 = ukpSorted.slice(0, 15).map<UkpCandidateItem>((u) => ({
    nrp: String(u.person.NRP || "-"),
    nama: String(u.person.NAMA || "-"),
    pangkat: u.currentRank,
    targetPangkat: u.targetRank,
    subKorps: classifySubKorps(u.person),
    satuan: String(u.person.SATUAN || "-"),
    mddpTahun: Number(u.mddpYears.toFixed(1)),
    syaratTahun: u.requiredMdpOrMddp,
    eligibleDate: u.eligibleDate,
    status: u.status === "siap_ukp" ? "siap_ukp" : "mendekati_ukp",
  }));

  // 6. Pejabat PATI summary
  const sebaranBintang = { bintang4: 0, bintang3: 0, bintang2: 0, bintang1: 0 };
  let korpsLek = 0;
  let luarFormasiTniAu = 0;
  const patiLekItems: PejabatPati[] = [];

  for (const pt of effectivePatiList) {
    if (pt.bintang === 4) sebaranBintang.bintang4++;
    else if (pt.bintang === 3) sebaranBintang.bintang3++;
    else if (pt.bintang === 2) sebaranBintang.bintang2++;
    else if (pt.bintang === 1) sebaranBintang.bintang1++;

    const korpsNorm = (pt.korps || "").toLowerCase();
    const isLek =
      korpsNorm === "lek" ||
      korpsNorm.includes("elektronik") ||
      korpsNorm.includes("elektronika");
    if (isLek) {
      korpsLek++;
      patiLekItems.push(pt);
    }

    const lingkupNorm = (pt.lingkup || "").toLowerCase();
    if (
      lingkupNorm.includes("luar formasi") ||
      lingkupNorm.includes("luar struktur") ||
      lingkupNorm.includes("kemhan") ||
      lingkupNorm.includes("mabes tni") ||
      lingkupNorm.includes("kementerian")
    ) {
      luarFormasiTniAu++;
    }
  }

  // 7. Pemenuhan Personel Satuan Baru (sumber resmi Binproflek)
  const statusRadarGci: Record<string, number> = {};
  for (const r of RADAR_GCI_LIST) {
    statusRadarGci[r.status] = (statusRadarGci[r.status] || 0) + 1;
  }
  const s100 = RINGKASAN_BY_SCENARIO["100"];
  const s80 = RINGKASAN_BY_SCENARIO["80"];

  // 8. Active screen context fallback
  const defaultActiveScreen: ActiveScreenContext = activeScreen || {
    tabId: "eksisting",
    tabLabel: "Personel",
    filterAktif: { status: "Tidak ada filter khusus" },
    jumlahBarisTampil: safePersonnel.length,
    sampelBarisTampil: safePersonnel.slice(0, 12).map((p) => ({
      nrp: String(p.NRP || "-"),
      nama: String(p.NAMA || "-"),
      pangkat: String(p.PANGKAT || "-"),
      subKorps: classifySubKorps(p),
      jabatan: String(p.JABATAN || "-"),
      kotama: String(p.KOTAMA || "-"),
      satuan: String(p.SATUAN || "-"),
      lamaJabatanTahun: Number(calculateMasaJabatan(p.TMT_JABATAN, p.TMT_PANGKAT).toFixed(1)),
      tglPensiun: p.TGL_PENSIUN || undefined,
    })),
  };

  const jumlahDariTampilanAktifLebih3Tahun = defaultActiveScreen.sampelBarisTampil.filter(
    (r) => r.lamaJabatanTahun > 3
  ).length;

  return {
    metadata: {
      waktuHitungWib: formatWibNow(),
      sumberData: "Kalkulasi lokal deterministik dari database aktif + data resmi Binproflek & Pejabat PATI",
      catatanKeakuratan:
        "Seluruh angka di bawah dihitung oleh kode aplikasi. AI wajib mengutip angka eksak dari JSON ini dan dilarang menghitung manual atau mengarang data.",
    },
    tampilanAktif: defaultActiveScreen,
    ringkasanKekuatan: {
      totalPersonelAktif: safePersonnel.length,
      golongan,
      subKorps,
    },
    prioritasRotasi: {
      jumlahLebih3Tahun: rotationCandidates.length,
      jumlah3Sampai4Tahun,
      jumlahLebih4Tahun,
      jumlahDariTampilanAktifLebih3Tahun,
      top15: rotationCandidates.slice(0, 15),
    },
    pensiun12Bulan: {
      jumlahPensiunLe12Bulan: report.summary.bupWithin12Months,
      jumlahPensiun13Sampai24Bulan: Math.max(
        0,
        report.summary.bupWithin24Months - report.summary.bupWithin12Months
      ),
      top15: pensiun12Items,
    },
    kandidatUkp: {
      siapTotal: report.summary.readyUkpTotal,
      siapPerwira: report.summary.readyUkpOfficers,
      siapBintaraTamtama: report.summary.readyUkpBintaraTamtama,
      mendekatiTotal,
      top15: ukpTop15,
    },
    sebaranOrganisasi: {
      kotama: sortAndTakeCounts(kotamaMap, 20),
      kosek: sortAndTakeCounts(kosekMap, 15),
      satrad: sortAndTakeCounts(satradMap, 25),
    },
    pejabatPati: {
      total: effectivePatiList.length,
      sebaranBintang,
      korpsLek,
      luarFormasiTniAu,
      sampelPatiLek: patiLekItems
        .sort((a, b) => b.bintang - a.bintang)
        .slice(0, 12)
        .map((pt) => ({
          nrp: pt.nrp,
          nama: pt.nama,
          pangkat: pt.pangkat,
          bintang: pt.bintang,
          jabatan: pt.jabatan,
          satuan: pt.satuan,
          lingkup: pt.lingkup,
        })),
    },
    pemenuhanSatuanBaru: {
      kpiUtama: {
        alpalhankamBaru: KPI_UTAMA.alpalhankamBaru.value,
        organisasiBaru: KPI_UTAMA.organisasiBaru.value,
        totalKebutuhan: KPI_UTAMA.totalKebutuhan.value,
      },
      skenario100: {
        total: s100.grandTotal.total,
        pa: s100.grandTotal.pa,
        ba: s100.grandTotal.ba,
        ta: s100.grandTotal.ta,
        rincianProfesi: s100.rows.map((r) => ({
          profesi: r.label,
          pa: r.pa,
          ba: r.ba,
          ta: r.ta,
          total: r.total,
        })),
      },
      skenario80: {
        total: s80.grandTotal.total,
        pa: s80.grandTotal.pa,
        ba: s80.grandTotal.ba,
        ta: s80.grandTotal.ta,
        rincianProfesi: s80.rows.map((r) => ({
          profesi: r.label,
          pa: r.pa,
          ba: r.ba,
          ta: r.ta,
          total: r.total,
        })),
        catatanPembulatan: s80.roundingNote,
      },
      selisih100Vs80: {
        total: s100.grandTotal.total - s80.grandTotal.total,
        pa: s100.grandTotal.pa - s80.grandTotal.pa,
        ba: s100.grandTotal.ba - s80.grandTotal.ba,
        ta: s100.grandTotal.ta - s80.grandTotal.ta,
      },
      regulasiPercepatan: resolvedRegs.activeRegulations
        .filter((r) =>
          ["setukpa", "setukba", "ukp_perwira", "ukp_bata", "bup_pensiun", "organisasi"].includes(
            r.parsedRules.topicKey
          )
        )
        .slice(0, 8)
        .map((r) => ({
          judul: `${r.nomorDokumen} — ${r.judul}`,
          ringkasan: r.ringkasan || r.parsedRules.coreRules[0] || r.parsedRules.topicLabel,
          poin: [
            ...r.parsedRules.coreRules.slice(0, 3),
            ...r.parsedRules.deadlines.slice(0, 2),
          ],
        })),
      kebutuhanDik100Persen: {
        perTahun: KEBUTUHAN_100_DIK_ROWS,
        totalSetukpa: KEBUTUHAN_100_DIK_TOTAL.setukpa,
        totalSetukba: KEBUTUHAN_100_DIK_TOTAL.setukba,
      },
      eligibleSeleksiTahunan: ELIGIBLE_SELEKSI_ROWS,
      proyeksi2026_2029: {
        skenario100Tahunan: PROYEKSI_CHART_ANNUAL["100"].map((r) => ({
          year: r.year,
          perwira: r.perwira,
          bintara: r.bintara,
          tamtama: r.tamtama,
          total: r.total,
        })),
        skenario80Tahunan: PROYEKSI_CHART_ANNUAL["80"].map((r) => ({
          year: r.year,
          perwira: r.perwira,
          bintara: r.bintara,
          tamtama: r.tamtama,
          total: r.total,
        })),
        ringkasanJalur100: PROYEKSI_SKENARIO_100.filter((r) => r.rowType === "component").map(
          (r) => ({ kategori: r.kategori, jalur: r.jalur, total: r.total })
        ),
        ringkasanJalur80: PROYEKSI_SKENARIO_80.filter((r) => r.rowType === "component").map(
          (r) => ({ kategori: r.kategori, jalur: r.jalur, total: r.total })
        ),
      },
      alpalhanDanRadar: {
        jumlahBarisAlpalhanBaru: ALPALHAN_BARU_LIST.length,
        totalRadarGci: RADAR_GCI_LIST.length,
        statusRadarGci,
        footerGabunganBinproflek: {
          dsp: BINPROFLEK_FOOTER_TOTAL.dsp,
          eksisting: BINPROFLEK_FOOTER_TOTAL.eks,
          pindahanDari: BINPROFLEK_FOOTER_TOTAL.pindahanDari,
          rekrutmen: BINPROFLEK_FOOTER_TOTAL.rek,
        },
      },
    },
    anomaliDanPendidikan: {
      jumlahAnomaliInti: report.summary.coreAnomaliesCount,
      rincianAnomali: { ...report.anomalies.counts },
      dikumti: report.education.dikumCounts,
      dikbang: report.education.dikbangCounts,
      kandidatDikbangEligible: {
        sekkau: report.education.eligibleCandidates.sekkau.length,
        seskoau: report.education.eligibleCandidates.seskoau.length,
        seskoTni: report.education.eligibleCandidates.seskoTni.length,
        lemhannas: report.education.eligibleCandidates.lemhannas.length,
        setukpa: report.education.eligibleCandidates.setukpa.length,
      },
    },
    regulasiAktif: {
      sumberKebenaran: "Google Drive Aktif (Versi Terbaru)",
      totalDokumen: resolvedRegs.activeRegulations.length,
      jumlahAturanLamaDiabaikan: resolvedRegs.stats.ignoredCount,
      parameterTerstruktur: resolvedRegs.aggregatedRuleSet.parameters,
      sumberParameter: resolvedRegs.aggregatedRuleSet.parameterSources,
      daftar: resolvedRegs.activeRegulations.slice(0, 15).map((r) => ({
        fileName: r.driveFileName || r.lampiranNama || r.judul,
        nomorDokumen: r.nomorDokumen,
        judul: r.judul,
        jenis: r.jenis,
        tahun: r.tahun,
        tanggalBerlaku: r.effectiveDate || r.tanggalTerbit,
        topik: r.parsedRules.topicLabel,
        ringkasan: r.ringkasan,
        aturanInti: r.parsedRules.coreRules,
        batasWaktu: r.parsedRules.deadlines,
        persyaratan: r.parsedRules.requirements,
      })),
    },
  };
}

/**
 * Fallback jawaban lokal terstruktur (offline / tanpa API) dengan format wajib:
 * 1. Temuan Utama  2. Data Pendukung  3. Rekomendasi Tindakan
 * Seluruh angka diambil eksak dari AIAnalyticsContext.
 */
export function buildLocalStructuredAnswer(
  question: string,
  ctx: AIAnalyticsContext
): string {
  const q = question.toLowerCase();
  const fmt = (n: number) => n.toLocaleString("id-ID");

  // 1) Gap pemenuhan 2.725 satuan baru
  if (/(2\.?725|2\.?180|satuan baru|alpalhan|radar gci|setukba|crash program|proyeksi)/.test(q)) {
    const p = ctx.pemenuhanSatuanBaru;
    return [
      "### 1. Temuan Utama",
      `Total kebutuhan pemenuhan satuan baru Korps Elektronika tercatat **${fmt(p.kpiUtama.totalKebutuhan)} personel** (Alpalhankam Baru **${fmt(p.kpiUtama.alpalhankamBaru)}** + Organisasi Baru **${fmt(p.kpiUtama.organisasiBaru)}**). Skenario pentahapan 80% menutup **${fmt(p.skenario80.total)}** kebutuhan, menyisakan gap **${fmt(p.selisih100Vs80.total)} personel** terhadap DSP 100%.`,
      "",
      "### 2. Data Pendukung",
      `- **Skenario 100% (${fmt(p.skenario100.total)})**: PA **${fmt(p.skenario100.pa)}**, BA **${fmt(p.skenario100.ba)}**, TA **${fmt(p.skenario100.ta)}**.`,
      `- **Skenario 80% (${fmt(p.skenario80.total)})**: PA **${fmt(p.skenario80.pa)}**, BA **${fmt(p.skenario80.ba)}**, TA **${fmt(p.skenario80.ta)}**.`,
      `- **Gap 100% vs 80%**: PA **${fmt(p.selisih100Vs80.pa)}**, BA **${fmt(p.selisih100Vs80.ba)}**, TA **${fmt(p.selisih100Vs80.ta)}**.`,
      `- **Sebaran Profesi (100%)**: ${p.skenario100.rincianProfesi.map((r) => `${r.profesi} ${fmt(r.total)} (PA ${fmt(r.pa)}/BA ${fmt(r.ba)}/TA ${fmt(r.ta)})`).join("; ")}.`,
      `- **Kebutuhan Dik 100% (2026–2029)**: Setukpa **${fmt(p.kebutuhanDik100Persen.totalSetukpa)}** dan Setukba **${fmt(p.kebutuhanDik100Persen.totalSetukba)}**.`,
      `- **Radar GCI (${p.alpalhanDanRadar.totalRadarGci} unit)**: ${Object.entries(p.alpalhanDanRadar.statusRadarGci).map(([k, v]) => `${k} ${v}`).join(", ")}.`,
      "",
      "### 3. Rekomendasi Tindakan",
      ctx.pemenuhanSatuanBaru.regulasiPercepatan.length > 0
        ? `- Acu regulasi aktif Google Drive (${ctx.pemenuhanSatuanBaru.regulasiPercepatan.slice(0, 2).map((x) => x.judul).join("; ")}) dalam penyiapan kandidat Setukpa/Setukba dan percepatan kepangkatan.`
        : "- Sinkronkan dokumen regulasi percepatan dari Google Drive untuk memverifikasi ketentuan Setukpa/Setukba terbaru sebelum menetapkan kandidat.",
      "- Jalankan **Crash Program Bintara** prioritas lulusan D-3/S-1 Elektronika untuk mengisi unit Radar GCI berstatus **Beroperasi** dan **Pembangunan** lebih dulu.",
      "- Sinkronkan pemetaan mutasi antar satuan dengan database personel aktif agar rekrutmen baru tidak tumpang tindih dengan rotasi internal.",
    ].join("\n");
  }

  // 2) Prioritas rotasi jabatan > 3 tahun
  if (/(rotasi|jabatan|>\s*3|lama menjabat|mutasi|tour of duty)/.test(q)) {
    const r = ctx.prioritasRotasi;
    if (ctx.ringkasanKekuatan.totalPersonelAktif === 0) {
      return [
        "### 1. Temuan Utama",
        "Data personel aktif belum tersedia di filter/database saat ini untuk menghitung prioritas rotasi.",
        "",
        "### 2. Data Pendukung",
        "- Total personel aktif saat ini: **0**.",
        "",
        "### 3. Rekomendasi Tindakan",
        "- Muat data personel dari Google Drive atau sinkronkan perangkat agar daftar prioritas rotasi jabatan > 3 tahun dapat dihitung otomatis.",
      ].join("\n");
    }
    const listLines =
      r.top15.length > 0
        ? r.top15.map(
            (x, i) =>
              `- **${i + 1}. ${x.pangkat} ${x.nama}** (NRP ${x.nrp}) — ${x.subKorps}, ${x.jabatan} (${x.satuan} / ${x.kotama}) · **${x.lamaJabatanTahun} thn** (${x.kategoriDurasi}).`
          )
        : ["- Data TMT jabatan > 3 tahun belum tersedia di filter/database saat ini."];
    return [
      "### 1. Temuan Utama",
      `Terdapat **${fmt(r.jumlahLebih3Tahun)} personel** dengan masa jabatan > 3 tahun (terdiri dari **${fmt(r.jumlahLebih4Tahun)} personel > 4 tahun** dan **${fmt(r.jumlah3Sampai4Tahun)} personel 3–4 tahun**) pada database aktif **${fmt(ctx.ringkasanKekuatan.totalPersonelAktif)} personel**.`,
      "",
      "### 2. Data Pendukung",
      ...listLines,
      "",
      "### 3. Rekomendasi Tindakan",
      "- Dahulukan evaluasi rotasi (*tour of duty*) bagi personel **> 4 tahun** terutama yang menduduki jabatan strategis atau satuan Radar.",
      "- Padukan rotasi internal dengan pengisian kebutuhan **2.725 personel satuan baru** agar pengalaman teknis tersebar merata.",
      "- Verifikasi ulang TMT jabatan bagi nama dengan masa jabatan ekstrem untuk memastikan tidak ada anomali pencatatan.",
    ].join("\n");
  }

  // 3) Pensiun <= 12 bulan & rekomendasi penempatan
  if (/(pensiun|bup|penempatan|1 thn|12 bulan|1 tahun)/.test(q)) {
    const p = ctx.pensiun12Bulan;
    if (ctx.ringkasanKekuatan.totalPersonelAktif === 0) {
      return [
        "### 1. Temuan Utama",
        "Data personel aktif belum tersedia di filter/database saat ini untuk menghitung proyeksi pensiun.",
        "",
        "### 2. Data Pendukung",
        "- Total personel aktif saat ini: **0**.",
        "",
        "### 3. Rekomendasi Tindakan",
        "- Muat data personel dari Google Drive terlebih dahulu untuk memperoleh daftar pensiun ≤ 12 bulan.",
      ].join("\n");
    }
    const listLines =
      p.top15.length > 0
        ? p.top15.map(
            (x, i) =>
              `- **${i + 1}. ${x.pangkat} ${x.nama}** (NRP ${x.nrp}) — ${x.subKorps}, ${x.jabatan} (${x.satuan}) · Pensiun **${x.tglPensiun}** (sisa **${x.sisaBulan} bln**, BUP ${x.bupAge} thn).`
          )
        : ["- Data tanggal lahir/BUP untuk proyeksi pensiun ≤ 12 bulan belum tersedia di filter/database saat ini."];
    return [
      "### 1. Temuan Utama",
      `Sebanyak **${fmt(p.jumlahPensiunLe12Bulan)} personel** diproyeksikan pensiun dalam **≤ 12 bulan** ke depan, dan **${fmt(p.jumlahPensiun13Sampai24Bulan)} personel** lainnya pada rentang 13–24 bulan.`,
      "",
      "### 2. Data Pendukung",
      ...listLines,
      "",
      "### 3. Rekomendasi Tindakan",
      "- Siapkan kader pengganti (*succession planning*) minimal 6 bulan sebelum TMT pensiun terutama di posisi Radar/Komunikasi/Avionik kunci.",
      `- Sinergikan pengisian jabatan kosong dengan **${fmt(ctx.kandidatUkp.siapTotal)} kandidat siap UKP** dan lulusan Setukpa/Setukba.`,
      "- Validasi kelengkapan berkas BUP dan tanggal lahir pada personel yang berstatus perlu cek berkas.",
    ].join("\n");
  }

  // 4) Default: Ringkasan kekuatan & anomali (Context-Aware)
  const k = ctx.ringkasanKekuatan;
  const a = ctx.anomaliDanPendidikan;
  const pt = ctx.pejabatPati;
  return [
    "### 1. Temuan Utama",
    k.totalPersonelAktif > 0
      ? `Pada tampilan aktif **${ctx.tampilanAktif.tabLabel}** (**${fmt(ctx.tampilanAktif.jumlahBarisTampil)} baris tampil**), database mencatat **${fmt(k.totalPersonelAktif)} personel aktif** dengan **${fmt(a.jumlahAnomaliInti)} temuan anomali inti** serta **${fmt(ctx.prioritasRotasi.jumlahLebih3Tahun)} personel** bermasa jabatan > 3 tahun.`
      : `Saat ini layar aktif berada di **${ctx.tampilanAktif.tabLabel}**, dengan database personel aktif **0 baris** (data Pejabat PATI **${fmt(pt.total)}** dan Pemenuhan Satuan Baru **${fmt(ctx.pemenuhanSatuanBaru.kpiUtama.totalKebutuhan)}** tersedia).`,
    "",
    "### 2. Data Pendukung",
    `- **Golongan**: Perwira **${fmt(k.golongan.perwira)}**, Bintara **${fmt(k.golongan.bintara)}**, Tamtama **${fmt(k.golongan.tamtama)}**.`,
    `- **Sub-Korps**: Radar **${fmt(k.subKorps.radar)}**, Komunikasi **${fmt(k.subKorps.komunikasi)}**, Avionik **${fmt(k.subKorps.avionik)}**, Belum Terpetakan **${fmt(k.subKorps.belumTerpetakan)}**.`,
    `- **Rotasi & Pensiun**: Jabatan > 3 thn **${fmt(ctx.prioritasRotasi.jumlahLebih3Tahun)}** (> 4 thn: **${fmt(ctx.prioritasRotasi.jumlahLebih4Tahun)}**); Pensiun ≤ 12 bln **${fmt(ctx.pensiun12Bulan.jumlahPensiunLe12Bulan)}**; Siap UKP **${fmt(ctx.kandidatUkp.siapTotal)}**.`,
    `- **Pejabat PATI**: Total **${fmt(pt.total)}** (★4: ${pt.sebaranBintang.bintang4}, ★3: ${pt.sebaranBintang.bintang3}, ★2: ${pt.sebaranBintang.bintang2}, ★1: ${pt.sebaranBintang.bintang1}) · Korps Lek: **${pt.korpsLek}** · Luar Formasi: **${pt.luarFormasiTniAu}**.`,
    `- **Pemenuhan Satuan Baru**: Total **${fmt(ctx.pemenuhanSatuanBaru.kpiUtama.totalKebutuhan)}** (Alpalhankam **${fmt(ctx.pemenuhanSatuanBaru.kpiUtama.alpalhankamBaru)}** + Organisasi **${fmt(ctx.pemenuhanSatuanBaru.kpiUtama.organisasiBaru)}**).`,
    "",
    "### 3. Rekomendasi Tindakan",
    `- Prioritaskan pemetaan ulang **${fmt(k.subKorps.belumTerpetakan)} personel Belum Terpetakan** dan perbaikan **${fmt(a.jumlahAnomaliInti)} anomali inti** agar perencanaan DSP akurat.`,
    "- Evaluasi daftar prioritas rotasi (> 3 tahun) dan kesiapan pengganti personel pensiun ≤ 12 bulan.",
    "- Gunakan mode **Analisis Mendalam** saat online untuk analisis perbandingan lintas Kotama, risiko, dan proyeksi strategis.",
  ].join("\n");
}
