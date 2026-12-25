import PptxGenJS from "pptxgenjs";
import {
  ALPALHAN_BARU_LIST,
  BINPROFLEK_FOOTER_TOTAL,
  ELIGIBLE_SELEKSI_ROWS,
  KEBUTUHAN_100_DIK_ROWS,
  KEBUTUHAN_100_DIK_TOTAL,
  KPI_UTAMA,
  PEMENUHAN_METADATA,
  PROYEKSI_CHART_ANNUAL,
  PROYEKSI_SKENARIO_100,
  PROYEKSI_SKENARIO_80,
  RADAR_GCI_LIST,
  REGULASI_CARDS,
  RINGKASAN_BY_SCENARIO,
  TargetScenario,
  formatPaBaTa,
} from "../data/pemenuhanSatuanBaruData";

export type PptxExportMethod = "download" | "share";

export interface PptxExportResult {
  filename: string;
  method: PptxExportMethod;
}

const COLORS = {
  navyDark: "071E3B",
  navy: "0B2A52",
  navyMid: "1E5AA8",
  sky: "0EA5E9",
  gold: "FACC15",
  goldDark: "B45309",
  bgLight: "F4F7FB",
  white: "FFFFFF",
  slate900: "0F172A",
  slate700: "334155",
  slate500: "64748B",
  border: "CBD5E1",
  rowAlt: "EDF2F8",
  emerald: "059669",
  amberBg: "FEF3C7",
  blueSoft: "E0F2FE",
  greenSoft: "DCFCE7",
  slateSoft: "E2E8F0",
};

function addSlideChrome(
  slide: PptxGenJS.Slide,
  title: string,
  subtitle: string,
  slideNum: number,
  totalSlides: number
) {
  slide.background = { color: COLORS.bgLight };

  // Top navy bar
  slide.addShape("rect", {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.92,
    fill: { color: COLORS.navyDark },
    line: { type: "none" },
  });
  // Gold accent strip
  slide.addShape("rect", {
    x: 0,
    y: 0.92,
    w: 13.333,
    h: 0.055,
    fill: { color: COLORS.gold },
    line: { type: "none" },
  });

  slide.addText(title, {
    x: 0.5,
    y: 0.14,
    w: 10.6,
    h: 0.42,
    fontFace: "Arial",
    fontSize: 20,
    bold: true,
    color: COLORS.white,
  });
  slide.addText(subtitle, {
    x: 0.5,
    y: 0.53,
    w: 10.8,
    h: 0.28,
    fontFace: "Arial",
    fontSize: 10.5,
    color: "CBD5E1",
  });

  slide.addText("BINPROFLEK • LEK", {
    x: 10.9,
    y: 0.27,
    w: 1.95,
    h: 0.34,
    align: "right",
    fontFace: "Arial",
    fontSize: 9.5,
    bold: true,
    color: COLORS.gold,
  });

  // Footer
  slide.addShape("rect", {
    x: 0,
    y: 7.12,
    w: 13.333,
    h: 0.38,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.5 },
  });
  slide.addText(
    "SIP Korps Elektronika (LEK) TNI AU  |  Sumber: Paparan Binproflek",
    {
      x: 0.5,
      y: 7.18,
      w: 9.5,
      h: 0.26,
      fontFace: "Arial",
      fontSize: 8.5,
      color: COLORS.slate500,
    }
  );
  slide.addText(`Halaman ${slideNum} / ${totalSlides}`, {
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

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

const PPTX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const PPTX_FILENAME = "Pemenuhan_Personel_Satuan_Baru_Lek.pptx";

interface CapacitorFilesystemPlugin {
  writeFile: (options: {
    path: string;
    data: string;
    directory: string;
    recursive?: boolean;
  }) => Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share: (options: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
  };
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function") return null;
  return cap;
}

function isAndroidWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /\bwv\b/i.test(ua) || (/Android/i.test(ua) && /Version\/\d+\.\d+/i.test(ua));
}

function ensurePptxExtension(name: string): string {
  const trimmed = (name || PPTX_FILENAME).trim();
  const base = trimmed.replace(/\.(zip|bin)$/i, "");
  return base.toLowerCase().endsWith(".pptx") ? base : `${base}.pptx`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function saveViaCapacitor(
  arrayBuffer: ArrayBuffer,
  filename: string
): Promise<boolean> {
  const cap = getCapacitor();
  if (!cap?.isNativePlatform?.()) return false;

  const filesystem = cap.Plugins?.Filesystem;
  if (!filesystem || typeof filesystem.writeFile !== "function") return false;

  const base64Data = arrayBufferToBase64(arrayBuffer);
  const share = cap.Plugins?.Share;

  // Simpan ke CACHE terlebih dahulu untuk dibagikan/dibuka via Share Sheet,
  // atau fallback ke DOCUMENTS agar file .pptx tersimpan aman di perangkat.
  const targetDirectory =
    share && typeof share.share === "function" ? "CACHE" : "DOCUMENTS";

  try {
    const writeRes = await filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: targetDirectory,
      recursive: true,
    });

    if (share && typeof share.share === "function" && writeRes?.uri) {
      await share.share({
        title: PEMENUHAN_METADATA.title,
        text: "Paparan Pemenuhan Personel Satuan Baru Korps Elektronika TNI AU (Binproflek)",
        url: writeRes.uri,
        dialogTitle: "Simpan atau Bagikan Presentasi (.pptx)",
      });
    }
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    // Jika CACHE gagal, coba simpan langsung ke DOCUMENTS
    if (targetDirectory === "CACHE") {
      try {
        await filesystem.writeFile({
          path: filename,
          data: base64Data,
          directory: "DOCUMENTS",
          recursive: true,
        });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

async function savePptxArrayBuffer(
  arrayBuffer: ArrayBuffer,
  rawFilename: string
): Promise<PptxExportMethod> {
  const filename = ensurePptxExtension(rawFilename);

  // 1. Android / Capacitor APK: simpan via Filesystem & bagikan/buka via Share
  const savedNative = await saveViaCapacitor(arrayBuffer, filename);
  if (savedNative) {
    return "share";
  }

  // 2. Selalu bungkus ArrayBuffer menjadi Blob BARU dengan MIME resmi PowerPoint (.pptx)
  // (jangan pernah memakai blob.type bawaan JSZip karena berisi "application/zip")
  const pptxBlob = new Blob([arrayBuffer], { type: PPTX_MIME_TYPE });

  const canTryWebShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    typeof File !== "undefined";

  // 3. Android WebView (non-Capacitor plugin): coba Web Share File .pptx dulu bila didukung
  if (isAndroidWebView() && canTryWebShare) {
    try {
      const pptxFile = new File([pptxBlob], filename, { type: PPTX_MIME_TYPE });
      if (navigator.canShare({ files: [pptxFile] })) {
        await navigator.share({
          files: [pptxFile],
          title: PEMENUHAN_METADATA.title,
          text: "Paparan Pemenuhan Personel Satuan Baru Korps Elektronika TNI AU (Binproflek)",
        });
        return "share";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      // Lanjut ke unduhan anchor Blob
    }
  }

  // 4. Browser web standar: unduh eksplisit <a download="...pptx"> dari Blob ber-MIME resmi PowerPoint
  try {
    const url = URL.createObjectURL(pptxBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.type = PPTX_MIME_TYPE;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 2000);
    return "download";
  } catch (downloadErr) {
    if (canTryWebShare) {
      const pptxFile = new File([pptxBlob], filename, { type: PPTX_MIME_TYPE });
      if (navigator.canShare({ files: [pptxFile] })) {
        await navigator.share({
          files: [pptxFile],
          title: PEMENUHAN_METADATA.title,
        });
        return "share";
      }
    }
    throw downloadErr;
  }
}

export async function exportPemenuhanSatuanBaruPptx(
  activeScenario: TargetScenario = "100"
): Promise<PptxExportResult> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pptx.author = "SIP Korps Elektronika TNI AU";
  pptx.subject = "Pemenuhan Personel Satuan Baru (Sumber: Binproflek)";
  pptx.title = "Pemenuhan Personel Satuan Baru Korps Elektronika TNI AU";

  const TOTAL_SLIDES = 8;

  // =====================================================================
  // SLIDE 1: COVER
  // =====================================================================
  const s1 = pptx.addSlide();
  s1.background = { color: COLORS.navyDark };

  // Subtle decorative blocks
  s1.addShape("rect", {
    x: 0,
    y: 0,
    w: 0.28,
    h: 7.5,
    fill: { color: COLORS.gold },
    line: { type: "none" },
  });
  s1.addShape("rect", {
    x: 9.8,
    y: 0,
    w: 3.533,
    h: 7.5,
    fill: { color: COLORS.navy },
    line: { type: "none" },
  });
  s1.addShape("rect", {
    x: 9.8,
    y: 0,
    w: 0.04,
    h: 7.5,
    fill: { color: COLORS.sky },
    line: { type: "none" },
  });

  s1.addText("TENTARA NASIONAL INDONESIA ANGKATAN UDARA", {
    x: 0.85,
    y: 1.55,
    w: 8.6,
    h: 0.35,
    fontFace: "Arial",
    fontSize: 12,
    bold: true,
    color: COLORS.gold,
    charSpacing: 1.8,
  });
  s1.addText("Pemenuhan Personel\nSatuan Baru", {
    x: 0.85,
    y: 2.05,
    w: 8.6,
    h: 1.65,
    fontFace: "Arial",
    fontSize: 40,
    bold: true,
    color: COLORS.white,
    lineSpacingMultiple: 1.12,
  });
  s1.addText("Korps Elektronika (LEK) • Proyeksi 2026–2029", {
    x: 0.85,
    y: 3.85,
    w: 8.5,
    h: 0.48,
    fontFace: "Arial",
    fontSize: 18,
    color: "7DD3FC",
  });

  s1.addShape("rect", {
    x: 0.85,
    y: 4.55,
    w: 2.6,
    h: 0.06,
    fill: { color: COLORS.gold },
    line: { type: "none" },
  });

  s1.addText(
    `Sumber Data: ${PEMENUHAN_METADATA.source}\nTarget Tampilan Aktif: ${activeScenario}% (${
      activeScenario === "100" ? "2.725 Personel" : "2.180 Personel"
    })\nCakupan Paparan: Ringkasan, Regulasi, Proyeksi 2026–2029, Alpalhan Baru (16) & Radar GCI (25)`,
    {
      x: 0.85,
      y: 4.88,
      w: 8.4,
      h: 1.25,
      fontFace: "Arial",
      fontSize: 12,
      color: "CBD5E1",
      lineSpacingMultiple: 1.45,
    }
  );

  // Right cover KPI summary panel
  const coverKpis = [
    { label: "ALPALHANKAM BARU", val: fmt(KPI_UTAMA.alpalhankamBaru.value), desc: "Radar, Rudal, Skadron" },
    { label: "ORGANISASI BARU", val: fmt(KPI_UTAMA.organisasiBaru.value), desc: "Lanud, Wing, Skatek, SOC" },
    { label: "TOTAL KEBUTUHAN 100%", val: fmt(KPI_UTAMA.totalKebutuhan.value), desc: "80% = 2.180 Personel" },
  ];
  coverKpis.forEach((k, i) => {
    const yy = 1.8 + i * 1.48;
    s1.addShape("roundRect", {
      x: 10.22,
      y: yy,
      w: 2.7,
      h: 1.22,
      rectRadius: 0.08,
      fill: { color: COLORS.navyDark },
      line: { color: COLORS.sky, width: 1 },
    });
    s1.addText(k.label, {
      x: 10.36,
      y: yy + 0.14,
      w: 2.42,
      h: 0.22,
      fontFace: "Arial",
      fontSize: 8.5,
      bold: true,
      color: COLORS.gold,
    });
    s1.addText(k.val, {
      x: 10.36,
      y: yy + 0.36,
      w: 2.42,
      h: 0.5,
      fontFace: "Arial",
      fontSize: 28,
      bold: true,
      color: COLORS.white,
    });
    s1.addText(k.desc, {
      x: 10.36,
      y: yy + 0.88,
      w: 2.42,
      h: 0.22,
      fontFace: "Arial",
      fontSize: 8.5,
      color: "94A3B8",
    });
  });

  // =====================================================================
  // SLIDE 2: RINGKASAN
  // =====================================================================
  const s2 = pptx.addSlide();
  addSlideChrome(
    s2,
    "1. Ringkasan Kebutuhan Personel",
    "KPI Utama & Perbandingan Pemenuhan 100% (2.725) vs 80% (2.180)",
    2,
    TOTAL_SLIDES
  );

  // KPI cards
  const kpiCards = [
    { ...KPI_UTAMA.alpalhankamBaru, accent: COLORS.sky },
    { ...KPI_UTAMA.organisasiBaru, accent: COLORS.emerald },
    { ...KPI_UTAMA.totalKebutuhan, accent: COLORS.navyMid },
  ];
  kpiCards.forEach((k, idx) => {
    const xx = 0.5 + idx * 4.18;
    s2.addShape("roundRect", {
      x: xx,
      y: 1.18,
      w: 3.98,
      h: 1.12,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.border, width: 0.75 },
    });
    s2.addShape("rect", {
      x: xx,
      y: 1.18,
      w: 0.1,
      h: 1.12,
      fill: { color: k.accent },
      line: { type: "none" },
    });
    s2.addText(k.label.toUpperCase(), {
      x: xx + 0.26,
      y: 1.3,
      w: 3.55,
      h: 0.24,
      fontFace: "Arial",
      fontSize: 9.5,
      bold: true,
      color: COLORS.slate500,
    });
    s2.addText(fmt(k.value), {
      x: xx + 0.26,
      y: 1.52,
      w: 3.55,
      h: 0.45,
      fontFace: "Arial",
      fontSize: 28,
      bold: true,
      color: COLORS.navyDark,
    });
    s2.addText(k.description, {
      x: xx + 0.26,
      y: 1.98,
      w: 3.55,
      h: 0.24,
      fontFace: "Arial",
      fontSize: 9,
      color: COLORS.slate700,
    });
  });

  // Table 100%
  const d100 = RINGKASAN_BY_SCENARIO["100"];
  s2.addText("Pemenuhan 100% (2.725 Personel)", {
    x: 0.5,
    y: 2.52,
    w: 5.95,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12.5,
    bold: true,
    color: COLORS.navyDark,
  });
  const t100Rows: PptxGenJS.TableRow[] = [
    [
      { text: "Profesi", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "PA", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "BA", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "TA", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Total", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    ...d100.rows.map((r, i) => [
      { text: r.profesi, options: { bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.pa), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.ba), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.ta), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.total), options: { bold: true, align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white }, color: COLORS.navyMid } },
    ]),
    [
      { text: "TOTAL 100%", options: { bold: true, fill: { color: COLORS.blueSoft } } },
      { text: fmt(d100.grandTotal.pa), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: fmt(d100.grandTotal.ba), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: fmt(d100.grandTotal.ta), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: fmt(d100.grandTotal.total), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
    ],
  ];
  s2.addTable(t100Rows, {
    x: 0.5,
    y: 2.86,
    w: 5.95,
    colW: [1.95, 0.95, 0.95, 0.95, 1.15],
    fontFace: "Arial",
    fontSize: 10.5,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.36,
    valign: "middle",
  });

  // Table 80%
  const d80 = RINGKASAN_BY_SCENARIO["80"];
  s2.addText("Pemenuhan 80% (2.180 Personel)", {
    x: 0.5,
    y: 4.86,
    w: 5.95,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12.5,
    bold: true,
    color: COLORS.navyDark,
  });
  const t80Rows: PptxGenJS.TableRow[] = [
    [
      { text: "Profesi", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white } },
      { text: "PA", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white, align: "center" } },
      { text: "BA", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white, align: "center" } },
      { text: "TA", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white, align: "center" } },
      { text: "Total", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.gold, align: "center" } },
    ],
    ...d80.rows.map((r, i) => [
      { text: r.profesi, options: { bold: true, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.pa), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.ba), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.ta), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.total), options: { bold: true, align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white }, color: COLORS.navyMid } },
    ]),
    [
      { text: "TOTAL 80%", options: { bold: true, fill: { color: COLORS.amberBg } } },
      { text: fmt(d80.grandTotal.pa), options: { bold: true, align: "center", fill: { color: COLORS.amberBg } } },
      { text: fmt(d80.grandTotal.ba), options: { bold: true, align: "center", fill: { color: COLORS.amberBg } } },
      { text: fmt(d80.grandTotal.ta), options: { bold: true, align: "center", fill: { color: COLORS.amberBg } } },
      { text: fmt(d80.grandTotal.total), options: { bold: true, align: "center", fill: { color: COLORS.amberBg }, color: COLORS.navyDark } },
    ],
  ];
  s2.addTable(t80Rows, {
    x: 0.5,
    y: 5.2,
    w: 5.95,
    colW: [1.95, 0.95, 0.95, 0.95, 1.15],
    fontFace: "Arial",
    fontSize: 10.5,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.36,
    valign: "middle",
  });

  // Comparison bar chart
  s2.addShape("roundRect", {
    x: 6.72,
    y: 2.52,
    w: 6.12,
    h: 4.46,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s2.addText("Perbandingan Kebutuhan per Profesi (100% vs 80%)", {
    x: 6.95,
    y: 2.68,
    w: 5.65,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 11.5,
    bold: true,
    color: COLORS.navyDark,
  });
  s2.addChart(
    "bar",
    [
      { name: "Target 100%", labels: ["RADAR", "AVIONIC", "KOM"], values: [1513, 459, 753] },
      { name: "Target 80%", labels: ["RADAR", "AVIONIC", "KOM"], values: [1210, 367, 602] },
    ],
    {
      x: 6.9,
      y: 3.05,
      w: 5.75,
      h: 3.65,
      barGrouping: "clustered",
      chartColors: [COLORS.navyMid, COLORS.sky],
      showLegend: true,
      legendPos: "b",
      showValue: true,
      dataLabelFontSize: 9.5,
      dataLabelColor: COLORS.navyDark,
      valGridLine: { color: COLORS.slateSoft, size: 0.5 },
      catAxisLabelFontSize: 10.5,
      valAxisLabelFontSize: 9.5,
    }
  );

  // =====================================================================
  // SLIDE 3: REGULASI
  // =====================================================================
  const s3 = pptx.addSlide();
  addSlideChrome(
    s3,
    "2. Regulasi Percepatan & Seleksi Pendidikan",
    "Kebijakan Setukpa, Setukba, Crash Program Bintara, Eligible Seleksi & Kebutuhan 100%",
    3,
    TOTAL_SLIDES
  );

  REGULASI_CARDS.forEach((card, idx) => {
    const xx = 0.5 + idx * 4.18;
    s3.addShape("roundRect", {
      x: xx,
      y: 1.2,
      w: 3.98,
      h: 2.75,
      rectRadius: 0.08,
      fill: { color: COLORS.white },
      line: { color: COLORS.border, width: 0.75 },
    });
    s3.addShape("rect", {
      x: xx,
      y: 1.2,
      w: 3.98,
      h: 0.56,
      fill: { color: idx === 0 ? COLORS.navyDark : idx === 1 ? COLORS.navyMid : "0F766E" },
      line: { type: "none" },
    });
    s3.addText(card.title, {
      x: xx + 0.18,
      y: 1.28,
      w: 2.45,
      h: 0.25,
      fontFace: "Arial",
      fontSize: 14,
      bold: true,
      color: COLORS.white,
    });
    s3.addText(card.badge, {
      x: xx + 2.55,
      y: 1.31,
      w: 1.25,
      h: 0.24,
      align: "right",
      fontFace: "Arial",
      fontSize: 8.5,
      bold: true,
      color: COLORS.gold,
    });
    s3.addText(card.subtitle, {
      x: xx + 0.18,
      y: 1.53,
      w: 3.65,
      h: 0.2,
      fontFace: "Arial",
      fontSize: 8,
      color: "E2E8F0",
    });

    const bulletLines = card.points.map((pt) => `• ${pt.label}: ${pt.detail}`).join("\n");
    s3.addText(bulletLines, {
      x: xx + 0.2,
      y: 1.88,
      w: 3.58,
      h: 1.9,
      fontFace: "Arial",
      fontSize: 9.8,
      color: COLORS.slate900,
      lineSpacingMultiple: 1.32,
      valign: "top",
    });
  });

  // Eligible seleksi table
  s3.addText("Tabel Eligible Seleksi (Setukpa / Setukba)", {
    x: 0.5,
    y: 4.22,
    w: 5.95,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12,
    bold: true,
    color: COLORS.navyDark,
  });
  const eligRows: PptxGenJS.TableRow[] = [
    [
      { text: "Tahun", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Setukpa", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Setukba", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
    ],
    ...ELIGIBLE_SELEKSI_ROWS.map((r, i) => [
      { text: r.year, options: { bold: true, align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.setukpa), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.setukba), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
    ]),
  ];
  s3.addTable(eligRows, {
    x: 0.5,
    y: 4.58,
    w: 5.95,
    colW: [1.95, 2.0, 2.0],
    fontFace: "Arial",
    fontSize: 11,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.4,
    valign: "middle",
  });

  // Kebutuhan 100% table
  s3.addText("Tabel Kebutuhan 100% (Setukpa / Setukba)", {
    x: 6.88,
    y: 4.22,
    w: 5.95,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 12,
    bold: true,
    color: COLORS.navyDark,
  });
  const kebRows: PptxGenJS.TableRow[] = [
    [
      { text: "Tahun", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white, align: "center" } },
      { text: "Setukpa", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white, align: "center" } },
      { text: "Setukba", options: { bold: true, fill: { color: COLORS.navyMid }, color: COLORS.white, align: "center" } },
    ],
    ...KEBUTUHAN_100_DIK_ROWS.map((r, i) => [
      { text: r.year, options: { bold: true, align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.setukpa), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
      { text: fmt(r.setukba), options: { align: "center" as const, fill: { color: i % 2 ? COLORS.rowAlt : COLORS.white } } },
    ]),
    [
      { text: "TOTAL", options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: fmt(KEBUTUHAN_100_DIK_TOTAL.setukpa), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
      { text: fmt(KEBUTUHAN_100_DIK_TOTAL.setukba), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
    ],
  ];
  s3.addTable(kebRows, {
    x: 6.88,
    y: 4.58,
    w: 5.95,
    colW: [1.95, 2.0, 2.0],
    fontFace: "Arial",
    fontSize: 11,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.4,
    valign: "middle",
  });

  // =====================================================================
  // SLIDE 4: PROYEKSI 2026-2029 SKENARIO 80%
  // =====================================================================
  const s4 = pptx.addSlide();
  addSlideChrome(
    s4,
    "3A. Proyeksi Pemenuhan 2026–2029 (Skenario 80%)",
    "Pentahapan AAU, PA PK, Setukpa, Semaba, Setukba & Semata beserta Pembanding 100%",
    4,
    TOTAL_SLIDES
  );

  const p80Table: PptxGenJS.TableRow[] = [
    [
      { text: "Gol", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Jalur Rekrutmen / Dik", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "2026", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "2027", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "2028", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "2029", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Total", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    ...PROYEKSI_SKENARIO_80.map((r) => {
      const bg =
        r.rowType === "subtotal"
          ? COLORS.blueSoft
          : r.rowType === "benchmark"
            ? COLORS.amberBg
            : COLORS.white;
      const isBold = r.rowType !== "component";
      return [
        { text: r.kategori, options: { bold: isBold, fill: { color: bg }, color: COLORS.navyDark } },
        { text: r.jalur, options: { bold: isBold, fill: { color: bg }, color: COLORS.slate900 } },
        { text: fmt(r.y2026), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.y2027), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.y2028), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.y2029), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.total), options: { bold: true, align: "center" as const, fill: { color: bg }, color: COLORS.navyDark } },
      ];
    }),
  ];
  s4.addTable(p80Table, {
    x: 0.5,
    y: 1.28,
    w: 7.35,
    colW: [1.05, 2.35, 0.72, 0.72, 0.72, 0.72, 1.07],
    fontFace: "Arial",
    fontSize: 9.5,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.42,
    valign: "middle",
  });

  const c80 = PROYEKSI_CHART_ANNUAL["80"];
  s4.addShape("roundRect", {
    x: 8.05,
    y: 1.28,
    w: 4.78,
    h: 5.15,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s4.addText("Grafik Tahunan Skenario 80%", {
    x: 8.26,
    y: 1.44,
    w: 4.4,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 11.5,
    bold: true,
    color: COLORS.navyDark,
  });
  s4.addChart(
    "bar",
    [
      { name: "Perwira", labels: c80.map((d) => d.year), values: c80.map((d) => d.perwira) },
      { name: "Bintara", labels: c80.map((d) => d.year), values: c80.map((d) => d.bintara) },
      { name: "Tamtama", labels: c80.map((d) => d.year), values: c80.map((d) => d.tamtama) },
    ],
    {
      x: 8.2,
      y: 1.85,
      w: 4.48,
      h: 4.35,
      barGrouping: "stacked",
      chartColors: [COLORS.navyMid, COLORS.sky, COLORS.emerald],
      showLegend: true,
      legendPos: "b",
      showValue: true,
      dataLabelFontSize: 8.5,
      dataLabelColor: COLORS.white,
      valGridLine: { color: COLORS.slateSoft, size: 0.5 },
    }
  );

  // =====================================================================
  // SLIDE 5: PROYEKSI 2026-2029 SKENARIO 100%
  // =====================================================================
  const s5 = pptx.addSlide();
  addSlideChrome(
    s5,
    "3B. Proyeksi Pemenuhan 2026–2029 (Skenario 100%)",
    "Kebutuhan Penuh: Perwira 838 | Bintara 1.148 | Tamtama 739 | TOTAL 2.725 Personel",
    5,
    TOTAL_SLIDES
  );

  const p100Table: PptxGenJS.TableRow[] = [
    [
      { text: "Gol", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Jalur Rekrutmen / Dik", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "2026", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "2027", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "2028", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "2029", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Total", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
    ],
    ...PROYEKSI_SKENARIO_100.map((r) => {
      const bg = r.rowType === "subtotal" ? COLORS.blueSoft : COLORS.white;
      const isBold = r.rowType !== "component";
      return [
        { text: r.kategori, options: { bold: isBold, fill: { color: bg }, color: COLORS.navyDark } },
        { text: r.jalur, options: { bold: isBold, fill: { color: bg }, color: COLORS.slate900 } },
        { text: fmt(r.y2026), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.y2027), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.y2028), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.y2029), options: { bold: isBold, align: "center" as const, fill: { color: bg } } },
        { text: fmt(r.total), options: { bold: true, align: "center" as const, fill: { color: bg }, color: COLORS.navyDark } },
      ];
    }),
    [
      { text: "TOTAL", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold } },
      { text: "PA + BA + TA (100%)", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "678", options: { bold: true, align: "center", fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "679", options: { bold: true, align: "center", fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "679", options: { bold: true, align: "center", fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "689", options: { bold: true, align: "center", fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "2.725", options: { bold: true, align: "center", fill: { color: COLORS.navyDark }, color: COLORS.gold } },
    ],
  ];
  s5.addTable(p100Table, {
    x: 0.5,
    y: 1.28,
    w: 7.35,
    colW: [1.05, 2.35, 0.72, 0.72, 0.72, 0.72, 1.07],
    fontFace: "Arial",
    fontSize: 9.8,
    border: { type: "solid", color: COLORS.border, pt: 0.5 },
    rowH: 0.48,
    valign: "middle",
  });

  const c100 = PROYEKSI_CHART_ANNUAL["100"];
  s5.addShape("roundRect", {
    x: 8.05,
    y: 1.28,
    w: 4.78,
    h: 5.15,
    rectRadius: 0.08,
    fill: { color: COLORS.white },
    line: { color: COLORS.border, width: 0.75 },
  });
  s5.addText("Grafik Tahunan Skenario 100%", {
    x: 8.26,
    y: 1.44,
    w: 4.4,
    h: 0.3,
    fontFace: "Arial",
    fontSize: 11.5,
    bold: true,
    color: COLORS.navyDark,
  });
  s5.addChart(
    "bar",
    [
      { name: "Perwira", labels: c100.map((d) => d.year), values: c100.map((d) => d.perwira) },
      { name: "Bintara", labels: c100.map((d) => d.year), values: c100.map((d) => d.bintara) },
      { name: "Tamtama", labels: c100.map((d) => d.year), values: c100.map((d) => d.tamtama) },
    ],
    {
      x: 8.2,
      y: 1.85,
      w: 4.48,
      h: 4.35,
      barGrouping: "stacked",
      chartColors: [COLORS.navyMid, COLORS.sky, COLORS.emerald],
      showLegend: true,
      legendPos: "b",
      showValue: true,
      dataLabelFontSize: 8.5,
      dataLabelColor: COLORS.white,
      valGridLine: { color: COLORS.slateSoft, size: 0.5 },
    }
  );

  // =====================================================================
  // SLIDE 6: ALPALHAN BARU (16 BARIS)
  // =====================================================================
  const s6 = pptx.addSlide();
  addSlideChrome(
    s6,
    "4A. Daftar Alpalhan Baru (16 Unit)",
    "Format Kolom: PA / BA / TA  |  DSP, Eksisting, Rekrutmen & Jumlah",
    6,
    TOTAL_SLIDES
  );

  const alpRows: PptxGenJS.TableRow[] = [
    [
      { text: "No", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Alpalhan Baru", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Satuan / Lokasi", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "DSP\n(PA/BA/TA)", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Eks\n(PA/BA/TA)", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Rek\n(PA/BA/TA)", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
      { text: "Jumlah\n(PA/BA/TA)", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
    ],
    ...ALPALHAN_BARU_LIST.map((item, i) => {
      const bg = i % 2 ? COLORS.rowAlt : COLORS.white;
      return [
        { text: String(item.no), options: { align: "center" as const, fill: { color: bg } } },
        { text: item.nama, options: { bold: true, fill: { color: bg } } },
        { text: item.satuanLokasi, options: { fill: { color: bg } } },
        { text: formatPaBaTa(item.dsp), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(item.eks), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(item.rek), options: { bold: true, align: "center" as const, fill: { color: bg }, color: COLORS.navyMid } },
        { text: formatPaBaTa(item.jml), options: { bold: true, align: "center" as const, fill: { color: bg } } },
      ];
    }),
  ];
  s6.addTable(alpRows, {
    x: 0.5,
    y: 1.15,
    w: 12.33,
    colW: [0.58, 3.65, 2.35, 1.44, 1.44, 1.44, 1.43],
    fontFace: "Arial",
    fontSize: 9,
    border: { type: "solid", color: COLORS.border, pt: 0.45 },
    rowH: 0.32,
    valign: "middle",
  });

  // =====================================================================
  // SLIDE 7: RADAR GCI - GM-403 THALES (13 UNIT)
  // =====================================================================
  const s7 = pptx.addSlide();
  addSlideChrome(
    s7,
    "4B. Radar GCI — GM-403 Thales (13 Unit)",
    "DSP Seragam 15/22/15 per unit  |  Format: PA / BA / TA",
    7,
    TOTAL_SLIDES
  );

  const gmUnits = RADAR_GCI_LIST.filter((r) => r.tipe === "GM-403 Thales");
  const gmRows: PptxGenJS.TableRow[] = [
    [
      { text: "No", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Lokasi / Satrad", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Status", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "DSP", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Eks", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Pindahan", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Rekrutmen", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
      { text: "Jumlah", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
    ],
    ...gmUnits.map((r, i) => {
      const bg = i % 2 ? COLORS.rowAlt : COLORS.white;
      const statusLabel = r.keteranganStatus ? `${r.status}\n(${r.keteranganStatus})` : r.status;
      return [
        { text: String(i + 1), options: { align: "center" as const, fill: { color: bg } } },
        { text: r.lokasi, options: { bold: true, fill: { color: bg } } },
        { text: statusLabel, options: { align: "center" as const, fill: { color: bg }, fontSize: 8.2 } },
        { text: formatPaBaTa(r.dsp), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.eks), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.pindahanDari), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.rek), options: { bold: true, align: "center" as const, fill: { color: bg }, color: COLORS.navyMid } },
        { text: formatPaBaTa(r.jml), options: { bold: true, align: "center" as const, fill: { color: bg } } },
      ];
    }),
  ];
  s7.addTable(gmRows, {
    x: 0.5,
    y: 1.25,
    w: 12.33,
    colW: [0.55, 2.75, 2.35, 1.32, 1.32, 1.36, 1.36, 1.32],
    fontFace: "Arial",
    fontSize: 9.2,
    border: { type: "solid", color: COLORS.border, pt: 0.45 },
    rowH: 0.39,
    valign: "middle",
  });

  // =====================================================================
  // SLIDE 8: RADAR GCI - REUNION (12 UNIT) + FOOTER JUMLAH
  // =====================================================================
  const s8 = pptx.addSlide();
  addSlideChrome(
    s8,
    "4C. Radar GCI — Reunion (12 Unit) & Rekap Gabungan",
    "DSP Seragam 15/22/15 per unit  |  Baris JUMLAH Gabungan sesuai teks sumber Binproflek",
    8,
    TOTAL_SLIDES
  );

  const reUnits = RADAR_GCI_LIST.filter((r) => r.tipe === "Reunion");
  const reRows: PptxGenJS.TableRow[] = [
    [
      { text: "No", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Lokasi / Satrad", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white } },
      { text: "Status", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "DSP", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Eks", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Pindahan", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Rekrutmen", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
      { text: "Jumlah", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
    ],
    ...reUnits.map((r, i) => {
      const bg = i % 2 ? COLORS.rowAlt : COLORS.white;
      return [
        { text: String(i + 1), options: { align: "center" as const, fill: { color: bg } } },
        { text: r.lokasi, options: { bold: true, fill: { color: bg } } },
        { text: r.status, options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.dsp), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.eks), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.pindahanDari), options: { align: "center" as const, fill: { color: bg } } },
        { text: formatPaBaTa(r.rek), options: { bold: true, align: "center" as const, fill: { color: bg }, color: COLORS.navyMid } },
        { text: formatPaBaTa(r.jml), options: { bold: true, align: "center" as const, fill: { color: bg } } },
      ];
    }),
  ];
  s8.addTable(reRows, {
    x: 0.5,
    y: 1.22,
    w: 12.33,
    colW: [0.55, 2.75, 2.35, 1.32, 1.32, 1.36, 1.36, 1.32],
    fontFace: "Arial",
    fontSize: 9.2,
    border: { type: "solid", color: COLORS.border, pt: 0.45 },
    rowH: 0.35,
    valign: "middle",
  });

  // Footer JUMLAH gabungan box
  const footTable: PptxGenJS.TableRow[] = [
    [
      { text: "REKAP GABUNGAN", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold } },
      { text: "DSP", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Eks", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Pindah ke", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Pindahan dari", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
      { text: "Rekrutmen", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.gold, align: "center" } },
      { text: "Jumlah", options: { bold: true, fill: { color: COLORS.navyDark }, color: COLORS.white, align: "center" } },
    ],
    [
      { text: "JUMLAH (PA/BA/TA)", options: { bold: true, fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
      { text: formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.dsp), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.eks), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.pindahKe), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.pindahanDari), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft } } },
      { text: formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.rek), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyMid } },
      { text: formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.jml), options: { bold: true, align: "center", fill: { color: COLORS.blueSoft }, color: COLORS.navyDark } },
    ],
  ];
  s8.addTable(footTable, {
    x: 0.5,
    y: 5.95,
    w: 12.33,
    colW: [2.73, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6],
    fontFace: "Arial",
    fontSize: 9.8,
    border: { type: "solid", color: COLORS.navyMid, pt: 0.7 },
    rowH: 0.36,
    valign: "middle",
  });
  s8.addText(`Catatan: ${BINPROFLEK_FOOTER_TOTAL.note}`, {
    x: 0.5,
    y: 6.72,
    w: 12.33,
    h: 0.28,
    fontFace: "Arial",
    fontSize: 9,
    italic: true,
    color: COLORS.slate700,
  });

  // Output sebagai ArrayBuffer (hindari outputType: "blob" bawaan JSZip yang bertipe application/zip)
  const rawOutput = await pptx.write({ outputType: "arraybuffer" });
  let arrayBuffer: ArrayBuffer;
  if (rawOutput instanceof ArrayBuffer) {
    arrayBuffer = rawOutput;
  } else if (rawOutput instanceof Uint8Array) {
    const copy = new Uint8Array(rawOutput.byteLength);
    copy.set(rawOutput);
    arrayBuffer = copy.buffer;
  } else if (rawOutput instanceof Blob) {
    arrayBuffer = await rawOutput.arrayBuffer();
  } else {
    const binary = atob(rawOutput);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    arrayBuffer = bytes.buffer;
  }

  const method = await savePptxArrayBuffer(arrayBuffer, PPTX_FILENAME);
  return { filename: PPTX_FILENAME, method };
}
