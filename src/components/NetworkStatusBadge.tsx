import React, { useEffect, useState } from "react";
import { WifiOff, Database } from "lucide-react";

interface NetworkStatusBadgeProps {
  /**
   * Optional manual override if parent component detects offline data
   */
  isOfflineData?: boolean;
}

export const NetworkStatusBadge: React.FC<NetworkStatusBadgeProps> = ({ isOfflineData = false }) => {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== "undefined" ? navigator.onLine : true;
  });

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Initial sync
    if (typeof navigator !== "undefined") {
      setIsOnline(navigator.onLine);
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Jika online dan tidak sedang menggunakan data offline lokal, SEMBUNYIKAN lencana sepenuhnya
  if (isOnline && !isOfflineData) {
    return null;
  }

  // Jika offline, tampilkan lencana (badge) berwarna kuning di sudut atas layar
  return (
    <div
      id="offline-network-badge"
      className="fixed top-3 right-3 sm:top-4 sm:right-6 z-50 animate-fade-in pointer-events-auto"
      role="status"
      aria-live="polite"
    >
      <div className="bg-yellow-400 text-zinc-950 px-3.5 py-1.5 rounded-full shadow-2xl border border-yellow-300 flex items-center gap-2 text-xs font-black tracking-wide uppercase select-none transition-all hover:bg-yellow-300">
        {/* Blinking indicator dot */}
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-zinc-950 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-zinc-950"></span>
        </span>

        <WifiOff className="w-3.5 h-3.5 stroke-[2.5]" />
        <span>Mode Offline - Menampilkan Data Tersimpan</span>
      </div>
    </div>
  );
};

export default NetworkStatusBadge;
