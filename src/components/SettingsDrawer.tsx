import React, { useEffect } from "react";
import {
  X,
  RefreshCw,
  FolderOpen,
  ExternalLink,
  Sparkles,
  Upload,
  FileJson,
  Download,
  Printer,
  Palette,
  Type,
  ShieldCheck,
  Lock,
  Unlock,
  Trash2,
  LogOut,
  Check,
  Cloud,
  HardDrive,
  SlidersHorizontal,
  Database,
  WifiOff,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileDown,
  Loader2,
} from "lucide-react";
import { DashboardTheme, THEME_OPTIONS } from "../utils/theme";
import { formatIndonesianTimestamp } from "../utils/localHubDb";
import { SyncConnectionStatus } from "./PersonnelSearchAndSync";
import { PWAInstallButton } from "./PWAInstallButton";

export type SettingsTab = "sync" | "transfer" | "appearance" | "system";
export type FontScale = "100" | "115" | "130";

interface SettingsDrawerProps {
  isOpen: boolean;
  activeTab: SettingsTab;
  onChangeTab: (tab: SettingsTab) => void;
  onClose: () => void;

  // Sync & Drive
  syncStatus: SyncConnectionStatus;
  syncDetail: string;
  isSyncing: boolean;
  isNetworkOnline: boolean;
  totalPersonnel: number;
  totalRegulations: number;
  totalKaporlap: number;
  lastSyncedAt: string;
  lastCheckedAt: string;
  activeVersionAt: string;
  pendingOutboxCount: number;
  onSyncNow: () => void;
  onOpenDriveReader: () => void;
  driveFolderUrl: string;

  // Upload & Download
  isAdminUnlocked: boolean;
  onOpenUpdateDataAndRegulasi: () => void;
  onOpenJsonTransfer: () => void;
  onExportCsv: () => void;
  onExportPersonelPptx?: () => void;
  isExportingPersonelPptx?: boolean;
  onPrintRekap: () => void;

  // Appearance & Access
  theme: DashboardTheme;
  onChangeTheme: (next: DashboardTheme) => void;
  fontScale: FontScale;
  onChangeFontScale: (next: FontScale) => void;
  currentUserLabel: string;
  currentUserNrp: string;
  onOpenAdminPanel: () => void;
  onLockAdmin: () => void;

  // System & Memory
  onRequestPurgeLocal: () => void;
  onLogout: () => void;
}

const TAB_ITEMS: Array<{ id: SettingsTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
  { id: "sync", label: "Sinkronisasi & Drive", shortLabel: "Sinkronisasi", icon: <Cloud className="w-4 h-4" /> },
  { id: "transfer", label: "Upload & Download", shortLabel: "Upload/Unduh", icon: <HardDrive className="w-4 h-4" /> },
  { id: "appearance", label: "Tampilan & Akses", shortLabel: "Tampilan", icon: <Palette className="w-4 h-4" /> },
  { id: "system", label: "Sistem & Memori", shortLabel: "Sistem", icon: <SlidersHorizontal className="w-4 h-4" /> },
];

export default function SettingsDrawer({
  isOpen,
  activeTab,
  onChangeTab,
  onClose,
  syncStatus,
  syncDetail,
  isSyncing,
  isNetworkOnline,
  totalPersonnel,
  totalRegulations,
  totalKaporlap,
  lastSyncedAt,
  lastCheckedAt,
  activeVersionAt,
  pendingOutboxCount,
  onSyncNow,
  onOpenDriveReader,
  driveFolderUrl,
  isAdminUnlocked,
  onOpenUpdateDataAndRegulasi,
  onOpenJsonTransfer,
  onExportCsv,
  onExportPersonelPptx,
  isExportingPersonelPptx = false,
  onPrintRekap,
  theme,
  onChangeTheme,
  fontScale,
  onChangeFontScale,
  currentUserLabel,
  currentUserNrp,
  onOpenAdminPanel,
  onLockAdmin,
  onRequestPurgeLocal,
  onLogout,
}: SettingsDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isPending = pendingOutboxCount > 0;
  const isOffline = !isNetworkOnline || syncStatus === "offline";

  const statusTone = isPending
    ? {
        badge: "border-amber-500/40 bg-amber-950/35 text-amber-200",
        dot: "bg-amber-400",
        icon: <Clock className="w-4 h-4 text-amber-400 shrink-0" />,
        label: `Menunggu Upload (${pendingOutboxCount || 1})`,
      }
    : isOffline
      ? {
          badge: "border-zinc-500/40 bg-zinc-800/50 text-zinc-200",
          dot: "bg-zinc-400",
          icon: <WifiOff className="w-4 h-4 text-zinc-400 shrink-0" />,
          label: "Offline · Cache IndexedDB",
        }
      : syncStatus === "syncing" || isSyncing
        ? {
            badge: "border-sky-500/40 bg-sky-950/35 text-sky-200",
            dot: "bg-sky-400 animate-pulse",
            icon: <RefreshCw className="w-4 h-4 text-sky-400 animate-spin shrink-0" />,
            label: "Menyinkronkan...",
          }
        : syncStatus === "local_fallback"
          ? {
              badge: "border-amber-500/40 bg-amber-950/30 text-amber-200",
              dot: "bg-amber-400",
              icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
              label: syncDetail || "Mode Lokal Aman",
            }
          : {
              badge: "border-emerald-500/40 bg-emerald-950/35 text-emerald-200",
              dot: "bg-emerald-400",
              icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
              label: "Sync OK · Terhubung",
            };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px] animate-fade-in no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Sistem"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="relative w-full max-w-md h-full flex flex-col bg-[var(--theme-card-bg)] text-[var(--theme-text-primary)] border-l border-[var(--theme-card-border)] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-card-border)] shrink-0">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--theme-text-primary)]">
              Pengaturan
            </h2>
            <p className="text-[12.5px] text-[var(--theme-text-muted)]">
              Sinkronisasi, transfer data, tema &amp; sistem
            </p>
          </div>
          <button
            id="btn-close-settings-drawer"
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Tab Navigation */}
        <div
          className="grid grid-cols-4 border-b border-[var(--theme-card-border)] px-2 pt-2 gap-1 bg-[var(--theme-inset-bg)]/60 shrink-0"
          role="tablist"
          aria-label="Kategori pengaturan"
        >
          {TAB_ITEMS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`settings-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangeTab(tab.id)}
                className={`min-h-[52px] px-1.5 py-2 flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer border-b-2 transition-colors rounded-none! ${
                  isActive
                    ? "border-[var(--theme-accent-border)] text-[var(--theme-accent-soft-text)] bg-[var(--theme-card-bg)]"
                    : "border-transparent text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                {tab.icon}
                <span className="leading-tight text-center">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto thin-scrollbar p-5 space-y-5">
          {activeTab === "sync" && (
            <div className="space-y-4">
              {/* Status Card */}
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Status Sinkronisasi
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[12px] font-bold ${statusTone.badge}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${statusTone.dot}`} />
                    <span>{statusTone.label}</span>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--theme-card-border)]/70 text-center">
                  <div>
                    <div className="text-[18px] font-black tabular-nums text-[var(--theme-text-primary)]">
                      {totalPersonnel.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[11px] text-[var(--theme-text-muted)]">Personel</div>
                  </div>
                  <div>
                    <div className="text-[18px] font-black tabular-nums text-[var(--theme-text-primary)]">
                      {totalKaporlap.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[11px] text-[var(--theme-text-muted)]">Kaporlap</div>
                  </div>
                  <div>
                    <div className="text-[18px] font-black tabular-nums text-[var(--theme-text-primary)]">
                      {totalRegulations.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[11px] text-[var(--theme-text-muted)]">Regulasi</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[var(--theme-card-border)]/70 space-y-1 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--theme-text-muted)]">Versi Aktif</span>
                    <span className="font-semibold text-[var(--theme-text-primary)] tabular-nums text-right">
                      {activeVersionAt ? formatIndonesianTimestamp(activeVersionAt) : "Belum ada data"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--theme-text-muted)]">Sinkronisasi Terakhir</span>
                    <span className="font-semibold text-[var(--theme-text-secondary)] tabular-nums text-right">
                      {lastSyncedAt
                        ? formatIndonesianTimestamp(lastSyncedAt)
                        : lastCheckedAt
                          ? formatIndonesianTimestamp(lastCheckedAt)
                          : "-"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2.5">
                <button
                  id="settings-btn-sync-now"
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncNow}
                  className="w-full min-h-[48px] px-4 btn-level-1 flex items-center justify-center gap-2 text-[14.5px] font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isSyncing ? "animate-spin" : ""}`} />
                  <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}</span>
                </button>

                <button
                  id="settings-btn-drive-reader"
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDriveReader();
                  }}
                  className="w-full min-h-[46px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center justify-center gap-2 text-[14px] font-bold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
                  <span>Muat &amp; Analisis dari Drive</span>
                </button>

                <button
                  id="settings-btn-drive-manual"
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDriveReader();
                  }}
                  className="w-full min-h-[46px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center justify-center gap-2 text-[14px] font-bold cursor-pointer"
                >
                  <Database className="w-4 h-4 shrink-0 text-[var(--theme-text-secondary)]" />
                  <span>Hubungkan / Pilih Manual dari Drive</span>
                </button>

                <a
                  id="settings-btn-open-drive-folder"
                  href={driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[46px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center justify-center gap-2 text-[14px] font-bold cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
                  <span>Buka Folder Drive</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                </a>
              </div>

              <div className="pt-3 border-t border-[var(--theme-card-border)] text-[12px] text-[var(--theme-text-muted)] leading-relaxed">
                Untuk mengubah URL Jembatan Apps Script (khusus Administrator), buka tab{" "}
                <button
                  type="button"
                  onClick={() => onChangeTab("appearance")}
                  className="underline font-bold text-[var(--theme-accent-soft-text)] cursor-pointer"
                >
                  Tampilan &amp; Akses
                </button>{" "}
                → Panel Admin.
              </div>
            </div>
          )}

          {activeTab === "transfer" && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-[14px] font-extrabold text-[var(--theme-text-primary)]">
                  Input &amp; Pembaruan Data (Admin)
                </h3>
                <p className="text-[12.5px] text-[var(--theme-text-muted)]">
                  Satu pintu upload personel dan regulasi sekaligus dengan enkripsi AES-256 ke Google Drive.
                </p>
              </div>

              <button
                id="settings-btn-update-data"
                type="button"
                onClick={() => {
                  onClose();
                  onOpenUpdateDataAndRegulasi();
                }}
                className="w-full min-h-[50px] px-4 btn-level-1 flex items-center justify-between gap-2 text-[14.5px] font-extrabold cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  {isAdminUnlocked ? (
                    <Upload className="w-4 h-4 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 shrink-0" />
                  )}
                  <span>Update Data &amp; Regulasi</span>
                </span>
                <span className="text-[11px] font-bold opacity-85">
                  {isAdminUnlocked ? "Admin Aktif" : "Perlu Kunci"}
                </span>
              </button>

              <div className="pt-3 border-t border-[var(--theme-card-border)] space-y-2.5">
                <h3 className="text-[14px] font-extrabold text-[var(--theme-text-primary)]">
                  Ekspor &amp; Cadangan Lokal
                </h3>

                {onExportPersonelPptx && (
                  <button
                    id="settings-btn-export-personel-pptx"
                    type="button"
                    disabled={isExportingPersonelPptx}
                    onClick={() => {
                      onExportPersonelPptx();
                    }}
                    className="w-full min-h-[48px] px-4 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 text-[var(--theme-text-primary)] flex items-center gap-3 text-[14px] font-extrabold cursor-pointer"
                  >
                    {isExportingPersonelPptx ? (
                      <Loader2 className="w-4 h-4 shrink-0 text-amber-400 animate-spin" />
                    ) : (
                      <FileDown className="w-4 h-4 shrink-0 text-amber-400" />
                    )}
                    <div className="text-left">
                      <div className="leading-tight">
                        {isExportingPersonelPptx
                          ? "Menyiapkan PPT..."
                          : "Unduh PPT Personel Elektronika"}
                      </div>
                      <div className="text-[11.5px] font-medium text-[var(--theme-text-muted)]">
                        Rekap 6 slide dinamis (.pptx) dari data aktif
                      </div>
                    </div>
                  </button>
                )}

                <button
                  id="settings-btn-json-package"
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenJsonTransfer();
                  }}
                  className="w-full min-h-[46px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center gap-3 text-[14px] font-bold cursor-pointer"
                >
                  <FileJson className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
                  <div className="text-left">
                    <div className="leading-tight">Paket JSON Terenkripsi</div>
                    <div className="text-[11.5px] font-medium text-[var(--theme-text-muted)]">
                      Ekspor atau pulihkan cadangan AES-GCM 256-bit
                    </div>
                  </div>
                </button>

                <button
                  id="settings-btn-export-csv"
                  type="button"
                  onClick={() => {
                    onExportCsv();
                  }}
                  className="w-full min-h-[46px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center gap-3 text-[14px] font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0 text-emerald-400" />
                  <div className="text-left">
                    <div className="leading-tight">Ekspor CSV</div>
                    <div className="text-[11.5px] font-medium text-[var(--theme-text-muted)]">
                      Unduh {totalPersonnel.toLocaleString("id-ID")} baris data personel aktif
                    </div>
                  </div>
                </button>

                <button
                  id="settings-btn-print-rekap"
                  type="button"
                  onClick={() => {
                    onClose();
                    window.setTimeout(onPrintRekap, 120);
                  }}
                  className="w-full min-h-[46px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center gap-3 text-[14px] font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0 text-amber-400" />
                  <div className="text-left">
                    <div className="leading-tight">Cetak Rekap Bulanan</div>
                    <div className="text-[11.5px] font-medium text-[var(--theme-text-muted)]">
                      Siapkan halaman cetak / simpan sebagai PDF
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {activeTab === "appearance" && (
            <div className="space-y-5">
              {/* Theme Selector (6 themes) */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
                  <Palette className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                  <span>Tema Tampilan (6 Pilihan)</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {THEME_OPTIONS.map((opt) => {
                    const isActive = opt.id === theme;
                    return (
                      <button
                        key={opt.id}
                        id={`settings-theme-${opt.id}`}
                        type="button"
                        onClick={() => onChangeTheme(opt.id)}
                        className={`p-2.5 rounded-xl border text-left flex flex-col gap-2 cursor-pointer transition-all ${
                          isActive
                            ? "border-[var(--theme-accent-border)] bg-[var(--theme-accent-soft)]"
                            : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)]/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="h-6 flex-1 rounded-md border border-black/15"
                            style={{
                              background: `linear-gradient(120deg, ${opt.swatchBg} 0%, ${opt.swatchBg} 42%, ${opt.swatchCard} 42%, ${opt.swatchCard} 78%, ${opt.swatchAccent} 78%)`,
                            }}
                            aria-hidden="true"
                          />
                          {isActive && (
                            <Check className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
                          )}
                        </div>
                        <div>
                          <div className="text-[13px] font-extrabold leading-tight text-[var(--theme-text-primary)]">
                            {opt.label}
                          </div>
                          <div className="text-[11px] text-[var(--theme-text-muted)] leading-snug mt-0.5 line-clamp-2">
                            {opt.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Scaling */}
              <div className="pt-4 border-t border-[var(--theme-card-border)] space-y-2.5">
                <div className="flex items-center gap-2 text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
                  <Type className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                  <span>Ukuran Teks Global</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["100", "115", "130"] as FontScale[]).map((scale) => (
                    <button
                      key={scale}
                      id={`settings-font-scale-${scale}`}
                      type="button"
                      onClick={() => onChangeFontScale(scale)}
                      aria-pressed={fontScale === scale}
                      className={`min-h-[46px] text-[14px] font-bold tabular-nums cursor-pointer ${
                        fontScale === scale ? "btn-level-2-active" : "btn-level-2-inactive"
                      }`}
                    >
                      {scale}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Access Mode */}
              <div className="pt-4 border-t border-[var(--theme-card-border)] space-y-3">
                <div className="flex items-center gap-2 text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
                  {isAdminUnlocked ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Lock className="w-4 h-4 text-amber-400" />
                  )}
                  <span>Hak Akses Pengguna</span>
                </div>

                <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 space-y-1">
                  <div className="text-[14px] font-extrabold text-[var(--theme-text-primary)]">
                    {currentUserLabel}
                  </div>
                  <div className="text-[12.5px] text-[var(--theme-text-muted)] tabular-nums">
                    NRP {currentUserNrp}
                    {isAdminUnlocked && (
                      <>
                        {" "}·{" "}
                        <span className="text-emerald-400 font-bold">
                          Administrator Aktif
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {isAdminUnlocked ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      id="settings-btn-admin-panel"
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdminPanel();
                      }}
                      className="min-h-[46px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[13.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-4 h-4 shrink-0" />
                      <span>Panel Admin</span>
                    </button>
                    <button
                      id="settings-btn-lock-admin"
                      type="button"
                      onClick={onLockAdmin}
                      className="min-h-[46px] px-3 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-bold text-[13.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Kunci Admin</span>
                    </button>
                  </div>
                ) : (
                  <button
                    id="settings-btn-unlock-admin"
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminPanel();
                    }}
                    className="w-full min-h-[46px] px-4 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200 font-extrabold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Masuk Administrator</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === "system" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-4 space-y-2">
                <div className="text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
                  Aplikasi &amp; Perangkat
                </div>
                <p className="text-[12.5px] text-[var(--theme-text-muted)] leading-relaxed">
                  Pasang aplikasi ke layar utama HP/tablet untuk akses cepat dan penyimpanan offline IndexedDB.
                </p>
                <div className="pt-1">
                  <PWAInstallButton />
                </div>
              </div>

              <div className="rounded-xl border border-rose-500/35 bg-rose-950/20 p-4 space-y-3">
                <div>
                  <div className="text-[13.5px] font-extrabold text-rose-300">
                    Kosongkan Memori HP
                  </div>
                  <p className="text-[12.5px] text-[var(--theme-text-secondary)] mt-1 leading-relaxed">
                    Menghapus seluruh cache terenkripsi lokal (personel, kaporlap, regulasi) dan mereset sesi login agar perangkat kembali bersih (0 data). Berkas di Google Drive tetap aman.
                  </p>
                </div>
                <button
                  id="settings-btn-purge-local"
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestPurgeLocal();
                  }}
                  className="w-full min-h-[46px] px-4 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/45 text-rose-200 font-extrabold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Kosongkan Memori HP</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[var(--theme-card-border)]">
                <button
                  id="settings-btn-logout"
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogout();
                  }}
                  className="w-full min-h-[48px] px-4 btn-level-2-inactive flex items-center justify-center gap-2 text-[14.5px] font-extrabold cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Keluar dari Sistem</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
