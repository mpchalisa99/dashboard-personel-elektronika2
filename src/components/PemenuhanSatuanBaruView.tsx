import React, { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  Line,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BookOpen,
  Building2,
  CheckCircle2,
  CloudCheck,
  Download,
  FileDown,
  Loader2,
  PieChart,
  Plane,
  Radar,
  RefreshCw,
  Search,
  Shield,
  TrendingUp,
  Upload,
  AlertCircle,
  X,
} from "lucide-react";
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
  RINGKASAN_BY_SCENARIO,
  RadarStatusCategory,
  TargetScenario,
  formatPaBaTa,
} from "../data/pemenuhanSatuanBaruData";
import { exportPemenuhanSatuanBaruPptx } from "../utils/exportPemenuhanPptx";
import { formatIndonesianTimestamp, type LocalRegulationDoc } from "../utils/localHubDb";
import { resolveActiveRegulationsFromDrive } from "../utils/regulationResolver";

type SubTabId = "ringkasan" | "regulasi" | "proyeksi" | "alpalhan_radar";
type RadarStatusFilter = "SEMUA" | RadarStatusCategory;
type RadarTypeFilter = "SEMUA" | "GM-403 Thales" | "Reunion";
type DatasetSectionFilter = "SEMUA" | "ALPALHAN" | "RADAR";

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

function getStatusBadgeClass(status: RadarStatusCategory): string {
  switch (status) {
    case "Beroperasi":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35";
    case "Pembangunan":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35";
    case "Survei Lahan":
      return "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35";
    case "Belum Survei":
      return "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/35";
  }
}

function downloadCsvFile(filename: string, csvContent: string) {
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1000);
}

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

interface PemenuhanSatuanBaruViewProps {
  regulations?: LocalRegulationDoc[];
  lastDriveSyncAt?: string;
  isDriveSyncing?: boolean;
  onSyncRegulationsDrive?: () => void;
  onOpenManageRegulations?: () => void;
}

export default function PemenuhanSatuanBaruView({
  regulations = [],
  lastDriveSyncAt,
  isDriveSyncing = false,
  onSyncRegulationsDrive,
  onOpenManageRegulations,
}: PemenuhanSatuanBaruViewProps) {
  const [scenario, setScenario] = useState<TargetScenario>("100");
  const [activeSubTab, setActiveSubTab] = useState<SubTabId>("ringkasan");
  const [isExportingPpt, setIsExportingPpt] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const resolvedDriveRegs = useMemo(
    () => resolveActiveRegulationsFromDrive(regulations),
    [regulations]
  );

  const prioritizedDriveRegs = useMemo(() => {
    const priorityTopics = new Set([
      "setukpa",
      "setukba",
      "ukp_perwira",
      "ukp_bata",
      "bup_pensiun",
      "organisasi",
    ]);
    const focused = resolvedDriveRegs.activeRegulations.filter((r) =>
      priorityTopics.has(r.parsedRules.topicKey)
    );
    return focused.length > 0 ? focused : resolvedDriveRegs.activeRegulations;
  }, [resolvedDriveRegs.activeRegulations]);

  // Filters for Tab 4 (Alpalhan & Radar)
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<RadarStatusFilter>("SEMUA");
  const [radarTypeFilter, setRadarTypeFilter] = useState<RadarTypeFilter>("SEMUA");
  const [sectionFilter, setSectionFilter] = useState<DatasetSectionFilter>("SEMUA");

  const activeSummary = RINGKASAN_BY_SCENARIO[scenario];
  const otherSummary = RINGKASAN_BY_SCENARIO[scenario === "100" ? "80" : "100"];

  const ringkasanChartData = useMemo(() => {
    return activeSummary.rows.map((r) => ({
      name: r.profesi,
      PA: r.pa,
      BA: r.ba,
      TA: r.ta,
      Total: r.total,
    }));
  }, [activeSummary]);

  const proyeksiRows =
    scenario === "80" ? PROYEKSI_SKENARIO_80 : PROYEKSI_SKENARIO_100;
  const proyeksiChartData = PROYEKSI_CHART_ANNUAL[scenario];

  const eligibleChartData = useMemo(() => {
    return ELIGIBLE_SELEKSI_ROWS.map((r, i) => ({
      year: r.year,
      eligibleSetukpa: r.setukpa,
      eligibleSetukba: r.setukba,
      kebutuhanSetukpa: KEBUTUHAN_100_DIK_ROWS[i]?.setukpa ?? 0,
      kebutuhanSetukba: KEBUTUHAN_100_DIK_ROWS[i]?.setukba ?? 0,
    }));
  }, []);

  // Filtered Alpalhan Baru & Radar GCI
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAlpalhan = useMemo(() => {
    if (sectionFilter === "RADAR") return [];
    if (statusFilter !== "SEMUA" || radarTypeFilter !== "SEMUA") {
      // Saat filter status/tipe radar spesifik aktif, hanya tampilkan Alpalhan jika user memilih khusus ALPALHAN
      if (sectionFilter !== "ALPALHAN") return [];
    }
    if (!normalizedQuery) return ALPALHAN_BARU_LIST;
    return ALPALHAN_BARU_LIST.filter(
      (item) =>
        item.nama.toLowerCase().includes(normalizedQuery) ||
        item.satuanLokasi.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery, sectionFilter, statusFilter, radarTypeFilter]);

  const filteredRadar = useMemo(() => {
    if (sectionFilter === "ALPALHAN") return [];
    return RADAR_GCI_LIST.filter((r) => {
      if (statusFilter !== "SEMUA" && r.status !== statusFilter) return false;
      if (radarTypeFilter !== "SEMUA" && r.tipe !== radarTypeFilter) return false;
      if (!normalizedQuery) return true;
      return (
        r.lokasi.toLowerCase().includes(normalizedQuery) ||
        r.tipe.toLowerCase().includes(normalizedQuery) ||
        r.status.toLowerCase().includes(normalizedQuery) ||
        (r.keteranganStatus || "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [normalizedQuery, sectionFilter, statusFilter, radarTypeFilter]);

  const radarStatusCounts = useMemo(() => {
    const counts: Record<RadarStatusCategory, number> = {
      Beroperasi: 0,
      Pembangunan: 0,
      "Survei Lahan": 0,
      "Belum Survei": 0,
    };
    RADAR_GCI_LIST.forEach((r) => {
      counts[r.status] += 1;
    });
    return counts;
  }, []);

  const handleDownloadPpt = async () => {
    if (isExportingPpt) return;
    setIsExportingPpt(true);
    setExportNotice(null);
    try {
      const res = await exportPemenuhanSatuanBaruPptx(scenario);
      setExportNotice({
        type: "success",
        text:
          res.method === "share"
            ? `File ${res.filename} siap disimpan/dibagikan.`
            : `Berhasil mengunduh ${res.filename} ke folder Download.`,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setExportNotice(null);
      } else {
        setExportNotice({
          type: "error",
          text: "Gagal membuat file PowerPoint. Silakan coba kembali.",
        });
      }
    } finally {
      setIsExportingPpt(false);
    }
  };

  const handleExportCsv = () => {
    const lines: string[] = [];
    lines.push(
      [
        "Kategori",
        "No",
        "Tipe/Alpalhan",
        "Satuan/Lokasi",
        "Status",
        "Keterangan Status",
        "DSP (PA/BA/TA)",
        "Eks (PA/BA/TA)",
        "Pindah Ke (PA/BA/TA)",
        "Pindahan Dari (PA/BA/TA)",
        "Rek (PA/BA/TA)",
        "Jumlah (PA/BA/TA)",
      ]
        .map(csvCell)
        .join(",")
    );

    filteredAlpalhan.forEach((item) => {
      lines.push(
        [
          "Alpalhan Baru",
          item.no,
          item.nama,
          item.satuanLokasi,
          "-",
          "-",
          formatPaBaTa(item.dsp),
          formatPaBaTa(item.eks),
          "0/0/0",
          "0/0/0",
          formatPaBaTa(item.rek),
          formatPaBaTa(item.jml),
        ]
          .map(csvCell)
          .join(",")
      );
    });

    filteredRadar.forEach((r) => {
      lines.push(
        [
          "Radar GCI",
          r.no,
          r.tipe,
          r.lokasi,
          r.status,
          r.keteranganStatus || "-",
          formatPaBaTa(r.dsp),
          formatPaBaTa(r.eks),
          formatPaBaTa(r.pindahKe),
          formatPaBaTa(r.pindahanDari),
          formatPaBaTa(r.rek),
          formatPaBaTa(r.jml),
        ]
          .map(csvCell)
          .join(",")
      );
    });

    lines.push(
      [
        "JUMLAH GABUNGAN (Binproflek)",
        "",
        "Alpalhan Baru + Radar GCI",
        "",
        "",
        BINPROFLEK_FOOTER_TOTAL.note,
        formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.dsp),
        formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.eks),
        formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.pindahKe),
        formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.pindahanDari),
        formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.rek),
        formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.jml),
      ]
        .map(csvCell)
        .join(",")
    );

    downloadCsvFile("Alpalhan_dan_Radar_GCI_Binproflek.csv", lines.join("\n"));
    setExportNotice({
      type: "success",
      text: `Ekspor CSV selesai (${filteredAlpalhan.length} Alpalhan, ${filteredRadar.length} Radar GCI).`,
    });
  };

  const resetAlpalhanRadarFilters = () => {
    setSearchQuery("");
    setStatusFilter("SEMUA");
    setRadarTypeFilter("SEMUA");
    setSectionFilter("SEMUA");
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "SEMUA" ||
    radarTypeFilter !== "SEMUA" ||
    sectionFilter !== "SEMUA";

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header Utama + Toggle Target 100%/80% + Unduh PPT */}
      <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-3.5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl border border-[var(--theme-accent-border)]/50 bg-[var(--theme-accent-soft)] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-[var(--theme-accent-soft-text)]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[18px] sm:text-[21px] font-black tracking-tight text-[var(--theme-text-primary)] leading-tight">
                {PEMENUHAN_METADATA.title}
              </h1>
              <p className="text-[12.5px] sm:text-[13px] text-[var(--theme-text-muted)] mt-0.5">
                Sumber: <strong className="text-[var(--theme-text-secondary)]">{PEMENUHAN_METADATA.source}</strong> · {PEMENUHAN_METADATA.period} · Alpalhankam &amp; Organisasi Baru
              </p>
            </div>
          </div>

          {/* Kontrol Atas: Target 100% / 80% + Unduh PPT */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-1 gap-1"
              role="group"
              aria-label="Pilih skenario target pemenuhan"
            >
              <button
                id="btn-target-100"
                type="button"
                onClick={() => setScenario("100")}
                className={`min-h-[38px] px-3 sm:px-3.5 rounded-lg text-[12.5px] sm:text-[13px] font-extrabold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                  scenario === "100"
                    ? "bg-[var(--theme-accent-strong)] text-[var(--theme-accent-strong-text)] shadow-sm"
                    : "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                Target 100% (2.725)
              </button>
              <button
                id="btn-target-80"
                type="button"
                onClick={() => setScenario("80")}
                className={`min-h-[38px] px-3 sm:px-3.5 rounded-lg text-[12.5px] sm:text-[13px] font-extrabold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                  scenario === "80"
                    ? "bg-[var(--theme-accent-strong)] text-[var(--theme-accent-strong-text)] shadow-sm"
                    : "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                Target 80% (2.180)
              </button>
            </div>

            <button
              id="btn-unduh-ppt-pemenuhan"
              type="button"
              onClick={() => void handleDownloadPpt()}
              disabled={isExportingPpt}
              className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-extrabold text-[13px] flex items-center gap-2 cursor-pointer transition-colors shadow-sm disabled:opacity-65 whitespace-nowrap"
            >
              {isExportingPpt ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-4 h-4 shrink-0" />
              )}
              <span>{isExportingPpt ? "Menyiapkan PPT..." : "Unduh PPT"}</span>
            </button>
          </div>
        </div>

        {/* Status notice ekspor PPT / CSV */}
        {exportNotice && (
          <div
            role="status"
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold ${
              exportNotice.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-200"
                : "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-200"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {exportNotice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{exportNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setExportNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="p-0.5 rounded opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Navigasi 4 Tab */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-[var(--theme-card-border)]"
          role="tablist"
          aria-label="Submenu Pemenuhan Personel Satuan Baru"
        >
          {(
            [
              { id: "ringkasan", label: "1. Ringkasan", icon: <PieChart className="w-4 h-4 shrink-0" /> },
              { id: "regulasi", label: "2. Regulasi", icon: <BookOpen className="w-4 h-4 shrink-0" /> },
              { id: "proyeksi", label: "3. Proyeksi 2026–2029", icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
              { id: "alpalhan_radar", label: "4. Alpalhan & Radar", icon: <Radar className="w-4 h-4 shrink-0" /> },
            ] as const
          ).map((tab) => {
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`pemenuhan-tab-${tab.id}`}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-[13px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active ? "btn-level-2-active" : "btn-level-2-inactive"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ================================================================
          TAB 1: RINGKASAN
          ================================================================ */}
      {activeSubTab === "ringkasan" && (
        <div className="space-y-4 animate-fade-in">
          {/* KPI Utama */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col justify-between gap-2 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  {KPI_UTAMA.alpalhankamBaru.label}
                </span>
                <Plane className="w-4 h-4 text-[var(--theme-accent-soft-text)] shrink-0" />
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--theme-text-primary)]">
                {fmt(KPI_UTAMA.alpalhankamBaru.value)}
              </div>
              <p className="text-[12.5px] text-[var(--theme-text-secondary)]">
                {KPI_UTAMA.alpalhankamBaru.description}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col justify-between gap-2 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                  {KPI_UTAMA.organisasiBaru.label}
                </span>
                <Building2 className="w-4 h-4 text-emerald-500 shrink-0" />
              </div>
              <div className="text-3xl font-black tabular-nums text-[var(--theme-text-primary)]">
                {fmt(KPI_UTAMA.organisasiBaru.value)}
              </div>
              <p className="text-[12.5px] text-[var(--theme-text-secondary)]">
                {KPI_UTAMA.organisasiBaru.description}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[var(--theme-accent-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col justify-between gap-2 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--theme-accent-soft-text)]">
                  {KPI_UTAMA.totalKebutuhan.label}
                </span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] tabular-nums">
                  Aktif: {scenario}%
                </span>
              </div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-3xl font-black tabular-nums text-[var(--theme-text-primary)]">
                  {fmt(KPI_UTAMA.totalKebutuhan.value)}
                </span>
                {scenario === "80" && (
                  <span className="text-[13px] font-extrabold text-amber-500 tabular-nums">
                    → Target 80%: {fmt(activeSummary.totalKebutuhan)}
                  </span>
                )}
              </div>
              <p className="text-[12.5px] text-[var(--theme-text-secondary)]">
                {scenario === "100"
                  ? "Mode penuh 100% (2.103 + 622 = 2.725 personel)"
                  : "Mode pentahapan 80% aktif (2.180 dari total DSP 2.725)"}
              </p>
            </div>
          </div>

          {/* Tabel Aktif + Grafik Distribusi per Profesi */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-6 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-black text-[var(--theme-text-primary)]">
                    {activeSummary.title}
                  </h2>
                  <p className="text-[12px] text-[var(--theme-text-muted)]">
                    {activeSummary.subtitle}
                  </p>
                </div>
                <span className="text-[12px] font-extrabold px-2.5 py-1 rounded-lg bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] tabular-nums">
                  Total {fmt(activeSummary.totalKebutuhan)}
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full text-[13.5px] border-collapse">
                  <thead>
                    <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                      <th className="py-2.5 px-3 text-left font-bold">Profesi</th>
                      <th className="py-2.5 px-3 text-right font-bold">PA</th>
                      <th className="py-2.5 px-3 text-right font-bold">BA</th>
                      <th className="py-2.5 px-3 text-right font-bold">TA</th>
                      <th className="py-2.5 px-3 text-right font-extrabold text-[var(--theme-text-primary)]">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]">
                    {activeSummary.rows.map((r) => (
                      <tr key={r.profesi} className="hover:bg-[var(--theme-inset-bg)]/60">
                        <td className="py-3 px-3 font-extrabold text-[var(--theme-text-primary)]">
                          {r.profesi}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(r.pa)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(r.ba)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(r.ta)}
                        </td>
                        <td className="py-3 px-3 text-right font-black tabular-nums text-[var(--theme-accent-soft-text)]">
                          {fmt(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--theme-accent-soft)] border-t-2 border-[var(--theme-accent-border)]/60 font-black">
                      <td className="py-2.5 px-3 text-[var(--theme-text-primary)]">
                        TOTAL {scenario}%
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-primary)]">
                        {fmt(activeSummary.grandTotal.pa)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-primary)]">
                        {fmt(activeSummary.grandTotal.ba)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-primary)]">
                        {fmt(activeSummary.grandTotal.ta)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-accent-soft-text)]">
                        {fmt(activeSummary.grandTotal.total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {activeSummary.roundingNote && (
                <p className="text-[11.5px] italic text-[var(--theme-text-muted)] leading-relaxed">
                  * {activeSummary.roundingNote}
                </p>
              )}

              {/* Pembanding skenario lainnya */}
              <div className="pt-2 border-t border-[var(--theme-card-border)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-[var(--theme-text-secondary)]">
                    Pembanding: {otherSummary.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setScenario(otherSummary.scenario)}
                    className="text-[11.5px] font-bold text-[var(--theme-accent-soft-text)] hover:underline cursor-pointer"
                  >
                    Aktifkan {otherSummary.scenario}%
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {otherSummary.rows.map((r) => (
                    <div
                      key={r.profesi}
                      className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-2 text-center"
                    >
                      <div className="text-[11px] font-bold text-[var(--theme-text-muted)]">
                        {r.profesi}
                      </div>
                      <div className="text-[15px] font-black tabular-nums text-[var(--theme-text-primary)]">
                        {fmt(r.total)}
                      </div>
                      <div className="text-[10.5px] tabular-nums text-[var(--theme-text-muted)]">
                        {r.pa}/{r.ba}/{r.ta}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Grafik Batang Distribusi Profesi */}
            <section className="lg:col-span-6 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col gap-3">
              <div>
                <h2 className="text-[16px] font-black text-[var(--theme-text-primary)]">
                  Distribusi PA / BA / TA per Profesi ({scenario}%)
                </h2>
                <p className="text-[12px] text-[var(--theme-text-muted)]">
                  Visualisasi kebutuhan RADAR, AVIONIC, dan KOM sesuai skenario terpilih
                </p>
              </div>
              <div className="w-full h-[290px] sm:h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ringkasanChartData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "var(--theme-text-secondary)", fontSize: 12, fontWeight: 700 }}
                    />
                    <YAxis
                      tick={{ fill: "var(--theme-text-muted)", fontSize: 11.5 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--theme-inset-bg)",
                        borderColor: "var(--theme-card-border)",
                        borderRadius: "10px",
                        color: "var(--theme-text-primary)",
                        fontSize: "12.5px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                    <Bar dataKey="PA" name="Perwira (PA)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="BA" name="Bintara (BA)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="TA" name="Tamtama (TA)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ================================================================
          TAB 2: REGULASI (SUMBER TUNGGAL GOOGLE DRIVE)
          ================================================================ */}
      {activeSubTab === "regulasi" && (
        <div className="space-y-4 animate-fade-in">
          {/* Status Sumber Google Drive */}
          <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold">
                <span className="inline-flex items-center gap-1.5 text-emerald-500">
                  <CloudCheck className="w-4 h-4 shrink-0" />
                  <span>Sumber: Google Drive Aktif</span>
                </span>
                <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--theme-text-muted)] font-mono tabular-nums">
                  Sinkronisasi: {lastDriveSyncAt ? formatIndonesianTimestamp(lastDriveSyncAt) : "Belum disinkronkan"}
                </span>
              </div>
              <div className="text-[13.5px] text-[var(--theme-text-secondary)] tabular-nums">
                Menampilkan {prioritizedDriveRegs.length} regulasi aktif versi terbaru ({resolvedDriveRegs.stats.ignoredCount} aturan lama/dicabut diabaikan otomatis).
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSyncRegulationsDrive && (
                <button
                  type="button"
                  disabled={isDriveSyncing}
                  onClick={onSyncRegulationsDrive}
                  className="min-h-[40px] px-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isDriveSyncing ? "animate-spin" : ""}`} />
                  <span>{isDriveSyncing ? "Menyinkronkan..." : "Sinkronkan Drive"}</span>
                </button>
              )}
              {onOpenManageRegulations && (
                <button
                  type="button"
                  onClick={onOpenManageRegulations}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[var(--theme-accent-strong)] text-[var(--theme-accent-strong-text)] text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah Regulasi</span>
                </button>
              )}
            </div>
          </div>

          {/* Kartu Regulasi Aktif dari Google Drive */}
          {prioritizedDriveRegs.length === 0 ? (
            <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 text-center space-y-2.5">
              <div className="text-[16px] font-extrabold text-[var(--theme-text-primary)]">
                Belum Ada Dokumen Regulasi Aktif dari Google Drive
              </div>
              <p className="text-[13.5px] text-[var(--theme-text-secondary)] max-w-xl mx-auto">
                Acuan regulasi Setukpa, Setukba, BUP, dan Validasi Organisasi membaca langsung dokumen terbaru dari folder Google Drive (bukan daftar statis). Sinkronkan folder Drive atau unggah dokumen regulasi terlebih dahulu.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {prioritizedDriveRegs.slice(0, 6).map((doc) => (
                <article
                  key={doc.id}
                  className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--theme-card-border)]">
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-bold text-[var(--theme-accent-soft-text)]">
                        {doc.parsedRules.topicLabel} · {doc.nomorDokumen}
                      </div>
                      <h2 className="text-[15.5px] font-black text-[var(--theme-text-primary)] leading-snug mt-0.5">
                        {doc.judul}
                      </h2>
                      <p className="text-[12px] text-[var(--theme-text-muted)] mt-0.5 font-mono tabular-nums">
                        Efektif {doc.effectiveDate || doc.tanggalTerbit} · v{doc.version || 1}
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-2 text-[12.5px]">
                    {(doc.parsedRules.coreRules.length > 0
                      ? doc.parsedRules.coreRules.slice(0, 3)
                      : [doc.ringkasan || "Dokumen aktif Google Drive."]
                    ).map((pt, idx) => (
                      <li
                        key={`${doc.id}-pt-${idx}`}
                        className="rounded-xl bg-[var(--theme-inset-bg)] border border-[var(--theme-card-border)] p-2.5 text-[var(--theme-text-secondary)] leading-snug"
                      >
                        {pt}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}

          {/* 2 Tabel Eligible & Kebutuhan 100% */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
              <div>
                <h3 className="text-[15.5px] font-black text-[var(--theme-text-primary)]">
                  Tabel Eligible Seleksi (Setukpa / Setukba)
                </h3>
                <p className="text-[12px] text-[var(--theme-text-muted)]">
                  Jumlah personel yang memenuhi syarat seleksi per tahun (2026–2029)
                </p>
              </div>
              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full text-[13.5px] border-collapse">
                  <thead>
                    <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                      <th className="py-2.5 px-3 text-left font-bold">Tahun</th>
                      <th className="py-2.5 px-3 text-right font-bold">Setukpa</th>
                      <th className="py-2.5 px-3 text-right font-bold">Setukba</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]">
                    {ELIGIBLE_SELEKSI_ROWS.map((row) => (
                      <tr key={row.year} className="hover:bg-[var(--theme-inset-bg)]/60">
                        <td className="py-2.5 px-3 font-extrabold tabular-nums text-[var(--theme-text-primary)]">
                          {row.year}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[var(--theme-accent-soft-text)]">
                          {fmt(row.setukpa)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums text-emerald-500">
                          {fmt(row.setukba)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
              <div>
                <h3 className="text-[15.5px] font-black text-[var(--theme-text-primary)]">
                  Tabel Kebutuhan 100% (Setukpa / Setukba)
                </h3>
                <p className="text-[12px] text-[var(--theme-text-muted)]">
                  Alokasi kuota pendidikan pembentukan untuk memenuhi kebutuhan 100%
                </p>
              </div>
              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full text-[13.5px] border-collapse">
                  <thead>
                    <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                      <th className="py-2.5 px-3 text-left font-bold">Tahun</th>
                      <th className="py-2.5 px-3 text-right font-bold">Setukpa</th>
                      <th className="py-2.5 px-3 text-right font-bold">Setukba</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]">
                    {KEBUTUHAN_100_DIK_ROWS.map((row) => (
                      <tr key={row.year} className="hover:bg-[var(--theme-inset-bg)]/60">
                        <td className="py-2.5 px-3 font-extrabold tabular-nums text-[var(--theme-text-primary)]">
                          {row.year}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[var(--theme-text-primary)]">
                          {fmt(row.setukpa)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[var(--theme-text-primary)]">
                          {fmt(row.setukba)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--theme-accent-soft)] border-t-2 border-[var(--theme-accent-border)]/60 font-black">
                      <td className="py-2.5 px-3 text-[var(--theme-text-primary)]">TOTAL</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-accent-soft-text)]">
                        {fmt(KEBUTUHAN_100_DIK_TOTAL.setukpa)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-500">
                        {fmt(KEBUTUHAN_100_DIK_TOTAL.setukba)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          </div>

          {/* Grafik Perbandingan Eligible vs Kebutuhan */}
          <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-2.5">
            <h3 className="text-[15.5px] font-black text-[var(--theme-text-primary)]">
              Rasio Eligible Seleksi vs Kebutuhan Pendidikan 100% (2026–2029)
            </h3>
            <div className="w-full h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={eligibleChartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="year" tick={{ fill: "var(--theme-text-secondary)", fontSize: 12, fontWeight: 700 }} />
                  <YAxis tick={{ fill: "var(--theme-text-muted)", fontSize: 11.5 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--theme-inset-bg)",
                      borderColor: "var(--theme-card-border)",
                      borderRadius: "10px",
                      color: "var(--theme-text-primary)",
                      fontSize: "12.5px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "6px" }} />
                  <Bar dataKey="eligibleSetukpa" name="Eligible Setukpa" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="kebutuhanSetukpa" name="Kebutuhan Setukpa" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="eligibleSetukba" name="Eligible Setukba" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="kebutuhanSetukba" name="Kebutuhan Setukba" fill="#6ee7b7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================
          TAB 3: PROYEKSI 2026–2029 (GRAFIK + TABEL)
          ================================================================ */}
      {activeSubTab === "proyeksi" && (
        <div className="space-y-4 animate-fade-in">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3.5">
              <div className="text-[11.5px] font-bold text-[var(--theme-text-muted)] uppercase">
                Perwira ({scenario}%)
              </div>
              <div className="text-2xl font-black tabular-nums text-[var(--theme-text-primary)] mt-0.5">
                {scenario === "80" ? "670" : "838"}
              </div>
              {scenario === "80" && (
                <div className="text-[11.5px] text-[var(--theme-text-muted)] tabular-nums">
                  100%: 838
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3.5">
              <div className="text-[11.5px] font-bold text-[var(--theme-text-muted)] uppercase">
                Bintara ({scenario}%)
              </div>
              <div className="text-2xl font-black tabular-nums text-[var(--theme-text-primary)] mt-0.5">
                {scenario === "80" ? "918" : "1.148"}
              </div>
              {scenario === "80" && (
                <div className="text-[11.5px] text-[var(--theme-text-muted)] tabular-nums">
                  100%: 1.148
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3.5">
              <div className="text-[11.5px] font-bold text-[var(--theme-text-muted)] uppercase">
                Tamtama ({scenario}%)
              </div>
              <div className="text-2xl font-black tabular-nums text-[var(--theme-text-primary)] mt-0.5">
                {scenario === "80" ? "591" : "739"}
              </div>
              {scenario === "80" && (
                <div className="text-[11.5px] text-[var(--theme-text-muted)] tabular-nums">
                  100%: 739
                </div>
              )}
            </div>
            <div className="rounded-xl border-2 border-[var(--theme-accent-border)] bg-[var(--theme-card-bg)] p-3.5">
              <div className="text-[11.5px] font-bold text-[var(--theme-accent-soft-text)] uppercase">
                Total Proyeksi {scenario}%
              </div>
              <div className="text-2xl font-black tabular-nums text-[var(--theme-text-primary)] mt-0.5">
                {scenario === "80" ? "2.180" : "2.725"}
              </div>
              <div className="text-[11.5px] text-[var(--theme-text-muted)] tabular-nums">
                {scenario === "80" ? "Pembanding 100%: 2.725" : "2026–2029 Penuh"}
              </div>
            </div>
          </div>

          {/* Grafik Tahunan */}
          <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-black text-[var(--theme-text-primary)]">
                  Grafik Proyeksi 2026–2029 · Skenario {scenario}%
                </h2>
                <p className="text-[12px] text-[var(--theme-text-muted)]">
                  {scenario === "80"
                    ? "Batang bertumpuk Perwira + Bintara + Tamtama (80%) dibanding garis target penuh 100%"
                    : "Komposisi pemenuhan tahunan Perwira, Bintara, dan Tamtama (Skenario 100%)"}
                </p>
              </div>
            </div>
            <div className="w-full h-[290px] sm:h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={proyeksiChartData}
                  margin={{ top: 10, right: 14, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="year" tick={{ fill: "var(--theme-text-secondary)", fontSize: 12.5, fontWeight: 700 }} />
                  <YAxis tick={{ fill: "var(--theme-text-muted)", fontSize: 11.5 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--theme-inset-bg)",
                      borderColor: "var(--theme-card-border)",
                      borderRadius: "10px",
                      color: "var(--theme-text-primary)",
                      fontSize: "12.5px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                  <Bar dataKey="perwira" stackId="a" name="Perwira" fill="#2563eb" />
                  <Bar dataKey="bintara" stackId="a" name="Bintara" fill="#0ea5e9" />
                  <Bar dataKey="tamtama" stackId="a" name="Tamtama" fill="#10b981" radius={[4, 4, 0, 0]} />
                  {scenario === "80" && (
                    <Line
                      type="monotone"
                      dataKey="pembanding100"
                      name="Pembanding 100%"
                      stroke="#f59e0b"
                      strokeWidth={3}
                      dot={{ r: 4, fill: "#f59e0b" }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Tabel Proyeksi Lengkap */}
          <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15.5px] font-black text-[var(--theme-text-primary)]">
                Rincian Jalur Rekrutmen &amp; Pendidikan (Skenario {scenario}%)
              </h3>
              <span className="text-[11.5px] text-[var(--theme-text-muted)]">
                Ubah target di bagian atas untuk membandingkan 80% vs 100%
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
              <table className="w-full min-w-[600px] text-[13px] border-collapse">
                <thead>
                  <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                    <th className="py-2.5 px-3 text-left font-bold">Golongan</th>
                    <th className="py-2.5 px-3 text-left font-bold">Jalur / Keterangan</th>
                    <th className="py-2.5 px-3 text-right font-bold">2026</th>
                    <th className="py-2.5 px-3 text-right font-bold">2027</th>
                    <th className="py-2.5 px-3 text-right font-bold">2028</th>
                    <th className="py-2.5 px-3 text-right font-bold">2029</th>
                    <th className="py-2.5 px-3 text-right font-extrabold text-[var(--theme-text-primary)]">
                      TOTAL
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--theme-card-border)]">
                  {proyeksiRows.map((row) => {
                    const rowStyle =
                      row.rowType === "subtotal"
                        ? "bg-[var(--theme-accent-soft)] font-extrabold"
                        : row.rowType === "benchmark"
                          ? "bg-amber-500/10 font-bold italic"
                          : "hover:bg-[var(--theme-inset-bg)]/60";
                    return (
                      <tr key={row.id} className={rowStyle}>
                        <td className="py-2.5 px-3 text-[var(--theme-text-primary)] font-bold">
                          {row.kategori}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--theme-text-primary)]">
                          {row.jalur}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(row.y2026)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(row.y2027)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(row.y2028)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--theme-text-secondary)]">
                          {fmt(row.y2029)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-black text-[var(--theme-text-primary)]">
                          {fmt(row.total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {scenario === "80" && (
              <p className="text-[11.5px] italic text-[var(--theme-text-muted)]">
                * Sesuai sumber Binproflek: penjumlahan komponen Skenario 80% adalah Perwira 670 + Bintara 918 + Tamtama 591 = 2.179 (pembulatan target total 2.180).
              </p>
            )}
          </section>
        </div>
      )}

      {/* ================================================================
          TAB 4: ALPALHAN & RADAR GCI
          ================================================================ */}
      {activeSubTab === "alpalhan_radar" && (
        <div className="space-y-4 animate-fade-in">
          {/* Toolbar Cari, Filter Status & Ekspor CSV */}
          <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[var(--theme-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="input-cari-alpalhan-radar"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari alpalhan, skadud, lokasi radar, atau status..."
                  className="w-full min-h-[42px] pl-9 pr-8 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[13.5px] text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-accent-border)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter bagian dataset"
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value as DatasetSectionFilter)}
                  className="min-h-[42px] px-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[13px] font-semibold text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent-border)]"
                >
                  <option value="SEMUA">Semua (Alpalhan + Radar)</option>
                  <option value="ALPALHAN">Alpalhan Baru (16)</option>
                  <option value="RADAR">Radar GCI (25)</option>
                </select>

                <select
                  aria-label="Filter tipe radar"
                  value={radarTypeFilter}
                  onChange={(e) => setRadarTypeFilter(e.target.value as RadarTypeFilter)}
                  className="min-h-[42px] px-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[13px] font-semibold text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent-border)]"
                >
                  <option value="SEMUA">Semua Tipe Radar</option>
                  <option value="GM-403 Thales">GM-403 Thales (13)</option>
                  <option value="Reunion">Reunion (12)</option>
                </select>

                <button
                  id="btn-export-csv-alpalhan-radar"
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-[42px] px-3.5 rounded-xl border border-[var(--theme-accent-border)] bg-[var(--theme-accent-soft)] hover:opacity-90 text-[var(--theme-accent-soft-text)] text-[13px] font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Ekspor CSV</span>
                </button>
              </div>
            </div>

            {/* Filter Status Cepat Radar GCI */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[12px] font-bold text-[var(--theme-text-muted)] mr-1">
                Status Radar:
              </span>
              {(
                [
                  { id: "SEMUA", label: `Semua (${RADAR_GCI_LIST.length})` },
                  { id: "Beroperasi", label: `Beroperasi (${radarStatusCounts.Beroperasi})` },
                  { id: "Pembangunan", label: `Pembangunan (${radarStatusCounts.Pembangunan})` },
                  { id: "Survei Lahan", label: `Survei Lahan (${radarStatusCounts["Survei Lahan"]})` },
                  { id: "Belum Survei", label: `Belum Survei (${radarStatusCounts["Belum Survei"]})` },
                ] as const
              ).map((chip) => {
                const active = statusFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStatusFilter(chip.id)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[12px] font-bold cursor-pointer border transition-colors ${
                      active
                        ? "btn-level-3-active"
                        : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAlpalhanRadarFilters}
                  className="min-h-[34px] px-2.5 rounded-lg text-[12px] font-bold text-rose-500 hover:underline cursor-pointer ml-auto"
                >
                  Reset Filter
                </button>
              )}
            </div>
          </section>

          {/* A. ALPALHAN BARU (16 BARIS) */}
          {filteredAlpalhan.length > 0 && (
            <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Plane className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                  <h2 className="text-[15.5px] font-black text-[var(--theme-text-primary)]">
                    A. Alpalhan Baru ({filteredAlpalhan.length} / {ALPALHAN_BARU_LIST.length})
                  </h2>
                </div>
                <span className="text-[11.5px] font-semibold text-[var(--theme-text-muted)]">
                  Format kolom: PA / BA / TA
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full min-w-[680px] text-[13px] border-collapse">
                  <thead>
                    <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                      <th className="py-2.5 px-2.5 text-center font-bold w-11">No</th>
                      <th className="py-2.5 px-3 text-left font-bold">Alpalhan Baru</th>
                      <th className="py-2.5 px-3 text-left font-bold">Satuan / Lokasi</th>
                      <th className="py-2.5 px-3 text-center font-bold">DSP</th>
                      <th className="py-2.5 px-3 text-center font-bold">Eks</th>
                      <th className="py-2.5 px-3 text-center font-bold">Rek</th>
                      <th className="py-2.5 px-3 text-center font-extrabold text-[var(--theme-text-primary)]">
                        Jumlah
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]">
                    {filteredAlpalhan.map((item) => (
                      <tr key={item.no} className="hover:bg-[var(--theme-inset-bg)]/60">
                        <td className="py-2.5 px-2.5 text-center tabular-nums text-[var(--theme-text-muted)] font-semibold">
                          {item.no}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[var(--theme-text-primary)]">
                          {item.nama}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--theme-text-secondary)]">
                          {item.satuanLokasi}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums font-mono text-[12.5px] text-[var(--theme-text-secondary)]">
                          {formatPaBaTa(item.dsp)}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums font-mono text-[12.5px] text-[var(--theme-text-secondary)]">
                          {formatPaBaTa(item.eks)}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums font-mono text-[12.5px] font-bold text-[var(--theme-accent-soft-text)]">
                          {formatPaBaTa(item.rek)}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums font-mono text-[12.5px] font-extrabold text-[var(--theme-text-primary)]">
                          {formatPaBaTa(item.jml)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* B. RADAR GCI (25 UNIT) */}
          {filteredRadar.length > 0 && (
            <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Radar className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                  <h2 className="text-[15.5px] font-black text-[var(--theme-text-primary)]">
                    B. Radar GCI ({filteredRadar.length} / {RADAR_GCI_LIST.length} unit)
                  </h2>
                </div>
                <span className="text-[11.5px] font-semibold text-[var(--theme-text-muted)]">
                  DSP seragam 15/22/15 per unit (PA / BA / TA)
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full min-w-[820px] text-[13px] border-collapse">
                  <thead>
                    <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                      <th className="py-2.5 px-2.5 text-center font-bold w-11">No</th>
                      <th className="py-2.5 px-3 text-left font-bold">Tipe</th>
                      <th className="py-2.5 px-3 text-left font-bold">Lokasi / Satrad</th>
                      <th className="py-2.5 px-3 text-left font-bold">Status</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">DSP</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">Eks</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">Pindah ke</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">Pindahan dari</th>
                      <th className="py-2.5 px-2.5 text-center font-bold">Rek</th>
                      <th className="py-2.5 px-2.5 text-center font-extrabold text-[var(--theme-text-primary)]">
                        Jumlah
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]">
                    {filteredRadar.map((r) => (
                      <tr key={r.no} className="hover:bg-[var(--theme-inset-bg)]/60">
                        <td className="py-2.5 px-2.5 text-center tabular-nums text-[var(--theme-text-muted)] font-semibold">
                          {r.no}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[var(--theme-text-secondary)] whitespace-nowrap">
                          {r.tipe}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[var(--theme-text-primary)]">
                          {r.lokasi}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-col items-start gap-0.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${getStatusBadgeClass(
                                r.status
                              )}`}
                            >
                              {r.status}
                            </span>
                            {r.keteranganStatus && (
                              <span className="text-[11px] text-[var(--theme-text-muted)]">
                                {r.keteranganStatus}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-center tabular-nums font-mono text-[12px] text-[var(--theme-text-secondary)]">
                          {formatPaBaTa(r.dsp)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center tabular-nums font-mono text-[12px] text-[var(--theme-text-secondary)]">
                          {formatPaBaTa(r.eks)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center tabular-nums font-mono text-[12px] text-[var(--theme-text-muted)]">
                          {formatPaBaTa(r.pindahKe)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center tabular-nums font-mono text-[12px] text-[var(--theme-text-secondary)]">
                          {formatPaBaTa(r.pindahanDari)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center tabular-nums font-mono text-[12px] font-bold text-[var(--theme-accent-soft-text)]">
                          {formatPaBaTa(r.rek)}
                        </td>
                        <td className="py-2.5 px-2.5 text-center tabular-nums font-mono text-[12px] font-extrabold text-[var(--theme-text-primary)]">
                          {formatPaBaTa(r.jml)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Empty state */}
          {filteredAlpalhan.length === 0 && filteredRadar.length === 0 && (
            <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-8 text-center space-y-2">
              <p className="text-[15px] font-bold text-[var(--theme-text-primary)]">
                Tidak ada data yang cocok dengan filter saat ini.
              </p>
              <button
                type="button"
                onClick={resetAlpalhanRadarFilters}
                className="min-h-[38px] px-4 rounded-xl btn-level-2-active text-[13px] font-bold cursor-pointer"
              >
                Tampilkan Semua Data
              </button>
            </div>
          )}

          {/* Footer JUMLAH Gabungan sesuai sumber Binproflek */}
          <section className="rounded-2xl border-2 border-[var(--theme-accent-border)]/70 bg-[var(--theme-card-bg)] p-4 space-y-2.5">
            <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
              <table className="w-full min-w-[680px] text-[13px] border-collapse">
                <thead>
                  <tr className="bg-[var(--theme-inset-bg)] border-b border-[var(--theme-card-border)] text-[var(--theme-text-secondary)]">
                    <th className="py-2 px-3 text-left font-black text-[var(--theme-text-primary)]">
                      REKAP GABUNGAN
                    </th>
                    <th className="py-2 px-2.5 text-center font-bold">DSP</th>
                    <th className="py-2 px-2.5 text-center font-bold">Eks</th>
                    <th className="py-2 px-2.5 text-center font-bold">Pindah ke</th>
                    <th className="py-2 px-2.5 text-center font-bold">Pindahan dari</th>
                    <th className="py-2 px-2.5 text-center font-bold">Rek</th>
                    <th className="py-2 px-2.5 text-center font-extrabold text-[var(--theme-text-primary)]">
                      Jumlah
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-[var(--theme-accent-soft)] font-black">
                    <td className="py-2.5 px-3 text-[var(--theme-text-primary)]">
                      JUMLAH (PA/BA/TA)
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-[var(--theme-text-primary)]">
                      {formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.dsp)}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-[var(--theme-text-primary)]">
                      {formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.eks)}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-[var(--theme-text-primary)]">
                      {formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.pindahKe)}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-[var(--theme-text-primary)]">
                      {formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.pindahanDari)}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-[var(--theme-accent-soft-text)]">
                      {formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.rek)}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-[var(--theme-text-primary)]">
                      {formatPaBaTa(BINPROFLEK_FOOTER_TOTAL.jml)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[11.5px] italic text-[var(--theme-text-muted)]">
              *{BINPROFLEK_FOOTER_TOTAL.note}
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
