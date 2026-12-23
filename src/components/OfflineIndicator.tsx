import React, { useState, useEffect } from "react";
import { WifiOff, Wifi, RefreshCw, Database, CheckCircle2, ChevronRight, X } from "lucide-react";
import { OfflineCacheMetadata } from "../utils/offlineStorage";

interface OfflineIndicatorProps {
  isOnline: boolean;
  isUsingOfflineData: boolean;
  offlineMeta: OfflineCacheMetadata | null;
  onRetrySync: () => void;
  isSyncing?: boolean;
}

export default function OfflineIndicator({
  isOnline,
  isUsingOfflineData,
  offlineMeta,
  onRetrySync,
  isSyncing = false,
}: OfflineIndicatorProps) {
  const [showReconnectedToast, setShowReconnectedToast] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  // Monitor transition from offline -> online
  useEffect(() => {
    if (!isOnline) {
      setWasOffline(true);
      setDismissed(false);
    } else if (wasOffline && isOnline) {
      setShowReconnectedToast(true);
      const timer = setTimeout(() => {
        setShowReconnectedToast(false);
        setWasOffline(false);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [isOnline, wasOffline]);

  // If user is online and NOT using offline fallback data, and no reconnected toast:
  if (isOnline && !isUsingOfflineData && !showReconnectedToast) {
    return null;
  }

  // 1. Toast when connection just came back
  if (showReconnectedToast && isOnline) {
    return (
      <div className="fixed bottom-5 right-5 z-50 animate-bounce">
        <div className="bg-emerald-950/95 border border-emerald-500/50 text-emerald-200 px-4 py-2.5 rounded-xl shadow-2xl backdrop-blur-md flex items-center gap-3">
          <div className="w-6 h-6 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Sinyal Internet Pulih</div>
            <div className="text-[10px] text-emerald-300">Data personel berhasil disinkronisasi ke server.</div>
          </div>
          <button
            onClick={() => setShowReconnectedToast(false)}
            className="text-emerald-400 hover:text-white p-1 rounded-md transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // If user dismissed floating badge, show a minimal dot badge
  if (dismissed && (!isOnline || isUsingOfflineData)) {
    return (
      <button
        onClick={() => setDismissed(false)}
        className="fixed bottom-5 right-5 z-50 btn-level-1 px-3 py-1.5 rounded-lg font-bold text-xs shadow-xl flex items-center gap-2 cursor-pointer"
        title="Buka status offline"
      >
        <WifiOff className="w-3.5 h-3.5 text-amber-400" />
        <span>Mode Offline</span>
      </button>
    );
  }

  // 2. Offline Mode Banner / Pill
  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-sm sm:max-w-md transition-all animate-fade-in">
      <div className="bg-zinc-900/95 border border-amber-500/40 text-zinc-200 rounded-xl shadow-2xl backdrop-blur-md overflow-hidden">
        {/* Main Status Bar */}
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-amber-500/10 border-b border-amber-500/20">
          <div className="flex items-center gap-2.5">
            {/* Blinking indicator dot */}
            <div className="relative flex items-center justify-center">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping absolute"></span>
            </div>

            <div className="flex items-center gap-1.5">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-xs font-extrabold text-amber-300 tracking-wide uppercase">
                Mode Offline - Menampilkan Data Terakhir
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onRetrySync()}
              disabled={isSyncing}
              className="p-1 hover:bg-amber-500/20 text-amber-300 rounded-lg transition-colors cursor-pointer"
              title="Coba sinkronkan ulang data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="p-1 hover:bg-amber-500/20 text-zinc-400 hover:text-white rounded-lg transition-colors cursor-pointer"
              title="Perkecil pemberitahuan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Informational Subtext */}
        <div className="px-3.5 py-2 text-[11px] text-zinc-300 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400 flex items-center gap-1">
              <Database className="w-3 h-3 text-sky-400" />
              Sumber:
            </span>
            <span className="font-mono text-emerald-400 font-semibold text-[10px]">
              {offlineMeta?.source === "indexeddb"
                ? "IndexedDB Browser (Memori Lokal)"
                : offlineMeta?.source === "localstorage"
                ? "LocalStorage Browser"
                : "Cache Memori Terakhir"}
            </span>
          </div>

          {offlineMeta && (
            <div className="flex items-center justify-between gap-2 text-zinc-400 text-[10px]">
              <span>Tersimpan:</span>
              <span className="font-mono text-zinc-300">
                {offlineMeta.formattedDate || "Sesi Sebelumnya"} ({offlineMeta.count} personel)
              </span>
            </div>
          )}

          <div className="pt-1 text-[10px] text-zinc-400 leading-tight">
            Semua fitur pencarian, filter, statistik, dan bagan Satrad tetap berjalan penuh tanpa internet.
          </div>
        </div>
      </div>
    </div>
  );
}
