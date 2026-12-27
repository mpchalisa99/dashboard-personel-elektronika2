import React, { useMemo, useState } from "react";
import {
  FileText,
  Search,
  ExternalLink,
  Download,
  ArrowRight,
  X,
  RefreshCw,
  CloudCheck,
  CloudOff,
  Upload,
  CheckCircle2,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import {
  LocalRegulationDoc,
  RegulationStatus,
  RegulationType,
  formatIndonesianTimestamp,
} from "../utils/localHubDb";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import { isRawPdfGarbage, SCANNED_PDF_NOTICE } from "../utils/smartUploadEngine";
import { resolveActiveRegulationsFromDrive } from "../utils/regulationResolver";

interface RegulasiPanelProps {
  regulations: LocalRegulationDoc[];
  lastSyncedAt?: string;
  isSyncing?: boolean;
  isOnline?: boolean;
  pendingOutboxCount?: number;
  onSyncFromDrive?: () => Promise<void> | void;
  onSearchSyncDrive?: () => void;
  onOpenUpdateRegulasi?: () => void;
}

const REG_TYPES: RegulationType[] = [
  "Peraturan",
  "Keputusan",
  "Surat Edaran",
  "Instruksi",
  "Juknis/Jukmin",
];

const REG_STATUSES: RegulationStatus[] = ["Berlaku", "Revisi", "Dicabut"];

function getSafeHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export default function RegulasiPanel({
  regulations,
  lastSyncedAt,
  isSyncing = false,
  isOnline = true,
  pendingOutboxCount = 0,
  onSyncFromDrive,
  onSearchSyncDrive,
  onOpenUpdateRegulasi,
}: RegulasiPanelProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("Semua");
  const [yearFilter, setYearFilter] = useState<string>("Semua");
  const [statusFilter, setStatusFilter] = useState<string>("Aktif Terbaru");
  const [showIgnoredDrawer, setShowIgnoredDrawer] = useState(false);

  const resolved = useMemo(
    () => resolveActiveRegulationsFromDrive(regulations),
    [regulations]
  );

  const years = useMemo(() => {
    const set = new Set<number>();
    for (const r of resolved.activeRegulations) {
      if (r.tahun) set.add(r.tahun);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [resolved.activeRegulations]);

  const byId = useMemo(() => {
    const map = new Map<string, LocalRegulationDoc>();
    for (const r of regulations) map.set(r.id, r);
    return map;
  }, [regulations]);

  const filteredActive = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resolved.activeRegulations.filter((r) => {
      if (typeFilter !== "Semua" && r.jenis !== typeFilter) return false;
      if (yearFilter !== "Semua" && String(r.tahun) !== yearFilter) return false;
      if (
        statusFilter !== "Aktif Terbaru" &&
        statusFilter !== "Semua" &&
        r.status !== statusFilter
      ) {
        return false;
      }
      if (q) {
        const parsedHay = [
          r.parsedRules.topicLabel,
          ...r.parsedRules.coreRules,
          ...r.parsedRules.deadlines,
          ...r.parsedRules.requirements,
        ].join(" ");
        const hay = `${r.nomorDokumen} ${r.judul} ${r.jenis} ${r.ringkasan} ${r.lampiranNama || ""} ${r.lampiranText || ""} ${parsedHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resolved.activeRegulations, search, typeFilter, yearFilter, statusFilter]);

  const parameterEntries = useMemo(() => {
    const out: Array<{ key: string; label: string; value: string; source: string }> = [];
    const params = resolved.aggregatedRuleSet.parameters;
    const sources = resolved.aggregatedRuleSet.parameterSources;

    if (params.bupAges) {
      const mapLabels: Record<string, string> = {
        marsekal: "BUP Marsekal",
        marsdya: "BUP Marsdya",
        marsda: "BUP Marsda",
        marsmaMax: "BUP Marsma Maks",
        pamenPama: "BUP Pamen/Pama",
        bintaraTamtamaMax: "BUP Ba/Ta Maks",
      };
      for (const [k, v] of Object.entries(params.bupAges)) {
        if (v !== undefined) {
          out.push({
            key: `bupAges.${k}`,
            label: mapLabels[k] || k,
            value: `${v} Tahun`,
            source: sources[`bupAges.${k}`] || "Google Drive",
          });
        }
      }
    }
    if (params.ukpMdpPerwira) {
      const mapLabels: Record<string, string> = {
        lettuToKapten: "UKP Lettu ➔ Kapten",
        kaptenToMayor: "UKP Kapten ➔ Mayor",
        mayorToLetkol: "UKP Mayor ➔ Letkol",
        letkolToKolonel: "UKP Letkol ➔ Kolonel",
      };
      for (const [k, v] of Object.entries(params.ukpMdpPerwira)) {
        if (v !== undefined) {
          out.push({
            key: `ukpMdpPerwira.${k}`,
            label: mapLabels[k] || k,
            value: `MDP ${v} Tahun`,
            source: sources[`ukpMdpPerwira.${k}`] || "Google Drive",
          });
        }
      }
    }
    if (params.ukpMddpBataDefaultYears !== undefined) {
      out.push({
        key: "ukpMddpBataDefaultYears",
        label: "UKP Ba/Ta (MDDP)",
        value: `${params.ukpMddpBataDefaultYears} Tahun`,
        source: sources["ukpMddpBataDefaultYears"] || "Google Drive",
      });
    }
    if (params.setukpa) {
      if (params.setukpa.maxAgeSetukba !== undefined) {
        out.push({
          key: "setukpa.maxAgeSetukba",
          label: "Setukpa (Eks Setukba)",
          value: `Maks ${params.setukpa.maxAgeSetukba} Thn`,
          source: sources["setukpa.maxAgeSetukba"] || "Google Drive",
        });
      }
      if (params.setukpa.maxAgeSemaba !== undefined) {
        out.push({
          key: "setukpa.maxAgeSemaba",
          label: "Setukpa (Semaba)",
          value: `Maks ${params.setukpa.maxAgeSemaba} Thn`,
          source: sources["setukpa.maxAgeSemaba"] || "Google Drive",
        });
      }
      if (params.setukpa.mddpIsdYears !== undefined) {
        out.push({
          key: "setukpa.mddpIsdYears",
          label: "Setukpa Sertu ISD",
          value: `MDDP ${params.setukpa.mddpIsdYears} Thn`,
          source: sources["setukpa.mddpIsdYears"] || "Google Drive",
        });
      }
      if (params.setukpa.mddpNonIsdYears !== undefined) {
        out.push({
          key: "setukpa.mddpNonIsdYears",
          label: "Setukpa Sertu Non-ISD",
          value: `MDDP ${params.setukpa.mddpNonIsdYears} Thn`,
          source: sources["setukpa.mddpNonIsdYears"] || "Google Drive",
        });
      }
    }
    if (params.setukba?.maxAgeYears !== undefined) {
      out.push({
        key: "setukba.maxAgeYears",
        label: "Setukba Usia Maks",
        value: `${params.setukba.maxAgeYears} Tahun`,
        source: sources["setukba.maxAgeYears"] || "Google Drive",
      });
    }
    if (params.dikbangum) {
      if (params.dikbangum.sekkauMaxAge !== undefined) {
        out.push({
          key: "dikbangum.sekkauMaxAge",
          label: "Sekkau Usia Maks",
          value: `${params.dikbangum.sekkauMaxAge} Tahun`,
          source: sources["dikbangum.sekkauMaxAge"] || "Google Drive",
        });
      }
      if (params.dikbangum.seskoauMaxAge !== undefined) {
        out.push({
          key: "dikbangum.seskoauMaxAge",
          label: "Seskoau Usia Maks",
          value: `${params.dikbangum.seskoauMaxAge} Tahun`,
          source: sources["dikbangum.seskoauMaxAge"] || "Google Drive",
        });
      }
      if (params.dikbangum.seskotniMaxAge !== undefined) {
        out.push({
          key: "dikbangum.seskotniMaxAge",
          label: "Sesko TNI Usia Maks",
          value: `${params.dikbangum.seskotniMaxAge} Tahun`,
          source: sources["dikbangum.seskotniMaxAge"] || "Google Drive",
        });
      }
    }
    return out;
  }, [resolved.aggregatedRuleSet]);

  return (
    <div className="space-y-4 pb-keyboard-safe">
      {/* Header Status Sumber Google Drive */}
      <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold">
              <span
                className={`inline-flex items-center gap-1.5 ${
                  isOnline ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {isOnline ? <CloudCheck className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
                <span>
                  {isOnline
                    ? "Sumber: Google Drive Aktif"
                    : "Sumber: Cache Google Drive (Offline)"}
                </span>
              </span>
              <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>
              <span className="text-[var(--theme-text-muted)] font-mono tabular-nums">
                Sinkronisasi terakhir:{" "}
                {lastSyncedAt ? formatIndonesianTimestamp(lastSyncedAt) : "Belum disinkronkan"}
              </span>
              {pendingOutboxCount > 0 && (
                <>
                  <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>
                  <span className="text-amber-300 tabular-nums">
                    {pendingOutboxCount} antrean unggah ke Drive
                  </span>
                </>
              )}
            </div>

            <h2 className="text-[19px] sm:text-[21px] font-extrabold text-[var(--theme-text-primary)] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[var(--theme-accent-soft-text)] shrink-0" />
              <span>Pustaka Regulasi Aktif (Google Drive Single Source of Truth)</span>
            </h2>
            <p className="text-[14px] text-[var(--theme-text-secondary)]">
              Seluruh aturan BUP, UKP, Setukpa/Setukba, dan Dikbangum diambil dari akumulasi dokumen di Google Drive dengan prioritas versi terbaru serta pengabaian otomatis aturan lama/dicabut.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onSyncFromDrive && (
              <button
                id="btn-sync-regulasi-drive"
                type="button"
                disabled={isSyncing}
                onClick={() => void onSyncFromDrive()}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] text-[13.5px] font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
                <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan Google Drive"}</span>
              </button>
            )}

            {onOpenUpdateRegulasi && (
              <button
                id="btn-open-upload-regulasi"
                type="button"
                onClick={onOpenUpdateRegulasi}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--theme-accent-strong)] hover:opacity-90 text-[var(--theme-accent-strong-text)] text-[13.5px] font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>Unggah / Kelola Regulasi</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Strip Resolusi Versi & Smart Parser */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5">
            <div className="text-[12.5px] font-bold text-[var(--theme-text-muted)]">
              Regulasi Aktif Dipakai
            </div>
            <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
              {resolved.stats.activeCount}
            </div>
            <div className="text-[12px] text-emerald-400 font-semibold mt-0.5">
              Versi terbaru per topik/nomor dari Drive
            </div>
          </div>

          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 flex items-start justify-between gap-2">
            <div>
              <div className="text-[12.5px] font-bold text-[var(--theme-text-muted)]">
                Aturan Lama / Dicabut Diabaikan
              </div>
              <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
                {resolved.stats.ignoredCount}
              </div>
              <div className="text-[12px] text-[var(--theme-text-muted)] mt-0.5">
                Digantikan versi lebih baru / status Dicabut
              </div>
            </div>
            {resolved.stats.ignoredCount > 0 && (
              <button
                type="button"
                onClick={() => setShowIgnoredDrawer((v) => !v)}
                className="min-h-[36px] px-2.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] text-[12px] font-bold text-[var(--theme-text-secondary)] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                {showIgnoredDrawer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showIgnoredDrawer ? "Tutup" : "Lihat"}</span>
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5">
            <div className="text-[12.5px] font-bold text-[var(--theme-text-muted)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--theme-accent-soft-text)]" />
              <span>Parameter Smart Parser Aktif</span>
            </div>
            <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
              {parameterEntries.length}
            </div>
            <div className="text-[12px] text-[var(--theme-text-muted)] mt-0.5">
              Otomatis dipakai kalkulator BUP/UKP/Dik
            </div>
          </div>
        </div>

        {/* Parameter Numerik Aktif Hasil Smart Parser */}
        {parameterEntries.length > 0 && (
          <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 space-y-2">
            <div className="text-[13px] font-extrabold text-[var(--theme-text-primary)] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Parameter Aturan Aktif Hasil Smart Parser (Google Drive)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {parameterEntries.map((item) => (
                <div
                  key={item.key}
                  className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-3 py-2 text-[12.5px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--theme-text-secondary)]">
                      {item.label}
                    </span>
                    <span className="font-extrabold text-[var(--theme-text-primary)] tabular-nums">
                      {item.value}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[var(--theme-text-muted)] truncate mt-0.5">
                    Sumber: {item.source}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Daftar Aturan Lama/Dicabut yang Diabaikan Otomatis */}
        {showIgnoredDrawer && resolved.ignoredRegulations.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2">
            <div className="text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
              Riwayat Aturan Lama / Dicabut (Otomatis Diabaikan dari Perhitungan &amp; AI)
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {resolved.ignoredRegulations.map((entry) => (
                <div
                  key={entry.doc.id}
                  className="rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-2.5 text-[12.5px] space-y-0.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--theme-text-primary)]">
                      {entry.doc.nomorDokumen} — {entry.doc.judul}
                    </span>
                    <span className="font-mono text-[11.5px] text-[var(--theme-text-muted)] tabular-nums">
                      {entry.doc.effectiveDate || entry.doc.tanggalTerbit} · v{entry.doc.version || 1}
                    </span>
                  </div>
                  <div className="text-amber-400 font-semibold">{entry.reason}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Pencarian & Filter Regulasi (Memicu Sync Drive Terbaru) */}
      <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
        <div className="relative flex min-w-0 items-center rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3.5 focus-within:border-[var(--theme-accent-border)]">
          <Search className="w-5 h-5 text-[var(--theme-text-muted)] shrink-0 mr-2.5" />
          <input
            type="search"
            value={search}
            onFocus={(e) => {
              scrollInputIntoView(e.currentTarget);
              onSearchSyncDrive?.();
            }}
            onChange={(e) => {
              setSearch(e.target.value);
              if (e.target.value.trim().length >= 2) {
                onSearchSyncDrive?.();
              }
            }}
            placeholder="Cari nomor dokumen, judul, aturan inti, atau syarat regulasi..."
            className="min-h-[48px] w-full min-w-0 bg-transparent text-[16px] text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              aria-label="Hapus pencarian regulasi"
              onClick={() => setSearch("")}
              className="min-h-[40px] min-w-[40px] rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-card-bg)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            aria-label="Filter jenis regulasi"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 text-[14px] font-bold text-[var(--theme-text-primary)]"
          >
            <option value="Semua">Semua Jenis</option>
            {REG_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          <select
            aria-label="Filter tahun regulasi"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 text-[14px] font-bold text-[var(--theme-text-primary)]"
          >
            <option value="Semua">Semua Tahun</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>

          <select
            aria-label="Filter status berlaku"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 text-[14px] font-bold text-[var(--theme-text-primary)]"
          >
            <option value="Aktif Terbaru">Aktif Terbaru (Rekomendasi)</option>
            <option value="Semua">Semua Status Aktif</option>
            {REG_STATUSES.filter((s) => s !== "Dicabut").map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Daftar Dokumen Regulasi Aktif Google Drive */}
      <div className="space-y-3">
        {filteredActive.length === 0 ? (
          <div className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-8 text-center space-y-3">
            <p className="text-[16px] font-bold text-[var(--theme-text-primary)]">
              {resolved.activeRegulations.length === 0
                ? "Belum ada dokumen regulasi aktif di Google Drive"
                : "Tidak ada dokumen regulasi aktif yang cocok dengan pencarian atau filter"}
            </p>
            <p className="text-[14px] text-[var(--theme-text-secondary)] max-w-xl mx-auto">
              {resolved.activeRegulations.length === 0
                ? "Unggah dokumen regulasi baru langsung ke Google Drive melalui tombol Unggah / Kelola Regulasi atau sinkronkan folder Google Drive."
                : "Ubah kata kunci pencarian atau pilih filter lain."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onSyncFromDrive && (
                <button
                  type="button"
                  onClick={() => void onSyncFromDrive()}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
                  <span>Sinkronkan Google Drive</span>
                </button>
              )}
              {onOpenUpdateRegulasi && (
                <button
                  type="button"
                  onClick={onOpenUpdateRegulasi}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--theme-accent-strong)] text-[var(--theme-accent-strong-text)] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Unggah Regulasi ke Drive</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          filteredActive.map((doc) => {
            const safeUrl = getSafeHref(doc.lampiranUrl);
            const replacement = doc.replacedById ? byId.get(doc.replacedById) : undefined;
            const statusClass =
              doc.status === "Berlaku"
                ? "text-emerald-400"
                : doc.status === "Revisi"
                  ? "text-amber-400"
                  : "text-rose-400";

            const displayNomor = isRawPdfGarbage(doc.nomorDokumen)
              ? doc.lampiranNama || "Dokumen Regulasi"
              : doc.nomorDokumen;
            const displayJudul = isRawPdfGarbage(doc.judul)
              ? (doc.lampiranNama ? doc.lampiranNama.replace(/\.[^.]+$/, "") : "Dokumen Regulasi")
              : doc.judul;
            const displayRingkasan = isRawPdfGarbage(doc.ringkasan)
              ? SCANNED_PDF_NOTICE
              : doc.ringkasan;
            const displayLampiranText =
              doc.lampiranText && !isRawPdfGarbage(doc.lampiranText) ? doc.lampiranText : "";

            return (
              <article
                key={doc.id}
                className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div className="flex flex-wrap items-center gap-2 text-[var(--theme-text-secondary)]">
                    <span className="font-bold text-[var(--theme-accent-soft-text)]">{doc.jenis}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-bold text-[var(--theme-text-primary)]">{displayNomor}</span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.parsedRules.topicLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">v{doc.version || 1}</span>
                    <span aria-hidden="true">·</span>
                    <span className={doc.isPublic ? "text-emerald-400 font-semibold" : "text-[var(--theme-text-muted)]"}>
                      {doc.isPublic ? "Umum/Publik" : "Internal"}
                    </span>
                  </div>
                  <span className={`text-[13px] font-extrabold ${statusClass}`}>
                    {doc.status} · Aktif
                  </span>
                </div>

                <h3 className="text-[17.5px] font-extrabold text-[var(--theme-text-primary)] leading-snug">
                  {displayJudul}
                </h3>

                {displayRingkasan && (
                  <p className="text-[14.5px] text-[var(--theme-text-secondary)] leading-relaxed">
                    {displayRingkasan}
                  </p>
                )}

                {/* Hasil Smart Parser per Dokumen */}
                {(doc.parsedRules.coreRules.length > 0 ||
                  doc.parsedRules.deadlines.length > 0 ||
                  doc.parsedRules.requirements.length > 0) && (
                  <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 space-y-2 text-[13px]">
                    {doc.parsedRules.coreRules.length > 0 && (
                      <div>
                        <div className="font-extrabold text-[var(--theme-text-primary)]">
                          Aturan Inti (Smart Parser):
                        </div>
                        <ul className="mt-1 space-y-1 text-[var(--theme-text-secondary)] list-disc pl-4">
                          {doc.parsedRules.coreRules.slice(0, 4).map((rule, idx) => (
                            <li key={`rule-${idx}`}>{rule}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {doc.parsedRules.deadlines.length > 0 && (
                      <div>
                        <div className="font-extrabold text-[var(--theme-text-primary)]">
                          Batas Waktu &amp; Masa Berlaku:
                        </div>
                        <ul className="mt-1 space-y-0.5 text-[var(--theme-text-secondary)] list-disc pl-4">
                          {doc.parsedRules.deadlines.slice(0, 3).map((dl, idx) => (
                            <li key={`dl-${idx}`}>{dl}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {doc.parsedRules.requirements.length > 0 && (
                      <div>
                        <div className="font-extrabold text-[var(--theme-text-primary)]">
                          Persyaratan Utama:
                        </div>
                        <ul className="mt-1 space-y-0.5 text-[var(--theme-text-secondary)] list-disc pl-4">
                          {doc.parsedRules.requirements.slice(0, 3).map((req, idx) => (
                            <li key={`req-${idx}`}>{req}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {displayLampiranText && (
                  <details className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3 text-[13.5px] text-[var(--theme-text-secondary)]">
                    <summary className="cursor-pointer font-bold text-[var(--theme-accent-soft-text)]">
                      Baca teks lengkap lampiran ({doc.lampiranNama || "Teks"})
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
                      {displayLampiranText}
                    </pre>
                  </details>
                )}

                {replacement && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-[13.5px] text-rose-300">
                    <ArrowRight className="w-4 h-4 shrink-0" />
                    <span>
                      Diganti oleh: <strong className="text-[var(--theme-text-primary)]">{replacement.nomorDokumen}</strong> — {replacement.judul}
                    </span>
                  </div>
                )}

                <div className="text-[13px] text-[var(--theme-text-muted)] font-mono tabular-nums flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--theme-card-border)] pt-2.5">
                  <span>Terbit: {doc.tanggalTerbit}</span>
                  <span>Efektif: {doc.effectiveDate || doc.tanggalTerbit}</span>
                  <span>Diperbarui: {formatIndonesianTimestamp(doc.updatedAt)}</span>
                  {doc.driveFileName && <span>Berkas Drive: {doc.driveFileName}</span>}
                </div>

                {(safeUrl || doc.lampiranDataUrl) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-accent-soft-text)] text-[14px] font-bold inline-flex items-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Buka Tautan</span>
                      </a>
                    )}

                    {doc.lampiranDataUrl && (
                      <a
                        href={doc.lampiranDataUrl}
                        download={doc.lampiranNama || `${doc.nomorDokumen}.pdf`}
                        className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-emerald-500/50 text-emerald-400 text-[14px] font-bold inline-flex items-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        <span>Unduh {doc.lampiranNama || "PDF"}</span>
                      </a>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
