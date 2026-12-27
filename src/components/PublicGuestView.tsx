import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import {
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  Info,
  Lock,
  LogIn,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  buildEmptyPublicSummary,
  loadCachedPublicSummary,
  type PublicAggregateSummary,
} from "../utils/publicSummaryCache";
import { KPI_UTAMA } from "../data/pemenuhanSatuanBaruData";
import { formatIndonesianTimestamp } from "../utils/localHubDb";

interface PublicGuestViewProps {
  onOpenLogin: () => void;
}

type PublicTabId = "statistik" | "regulasi" | "informasi";

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

function getSafeHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export default function PublicGuestView({ onOpenLogin }: PublicGuestViewProps) {
  const [activeTab, setActiveTab] = useState<PublicTabId>("statistik");
  const [summary, setSummary] = useState<PublicAggregateSummary>(() => {
    return loadCachedPublicSummary() || buildEmptyPublicSummary();
  });
  const [isLoadingServer, setIsLoadingServer] = useState(false);

  // Filter Pustaka Regulasi Umum
  const [regSearch, setRegSearch] = useState("");
  const [regTypeFilter, setRegTypeFilter] = useState("Semua");
  const [regStatusFilter, setRegStatusFilter] = useState("Semua");

  useEffect(() => {
    let cancelled = false;
    async function loadServerPublicSummary() {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      setIsLoadingServer(true);
      try {
        const res = await fetch("/api/public/summary", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled || !json?.ok || !json?.summary) return;

        const serverSummary = json.summary as PublicAggregateSummary;
        setSummary((prev) => {
          // Gunakan server jika memiliki data atau lebih baru daripada cache lokal
          const serverHasData =
            serverSummary.totalPersonnel > 0 || serverSummary.publicRegulations.length > 0;
          const prevHasData = prev.totalPersonnel > 0 || prev.publicRegulations.length > 0;
          if (!prevHasData) return serverSummary;
          if (!serverHasData) return prev;
          if (serverSummary.updatedAt && prev.updatedAt && serverSummary.updatedAt >= prev.updatedAt) {
            return serverSummary;
          }
          return prev;
        });
      } catch {
        // Offline atau server tidak terjangkau — gunakan cache lokal yang ada
      } finally {
        if (!cancelled) setIsLoadingServer(false);
      }
    }

    void loadServerPublicSummary();
    return () => {
      cancelled = true;
    };
  }, []);

  const golonganAndSubKorpsChart = useMemo(
    () => [
      { name: "Perwira", jumlah: summary.golongan.perwira, color: "#0EA5E9" },
      { name: "Bintara", jumlah: summary.golongan.bintara, color: "#38BDF8" },
      { name: "Tamtama", jumlah: summary.golongan.tamtama, color: "#F59E0B" },
      { name: "Radar", jumlah: summary.subKorps.radar, color: "#F97316" },
      { name: "Komunikasi", jumlah: summary.subKorps.komunikasi, color: "#22C55E" },
      { name: "Avionik", jumlah: summary.subKorps.avionik, color: "#A855F7" },
    ],
    [summary]
  );

  const rankChartData = useMemo(() => {
    return summary.rankDistribution.slice(0, 14).map((r) => ({
      rank: r.rank,
      jumlah: r.count,
      golongan: r.golongan,
    }));
  }, [summary.rankDistribution]);

  const filteredPublicRegs = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return summary.publicRegulations.filter((r) => {
      if (regTypeFilter !== "Semua" && r.jenis !== regTypeFilter) return false;
      if (regStatusFilter !== "Semua" && r.status !== regStatusFilter) return false;
      if (q) {
        const hay = `${r.nomorDokumen} ${r.judul} ${r.jenis} ${r.ringkasan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summary.publicRegulations, regSearch, regTypeFilter, regStatusFilter]);

  const updatedLabel = summary.updatedAt
    ? formatIndonesianTimestamp(summary.updatedAt)
    : "Belum tersinkronisasi";

  return (
    <div className="min-h-screen theme-shell text-[var(--theme-text-primary)] flex flex-col justify-between overflow-x-hidden font-sans">
      {/* Top Bar 1 Baris: Brand + Indikator Mode Publik (Read-Only) + Tombol Login di Pojok Kanan Atas */}
      <header className="w-full theme-header border-b sticky top-0 z-30 shadow-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/tni_au.svg?v=12"
              alt="Logo TNI AU"
              referrerPolicy="no-referrer"
              className="w-9 h-10 object-contain shrink-0"
            />
            <span className="theme-header-title text-[15px] sm:text-[17px] font-bold tracking-tight text-[var(--theme-text-primary)] truncate">
              SIP Korps Elektronika TNI AU
            </span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <span
              id="public-mode-indicator"
              className="hidden sm:inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--theme-text-secondary)] whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-[var(--theme-brand-title)] shrink-0" />
              <span>Mode Publik (Read-Only)</span>
            </span>

            <button
              id="btn-public-open-login"
              type="button"
              onClick={onOpenLogin}
              className="min-h-[44px] px-4 py-2 btn-level-1 text-[13.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>Login Admin / Operator</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Hero / Pengantar Singkat Mode Publik */}
        <section className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--theme-text-muted)]">
                <span className="font-semibold text-[var(--theme-brand-title)]">
                  Mode Publik (Read-Only)
                </span>
                <span aria-hidden="true">·</span>
                <span>Statistik Agregat Tanpa Identitas Individu</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isLoadingServer ? "Memeriksa ringkasan..." : `Pembaruan: ${updatedLabel}`}
                </span>
              </div>
              <h1 className="text-[22px] sm:text-[28px] font-bold tracking-tight text-[var(--theme-text-primary)] leading-tight text-balance">
                Portal Informasi &amp; Statistik Publik Korps Elektronika TNI AU
              </h1>
              <p className="text-[14.5px] text-[var(--theme-text-secondary)] leading-relaxed">
                Halaman ini menyajikan rekapitulasi kekuatan secara agregat, pustaka regulasi umum, dan papan informasi. Data pribadi personel serta Brankas Google Drive terkunci penuh di balik autentikasi Admin atau Operator.
              </p>
            </div>

            {/* Segmented Tab Switcher */}
            <div
              role="tablist"
              aria-label="Navigasi halaman publik"
              className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] self-start lg:self-center shrink-0"
            >
              <button
                id="public-tab-statistik"
                type="button"
                role="tab"
                aria-selected={activeTab === "statistik"}
                onClick={() => setActiveTab("statistik")}
                className={`min-h-[42px] px-3.5 py-2 rounded-lg text-[13.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === "statistik" ? "btn-level-2-active" : "btn-level-2-inactive"
                }`}
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Statistik Agregat</span>
              </button>

              <button
                id="public-tab-regulasi"
                type="button"
                role="tab"
                aria-selected={activeTab === "regulasi"}
                onClick={() => setActiveTab("regulasi")}
                className={`min-h-[42px] px-3.5 py-2 rounded-lg text-[13.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === "regulasi" ? "btn-level-2-active" : "btn-level-2-inactive"
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Regulasi Umum ({fmt(summary.publicRegulations.length)})</span>
              </button>

              <button
                id="public-tab-informasi"
                type="button"
                role="tab"
                aria-selected={activeTab === "informasi"}
                onClick={() => setActiveTab("informasi")}
                className={`min-h-[42px] px-3.5 py-2 rounded-lg text-[13.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === "informasi" ? "btn-level-2-active" : "btn-level-2-inactive"
                }`}
              >
                <Info className="w-4 h-4 shrink-0" />
                <span>Papan Informasi</span>
              </button>
            </div>
          </div>
        </section>

        {/* Strip KPI Agregat (4 Kartu Sejajar) */}
        <section
          aria-label="Ringkasan angka agregat"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-1">
            <div className="flex items-center justify-between text-[13px] font-semibold text-[var(--theme-text-muted)]">
              <span>Total Personel Terdata</span>
              <Users className="w-4 h-4 text-[var(--theme-brand-title)] shrink-0" />
            </div>
            <div className="text-[28px] font-bold text-[var(--theme-text-primary)] tabular-nums">
              {fmt(summary.totalPersonnel)}
            </div>
            <div className="text-[12.5px] text-[var(--theme-text-secondary)] tabular-nums">
              Agregat tanpa identitas pribadi
            </div>
          </div>

          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-1">
            <div className="text-[13px] font-semibold text-[var(--theme-text-muted)]">
              Sebaran Golongan
            </div>
            <div className="text-[22px] font-bold text-[var(--theme-text-primary)] tabular-nums pt-1">
              {fmt(summary.golongan.perwira)} / {fmt(summary.golongan.bintara)} /{" "}
              {fmt(summary.golongan.tamtama)}
            </div>
            <div className="text-[12.5px] text-[var(--theme-text-secondary)]">
              Perwira · Bintara · Tamtama
            </div>
          </div>

          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-1">
            <div className="flex items-center justify-between text-[13px] font-semibold text-[var(--theme-text-muted)]">
              <span>Pustaka Regulasi Umum</span>
              <FileText className="w-4 h-4 text-sky-400 shrink-0" />
            </div>
            <div className="text-[28px] font-bold text-[var(--theme-text-primary)] tabular-nums">
              {fmt(summary.publicRegulations.length)}
            </div>
            <div className="text-[12.5px] text-[var(--theme-text-secondary)] tabular-nums">
              Dari {fmt(summary.totalRegulations)} dokumen terdaftar
            </div>
          </div>

          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-1">
            <div className="text-[13px] font-semibold text-[var(--theme-text-muted)]">
              Target Satuan Baru (Binproflek)
            </div>
            <div className="text-[28px] font-bold text-[var(--theme-text-primary)] tabular-nums">
              {fmt(KPI_UTAMA.totalKebutuhan.value)}
            </div>
            <div className="text-[12.5px] text-[var(--theme-text-secondary)] tabular-nums">
              Alpalhankam {fmt(KPI_UTAMA.alpalhankamBaru.value)} · Organisasi{" "}
              {fmt(KPI_UTAMA.organisasiBaru.value)}
            </div>
          </div>
        </section>

        {/* Konten Tab Aktif */}
        {activeTab === "statistik" ? (
          <section className="space-y-4">
            {summary.totalPersonnel === 0 ? (
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 text-center space-y-3">
                <p className="text-[16px] font-bold text-[var(--theme-text-primary)]">
                  Ringkasan Statistik Agregat Belum Tersedia
                </p>
                <p className="text-[14px] text-[var(--theme-text-secondary)] max-w-xl mx-auto leading-relaxed">
                  Saat ini belum ada cache statistik publik yang tersimpan di perangkat maupun server pusat. Masuk melalui tombol Login Admin / Operator untuk menyinkronkan basis data terlebih dahulu.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="min-h-[44px] px-4 py-2 btn-level-1 text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Login Admin / Operator</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Grafik 1: Golongan & Sub-Korps */}
                  <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[16px] font-bold text-[var(--theme-text-primary)]">
                        Distribusi Golongan &amp; Sub-Korps
                      </h2>
                      <span className="text-[12.5px] text-[var(--theme-text-muted)] tabular-nums">
                        Belum Terpetakan: {fmt(summary.subKorps.belumTerpetakan)}
                      </span>
                    </div>
                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={golonganAndSubKorpsChart}
                          margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: "currentColor", fontSize: 12 }}
                            stroke="rgba(148,163,184,0.4)"
                          />
                          <YAxis
                            tick={{ fill: "currentColor", fontSize: 12 }}
                            stroke="rgba(148,163,184,0.4)"
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#0f172a",
                              border: "1px solid #334155",
                              borderRadius: "8px",
                              color: "#f8fafc",
                            }}
                            formatter={(val: any) => [fmt(Number(val || 0)), "Jumlah"]}
                          />
                          <Bar dataKey="jumlah" radius={[6, 6, 0, 0]}>
                            {golonganAndSubKorpsChart.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Grafik 2: Distribusi Pangkat Agregat */}
                  <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[16px] font-bold text-[var(--theme-text-primary)]">
                        Distribusi Pangkat Agregat
                      </h2>
                      <span className="text-[12.5px] text-[var(--theme-text-muted)] tabular-nums">
                        {rankChartData.length} strata terisi
                      </span>
                    </div>
                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={rankChartData}
                          margin={{ top: 10, right: 12, left: 0, bottom: 20 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis
                            dataKey="rank"
                            interval={0}
                            angle={-25}
                            textAnchor="end"
                            height={50}
                            tick={{ fill: "currentColor", fontSize: 11 }}
                            stroke="rgba(148,163,184,0.4)"
                          />
                          <YAxis
                            tick={{ fill: "currentColor", fontSize: 12 }}
                            stroke="rgba(148,163,184,0.4)"
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#0f172a",
                              border: "1px solid #334155",
                              borderRadius: "8px",
                              color: "#f8fafc",
                            }}
                            formatter={(val: any) => [fmt(Number(val || 0)), "Personel"]}
                          />
                          <Bar dataKey="jumlah" fill="#0EA5E9" radius={[5, 5, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Strip Kualifikasi Akademik Agregat */}
                <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[16px] font-bold text-[var(--theme-text-primary)]">
                      Rekapitulasi Pendidikan Umum (Agregat)
                    </h2>
                    <span className="text-[12.5px] text-[var(--theme-text-muted)]">
                      Data ringkasan tanpa nama/NRP
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      { label: "S3 / Doktor", val: summary.educationSummary.s3 },
                      { label: "S2 / Magister", val: summary.educationSummary.s2 },
                      { label: "S1 / Sarjana", val: summary.educationSummary.s1 },
                      { label: "D3 / Diploma", val: summary.educationSummary.d3 },
                      { label: "SMA / Lainnya", val: summary.educationSummary.sltaOrOther },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3"
                      >
                        <div className="text-[12.5px] text-[var(--theme-text-muted)]">
                          {item.label}
                        </div>
                        <div className="text-[22px] font-bold text-[var(--theme-text-primary)] tabular-nums mt-0.5">
                          {fmt(item.val)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>
        ) : activeTab === "regulasi" ? (
          <section className="space-y-4">
            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-bold text-[var(--theme-text-primary)]">
                    Pustaka Regulasi Umum
                  </h2>
                  <p className="text-[13.5px] text-[var(--theme-text-secondary)]">
                    Sumber: Google Drive Aktif (Ringkasan Publik · versi terbaru) — {fmt(summary.publicRegulations.length)} dokumen umum terpublikasi.
                  </p>
                </div>
                <span className="text-[12.5px] text-[var(--theme-text-muted)] font-mono tabular-nums">
                  Pembaruan: {summary.updatedAt ? formatIndonesianTimestamp(summary.updatedAt) : "Menunggu sinkronisasi"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <div className="md:col-span-2 relative flex items-center rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3">
                  <Search className="w-4 h-4 text-[var(--theme-text-muted)] shrink-0 mr-2" />
                  <input
                    id="public-reg-search"
                    type="search"
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    placeholder="Cari nomor dokumen, judul, atau ringkasan..."
                    className="min-h-[46px] w-full bg-transparent text-[15px] text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none"
                  />
                  {regSearch && (
                    <button
                      type="button"
                      onClick={() => setRegSearch("")}
                      aria-label="Hapus pencarian regulasi"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--theme-text-muted)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Filter jenis regulasi umum"
                  value={regTypeFilter}
                  onChange={(e) => setRegTypeFilter(e.target.value)}
                  className="min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 text-[14px] font-semibold text-[var(--theme-text-primary)]"
                >
                  <option value="Semua">Semua Jenis</option>
                  <option value="Peraturan">Peraturan</option>
                  <option value="Keputusan">Keputusan</option>
                  <option value="Surat Edaran">Surat Edaran</option>
                  <option value="Instruksi">Instruksi</option>
                  <option value="Juknis/Jukmin">Juknis/Jukmin</option>
                </select>

                <select
                  aria-label="Filter status regulasi umum"
                  value={regStatusFilter}
                  onChange={(e) => setRegStatusFilter(e.target.value)}
                  className="min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 text-[14px] font-semibold text-[var(--theme-text-primary)]"
                >
                  <option value="Semua">Semua Status</option>
                  <option value="Berlaku">Berlaku</option>
                  <option value="Revisi">Revisi</option>
                  <option value="Dicabut">Dicabut</option>
                </select>
              </div>
            </div>

            {filteredPublicRegs.length === 0 ? (
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 text-center space-y-2">
                <p className="text-[16px] font-bold text-[var(--theme-text-primary)]">
                  {summary.publicRegulations.length === 0
                    ? 'Belum ada dokumen regulasi bertanda "Umum/Publik"'
                    : "Tidak ada regulasi umum yang cocok dengan pencarian"}
                </p>
                <p className="text-[14px] text-[var(--theme-text-secondary)] max-w-xl mx-auto">
                  {summary.publicRegulations.length === 0
                    ? 'Operator atau Admin dapat menandai dokumen regulasi sebagai "Umum/Publik" melalui menu Update Regulasi setelah login.'
                    : "Ubah kata kunci pencarian atau setel ulang filter jenis dan status."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPublicRegs.map((doc) => {
                  const safeHref = getSafeHref(doc.lampiranUrl);
                  return (
                    <article
                      key={doc.id}
                      className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <div className="flex flex-wrap items-center gap-2 text-[var(--theme-text-secondary)]">
                          <span className="font-bold text-[var(--theme-brand-title)]">
                            {doc.jenis}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-bold text-[var(--theme-text-primary)]">
                            {doc.nomorDokumen}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">Tahun {doc.tahun}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400 font-semibold">Umum/Publik</span>
                        </div>
                        <span className="text-[13px] font-bold text-[var(--theme-text-primary)]">
                          Status: {doc.status}
                        </span>
                      </div>

                      <h3 className="text-[17px] font-bold text-[var(--theme-text-primary)] leading-snug">
                        {doc.judul}
                      </h3>

                      {doc.ringkasan && (
                        <p className="text-[14px] text-[var(--theme-text-secondary)] leading-relaxed">
                          {doc.ringkasan}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--theme-card-border)] text-[12.5px] text-[var(--theme-text-muted)] tabular-nums">
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          <span>Terbit: {doc.tanggalTerbit}</span>
                          <span>Efektif: {doc.effectiveDate}</span>
                        </div>
                        {safeHref && (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-bold text-[var(--theme-brand-title)] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Buka Tautan Dokumen</span>
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Papan Pengumuman & Panduan Penggunaan */}
            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-5 space-y-4">
              <h2 className="text-[17px] font-bold text-[var(--theme-text-primary)]">
                Papan Informasi &amp; Pengumuman Singkat
              </h2>
              <div className="space-y-3 text-[14px] text-[var(--theme-text-secondary)] leading-relaxed">
                <div className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 space-y-1">
                  <div className="font-bold text-[var(--theme-text-primary)]">
                    1. Akses Publik Terbatas (Read-Only)
                  </div>
                  <p>
                    Mode Publik menampilkan statistik agregat non-identitas, proyeksi kebutuhan organisasi satuan baru (2.725 personel), dan regulasi umum yang telah disetujui untuk publik.
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 space-y-1">
                  <div className="font-bold text-[var(--theme-text-primary)]">
                    2. Panduan Login Admin / Operator
                  </div>
                  <p>
                    Untuk melihat daftar personel rinci, mengelola data Kaporlap, mengunggah file via Satu Pintu Input, atau menyinkronkan Brankas Google Drive, klik tombol <strong>Login Admin / Operator</strong> di pojok kanan atas dan masuk menggunakan akun resmi (seperti <code>kadiskomlekau</code> atau <code>binproflek</code>).
                  </p>
                </div>
              </div>
            </div>

            {/* Pembatasan Keamanan */}
            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                <h2 className="text-[17px] font-bold text-[var(--theme-text-primary)]">
                  Batasan Keamanan Mode Publik
                </h2>
              </div>
              <ul className="space-y-2.5 text-[14px] text-[var(--theme-text-secondary)] leading-relaxed list-disc pl-5">
                <li>
                  Tidak menampilkan nama lengkap, NRP, tanggal lahir, jabatan individu, maupun catatan pribadi personel.
                </li>
                <li>
                  Menonaktifkan sepenuhnya halaman Satu Pintu Input, Impor Manual, Tambah/Edit data, Backup/Restore Paket JSON, serta Asisten Analisis AI.
                </li>
                <li>
                  Tidak menghubungi endpoint pengunduhan berkas terenkripsi (<code>.enc</code>) Google Drive dan tidak meminta passphrase dekripsi lokal.
                </li>
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="min-h-[44px] px-4 py-2 btn-level-1 text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Masuk sebagai Admin / Operator</span>
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="theme-header border-t py-4 text-center text-[13px] text-[var(--theme-text-secondary)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>&copy; {new Date().getFullYear()} Diskomlekau · Korps Elektronika TNI AU</span>
          <span>Mode Publik (Read-Only) · Data Pribadi Terkunci</span>
        </div>
      </footer>
    </div>
  );
}
