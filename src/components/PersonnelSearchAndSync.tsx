import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Search, Wifi, WifiOff, X } from "lucide-react";
import { scrollInputIntoView } from "../utils/scrollIntoView";

export const GAS_ENDPOINT =
  "https://script.google.com/macros/s/AKfycbxvmtV0bbJaTJ3I8BGHAbTKsx8tgIyeOG0JFO5bi39fyZCAL3LsBKq1Pcefaca_-hTG/exec";

export type SearchMode = "name" | "nrp";

interface SyncMeta {
  lastUpdated: string;
  source: "online" | "cache" | "offline";
  activeBackend?: string;
  error?: string;
}

interface PersonnelSearchAndSyncProps {
  onDataSynced: (payload: any) => void;
  onFilterChange: (mode: SearchMode, query: string) => void;
  fontScale?: number;
  externalLastUpdated?: string;
  externalSourceLabel?: string;
  externalLoading?: boolean;
  onFallbackSync?: (force: boolean) => Promise<boolean>;
}

const CACHE_KEY = "lek_personnel_cache_v2";

function formatClock(date: Date): string {
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function hasUsableRecords(payload: any): boolean {
  if (Array.isArray(payload)) return payload.length > 0;
  if (Array.isArray(payload?.data)) return payload.data.length > 0;
  if (Array.isArray(payload?.personnel)) return payload.personnel.length > 0;
  if (Array.isArray(payload?.perwira) || Array.isArray(payload?.bintara)) return true;
  return false;
}

export function PersonnelSearchAndSync({
  onDataSynced,
  onFilterChange,
  fontScale = 1,
  externalLastUpdated,
  externalSourceLabel,
  externalLoading = false,
  onFallbackSync,
}: PersonnelSearchAndSyncProps) {
  const [mode, setMode] = useState<SearchMode>("name");
  const [query, setQuery] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncMeta, setSyncMeta] = useState<SyncMeta>({
    lastUpdated: externalLastUpdated || "Belum sinkron",
    source: typeof navigator !== "undefined" && navigator.onLine ? "online" : "offline",
    activeBackend: externalSourceLabel,
  });

  const inputRef = useRef<HTMLInputElement | null>(null);

  // Sinkronkan timestamp & label sumber dari parent bila diperbarui lewat auto-sync server
  useEffect(() => {
    if (externalLastUpdated) {
      setSyncMeta((prev) => ({
        ...prev,
        lastUpdated: externalLastUpdated,
        source: isOnline ? "online" : prev.source,
        activeBackend: externalSourceLabel || prev.activeBackend,
      }));
    }
  }, [externalLastUpdated, externalSourceLabel, isOnline]);

  // Pantau status jaringan browser/WebView
  useEffect(() => {
    const updateNet = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", updateNet);
    window.addEventListener("offline", updateNet);
    return () => {
      window.removeEventListener("online", updateNet);
      window.removeEventListener("offline", updateNet);
    };
  }, []);

  // Kirim query pencarian secara real-time
  useEffect(() => {
    onFilterChange(mode, query.trim());
  }, [mode, query, onFilterChange]);

  const handleSync = useCallback(
    async (force = true) => {
      if (isSyncing) return;
      setIsSyncing(true);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      try {
        // Coba lewat proxy server /api/gas-sync agar bebas kendala CORS di browser/WebView
        const cacheBust = `t=${Date.now()}&force=${force ? 1 : 0}&sheets=perwira,bintara`;
        const proxyRes = await fetch(`/api/gas-sync?${cacheBust}`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
          },
        });

        let gasErrorMsg: string | undefined;

        if (proxyRes.ok) {
          const proxyPayload = await proxyRes.json();
          if (proxyPayload?.success && hasUsableRecords(proxyPayload.data)) {
            const timestamp = formatClock(new Date());
            try {
              localStorage.setItem(
                CACHE_KEY,
                JSON.stringify({ savedAt: Date.now(), timestamp, data: proxyPayload.data })
              );
            } catch {
              // ignore storage quota
            }
            onDataSynced(proxyPayload.data);
            setIsOnline(true);
            setSyncMeta({
              lastUpdated: timestamp,
              source: "online",
              activeBackend: "Apps Script · Master Perwira & Bintara",
            });
            return;
          }
          gasErrorMsg = proxyPayload?.error;
        } else {
          try {
            const errJson = await proxyRes.json();
            gasErrorMsg = errJson?.error || `HTTP ${proxyRes.status}`;
          } catch {
            gasErrorMsg = `HTTP ${proxyRes.status}`;
          }
        }

        // Fallback otomatis ke sinkronisasi Google Drive real-time server (/api/personel)
        if (onFallbackSync) {
          const fallbackOk = await onFallbackSync(force);
          if (fallbackOk) {
            const timestamp = formatClock(new Date());
            setIsOnline(true);
            setSyncMeta({
              lastUpdated: timestamp,
              source: "online",
              activeBackend: externalSourceLabel || "Google Drive · Master Perwira & Bintara",
              error: gasErrorMsg,
            });
            return;
          }
        }

        throw new Error(gasErrorMsg || "Gagal mengambil data");
      } catch (err: any) {
        let fallbackTime = syncMeta.lastUpdated;
        let hasCache = false;
        try {
          const raw = localStorage.getItem(CACHE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.data) {
              onDataSynced(parsed.data);
              fallbackTime = parsed.timestamp || fallbackTime;
              hasCache = true;
            }
          }
        } catch {
          // ignore
        }

        setSyncMeta({
          lastUpdated: fallbackTime,
          source: hasCache ? "cache" : "offline",
          error:
            err?.name === "AbortError"
              ? "Timeout koneksi ke Apps Script"
              : err?.message || "Gagal mengambil data",
        });
      } finally {
        clearTimeout(timeoutId);
        setIsSyncing(false);
      }
    },
    [isSyncing, onDataSynced, onFallbackSync, externalSourceLabel, syncMeta.lastUpdated]
  );

  const busy = isSyncing || externalLoading;
  const isActuallyOnline = syncMeta.source === "online" && isOnline;

  return (
    <div
      className="w-full space-y-3"
      style={{ fontSize: `${Math.round(16 * fontScale)}px` }}
    >
      {/* Baris Status & Tombol Sync */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 shadow-md">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <span
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[14px] font-bold border ${
              isActuallyOnline
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : "bg-amber-500/15 text-amber-300 border-amber-500/40"
            }`}
          >
            {isActuallyOnline ? (
              <Wifi className="w-4 h-4 shrink-0" />
            ) : (
              <WifiOff className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isActuallyOnline
                ? "Online · Master Perwira & Bintara"
                : syncMeta.source === "cache"
                  ? "Mode Cache Lokal"
                  : "Mode Offline"}
            </span>
          </span>

          <span className="text-[14px] text-slate-300 tabular-nums">
            Diperbarui:{" "}
            <strong className="text-white font-mono">
              {busy ? "Menyinkronkan..." : syncMeta.lastUpdated}
            </strong>
          </span>

          {syncMeta.activeBackend && (
            <span className="text-[13px] text-slate-400 font-mono truncate max-w-full">
              · {syncMeta.activeBackend}
            </span>
          )}
        </div>

        <button
          id="btn-sync-now"
          type="button"
          onClick={() => handleSync(true)}
          disabled={busy}
          className="min-h-[52px] shrink-0 rounded-xl bg-blue-600 px-5 py-2.5 text-[15px] font-bold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`} />
          <span>{busy ? "Sync..." : "Sinkronkan Sekarang"}</span>
        </button>
      </div>

      {syncMeta.error && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-2.5 text-[14px] text-amber-200 leading-snug"
        >
          Catatan sinkronisasi Apps Script: {syncMeta.error}
          {isActuallyOnline
            ? " — Data tetap aktif dan tersinkronkan real-time dari folder Google Drive."
            : " — Menampilkan data cadangan lokal."}
        </div>
      )}

      {/* Baris Pencarian: Anti-jepit, huruf besar, jelas saat diketik */}
      <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-stretch">
        <div
          className="flex shrink-0 rounded-xl border border-slate-700 bg-slate-900 p-1 gap-1"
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
                : "text-slate-200 hover:bg-slate-800"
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
                : "text-slate-200 hover:bg-slate-800"
            }`}
          >
            123 NRP
          </button>
        </div>

        {/* min-w-0 + flex-1 wajib agar input tidak hilang/terjepit */}
        <div className="relative flex min-w-0 flex-1 items-center rounded-xl border-2 border-sky-500/70 bg-slate-950 px-3.5 focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-400/40">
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
            value={query}
            onFocus={(e) => scrollInputIntoView(e.currentTarget)}
            onChange={(e) => {
              const val =
                mode === "nrp"
                  ? e.target.value.replace(/[^0-9]/g, "")
                  : e.target.value;
              setQuery(val);
            }}
            placeholder={
              mode === "nrp"
                ? "Ketik NRP personel (contoh: 526316)..."
                : "Ketik nama atau pangkat personel..."
            }
            className="min-h-[52px] w-full min-w-0 bg-transparent pr-2 text-[18px] font-semibold text-white placeholder-slate-400 focus:outline-none tabular-nums"
          />
          {query && (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="ml-1 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
