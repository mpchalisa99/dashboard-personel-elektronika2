import React, { useRef, useState } from "react";
import {
  CloudOff,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
  FileJson,
  Database,
  Lock,
  FolderOpen,
} from "lucide-react";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import { formatIndonesianTimestamp } from "../utils/localHubDb";

export type SearchMode = "name" | "nrp";
export type SyncConnectionStatus =
  | "idle"
  | "syncing"
  | "synced"
  | "local_fallback"
  | "offline";

export interface SyncNoticeMessage {
  type: "info" | "success" | "warning";
  text: string;
}

interface PersonnelSearchAndSyncProps {
  onSearchSubmit: (mode: SearchMode, query: string) => void;
  onResetSearch: () => void;
  activeQuery?: string;
  onSyncNow: () => Promise<void> | void;
  totalPersonnel: number;
  lastSyncedAt?: string;
  lastCheckedAt?: string;
  activeVersionAt?: string;
  isPendingUpload?: boolean;
  isSyncing?: boolean;
  pendingOutboxCount?: number;
  isNetworkOnline?: boolean;
  syncStatus?: SyncConnectionStatus;
  syncDetail?: string;
  syncNotice?: SyncNoticeMessage | null;
  onDismissSyncNotice?: () => void;
  onOpenLocalJsonTransfer?: () => void;
  onOpenManualDriveReader?: () => void;
  fontScale?: number;
  greetingTitle?: string;
  userLabel?: string;
  isAdminUnlocked?: boolean;
}

export function PersonnelSearchAndSync({
  onSearchSubmit,
  onResetSearch,
  activeQuery = "",
  onSyncNow,
  totalPersonnel,
  lastSyncedAt,
  lastCheckedAt,
  activeVersionAt,
  isPendingUpload = false,
  isSyncing = false,
  pendingOutboxCount = 0,
  isNetworkOnline = true,
  syncStatus = "idle",
  syncDetail = "",
  syncNotice = null,
  onDismissSyncNotice,
  onOpenLocalJsonTransfer,
  onOpenManualDriveReader,
  fontScale = 1,
  greetingTitle = "Selamat Bertugas",
  userLabel = "Personel Korps Lek",
  isAdminUnlocked = false,
}: PersonnelSearchAndSyncProps) {
  const [mode, setMode] = useState<SearchMode>("name");
  const [draftQuery, setDraftQuery] = useState("");

  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastSubmitStampRef = useRef<number>(0);

  const executeSearch = () => {
    const now = Date.now();
    // Cegah eksekusi ganda bila onKeyDown dan form onSubmit terpicu bersamaan di WebView/APK
    if (now - lastSubmitStampRef.current < 120) return;
    lastSubmitStampRef.current = now;
    const trimmed = draftQuery.trim();
    onSearchSubmit(mode, trimmed);
    inputRef.current?.blur();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      executeSearch();
    }
  };

  const handleReset = () => {
    setDraftQuery("");
    onResetSearch();
    inputRef.current?.focus();
  };

  const hasQueryOrActive = draftQuery.trim().length > 0 || activeQuery.trim().length > 0;
  const showSeparateLocalCheck =
    Boolean(lastCheckedAt) && (!lastSyncedAt || lastCheckedAt !== lastSyncedAt);
  const heroIdentity = isAdminUnlocked ? "Administrator" : userLabel;

  return (
    <section
      className="w-full space-y-3"
      style={{ fontSize: `${Math.round(16 * fontScale)}px` }}
      aria-label="Status Sistem dan Pencarian Personel"
    >
      {/* Baris Status Mode Lokal Aman + Sinkronisasi Firebase Firestore */}
      <div className="rounded-xl border theme-card px-4 py-2.5 shadow-md space-y-2">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0 text-[14px] sm:text-[15px]">
            <span className="inline-flex items-center gap-2 font-extrabold text-emerald-300">
              <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-400" />
              <span>Mode Lokal Aman</span>
            </span>
            <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>

            {lastSyncedAt ? (
              <span className="text-[var(--theme-text-secondary)] tabular-nums">
                Tersinkron:{" "}
                <strong className="text-[var(--theme-text-primary)] font-mono">
                  {isSyncing ? "Menyinkronkan..." : formatIndonesianTimestamp(lastSyncedAt)}
                </strong>
              </span>
            ) : (
              <span className="text-[var(--theme-text-secondary)] tabular-nums">
                Cek Lokal:{" "}
                <strong className="text-[var(--theme-text-primary)] font-mono">
                  {isSyncing
                    ? "Memeriksa..."
                    : lastCheckedAt
                      ? formatIndonesianTimestamp(lastCheckedAt)
                      : "IndexedDB Siap"}
                </strong>
              </span>
            )}

            {lastSyncedAt && showSeparateLocalCheck && (
              <>
                <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--theme-text-secondary)] tabular-nums">
                  Cek Lokal:{" "}
                  <strong className="text-[var(--theme-text-primary)] font-mono">
                    {formatIndonesianTimestamp(lastCheckedAt)}
                  </strong>
                </span>
              </>
            )}

            <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>
            <span className="text-[var(--theme-text-secondary)] tabular-nums">
              Total:{" "}
              <strong className="theme-kpi-value font-mono font-extrabold">
                {totalPersonnel.toLocaleString("id-ID")}
              </strong>{" "}
              Personel
            </span>

            {isSyncing ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/45 bg-sky-950/40 px-2.5 py-1 text-[13px] font-bold text-sky-200">
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin text-sky-400" />
                <span>Menyinkronkan data dari Google Drive...</span>
              </span>
            ) : !isNetworkOnline ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1 text-[13px] font-bold text-amber-200 tabular-nums">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Offline · Cache IndexedDB</span>
              </span>
            ) : syncStatus === "synced" ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-2.5 py-1 text-[13px] font-semibold text-emerald-200"
                title={syncDetail || "Data tersinkron dengan Folder Google Drive"}
              >
                <Wifi className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{syncDetail || "Data sudah mutakhir (Sync OK)"}</span>
              </span>
            ) : syncStatus === "local_fallback" ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--theme-accent-border)]/45 bg-[var(--theme-accent-soft)] px-2.5 py-1 text-[13px] font-semibold text-[var(--theme-accent-soft-text)]"
                title={syncDetail || "Penyimpanan IndexedDB lokal aktif."}
              >
                <Database className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
                <span>{syncDetail || "Cache Lokal IndexedDB"}</span>
              </span>
            ) : null}

            {activeVersionAt && (
              <>
                <span className="text-[var(--theme-text-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--theme-text-secondary)] tabular-nums">
                  Versi Aktif:{" "}
                  <strong className="text-sky-300 font-mono font-bold">
                    {formatIndonesianTimestamp(activeVersionAt)}
                  </strong>
                </span>
              </>
            )}

            {(pendingOutboxCount > 0 || isPendingUpload) && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1 text-[13px] font-bold text-amber-200 tabular-nums">
                <CloudOff className="w-4 h-4 shrink-0 text-amber-400" />
                <span>pending_upload ({Math.max(1, pendingOutboxCount)} antrean)</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenManualDriveReader && (
              <button
                id="btn-syncbar-manual-drive"
                type="button"
                onClick={onOpenManualDriveReader}
                className="min-h-[46px] shrink-0 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-sky-500/50 text-[var(--theme-text-primary)] px-3.5 text-[13.5px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                title="Pilih berkas secara manual dari Google Drive atau penyimpanan perangkat"
              >
                <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
                <span>Hubungkan / Pilih Manual dari Drive</span>
              </button>
            )}

            {onOpenLocalJsonTransfer && (
              <button
                id="btn-open-local-json-transfer"
                type="button"
                onClick={onOpenLocalJsonTransfer}
                className="min-h-[46px] shrink-0 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] px-3.5 text-[14px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                title="Ekspor atau impor paket data JSON lokal"
              >
                <FileJson className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
                <span>Paket JSON</span>
              </button>
            )}

            <button
              id="btn-sync-now"
              type="button"
              onClick={() => void onSyncNow()}
              disabled={isSyncing}
              className="min-h-[46px] shrink-0 rounded-xl bg-[var(--theme-accent-strong)] hover:bg-[var(--theme-accent-strong-hover)] text-[var(--theme-accent-strong-text)] border border-[var(--theme-accent-border)] px-5 py-2 text-[14px] sm:text-[15px] font-bold disabled:opacity-60 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}</span>
            </button>
          </div>
        </div>

        {/* Pesan Hasil Sinkronisasi / Cek Lokal (Selalu tenang, tanpa error merah besar) */}
        {syncNotice && (
          <div
            role="status"
            className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-[13px] sm:text-[14px] ${
              syncNotice.type === "success"
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                : syncNotice.type === "warning"
                  ? "border-amber-500/40 bg-amber-950/30 text-amber-100"
                  : "border-sky-500/40 bg-sky-950/30 text-sky-100"
            }`}
          >
            <span className="leading-snug whitespace-pre-line">{syncNotice.text}</span>
            {onDismissSyncNotice && (
              <button
                type="button"
                onClick={onDismissSyncNotice}
                aria-label="Tutup pemberitahuan sinkronisasi"
                className="min-h-[32px] min-w-[32px] shrink-0 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Panel HUD Hero Sapaan & Pencarian Personel Sesuai Referensi Visual */}
      <div className="theme-hud-panel rounded-2xl border px-4 sm:px-6 py-4 sm:py-5 overflow-hidden">
        {/* Garis cahaya atas & penanda sudut taktis */}
        <div className="theme-panel-topline absolute inset-x-6 top-0 h-[2px] pointer-events-none" aria-hidden="true" />
        <span
          className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 rounded-tl-[2px]"
          style={{ borderColor: "var(--theme-corner-color)" }}
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 rounded-tr-[2px]"
          style={{ borderColor: "var(--theme-corner-color)" }}
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 rounded-bl-[2px]"
          style={{ borderColor: "var(--theme-corner-color)" }}
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 rounded-br-[2px]"
          style={{ borderColor: "var(--theme-corner-color)" }}
          aria-hidden="true"
        />

        <div className="relative space-y-3.5">
          {/* Baris Sapaan + Status Hak Akses */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--theme-text-primary)] leading-tight">
                {greetingTitle}, {heroIdentity}
              </h2>
              <p className="text-[13px] sm:text-[14px] text-[var(--theme-text-secondary)] mt-0.5">
                Sistem Informasi Personel Korps Elektronika TNI AU · Manajemen Data &amp; Regulasi
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdminUnlocked ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-950/35 px-3 py-1 text-[13px] font-bold text-emerald-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Administrator Aktif</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 py-1 text-[13px] font-semibold text-[var(--theme-text-secondary)]">
                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Mode Baca</span>
                </span>
              )}
            </div>
          </div>

          {/* Baris Pencarian Wajib Enter + Auto-Scroll */}
          <form
            onSubmit={handleFormSubmit}
            className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-stretch"
            role="search"
            aria-label="Pencarian personel Korps Elektronika"
          >
            <div
              className="flex shrink-0 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-1 gap-1"
              role="group"
              aria-label="Mode pencarian personel"
            >
              <button
                id="global-search-mode-name"
                type="button"
                onClick={() => {
                  setMode("name");
                  inputRef.current?.focus();
                }}
                aria-pressed={mode === "name"}
                className={`min-h-[48px] sm:min-h-[50px] flex-1 sm:flex-initial rounded-lg px-4 text-[15px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === "name"
                    ? "bg-[var(--theme-accent-bg)] text-[var(--theme-accent-text)] shadow-sm"
                    : "text-[var(--theme-text-secondary)] hover:bg-[var(--theme-card-bg)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                Abc Nama
              </button>
              <button
                id="global-search-mode-nrp"
                type="button"
                onClick={() => {
                  setMode("nrp");
                  inputRef.current?.focus();
                }}
                aria-pressed={mode === "nrp"}
                className={`min-h-[48px] sm:min-h-[50px] flex-1 sm:flex-initial rounded-lg px-4 text-[15px] font-bold font-mono transition-colors cursor-pointer whitespace-nowrap ${
                  mode === "nrp"
                    ? "bg-[var(--theme-accent-bg)] text-[var(--theme-accent-text)] shadow-sm"
                    : "text-[var(--theme-text-secondary)] hover:bg-[var(--theme-card-bg)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                123 NRP
              </button>
            </div>

            <div className="relative flex min-w-0 flex-1 items-center rounded-xl border-2 border-[var(--theme-accent-border)]/70 bg-[var(--theme-inset-bg)] px-3.5 focus-within:border-[var(--theme-accent-border)] focus-within:ring-2 focus-within:ring-[var(--theme-focus-ring)]/40">
              <Search className="w-5 h-5 text-[var(--theme-accent-soft-text)] shrink-0 mr-2.5 pointer-events-none" />
              <input
                ref={inputRef}
                id="global-personnel-search-input"
                type={mode === "nrp" ? "tel" : "search"}
                inputMode={mode === "nrp" ? "numeric" : "search"}
                pattern={mode === "nrp" ? "[0-9]*" : undefined}
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={draftQuery}
                onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                onKeyDown={handleKeyDown}
                onChange={(e) => {
                  const val =
                    mode === "nrp"
                      ? e.target.value.replace(/[^0-9]/g, "")
                      : e.target.value;
                  setDraftQuery(val);
                }}
                placeholder={
                  mode === "nrp"
                    ? "Ketik NRP personel... [Enter untuk mencari]"
                    : "Ketik nama atau pangkat personel... [Enter untuk mencari]"
                }
                className="min-h-[48px] sm:min-h-[50px] w-full min-w-0 bg-transparent pr-2 text-[17px] sm:text-[18px] font-semibold text-[var(--theme-text-primary)] placeholder-[var(--theme-text-muted)] focus:outline-none tabular-nums"
              />
              {draftQuery && (
                <button
                  type="button"
                  aria-label="Bersihkan teks pencarian"
                  onClick={() => {
                    setDraftQuery("");
                    inputRef.current?.focus();
                  }}
                  className="ml-1 flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg bg-[var(--theme-card-bg)] text-[var(--theme-text-primary)] hover:opacity-85 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-stretch gap-2">
              <button
                id="global-search-submit-btn"
                type="submit"
                className="min-h-[48px] sm:min-h-[50px] flex-1 sm:flex-initial rounded-xl bg-[var(--theme-accent-bg)] hover:bg-[var(--theme-accent-hover)] text-[var(--theme-accent-text)] px-5 text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-md"
              >
                <Search className="w-5 h-5 shrink-0" />
                <span>Cari</span>
              </button>

              {hasQueryOrActive && (
                <button
                  id="global-search-reset-btn"
                  type="button"
                  onClick={handleReset}
                  className="min-h-[48px] sm:min-h-[50px] flex-1 sm:flex-initial rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] px-4 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Hapus / Reset</span>
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
