export type TargetScenario = "100" | "80";

export interface PaBaTa {
  pa: number;
  ba: number;
  ta: number;
}

export interface ProfesiSummaryRow {
  profesi: "RADAR" | "AVIONIC" | "KOM";
  label: string;
  pa: number;
  ba: number;
  ta: number;
  total: number;
}

export interface ScenarioSummaryData {
  scenario: TargetScenario;
  title: string;
  subtitle: string;
  totalKebutuhan: number;
  rows: ProfesiSummaryRow[];
  grandTotal: {
    pa: number;
    ba: number;
    ta: number;
    total: number;
  };
  roundingNote?: string;
}

export interface RegulasiCardData {
  id: "setukpa" | "setukba" | "crash_program";
  title: string;
  subtitle: string;
  badge: string;
  points: {
    label: string;
    detail: string;
  }[];
}

export interface AnnualEduRow {
  year: string;
  setukpa: number;
  setukba: number;
}

export interface ProyeksiSeriesRow {
  id: string;
  kategori: "Perwira" | "Bintara" | "Tamtama";
  jalur: string;
  y2026: number;
  y2027: number;
  y2028: number;
  y2029: number;
  total: number;
  rowType: "component" | "subtotal" | "benchmark";
}

export interface AlpalhanBaruItem {
  no: number;
  nama: string;
  satuanLokasi: string;
  dsp: PaBaTa;
  eks: PaBaTa;
  rek: PaBaTa;
  jml: PaBaTa;
}

export type RadarStatusCategory =
  | "Beroperasi"
  | "Pembangunan"
  | "Survei Lahan"
  | "Belum Survei";

export interface RadarGciItem {
  no: number;
  tipe: "GM-403 Thales" | "Reunion";
  lokasi: string;
  status: RadarStatusCategory;
  keteranganStatus?: string;
  dsp: PaBaTa;
  eks: PaBaTa;
  pindahKe: PaBaTa;
  pindahanDari: PaBaTa;
  rek: PaBaTa;
  jml: PaBaTa;
}

export interface BinproflekFooterTotal {
  dsp: PaBaTa;
  eks: PaBaTa;
  pindahKe: PaBaTa;
  pindahanDari: PaBaTa;
  rek: PaBaTa;
  jml: PaBaTa;
  note: string;
}

export const PEMENUHAN_METADATA = {
  title: "Pemenuhan Personel Satuan Baru",
  source: "Binproflek (Diskomlekau)",
  period: "Proyeksi 2026–2029",
  pptFilename: "Pemenuhan_Personel_Satuan_Baru_Lek.pptx",
};

/**
 * KPI Utama Ringkasan (Sumber: Binproflek)
 */
export const KPI_UTAMA = {
  alpalhankamBaru: {
    label: "Alpalhankam Baru",
    value: 2103,
    description: "Radar, Rudal, Skadron baru",
  },
  organisasiBaru: {
    label: "Organisasi Baru",
    value: 622,
    description: "Lanud, Wing, Skatek, Space Operations Center",
  },
  totalKebutuhan: {
    label: "Total Kebutuhan",
    value: 2725,
    description: "Akumulasi DSP 100% seluruh satuan baru",
  },
};

/**
 * Ringkasan Pemenuhan 100% (2.725) dan 80% (2.180)
 */
export const RINGKASAN_BY_SCENARIO: Record<TargetScenario, ScenarioSummaryData> = {
  "100": {
    scenario: "100",
    title: "Pemenuhan 100% (2.725)",
    subtitle: "Kebutuhan penuh sesuai DSP satuan baru",
    totalKebutuhan: 2725,
    rows: [
      { profesi: "RADAR", label: "Radar", pa: 492, ba: 515, ta: 506, total: 1513 },
      { profesi: "AVIONIC", label: "Avionic", pa: 144, ba: 221, ta: 94, total: 459 },
      { profesi: "KOM", label: "Komunikasi (KOM)", pa: 202, ba: 412, ta: 139, total: 753 },
    ],
    grandTotal: { pa: 838, ba: 1148, ta: 739, total: 2725 },
  },
  "80": {
    scenario: "80",
    title: "Pemenuhan 80% (2.180)",
    subtitle: "Asumsi pentahapan 80% dari total kebutuhan 2.725",
    totalKebutuhan: 2180,
    rows: [
      { profesi: "RADAR", label: "Radar", pa: 393, ba: 412, ta: 405, total: 1210 },
      { profesi: "AVIONIC", label: "Avionic", pa: 115, ba: 177, ta: 75, total: 367 },
      { profesi: "KOM", label: "Komunikasi (KOM)", pa: 162, ba: 330, ta: 111, total: 602 },
    ],
    grandTotal: { pa: 670, ba: 919, ta: 591, total: 2180 },
    roundingNote:
      "Angka rincian per profesi (1.210 + 367 + 602 = 2.179) mengikuti teks sumber Binproflek dengan pembulatan ke target total 2.180 (PA 670 / BA 919 / TA 591).",
  },
};

/**
 * Tab 2: Regulasi Percepatan Pemenuhan
 */
export const REGULASI_CARDS: RegulasiCardData[] = [
  {
    id: "setukpa",
    title: "Setukpa",
    subtitle: "Sekolah Pembentukan Perwira (Bintara → Perwira)",
    badge: "Percepatan PA",
    points: [
      {
        label: "Bintara ISD",
        detail: "Serka dengan MDDP 0 tahun",
      },
      {
        label: "Bintara Non-ISD",
        detail: "Serka dengan MDDP 4 tahun",
      },
      {
        label: "Kualifikasi Minimum",
        detail: "Minimal Sertu berijazah S-1 linear",
      },
      {
        label: "Susbamenjurlek (D2)",
        detail: "Semula Serka 2 tahun → dipercepat menjadi Sertu 2 tahun",
      },
    ],
  },
  {
    id: "setukba",
    title: "Setukba",
    subtitle: "Sekolah Pembentukan Bintara (Tamtama → Bintara)",
    badge: "Percepatan BA",
    points: [
      {
        label: "Tamtama Kopda",
        detail: "MDDP 0 tahun",
      },
      {
        label: "Kualifikasi Minimum",
        detail: "Minimal Praka berijazah D-3 / S-1",
      },
      {
        label: "Batas Usia Maksimal",
        detail: "Usia maksimal 42 tahun 0 bulan saat buka pendidikan (Dik)",
      },
      {
        label: "Susjurlata (D1)",
        detail: "Semula Pratu 2 tahun → dipercepat menjadi Pratu 0 tahun",
      },
    ],
  },
  {
    id: "crash_program",
    title: "Crash Program Bintara",
    subtitle: "Akselerasi Rekrutmen & Pendidikan Bintara",
    badge: "Prioritas D-3 / S-1",
    points: [
      {
        label: "Prioritas Sumber",
        detail: "Prioritas lulusan D-3 / S-1 relevan Elektronika",
      },
      {
        label: "Skema Pendidikan",
        detail: "Pendidikan lebih singkat dengan tetap menjaga kualitas & standar kompetensi",
      },
    ],
  },
];

export const ELIGIBLE_SELEKSI_ROWS: AnnualEduRow[] = [
  { year: "2026", setukpa: 549, setukba: 243 },
  { year: "2027", setukpa: 603, setukba: 313 },
  { year: "2028", setukpa: 650, setukba: 367 },
  { year: "2029", setukpa: 709, setukba: 395 },
];

export const KEBUTUHAN_100_DIK_ROWS: AnnualEduRow[] = [
  { year: "2026", setukpa: 152, setukba: 70 },
  { year: "2027", setukpa: 152, setukba: 70 },
  { year: "2028", setukpa: 152, setukba: 70 },
  { year: "2029", setukpa: 142, setukba: 70 },
];

export const KEBUTUHAN_100_DIK_TOTAL = {
  setukpa: 598,
  setukba: 280,
};

/**
 * Tab 3: Proyeksi 2026–2029 (Skenario 80% & Skenario 100%)
 */
export const PROYEKSI_SKENARIO_80: ProyeksiSeriesRow[] = [
  // Perwira
  { id: "80-aau", kategori: "Perwira", jalur: "AAU", y2026: 30, y2027: 30, y2028: 30, y2029: 50, total: 140, rowType: "component" },
  { id: "80-papk", kategori: "Perwira", jalur: "PA PK", y2026: 25, y2027: 25, y2028: 25, y2029: 25, total: 100, rowType: "component" },
  { id: "80-setukpa", kategori: "Perwira", jalur: "Setukpa", y2026: 112, y2027: 112, y2028: 113, y2029: 93, total: 430, rowType: "component" },
  { id: "80-pa-sub", kategori: "Perwira", jalur: "Asumsi 80% Perwira", y2026: 167, y2027: 167, y2028: 168, y2029: 168, total: 670, rowType: "subtotal" },
  { id: "80-pa-100", kategori: "Perwira", jalur: "Pembanding 100% Perwira", y2026: 207, y2027: 207, y2028: 207, y2029: 217, total: 838, rowType: "benchmark" },

  // Bintara
  { id: "80-semaba", kategori: "Bintara", jalur: "Semaba", y2026: 159, y2027: 159, y2028: 160, y2029: 160, total: 638, rowType: "component" },
  { id: "80-setukba", kategori: "Bintara", jalur: "Setukba", y2026: 70, y2027: 70, y2028: 70, y2029: 70, total: 280, rowType: "component" },
  { id: "80-ba-sub", kategori: "Bintara", jalur: "Asumsi 80% Bintara", y2026: 229, y2027: 229, y2028: 230, y2029: 230, total: 918, rowType: "subtotal" },
  { id: "80-ba-100", kategori: "Bintara", jalur: "Pembanding 100% Bintara", y2026: 287, y2027: 287, y2028: 287, y2029: 287, total: 1148, rowType: "benchmark" },

  // Tamtama
  { id: "80-semata", kategori: "Tamtama", jalur: "Semata 80%", y2026: 147, y2027: 148, y2028: 148, y2029: 148, total: 591, rowType: "subtotal" },
  { id: "80-ta-100", kategori: "Tamtama", jalur: "Pembanding 100% Tamtama", y2026: 184, y2027: 185, y2028: 185, y2029: 185, total: 739, rowType: "benchmark" },
];

export const PROYEKSI_SKENARIO_100: ProyeksiSeriesRow[] = [
  // Perwira
  { id: "100-aau", kategori: "Perwira", jalur: "AAU", y2026: 30, y2027: 30, y2028: 30, y2029: 50, total: 140, rowType: "component" },
  { id: "100-papk", kategori: "Perwira", jalur: "PA PK", y2026: 25, y2027: 25, y2028: 25, y2029: 25, total: 100, rowType: "component" },
  { id: "100-setukpa", kategori: "Perwira", jalur: "Setukpa", y2026: 152, y2027: 152, y2028: 152, y2029: 142, total: 598, rowType: "component" },
  { id: "100-pa-sub", kategori: "Perwira", jalur: "TOTAL Perwira", y2026: 207, y2027: 207, y2028: 207, y2029: 217, total: 838, rowType: "subtotal" },

  // Bintara
  { id: "100-semaba", kategori: "Bintara", jalur: "Semaba", y2026: 217, y2027: 217, y2028: 217, y2029: 217, total: 868, rowType: "component" },
  { id: "100-setukba", kategori: "Bintara", jalur: "Setukba", y2026: 70, y2027: 70, y2028: 70, y2029: 70, total: 280, rowType: "component" },
  { id: "100-ba-sub", kategori: "Bintara", jalur: "TOTAL Bintara", y2026: 287, y2027: 287, y2028: 287, y2029: 287, total: 1148, rowType: "subtotal" },

  // Tamtama
  { id: "100-semata", kategori: "Tamtama", jalur: "Semata", y2026: 184, y2027: 185, y2028: 185, y2029: 185, total: 739, rowType: "subtotal" },
];

export const PROYEKSI_CHART_ANNUAL: Record<
  TargetScenario,
  { year: string; perwira: number; bintara: number; tamtama: number; pembanding100: number; total: number }[]
> = {
  "80": [
    { year: "2026", perwira: 167, bintara: 229, tamtama: 147, pembanding100: 678, total: 543 },
    { year: "2027", perwira: 167, bintara: 229, tamtama: 148, pembanding100: 679, total: 544 },
    { year: "2028", perwira: 168, bintara: 230, tamtama: 148, pembanding100: 679, total: 546 },
    { year: "2029", perwira: 168, bintara: 230, tamtama: 148, pembanding100: 689, total: 546 },
  ],
  "100": [
    { year: "2026", perwira: 207, bintara: 287, tamtama: 184, pembanding100: 678, total: 678 },
    { year: "2027", perwira: 207, bintara: 287, tamtama: 185, pembanding100: 679, total: 679 },
    { year: "2028", perwira: 207, bintara: 287, tamtama: 185, pembanding100: 679, total: 679 },
    { year: "2029", perwira: 217, bintara: 287, tamtama: 185, pembanding100: 689, total: 689 },
  ],
};

/**
 * Tab 4A: Alpalhan Baru (16 baris)
 */
export const ALPALHAN_BARU_LIST: AlpalhanBaruItem[] = [
  { no: 1, nama: "MRCA Rafale", satuanLokasi: "Skadud 1 Spo", dsp: { pa: 6, ba: 18, ta: 10 }, eks: { pa: 2, ba: 10, ta: 5 }, rek: { pa: 4, ba: 8, ta: 5 }, jml: { pa: 6, ba: 18, ta: 10 } },
  { no: 2, nama: "MRCA Rafale", satuanLokasi: "Skadud 12 Rsn", dsp: { pa: 6, ba: 18, ta: 10 }, eks: { pa: 2, ba: 10, ta: 6 }, rek: { pa: 4, ba: 8, ta: 4 }, jml: { pa: 6, ba: 18, ta: 10 } },
  { no: 3, nama: "MRCA Rafale", satuanLokasi: "Skadud 16 Rsn", dsp: { pa: 6, ba: 18, ta: 10 }, eks: { pa: 3, ba: 13, ta: 8 }, rek: { pa: 3, ba: 5, ta: 2 }, jml: { pa: 6, ba: 18, ta: 10 } },
  { no: 4, nama: "LIFT T-50i", satuanLokasi: "Skadud 15 Iwy", dsp: { pa: 6, ba: 18, ta: 10 }, eks: { pa: 1, ba: 9, ta: 6 }, rek: { pa: 5, ba: 9, ta: 4 }, jml: { pa: 6, ba: 18, ta: 10 } },
  { no: 5, nama: "Angkut Ringan NC-212i", satuanLokasi: "Skadud 4 Abd", dsp: { pa: 8, ba: 14, ta: 7 }, eks: { pa: 2, ba: 12, ta: 3 }, rek: { pa: 6, ba: 2, ta: 4 }, jml: { pa: 8, ba: 14, ta: 7 } },
  { no: 6, nama: "Angkut Berat A-400", satuanLokasi: "Skadud 31 Hlm", dsp: { pa: 8, ba: 14, ta: 7 }, eks: { pa: 2, ba: 15, ta: 4 }, rek: { pa: 6, ba: 0, ta: 3 }, jml: { pa: 8, ba: 15, ta: 7 } },
  { no: 7, nama: "Pswt VVIP B 737-800", satuanLokasi: "Skadud 17 Hlm", dsp: { pa: 8, ba: 14, ta: 7 }, eks: { pa: 1, ba: 13, ta: 8 }, rek: { pa: 7, ba: 1, ta: 0 }, jml: { pa: 8, ba: 14, ta: 8 } },
  { no: 8, nama: "Pesawat VVIP Falcon 8X", satuanLokasi: "Skadud 17 Hlm", dsp: { pa: 8, ba: 14, ta: 7 }, eks: { pa: 1, ba: 13, ta: 8 }, rek: { pa: 7, ba: 1, ta: 0 }, jml: { pa: 8, ba: 14, ta: 8 } },
  { no: 9, nama: "Heli Angkut Berat H-189", satuanLokasi: "Skadud 45 Hlm", dsp: { pa: 6, ba: 15, ta: 3 }, eks: { pa: 1, ba: 5, ta: 2 }, rek: { pa: 5, ba: 10, ta: 1 }, jml: { pa: 6, ba: 15, ta: 3 } },
  { no: 10, nama: "Heli VVIP H-225M", satuanLokasi: "Skadud 8 Ats", dsp: { pa: 6, ba: 15, ta: 3 }, eks: { pa: 2, ba: 7, ta: 3 }, rek: { pa: 4, ba: 8, ta: 0 }, jml: { pa: 6, ba: 15, ta: 3 } },
  { no: 11, nama: "Heli pengganti Soloy", satuanLokasi: "Skadud 7 Sdm", dsp: { pa: 6, ba: 15, ta: 3 }, eks: { pa: 0, ba: 7, ta: 3 }, rek: { pa: 6, ba: 8, ta: 0 }, jml: { pa: 6, ba: 15, ta: 3 } },
  { no: 12, nama: "UCAV MALE CH-4 Lanjutan", satuanLokasi: "Skadud 53 Anb", dsp: { pa: 10, ba: 6, ta: 2 }, eks: { pa: 0, ba: 0, ta: 0 }, rek: { pa: 10, ba: 6, ta: 2 }, jml: { pa: 10, ba: 6, ta: 2 } },
  { no: 13, nama: "UCAV MALE CH-4 Lanjutan", satuanLokasi: "Skadud 54 Biak", dsp: { pa: 10, ba: 6, ta: 2 }, eks: { pa: 0, ba: 0, ta: 0 }, rek: { pa: 10, ba: 6, ta: 2 }, jml: { pa: 10, ba: 6, ta: 2 } },
  { no: 14, nama: "UCAV MALE ANKA", satuanLokasi: "Skadud 51 Spo", dsp: { pa: 10, ba: 6, ta: 2 }, eks: { pa: 4, ba: 4, ta: 2 }, rek: { pa: 6, ba: 2, ta: 0 }, jml: { pa: 10, ba: 6, ta: 2 } },
  { no: 15, nama: "Rudal Jarak Sedang ADS-400", satuanLokasi: "Pontianak", dsp: { pa: 34, ba: 49, ta: 37 }, eks: { pa: 0, ba: 0, ta: 0 }, rek: { pa: 34, ba: 49, ta: 37 }, jml: { pa: 34, ba: 49, ta: 37 } },
  { no: 16, nama: "Rudal Jarak Sedang ADS-400", satuanLokasi: "IKN", dsp: { pa: 34, ba: 49, ta: 37 }, eks: { pa: 0, ba: 0, ta: 0 }, rek: { pa: 34, ba: 49, ta: 37 }, jml: { pa: 34, ba: 49, ta: 37 } },
];

/**
 * Tab 4B: Radar GCI (25 unit | DSP seragam 15/22/15 per unit)
 */
const RADAR_DSP: PaBaTa = { pa: 15, ba: 22, ta: 15 };
const ZERO_PABATA: PaBaTa = { pa: 0, ba: 0, ta: 0 };

export const RADAR_GCI_LIST: RadarGciItem[] = [
  // GM-403 Thales (13 unit)
  { no: 1, tipe: "GM-403 Thales", lokasi: "Banjarmasin", status: "Pembangunan", keteranganStatus: "Pemb 13,24%", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: { pa: 10, ba: 14, ta: 6 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 2, tipe: "GM-403 Thales", lokasi: "Makassar", status: "Pembangunan", keteranganStatus: "Pembangunan 5,73%", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: { pa: 10, ba: 14, ta: 6 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 3, tipe: "GM-403 Thales", lokasi: "Tambolaka", status: "Pembangunan", keteranganStatus: "Pemb April 2025", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: { pa: 10, ba: 14, ta: 6 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 4, tipe: "GM-403 Thales", lokasi: "Morotai", status: "Pembangunan", keteranganStatus: "Pemb April 2025", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: { pa: 10, ba: 14, ta: 6 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },

  { no: 5, tipe: "GM-403 Thales", lokasi: "Satrad Buraen", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 6, tipe: "GM-403 Thales", lokasi: "Satrad Ploso", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 7, tipe: "GM-403 Thales", lokasi: "Satrad Ngliyep", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 8, tipe: "GM-403 Thales", lokasi: "Satrad Tarakan", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },

  { no: 9, tipe: "GM-403 Thales", lokasi: "Jayapura", status: "Pembangunan", keteranganStatus: "Pemb Juli 2025", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },

  { no: 10, tipe: "GM-403 Thales", lokasi: "Bombana Kendari", status: "Survei Lahan", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
  { no: 11, tipe: "GM-403 Thales", lokasi: "Ambon", status: "Survei Lahan", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
  { no: 12, tipe: "GM-403 Thales", lokasi: "Sorong", status: "Survei Lahan", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
  { no: 13, tipe: "GM-403 Thales", lokasi: "Alor NTT", status: "Survei Lahan", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },

  // Reunion (12 unit)
  { no: 14, tipe: "Reunion", lokasi: "Satrad Tj. Kait", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 15, tipe: "Reunion", lokasi: "Satrad Cibalimbing", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 16, tipe: "Reunion", lokasi: "Satrad Tegal", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 17, tipe: "Reunion", lokasi: "Satrad Dumai", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 18, tipe: "Reunion", lokasi: "Satrad Lhokseumawe", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 19, tipe: "Reunion", lokasi: "Satrad Sibolga", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 20, tipe: "Reunion", lokasi: "Satrad Ranai", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },
  { no: 21, tipe: "Reunion", lokasi: "Satrad Sabang", status: "Beroperasi", dsp: RADAR_DSP, eks: { pa: 5, ba: 6, ta: 3 }, pindahKe: ZERO_PABATA, pindahanDari: { pa: 5, ba: 8, ta: 3 }, rek: { pa: 5, ba: 8, ta: 9 }, jml: RADAR_DSP },

  { no: 22, tipe: "Reunion", lokasi: "Putussibau", status: "Belum Survei", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
  { no: 23, tipe: "Reunion", lokasi: "Singkawang", status: "Belum Survei", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
  { no: 24, tipe: "Reunion", lokasi: "T. Pandan", status: "Belum Survei", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
  { no: 25, tipe: "Reunion", lokasi: "Bengkulu", status: "Belum Survei", dsp: RADAR_DSP, eks: ZERO_PABATA, pindahKe: ZERO_PABATA, pindahanDari: ZERO_PABATA, rek: RADAR_DSP, jml: RADAR_DSP },
];

/**
 * Footer JUMLAH gabungan sesuai sumber paparan Binproflek
 */
export const BINPROFLEK_FOOTER_TOTAL: BinproflekFooterTotal = {
  dsp: { pa: 547, ba: 839, ta: 532 },
  eks: { pa: 81, ba: 190, ta: 94 },
  pindahKe: { pa: 0, ba: 0, ta: 0 },
  pindahanDari: { pa: 100, ba: 152, ta: 60 },
  rek: { pa: 366, ba: 498, ta: 380 },
  jml: { pa: 547, ba: 840, ta: 534 },
  note: "Baris JUMLAH merupakan akumulasi gabungan Alpalhan Baru + Radar GCI sesuai teks sumber Binproflek.",
};

export function formatPaBaTa(v: PaBaTa): string {
  return `${v.pa}/${v.ba}/${v.ta}`;
}
