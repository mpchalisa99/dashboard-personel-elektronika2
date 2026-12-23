import React, { useEffect, useRef, useState } from "react";
import {
  CloudOff,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Wifi,
  WifiOff,
  AlertCircle,
  X,
  Link2,
  FileJson,
  Lock,
  CheckCircle2,
} from "lucide-react";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import { formatIndonesianTimestamp } from "../utils/localHubDb";
import type { SyncEndpointConfig } from "../utils/syncConfig";

export type SearchMode = "name" | "nrp";
export type SyncConnectionStatus =
  | "idle"
  | "syncing"
  | "synced"
  | "endpoint_unavailable"
  | "error"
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
  isSyncing?: boolean;
  pendingOutboxCount?: number;
  isNetworkOnline?: boolean;
  syncStatus?: SyncConnectionStatus;
  syncDetail?: string;
  syncNotice?: SyncNoticeMessage | null;
  onDismissSyncNotice?: () => void;
  syncEndpointConfig?: SyncEndpointConfig;
  isKasubdisUnlocked?: boolean;
  showEndpointPanel?: boolean;
  onToggleEndpointPanel?: (open?: boolean) => void;
  onRequestUnlockForSync?: () => void;
  onSaveEndpointUrl?: (url: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
  onSetLocalOnlySync?: () => Promise<void> | void;
  onResetEndpointUrl?: () => Promise<void> | void;
  onOpenLocalJsonTransfer?: () => void;
  fontScale?: number;
}

export function PersonnelSearchAndSync({
  onSearchSubmit,
  onResetSearch,
  activeQuery = "",
  onSyncNow,
  totalPersonnel,
  lastSyncedAt,
  lastCheckedAt,
  isSyncing = false,
  pendingOutboxCount = 0,
  isNetworkOnline = true,
  syncStatus = "idle",
  syncDetail = "",
  syncNotice = null,
  onDismissSyncNotice,
  syncEndpointConfig,
  isKasubdisUnlocked = false,
  showEndpointPanel = false,
  onToggleEndpointPanel,
  onRequestUnlockForSync,
  onSaveEndpointUrl,
  onSetLocalOnlySync,
  onResetEndpointUrl,
  onOpenLocalJsonTransfer,
  fontScale = 1,
}: PersonnelSearchAndSyncProps) {
  const [mode, setMode] = useState<SearchMode>("name");
  const [draftQuery, setDraftQuery] = useState("");
  const [endpointDraft, setEndpointDraft] = useState(syncEndpointConfig?.baseUrl || "");
  const [endpointFeedback, setEndpointFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingEndpoint, setSavingEndpoint] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastSubmitStampRef = useRef<number>(0);

  useEffect(() => {
    setEndpointDraft(syncEndpointConfig?.baseUrl || "");
  }, [syncEndpointConfig?.baseUrl, showEndpointPanel]);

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

  const handleClickConfigureSync = () => {
    setEndpointFeedback(null);
    if (!isKasubdisUnlocked) {
      onRequestUnlockForSync?.();
      return;
    }
    onToggleEndpointPanel?.(!showEndpointPanel);
  };

  const handleSubmitEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveEndpointUrl) return;
    setSavingEndpoint(true);
    setEndpointFeedback(null);
    const res = await onSaveEndpointUrl(endpointDraft);
    setSavingEndpoint(false);
    if (!res.ok) {
      setEndpointFeedback({ ok: false, text: res.error || "Gagal menyimpan endpoint sync." });
      return;
    }
    setEndpointFeedback({
      ok: true,
      text: res.message || "Endpoint sync disimpan dan diuji.",
    });
  };

  const hasQueryOrActive = draftQuery.trim().length > 0 || activeQuery.trim().length > 0;
  const serverInactive = syncStatus === "endpoint_unavailable" || syncEndpointConfig?.mode === "local_only";

  const showSeparateLocalCheck =
    Boolean(lastCheckedAt) && (!lastSyncedAt || lastCheckedAt !== lastSyncedAt);

  const sourceLabel =
    syncEndpointConfig?.source === "custom"
      ? "Konfigurasi Manual"
      : syncEndpointConfig?.source === "env"
        ? "Env VITE_SYNC_SERVER_URL"
        : syncEndpointConfig?.source === "window_config"
          ? "Config Runtime"
          : syncEndpointConfig?.source === "local_only"
            ? "Mode Lokal Eksplisit"
            : "Otomatis Same-Origin";

  return (
    <div
      className="w-full space-y-3"
      style={{ fontSize: `${Math.round(16 * fontScale)}px` }}
    >
      {/* Baris Status Mode Lokal Aman + Indikator Antrean IndexedDB + Sinkron */}
      <div className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 shadow-md space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0 text-[14px] sm:text-[15px]">
            <span className="inline-flex items-center gap-2 font-extrabold text-emerald-300">
              <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-400" />
              <span>Mode Lokal Aman</span>
            </span>
            <span className="text-zinc-500" aria-hidden="true">·</span>

            {lastSyncedAt ? (
              <span className="text-zinc-200 tabular-nums">
                Tersinkron:{" "}
                <strong className="text-white font-mono">
                  {isSyncing ? "Menyinkronkan..." : formatIndonesianTimestamp(lastSyncedAt)}
                </strong>
              </span>
            ) : (
              <span className="text-zinc-200 tabular-nums">
                Cek Lokal:{" "}
                <strong className="text-white font-mono">
                  {isSyncing
                    ? "Memeriksa..."
                    : lastCheckedAt
                      ? formatIndonesianTimestamp(lastCheckedAt)
                      : "Penyimpanan IndexedDB Siap"}
                </strong>
              </span>
            )}

            {lastSyncedAt && showSeparateLocalCheck && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <span className="text-zinc-300 tabular-nums">
                  Cek Lokal:{" "}
                  <strong className="text-zinc-100 font-mono">
                    {formatIndonesianTimestamp(lastCheckedAt)}
                  </strong>
                </span>
              </>
            )}

            <span className="text-zinc-500" aria-hidden="true">·</span>
            <span className="text-zinc-200 tabular-nums">
              Total: <strong className="text-sky-300 font-mono">{totalPersonnel}</strong> Personel
            </span>

            {!isNetworkOnline ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[13px] font-bold text-amber-200 tabular-nums">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Jaringan Offline · Data Lokal Aktif</span>
              </span>
            ) : pendingOutboxCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[13px] font-bold text-amber-200 tabular-nums">
                <CloudOff className="w-4 h-4 shrink-0 text-amber-400" />
                <span>Antrean IndexedDB ({pendingOutboxCount})</span>
              </span>
            ) : null}

            {isNetworkOnline && serverInactive ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-950/35 px-2.5 py-1 text-[13px] font-semibold text-sky-200"
                title={syncDetail || "Server sync belum aktif — aplikasi berjalan aman di IndexedDB lokal."}
              >
                <CloudOff className="w-4 h-4 shrink-0 text-sky-300" />
                <span>Mode Lokal (Tanpa Server Sync)</span>
              </span>
            ) : isNetworkOnline && syncStatus === "error" ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-[13px] font-semibold text-rose-200"
                title={syncDetail || "Sinkronisasi gagal sementara."}
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{syncDetail ? `Sync Tertunda (${syncDetail})` : "Sync Tertunda"}</span>
              </span>
            ) : isNetworkOnline && syncStatus === "synced" ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-2.5 py-1 text-[13px] font-semibold text-emerald-200">
                <Wifi className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>Server Sync Terhubung</span>
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              id="btn-sync-now"
              type="button"
              onClick={() => void onSyncNow()}
              disabled={isSyncing}
              className="min-h-[52px] shrink-0 rounded-xl bg-blue-600 px-5 py-2.5 text-[15px] font-bold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan"}</span>
            </button>
          </div>
        </div>

        {/* Panel Aksi Jelas saat Server Sync Belum Aktif (atau saat konfigurasi dibuka) */}
        {(serverInactive || showEndpointPanel) && (
          <div className="rounded-xl border border-zinc-700/90 bg-zinc-950/85 px-3.5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="text-[13px] sm:text-[14px] text-zinc-300 leading-snug">
              <strong className="text-zinc-100">
                {syncEndpointConfig?.mode === "local_only"
                  ? "Mode Lokal Eksplisit aktif."
                  : "Server sync belum aktif di deployment ini."}
              </strong>{" "}
              Seluruh data personel, Kaporlap, regulasi, dan antrean perubahan tetap tersimpan aman di{" "}
              <span className="text-emerald-300 font-semibold">IndexedDB perangkat</span>.
              {syncDetail ? (
                <span className="text-zinc-400"> ({syncDetail})</span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                id="btn-open-sync-endpoint-config"
                type="button"
                onClick={handleClickConfigureSync}
                className="min-h-[44px] px-3.5 rounded-xl border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-[13px] sm:text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {!isKasubdisUnlocked ? (
                  <Lock className="w-4 h-4 shrink-0 text-amber-300" />
                ) : (
                  <Link2 className="w-4 h-4 shrink-0 text-amber-300" />
                )}
                <span>Atur Endpoint Sync</span>
              </button>

              {onOpenLocalJsonTransfer && (
                <button
                  id="btn-open-local-json-transfer"
                  type="button"
                  onClick={onOpenLocalJsonTransfer}
                  className="min-h-[44px] px-3.5 rounded-xl border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-[13px] sm:text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <FileJson className="w-4 h-4 shrink-0 text-sky-300" />
                  <span>Ekspor/Impor Paket JSON Lokal</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Form Pengaturan Endpoint Sync (Khusus Kasubdis Binproflek Terverifikasi) */}
        {showEndpointPanel && isKasubdisUnlocked && (
          <form
            onSubmit={handleSubmitEndpoint}
            className="rounded-xl border border-amber-500/45 bg-zinc-950 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-extrabold text-white">
                  Pengaturan Endpoint Server Sync (Kasubdis Binproflek)
                </h3>
                <p className="text-[13px] text-zinc-400">
                  Sumber saat ini: <strong className="text-zinc-200">{sourceLabel}</strong>
                  {syncEndpointConfig?.baseUrl
                    ? ` · URL: ${syncEndpointConfig.baseUrl}`
                    : " · Same-Origin / Mode Lokal"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleEndpointPanel?.(false)}
                aria-label="Tutup pengaturan endpoint sync"
                className="min-h-[40px] min-w-[40px] rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="sync-endpoint-url-input"
                type="url"
                value={endpointDraft}
                onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                onChange={(e) => {
                  setEndpointDraft(e.target.value);
                  if (endpointFeedback) setEndpointFeedback(null);
                }}
                placeholder="https://server-sync.satuan.mil.id (atau kosongkan untuk default)"
                className="min-h-[48px] flex-1 min-w-0 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-[15px] text-white placeholder-zinc-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                id="btn-save-sync-endpoint"
                type="submit"
                disabled={savingEndpoint}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[14px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                {savingEndpoint ? "Menguji..." : "Simpan & Uji Sync"}
              </button>
              {onSetLocalOnlySync && (
                <button
                  id="btn-set-local-only-sync"
                  type="button"
                  disabled={savingEndpoint}
                  onClick={() => void onSetLocalOnlySync()}
                  className="min-h-[48px] px-4 rounded-xl border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[14px] font-bold cursor-pointer whitespace-nowrap"
                >
                  Mode Lokal Saja
                </button>
              )}
              {onResetEndpointUrl && (
                <button
                  id="btn-reset-sync-endpoint"
                  type="button"
                  disabled={savingEndpoint}
                  onClick={() => void onResetEndpointUrl()}
                  className="min-h-[48px] px-3.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[14px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  Reset Default
                </button>
              )}
            </div>

            {endpointFeedback && (
              <div
                className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] ${
                  endpointFeedback.ok
                    ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                    : "border-rose-500/40 bg-rose-950/30 text-rose-200"
                }`}
              >
                {endpointFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                )}
                <span>{endpointFeedback.text}</span>
              </div>
            )}
          </form>
        )}

        {/* Pesan Hasil Pengecekan / Sinkronisasi Akurat (Anti-Stuck) */}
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
            <span className="leading-snug">{syncNotice.text}</span>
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

      {/* Baris Pencarian Wajib Enter + Auto-Scroll */}
      <form
        onSubmit={handleFormSubmit}
        className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-stretch"
        role="search"
        aria-label="Pencarian personel Korps Elektronika"
      >
        <div
          className="flex shrink-0 rounded-xl border border-zinc-700 bg-zinc-900 p-1 gap-1"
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
            className={`min-h-[52px] flex-1 sm:flex-initial rounded-lg px-4 text-[15px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
              mode === "name"
                ? "bg-sky-500 text-slate-950"
                : "text-zinc-200 hover:bg-zinc-800"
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
            className={`min-h-[52px] flex-1 sm:flex-initial rounded-lg px-4 text-[15px] font-bold font-mono transition-colors cursor-pointer whitespace-nowrap ${
              mode === "nrp"
                ? "bg-sky-500 text-slate-950"
                : "text-zinc-200 hover:bg-zinc-800"
            }`}
          >
            123 NRP
          </button>
        </div>

        <div className="relative flex min-w-0 flex-1 items-center rounded-xl border-2 border-sky-500/70 bg-zinc-950 px-3.5 focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-400/40">
          <Search className="w-5 h-5 text-sky-400 shrink-0 mr-2.5 pointer-events-none" />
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
                ? "Ketik NRP lalu tekan Enter..."
                : "Ketik nama / pangkat lalu tekan Enter..."
            }
            className="min-h-[52px] w-full min-w-0 bg-transparent pr-2 text-[18px] font-semibold text-white placeholder-zinc-400 focus:outline-none tabular-nums"
          />
          {draftQuery && (
            <button
              type="button"
              aria-label="Bersihkan teks pencarian"
              onClick={() => {
                setDraftQuery("");
                inputRef.current?.focus();
              }}
              className="ml-1 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-stretch gap-2">
          <button
            id="global-search-submit-btn"
            type="submit"
            className="min-h-[52px] flex-1 sm:flex-initial rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 px-5 text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Search className="w-5 h-5 shrink-0" />
            <span>Cari</span>
          </button>

          {hasQueryOrActive && (
            <button
              id="global-search-reset-btn"
              type="button"
              onClick={handleReset}
              className="min-h-[52px] flex-1 sm:flex-initial rounded-xl border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 px-4 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Hapus / Reset</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
