import PptxGenJS from "pptxgenjs";
import type { Personnel } from "../mockData";
import { RANK_HIERARCHY, findRankDefinition, getGolonganKepangkatan } from "./rankHierarchy";
import {
  classifyAcademicQualification,
  classifySubKorps,
  normalizeDikumti,
} from "./personnelNormalizer";
import {
  calculateMasaJabatan,
  isLulusanLemhannas,
  isLulusanSeskoTNI,
} from "./criteriaChecker";
import {
  normalizePptxOutputToArrayBuffer,
  savePptxArrayBuffer,
  type PptxSaveMethod,
} from "./pptxSaveHelper";

export const REKAP_PERSONEL_PPTX_FILENAME = "Rekap_Personel_Elektronika_TNI_AU.pptx";

export interface RekapPptxResult {
  filename: string;
  method: PptxSaveMethod;
  totalPersonnel: number;
}

const COLORS = {
  navyDark: "071E3B",
  navy: "0B2A52",
  navyMid: "1E5AA8",
  sky: "0EA5E9",
  gold: "FACC15",
  orange: "F97316",
  purple: "A855F7",
  emerald: "10B981",
  amber: "F59E0B",
  rose: "EF4444",
  slate: "64748B",
  slate900: "0F172A",
  slate700: "334155",
  border: "CBD5E1",
  rowAlt: "EDF2F8",
  bgLight: "F4F7FB",
  blueSoft: "E0F2FE",
  white: "FFFFFF",
};

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

function pct(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${((part / total) * 100).toFixed(1)}%`;
}

function formatPrintDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date) + " WIB";
  } catch {
    return date.toLocaleString("id-ID");
  }
}

function addSlideHeaderAndWatermark(
  slide: PptxGenJS.Slide,
  title: string,
  subtitle: string,
  slideNum: number,
  totalSlides: number,
  printDateLabel: string
) {
  slide.background = { color: COLORS.bgLight };

  slide.addShape("rect", {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.9,
    fill: { color: COLORS.navyDark },
    line: { type: "none" },
  });
  slide.addShape("rect", {
    x: 0,
    y: 0.9,
    w: 13.333,
    h: 0.055,
    fill: { color: COLORS.gold },
    line: { type: "none" },
  });

  slide.addText(title, {
    x: 0.5,
    y: 0.13,
    w: 10.6,
    h: 0.42,
    fontFace: "Arial",
    fontSize: 20,
    bold: true,
    color: COLORS.white,
  });
  slide.addText(subtitle, {
    x: 0.5,
    y: 0.52,
    w: 10.8,
    h: 0.28,
    fontFace: "Arial",
    fontSize: 10.5,
    color: "CBD5E1",
  });
  slide.addText("DISKOMLEKAU", {
    x: 10.95,
    y: 0.27,
    w: 1.88,
    h: 0.34,
    align: "right",
    fontFace: "Arial",
    fontSize: 9.5,
    bold: true,
    color: COLORS.gold,
  });

  // Watermark footer di setiap slide
  slide.addShape("rect", {
    x: 0,
    y: 7.12,
    w: 13.333,
    h: 0.38,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.5 },
  });
  slide.addText(
    `Diunduh: ${printDateLabel}  |  Sumber: SIP Korps Elektronika TNI AU`,
    {
      x: 0.5,
      y: 7.18,
      w: 10.2,
      h: 0.26,
      fontFace: "Arial",
      fontSize: 8.5,
      color: COLORS.slate,
    }
  );
  slide.addText(`Slide ${slideNum} / ${totalSlides}`, {
    x: 11.1,
    y: 7.18,
    w: 1.73,
    h: 0.26,
    align: "right",
    fontFace: "Arial",
    fontSize: 8.5,
    bold: true,
    color: COLORS.navy,
  });
}

export async function exportPersonelElektronikaPptx(
  personnel: Personnel[]
): Promise<RekapPptxResult> {
  const total = personnel.length;
  const now = new Date();
  const printDateLabel = formatPrintDate(now);
  const TOTAL_SLIDES = 6;

  // Hitung seluruh metrik secara dinamis dari data aktif
  let radar = 0;
  let komunikasi = 0;
  let avionik = 0;
  let belumTerpetakan = 0;

  let perwira = 0;
  let bintara = 0;
  let tamtama = 0;
  let pati = 0;
  let pamen = 0;
  let pama = 0;

  const eduCounts: Record<"S3" | "S2" | "S1" | "D3" | "SMA", number> = {
    S3: 0,
    S2: 0,
    S1: 0,
    D3: 0,
    SMA: 0,
  };
  let seskoTni = 0;
  let lemhannas = 0;

  const kotamaMap = new Map<string, number>();
  const kosekMap = new Map<string, number>();
  let jabOver2 = 0;
  let jabOver3 = 0;
  let jabOver4 = 0;

  const rankCounts = new Map<string, number>();
  RANK_HIERARCHY.forEach((r) => rankCounts.set(r.id, 0));

  for (const p of personnel) {
    // Sub-Korps
    const sub = classifySubKorps(p);
    if (sub === "Radar") radar++;
    else if (sub === "Komunikasi") komunikasi++;
    else if (sub === "Avionik") avionik++;
    else belumTerpetakan++;

    // Golongan & Pangkat
    const gol = getGolonganKepangkatan(p.PANGKAT);
    if (gol === "Perwira") {
      perwira++;
      const lower = (p.PANGKAT || "").toLowerCase();
      if (["marsekal", "marsdya", "marsda", "marsma"].some((r) => lower.includes(r))) pati++;
      else if (["kolonel", "letkol", "mayor", "kol", "may"].some((r) => lower.includes(r))) pamen++;
      else pama++;
    } else if (gol === "Bintara") {
      bintara++;
    } else {
      tamtama++;
    }

    const rDef = findRankDefinition(p.PANGKAT);
    if (rDef) {
      rankCounts.set(rDef.id, (rankCounts.get(rDef.id) || 0) + 1);
    }

    // Kualifikasi akademik
    const rawDikumti =
      (p as unknown as Record<string, unknown>).DIKUMTI ||
      (p as unknown as Record<string, unknown>).dikumti ||
      p.PENDIDIKAN ||
      "";
    const normDikumti = normalizeDikumti(rawDikumti);
    if (normDikumti.level) {
      eduCounts[normDikumti.level]++;
    } else {
      const fromNama = classifyAcademicQualification({ NAMA: p.NAMA });
      if (fromNama !== "SMA") eduCounts[fromNama]++;
    }

    // Pendidikan strategis
    if (isLulusanSeskoTNI(p)) seskoTni++;
    if (isLulusanLemhannas(p)) lemhannas++;

    // Kotama & Kosek
    const kotama = (p.KOTAMA || "").trim() || "Belum Terisi";
    kotamaMap.set(kotama, (kotamaMap.get(kotama) || 0) + 1);

    const kotas = (p.KOTAS || "").trim();
    if (/kosek/i.test(kotas)) {
      const label = kotas.toUpperCase().replace(/\s+/g, " ");
      kosekMap.set(label, (kosekMap.get(label) || 0) + 1);
    }

    // Masa jabatan
    const dur = calculateMasaJabatan(p.TMT_JABATAN || p.TGL_SKEP, p.TMT_PANGKAT);
    if (dur > 4) jabOver4++;
    if (dur > 3) jabOver3++;
    if (dur > 2) jabOver2++;
  }

  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "SIP Korps Elektronika TNI AU";
  pptx.subject = "Rekapitulasi Garis Besar Personel Korps Elektronika TNI AU";
  pptx.title = "Rekap Personel Elektronika TNI AU";

  // =========================================================================
  // SLIDE 1: SAMPUL
  // =========================================================================
  const s1 = pptx.addSlide();
  s1.background = { color: COLORS.navyDark };
  s1.addShape("rect", {
    x: 0,
    y: 0,
    w: 0.28,
    h: 7.5,
    fill: { color: COLORS.gold },
    line: { type: "none" },
  });
  s1.addShape("rect", {
    x: 9.45,
    y: 0,
    w: 3.883,
    h: 7.5,
    fill: { color: COLORS.navy },
    line: { type: "none" },
  });
  s1.addShape("rect", {
    x: 9.45,
    y: 0,
    w: 0.045,
    h: 7.5,
    fill: { color: COLORS.sky },
    line: { type: "none" },
  });

  s1.addText("TENTARA NASIONAL INDONESIA ANGKATAN UDARA", {
    x: 0.85,
    y: 1.45,
    w: 8.2,
    h: 0.35,
    fontFace: "Arial",
    fontSize: 12,
    bold: true,
    color: COLORS.gold,
    charSpacing: 1.5,
  });
  s1.addText("Rekapitulasi Personel\nKorps Elektronika (Lek)", {
    x: 0.85,
    y: 1.98,
    w: 8.2,
    h: 1.7,
    fontFace: "Arial",
    fontSize: 39,
    bold: true,
    color: COLORS.white,
    lineSpacingMultiple: 1.12,
  });
  s1.addText("Ringkasan Kekuatan, Profesi, Pangkat, Pendidikan & Sebaran Kotama", {
    x: 0.85,
    y: 3.82,
    w: 8.1,
    h: 0.45,
    fontFace: "Arial",
    fontSize: 16,
    color: "7DD3FC",
  });
  s1.addShape("rect", {
    x: 0.85,
    y: 4.48,
    w: 2.8,
    h: 0.06,
    fill: { color: COLORS.gold },
    line: { type: "none" },
  });
  s1.addText(`Tanggal Cetak: ${printDateLabel}\nSumber: SIP Korps Elektronika TNI AU (DISKOMLEKAU)`, {
    x: 0.85,
    y: 4.82,
    w: 8.0,
    h: 0.9,
    fontFace: "Arial",
    fontSize: 12,
    color: "CBD5E1",
    lineSpacingMultiple: 1.45,
  });

  // Panel KPI Sampul
  const coverCards = [
    { label: "TOTAL PERSONEL AKTIF", value: fmt(total), desc: "Basis data aktif saat cetak" },
    { label: "PERWIRA / BINTARA / TAMTAMA", value: `${fmt(perwira)} / ${fmt(bintara)} / ${fmt(tamtama)}`, desc: "Komposisi 3 golongan", small: true },
    { label: "RADAR • KOM • AVIONIK", value: `${fmt(radar)} • ${fmt(komunikasi)} • ${fmt(avionik)}`, desc: `Belum terpetakan: ${fmt(belumTerpetakan)}`, small: true },
  ];
  coverCards.forEach((c, idx) => {
    const yy = 1.75 + idx * 1.45;
    s1.addShape("roundRect", {
      x: 9.88,
      y: yy,
      w: 3.02,
      h: 1.2,
      rectRadius: 0.08,
      fill: { color: COLORS.navyDark },
      line: { color: COLORS.sky, width: 1 },
    });
    s1.addText(c.label, {
      x: 10.04,
      y: yy + 0.14,
      w: 2.7,
      h: 0.22,
      fontFace: "Arial",
      fontSize: 8.2,
      bold: true,
      color: COLORS.gold,
    });
    s1.addText(c.value, {
      x: 10.04,
      y: yy + 0.39,
      w: 2.7,
      h: 0.45,
      fontFace: "Arial",
      fontSize: c.small ? 17 : 28,
      bold: true,
      color: COLORS.white,
    });
    s1.addText(c.desc, {
      x: 10.04,
      y: yy + 0.87,
      w: 2.7,
      h: 0.22,
      fontFace: "Arial",
      fontSize: 8.5,
      color: "94A3B8",
    });
  });

  // Watermark kecil di sampul
  s1.addText(`Diunduh: ${printDateLabel}  |  Sumber: SIP Korps Elektronika TNI AU`, {
    x: 0.85,
    y: 7.05,
    w: 8.2,
    h: 0.25,
    fontFace: "Arial",
    fontSize: 8.5,
    color: "94A3B8",
  });

  // =========================================================================
  // SLIDE 2: RINGKASAN KEKUATAN
  // =========================================================================
  const s2 = pptx.addSlide();
  addSlideHeaderAndWatermark(
    s2,
    "1. Ringkasan Kekuatan Personel",
    "Total Personel Aktif, Komposisi Perwira / Bintara / Tamtama & Proporsi",
    2,
    TOTAL_SLIDES,
    printDateLabel
  );

  const kpiRow = [
    { label: "Total Personel", val: fmt(total), sub: "100% Data Aktif", color: COLORS.navyMid },
    { label: "Perwira (PA)", val: fmt(perwira), sub: `${pct(perwira, total)} · Pati ${pati} / Pamen ${pamen} / Pama ${pama}`, color: COLORS.sky },
    { label: "Bintara (BA)", val: fmt(bintara), sub: `${pct(bintara, total)} dari total kekuatan`, color: COLORS.emerald },
    { label: "Tamtama (TA)", val: fmt(tamtama), sub: `${pct(tamtama, total)} dari total kekuatan`, color: COLORS.amber },
  ];
  kpiRow.forEach((k, idx) => {
    const xx = 0.5 + idx * 3.12;
    s2.addShape("roundRect", {
      x: xx,
      y: 1.18,
      w: 2.95,
      h: 1.18,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.border, width: 0.75 },
    });
    s2.addShape("rect", {
      x: xx,
      y: 1.18,
      w: 0.09,
      h: 1.18,
      fill: { color: k.color },
      line: { type: "none" },
    });
    s2.addText(k.label.toUpperCase(), {
      x: xx + 0.22,
      y: 1.3,
      w: 2.6,
      h: 0.24,
      fontFace: "Arial",
      fontSize: 9,
      bold: true,
      color: COLORS.slate,
    });
    s2.addText(k.val, {
      x: xx + 0.22,
      y: 1.52,
      w: 2.6,
      h: 0.45,
      fontFace: "Arial",
      fontSize: 25,
      bold: true,
      color: COLORS.navyDark,
    });
    s2.addText(k.sub, {
      x: xx + 0.22,
      y: 1.98,
      w: 2.6,
      h: 0.28,
      fontFace: "Arial",
      fontSize: 8.2,
      color: COLORS.slate700,
    });
  });

  // Tabel ringkasan golongan
  s2.addText("Tabel Rekapitulasi Golongan Kepangkatan", {
    x: 0.5,
    y: 2.62,
    w: 5.8,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12.5,
    bold: true,
    color: COLORS.navyDark,
  });
  const golRows: PptxGenJS.TableRow[] = [
    [
      { text: "Golongan", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Jumlah", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Persentase", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    [
      { text: "Perwira (Pati/Pamen/Pama)", options: { bold: true, fill: { color: COLORS.white } } },
      { text: fmt(perwira), options: { align: "center", fill: { color: COLORS.white } } },
      { text: pct(perwira, total), options: { align: "center", bold: true, fill: { color: COLORS.white } } },
    ],
    [
      { text: "  • Perwira Tinggi (Pati)", options: { fill: { color: COLORS.rowAlt }, fontSize: 9.5 } },
      { text: fmt(pati), options: { align: "center", fill: { color: COLORS.rowAlt }, fontSize: 9.5 } },
      { text: pct(pati, total), options: { align: "center", fill: { color: COLORS.rowAlt }, fontSize: 9.5 } },
    ],
    [
      { text: "  • Perwira Menengah (Pamen)", options: { fill: { color: COLORS.white }, fontSize: 9.5 } },
      { text: fmt(pamen), options: { align: "center", fill: { color: COLORS.white }, fontSize: 9.5 } },
      { text: pct(pamen, total), options: { align: "center", fill: { color: COLORS.white }, fontSize: 9.5 } },
    ],
    [
      { text: "  • Perwira Pertama (Pama)", options: { fill: { color: COLORS.rowAlt }, fontSize: 9.5 } },
      { text: fmt(pama), options: { align: "center", fill: { color: COLORS.rowAlt }, fontSize: 9.5 } },
      { text: pct(pama, total), options: { align: "center", fill: { color: COLORS.rowAlt }, fontSize: 9.5 } },
    ],
    [
      { text: "Bintara", options: { bold: true, fill: { color: COLORS.white } } },
      { text: fmt(bintara), options: { align: "center", fill: { color: COLORS.white } } },
      { text: pct(bintara, total), options: { align: "center", bold: true, fill: { color: COLORS.white } } },
    ],
    [
      { text: "Tamtama", options: { bold: true, fill: { color: COLORS.rowAlt } } },
      { text: fmt(tamtama), options: { align: "center", fill: { color: COLORS.rowAlt } } },
      { text: pct(tamtama, total), options: { align: "center", bold: true, fill: { color: COLORS.rowAlt } } },
    ],
    [
      { text: "TOTAL KESELURUHAN", options: { bold: true, fill: { color: COLORS.blueSoft } } },
      { text: fmt(total), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
      { text: "100%", options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
    ],
  ];
  s2.addTable(golRows, {
    x: 0.5,
    y: 2.98,
    w: 5.95,
    colW: [3.2, 1.4, 1.35],
    fontFace: "Arial",
    fontSize: 10.5,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.44,
    valign: "middle",
  });

  // Grafik Donat Proporsi Golongan
  s2.addShape("roundRect", {
    x: 6.72,
    y: 2.62,
    w: 6.1,
    h: 4.18,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s2.addText("Proporsi Golongan Kepangkatan", {
    x: 6.95,
    y: 2.78,
    w: 5.6,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12,
    bold: true,
    color: COLORS.navyDark,
  });
  if (total > 0) {
    s2.addChart(
      "doughnut",
      [
        {
          name: "Golongan",
          labels: ["Perwira", "Bintara", "Tamtama"],
          values: [perwira, bintara, tamtama],
        },
      ],
      {
        x: 6.95,
        y: 3.15,
        w: 5.65,
        h: 3.45,
        chartColors: [COLORS.navyMid, COLORS.emerald, COLORS.amber],
        showLegend: true,
        legendPos: "b",
        showPercent: true,
        showValue: true,
        dataLabelColor: COLORS.white,
        dataLabelFontSize: 10,
      }
    );
  } else {
    s2.addText("Belum ada data personel aktif.", {
      x: 7.2,
      y: 4.5,
      w: 5.2,
      h: 0.4,
      align: "center",
      fontFace: "Arial",
      fontSize: 13,
      color: COLORS.slate,
    });
  }

  // =========================================================================
  // SLIDE 3: SUB-KORPS & PROFESI
  // =========================================================================
  const s3 = pptx.addSlide();
  addSlideHeaderAndWatermark(
    s3,
    "2. Sebaran Sub-Korps & Profesi",
    "Klasifikasi Radar, Komunikasi, Avionik & Belum Terpetakan",
    3,
    TOTAL_SLIDES,
    printDateLabel
  );

  const subItems = [
    { label: "Radar", count: radar, color: COLORS.orange },
    { label: "Komunikasi", count: komunikasi, color: COLORS.navyMid },
    { label: "Avionik", count: avionik, color: COLORS.purple },
    { label: "Belum Terpetakan", count: belumTerpetakan, color: COLORS.slate },
  ];

  subItems.forEach((item, idx) => {
    const xx = 0.5 + idx * 3.12;
    s3.addShape("roundRect", {
      x: xx,
      y: 1.2,
      w: 2.95,
      h: 1.15,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.border, width: 0.75 },
    });
    s3.addShape("rect", {
      x: xx,
      y: 1.2,
      w: 2.95,
      h: 0.08,
      fill: { color: item.color },
      line: { type: "none" },
    });
    s3.addText(item.label.toUpperCase(), {
      x: xx + 0.18,
      y: 1.38,
      w: 2.6,
      h: 0.24,
      fontFace: "Arial",
      fontSize: 9,
      bold: true,
      color: COLORS.slate,
    });
    s3.addText(fmt(item.count), {
      x: xx + 0.18,
      y: 1.62,
      w: 2.6,
      h: 0.42,
      fontFace: "Arial",
      fontSize: 25,
      bold: true,
      color: COLORS.navyDark,
    });
    s3.addText(`${pct(item.count, total)} dari total personel`, {
      x: xx + 0.18,
      y: 2.04,
      w: 2.6,
      h: 0.22,
      fontFace: "Arial",
      fontSize: 8.5,
      color: COLORS.slate700,
    });
  });

  // Grafik Batang Sub-Korps
  s3.addShape("roundRect", {
    x: 0.5,
    y: 2.6,
    w: 7.05,
    h: 4.18,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s3.addText("Perbandingan Jumlah Personel per Sub-Korps", {
    x: 0.72,
    y: 2.75,
    w: 6.5,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12,
    bold: true,
    color: COLORS.navyDark,
  });
  s3.addChart(
    "bar",
    [
      {
        name: "Jumlah Personel",
        labels: subItems.map((s) => s.label),
        values: subItems.map((s) => s.count),
      },
    ],
    {
      x: 0.68,
      y: 3.12,
      w: 6.68,
      h: 3.45,
      barDir: "col",
      chartColors: [COLORS.navyMid],
      showLegend: false,
      showValue: true,
      dataLabelFontSize: 11,
      dataLabelColor: COLORS.navyDark,
      valGridLine: { color: "E2E8F0", size: 0.5 },
    }
  );

  // Tabel persentase di kanan
  const subTable: PptxGenJS.TableRow[] = [
    [
      { text: "Sub-Korps", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Jml", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "%", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    ...subItems.map((it, i) => [
      { text: it.label, options: { bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(it.count), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: pct(it.count, total), options: { align: "center" as const, bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
    ]),
    [
      { text: "TOTAL", options: { bold: true, fill: { color: COLORS.blueSoft } } },
      { text: fmt(total), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: total > 0 ? "100%" : "0%", options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
    ],
  ];
  s3.addTable(subTable, {
    x: 7.82,
    y: 2.6,
    w: 5.0,
    colW: [2.45, 1.3, 1.25],
    fontFace: "Arial",
    fontSize: 10.5,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.62,
    valign: "middle",
  });

  // =========================================================================
  // SLIDE 4: DISTRIBUSI STRATA PANGKAT (22 STRATA)
  // =========================================================================
  const s4 = pptx.addSlide();
  addSlideHeaderAndWatermark(
    s4,
    "3. Distribusi Strata Pangkat (22 Strata)",
    "Perbandingan Kekuatan dari Marsekal hingga Prada sesuai Urutan Resmi TNI AU",
    4,
    TOTAL_SLIDES,
    printDateLabel
  );

  const rankLabels = RANK_HIERARCHY.map((r) => r.code);
  const rankValues = RANK_HIERARCHY.map((r) => rankCounts.get(r.id) || 0);

  s4.addShape("roundRect", {
    x: 0.5,
    y: 1.15,
    w: 12.33,
    h: 4.35,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s4.addChart(
    "bar",
    [{ name: "Jumlah Personel", labels: rankLabels, values: rankValues }],
    {
      x: 0.68,
      y: 1.3,
      w: 11.98,
      h: 4.05,
      barDir: "col",
      chartColors: [COLORS.navyMid],
      showLegend: false,
      showValue: true,
      dataLabelFontSize: 7.5,
      dataLabelColor: COLORS.navyDark,
      catAxisLabelFontSize: 7.5,
      valAxisLabelFontSize: 8.5,
      valGridLine: { color: "E2E8F0", size: 0.5 },
    }
  );

  // Ringkasan 2 baris 22 strata di bawah grafik
  const half = 11;
  const rRow1: PptxGenJS.TableRow[] = [
    RANK_HIERARCHY.slice(0, half).map((r) => ({
      text: r.code,
      options: { bold: true, align: "center" as const, fill: { color: COLORS.navyDark }, color: COLORS.white, fontSize: 7.5 },
    })),
    RANK_HIERARCHY.slice(0, half).map((r) => ({
      text: fmt(rankCounts.get(r.id) || 0),
      options: { bold: true, align: "center" as const, fill: { color: COLORS.white }, color: COLORS.navyDark, fontSize: 8.2 },
    })),
  ];
  const rRow2: PptxGenJS.TableRow[] = [
    RANK_HIERARCHY.slice(half, 22).map((r) => ({
      text: r.code,
      options: { bold: true, align: "center" as const, fill: { color: COLORS.navyMid }, color: COLORS.white, fontSize: 7.5 },
    })),
    RANK_HIERARCHY.slice(half, 22).map((r) => ({
      text: fmt(rankCounts.get(r.id) || 0),
      options: { bold: true, align: "center" as const, fill: { color: COLORS.white }, color: COLORS.navyDark, fontSize: 8.2 },
    })),
  ];
  s4.addTable(rRow1, {
    x: 0.5,
    y: 5.62,
    w: 12.33,
    colW: Array(half).fill(12.33 / half),
    fontFace: "Arial",
    border: { type: "solid", color: COLORS.border, pt: 0.4 },
    rowH: 0.3,
    valign: "middle",
  });
  s4.addTable(rRow2, {
    x: 0.5,
    y: 6.3,
    w: 12.33,
    colW: Array(Math.max(1, RANK_HIERARCHY.slice(half, 22).length)).fill(
      12.33 / Math.max(1, RANK_HIERARCHY.slice(half, 22).length)
    ),
    fontFace: "Arial",
    border: { type: "solid", color: COLORS.border, pt: 0.4 },
    rowH: 0.3,
    valign: "middle",
  });

  // =========================================================================
  // SLIDE 5: KUALIFIKASI AKADEMIK & PENDIDIKAN STRATEGIS
  // =========================================================================
  const s5 = pptx.addSlide();
  addSlideHeaderAndWatermark(
    s5,
    "4. Kualifikasi Akademik & Pendidikan Strategis",
    "Distribusi S3 / S2 / S1 / D3 / SMA serta Lulusan Sesko TNI & Lemhannas",
    5,
    TOTAL_SLIDES,
    printDateLabel
  );

  const eduOrder: ("S3" | "S2" | "S1" | "D3" | "SMA")[] = ["S3", "S2", "S1", "D3", "SMA"];
  s5.addShape("roundRect", {
    x: 0.5,
    y: 1.25,
    w: 6.85,
    h: 4.5,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s5.addText("Distribusi Kualifikasi Akademik (DIKUMTI)", {
    x: 0.74,
    y: 1.42,
    w: 6.3,
    h: 0.32,
    fontFace: "Arial",
    fontSize: 12.5,
    bold: true,
    color: COLORS.navyDark,
  });
  s5.addChart(
    "bar",
    [
      {
        name: "Personel",
        labels: eduOrder,
        values: eduOrder.map((k) => eduCounts[k]),
      },
    ],
    {
      x: 0.68,
      y: 1.82,
      w: 6.48,
      h: 3.7,
      barDir: "col",
      chartColors: [COLORS.sky],
      showLegend: false,
      showValue: true,
      dataLabelFontSize: 11,
      dataLabelColor: COLORS.navyDark,
      valGridLine: { color: "E2E8F0", size: 0.5 },
    }
  );

  // Tabel Pendidikan Akademik & Strategis di kanan
  const eduTable: PptxGenJS.TableRow[] = [
    [
      { text: "Jenjang Pendidikan", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Jumlah", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "% Total", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    ...eduOrder.map((k, i) => [
      { text: k, options: { bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(eduCounts[k]), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: pct(eduCounts[k], total), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
    ]),
  ];
  s5.addTable(eduTable, {
    x: 7.62,
    y: 1.25,
    w: 5.2,
    colW: [2.6, 1.3, 1.3],
    fontFace: "Arial",
    fontSize: 10.5,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.42,
    valign: "middle",
  });

  // Kartu Pendidikan Strategis: Sesko TNI & Lemhannas
  const stratCards = [
    { label: "LULUSAN SESKO TNI", val: fmt(seskoTni), color: COLORS.navyMid, desc: `${pct(seskoTni, total)} dari total personel` },
    { label: "LULUSAN LEMHANNAS", val: fmt(lemhannas), color: COLORS.gold, desc: `${pct(lemhannas, total)} dari total personel` },
  ];
  stratCards.forEach((sc, i) => {
    const yy = 4.02 + i * 1.05;
    s5.addShape("roundRect", {
      x: 7.62,
      y: yy,
      w: 5.2,
      h: 0.9,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.border, width: 0.75 },
    });
    s5.addShape("rect", {
      x: 7.62,
      y: yy,
      w: 0.1,
      h: 0.9,
      fill: { color: sc.color },
      line: { type: "none" },
    });
    s5.addText(sc.label, {
      x: 7.88,
      y: yy + 0.15,
      w: 3.1,
      h: 0.26,
      fontFace: "Arial",
      fontSize: 10,
      bold: true,
      color: COLORS.slate,
    });
    s5.addText(sc.desc, {
      x: 7.88,
      y: yy + 0.45,
      w: 3.1,
      h: 0.24,
      fontFace: "Arial",
      fontSize: 8.8,
      color: COLORS.slate700,
    });
    s5.addText(sc.val, {
      x: 10.9,
      y: yy + 0.2,
      w: 1.72,
      h: 0.48,
      align: "right",
      fontFace: "Arial",
      fontSize: 26,
      bold: true,
      color: COLORS.navyDark,
    });
  });

  // =========================================================================
  // SLIDE 6: SEBARAN KOTAMA & MASA JABATAN
  // =========================================================================
  const s6 = pptx.addSlide();
  addSlideHeaderAndWatermark(
    s6,
    "5. Sebaran Kotama/Kosek & Indikator Masa Jabatan",
    "Distribusi Kekuatan per Kotama Utama serta Evaluasi Jabatan > 2 / 3 / 4 Tahun",
    6,
    TOTAL_SLIDES,
    printDateLabel
  );

  const sortedKotama = Array.from(kotamaMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  s6.addShape("roundRect", {
    x: 0.5,
    y: 1.2,
    w: 7.2,
    h: 5.55,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s6.addText("Sebaran Personel per Kotama Utama", {
    x: 0.72,
    y: 1.36,
    w: 6.7,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12.5,
    bold: true,
    color: COLORS.navyDark,
  });

  if (sortedKotama.length > 0) {
    s6.addChart(
      "bar",
      [
        {
          name: "Jumlah Personel",
          labels: sortedKotama.map(([name]) => name.slice(0, 18)),
          values: sortedKotama.map(([, count]) => count),
        },
      ],
      {
        x: 0.65,
        y: 1.72,
        w: 6.85,
        h: 4.82,
        barDir: "bar",
        chartColors: [COLORS.navyMid],
        showLegend: false,
        showValue: true,
        dataLabelFontSize: 9.5,
        dataLabelColor: COLORS.navyDark,
        catAxisLabelFontSize: 9.2,
        valGridLine: { color: "E2E8F0", size: 0.5 },
      }
    );
  }

  // Indikator Masa Jabatan (> 2, > 3, > 4 tahun)
  s6.addText("Indikator Masa Jabatan", {
    x: 7.98,
    y: 1.2,
    w: 4.85,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12.5,
    bold: true,
    color: COLORS.navyDark,
  });

  const jabCards = [
    { label: "Jabatan > 2 Tahun", count: jabOver2, color: COLORS.sky },
    { label: "Jabatan > 3 Tahun", count: jabOver3, color: COLORS.amber },
    { label: "Jabatan > 4 Tahun", count: jabOver4, color: COLORS.rose },
  ];
  jabCards.forEach((jc, idx) => {
    const yy = 1.62 + idx * 0.92;
    s6.addShape("roundRect", {
      x: 7.98,
      y: yy,
      w: 4.85,
      h: 0.78,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.border, width: 0.75 },
    });
    s6.addShape("rect", {
      x: 7.98,
      y: yy,
      w: 0.1,
      h: 0.78,
      fill: { color: jc.color },
      line: { type: "none" },
    });
    s6.addText(jc.label, {
      x: 8.22,
      y: yy + 0.16,
      w: 2.75,
      h: 0.25,
      fontFace: "Arial",
      fontSize: 11,
      bold: true,
      color: COLORS.navyDark,
    });
    s6.addText(`${pct(jc.count, total)} dari total personel`, {
      x: 8.22,
      y: yy + 0.43,
      w: 2.75,
      h: 0.2,
      fontFace: "Arial",
      fontSize: 8.5,
      color: COLORS.slate,
    });
    s6.addText(fmt(jc.count), {
      x: 11.0,
      y: yy + 0.16,
      w: 1.65,
      h: 0.44,
      align: "right",
      fontFace: "Arial",
      fontSize: 22,
      bold: true,
      color: COLORS.navyDark,
    });
  });

  // Ringkasan Kosek Utama
  const sortedKosek = Array.from(kosekMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  s6.addText("Sebaran Kosek Utama", {
    x: 7.98,
    y: 4.5,
    w: 4.85,
    h: 0.28,
    fontFace: "Arial",
    fontSize: 11.5,
    bold: true,
    color: COLORS.navyDark,
  });
  const kosekRows: PptxGenJS.TableRow[] = [
    [
      { text: "Kosek", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Jumlah", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    ...(sortedKosek.length > 0
      ? sortedKosek.slice(0, 5).map(([k, v], i) => [
          { text: k, options: { bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
          { text: fmt(v), options: { align: "center" as const, bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
        ])
      : [
          [
            { text: "Belum ada data Kosek", options: { fill: { color: COLORS.white }, italic: true } },
            { text: "-", options: { align: "center" as const, fill: { color: COLORS.white } } },
          ],
        ]),
  ];
  s6.addTable(kosekRows, {
    x: 7.98,
    y: 4.84,
    w: 4.85,
    colW: [3.35, 1.5],
    fontFace: "Arial",
    fontSize: 9.8,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.36,
    valign: "middle",
  });

  // Output anti-.zip: arraybuffer → Blob baru dengan MIME resmi PowerPoint
  const rawOutput = await pptx.write({ outputType: "arraybuffer" });
  const arrayBuffer = await normalizePptxOutputToArrayBuffer(rawOutput);
  const method = await savePptxArrayBuffer(arrayBuffer, REKAP_PERSONEL_PPTX_FILENAME, {
    title: "Rekap Personel Elektronika TNI AU",
    text: `Presentasi rekapitulasi dinamis ${fmt(total)} personel Korps Elektronika TNI AU`,
  });

  return { filename: REKAP_PERSONEL_PPTX_FILENAME, method, totalPersonnel: total };
}
