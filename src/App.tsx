import React, { useState, useEffect, useCallback } from "react";
import DashboardStats from "./components/DashboardStats";
import PersonnelTable from "./components/PersonnelTable";
import { PersonnelSearchAndSync, SearchMode } from "./components/PersonnelSearchAndSync";
import SatuanBaruTable from "./components/SatuanBaruTable";
import KaporlapPanel from "./components/KaporlapPanel";
import AIAssistant from "./components/AIAssistant";
import LoginScreen from "./components/LoginScreen";
import OfflineIndicator from "./components/OfflineIndicator";
import NetworkStatusBadge from "./components/NetworkStatusBadge";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { LogoElektronika } from "./components/LogoElektronika";
import { Personnel, mockPersonnelData } from "./mockData";
import { UserProfile } from "./data/users";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import {
  savePersonnelOffline,
  loadPersonnelOffline,
  getOfflineMetadata,
  OfflineCacheMetadata,
} from "./utils/offlineStorage";
import {
  BarChart3,
  Search,
  RefreshCw,
  AlertTriangle,
  Users,
  Layers,
  LogOut,
  Wifi,
  WifiOff,
  Building2,
  Star,
  Shirt,
  Type,
} from "lucide-react";
import BaganValidasiOrganisasi from "./components/BaganValidasiOrganisasi";
import PejabatPatiTable from "./components/PejabatPatiTable";

type FontScale = "100" | "115" | "130";

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem("diskomlekau_auth_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Toggle Ukuran Teks Global: 100%, 115%, 130%
  const [fontScale, setFontScale] = useState<FontScale>(() => {
    try {
      const saved = localStorage.getItem("diskomlekau_font_scale");
      if (saved === "100" || saved === "115" || saved === "130") return saved;
    } catch {
      // ignore
    }
    return "100";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-font-scale", fontScale);
    try {
      localStorage.setItem("diskomlekau_font_scale", fontScale);
    } catch {
      // ignore
    }
  }, [fontScale]);

  const [data, setData] = useState<Personnel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"eksisting" | "kaporlap" | "satuan_baru" | "pejabat_pati">("eksisting");
  const [globalSearchMode, setGlobalSearchMode] = useState<SearchMode>("name");
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>("");
  const [kaporlapTargetNrp, setKaporlapTargetNrp] = useState<string>("");
  const [selectedSatrad, setSelectedSatrad] = useState<string | null>(null);
  const [showBaganValidasi, setShowBaganValidasi] = useState<boolean>(false);

  // Source info state (Google Drive Folder & newest file metadata sorted by last updated)
  const [sourceInfo, setSourceInfo] = useState<{
    source?: string;
    fileName?: string;
    driveFolderUrl?: string;
    lastUpdated?: string;
    fileModifiedAt?: string;
    filesOrder?: Array<{ name: string; lastModified: string; mtimeMs: number; sizeBytes: number }>;
    totalRecords?: number;
  } | null>(null);

  // Offline & Synchronization state
  const isOnline = useOnlineStatus();
  const [isUsingOfflineData, setIsUsingOfflineData] = useState<boolean>(false);
  const [offlineMeta, setOfflineMeta] = useState<OfflineCacheMetadata | null>(null);

  const handleLogout = () => {
    localStorage.removeItem("diskomlekau_auth_user");
    setCurrentUser(null);
  };

  const handleOpenKaporlap = (nrp: string) => {
    setKaporlapTargetNrp(nrp);
    setActiveTab("kaporlap");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /**
   * Fetch personnel data with strict Anti-Cache & 'Network First, falling back to Cache' logic
   * Selalu menarik data dan berkas PALING BARU (real-time timestamp terbaru) untuk Master Perwira & Master Bintara
   */
  const fetchData = useCallback(async (forceRefresh = false): Promise<boolean> => {
    setLoading(true);
    setError(null);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const cacheBuster = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const refreshParam = forceRefresh ? "refresh=true&" : "";
      const response = await fetch(`/api/personel?${refreshParam}_t=${cacheBuster}`, {
        method: "GET",
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
          "Pragma": "no-cache",
          "Expires": "0",
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const resData = await response.json();
      if (resData.success && Array.isArray(resData.data) && resData.data.length > 0) {
        setData(resData.data);
        if (resData.sourceInfo) {
          setSourceInfo(resData.sourceInfo);
        }
        setIsUsingOfflineData(false);

        await savePersonnelOffline(resData.data);
        const meta = await getOfflineMetadata();
        setOfflineMeta(meta);
        setLoading(false);
        return true;
      }
      throw new Error(resData.error || "Gagal memuat data dari server");
    } catch (networkErr) {
      console.warn(
        "[Network First -> Fallback to Cache] Sinyal internet putus atau server offline. Memuat data dari cache lokal browser...",
        networkErr
      );
      const offlineResult = await loadPersonnelOffline();
      if (offlineResult.data.length > 0) {
        setData(offlineResult.data);
        setIsUsingOfflineData(true);
        setOfflineMeta(offlineResult.metadata);
      } else {
        setData(mockPersonnelData);
        savePersonnelOffline(mockPersonnelData);
        setIsUsingOfflineData(true);
        setOfflineMeta({
          lastUpdated: new Date().toISOString(),
          formattedDate: "Data Tersimpan",
          count: mockPersonnelData.length,
          source: "localstorage",
        });
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const handleGasDataSynced = useCallback((payload: any) => {
    let rows: Personnel[] = [];
    if (Array.isArray(payload)) {
      rows = payload;
    } else if (Array.isArray(payload?.data)) {
      rows = payload.data;
    } else if (Array.isArray(payload?.personnel)) {
      rows = payload.personnel;
    } else if (Array.isArray(payload?.perwira) || Array.isArray(payload?.bintara)) {
      rows = [...(payload.perwira || []), ...(payload.bintara || [])];
    }

    if (rows.length > 0) {
      setData(rows);
      setIsUsingOfflineData(false);
      setSourceInfo({
        source: "apps_script",
        fileName: "Apps Script · Master Perwira & Bintara",
        lastUpdated: new Date().toISOString(),
        totalRecords: rows.length,
      });
      savePersonnelOffline(rows).catch(() => {});
    }
  }, []);

  const handleGlobalFilterChange = useCallback((mode: SearchMode, query: string) => {
    setGlobalSearchMode(mode);
    setGlobalSearchQuery(query);
    if (query.length > 0) {
      setActiveTab((prev) => (prev === "eksisting" ? prev : "eksisting"));
    }
  }, []);

  // Initial load
  useEffect(() => {
    if (currentUser) {
      fetchData(true);
    }
  }, [currentUser]);

  // Auto-sync setiap 10 menit (600 detik) untuk Master Perwira & Master Bintara
  useEffect(() => {
    if (!currentUser) return;
    const intervalId = setInterval(() => {
      console.log("[Auto-Sync 10 Menit] Memperbarui data personel dari berkas terbaru folder sumber...");
      fetchData(true);
    }, 10 * 60 * 1000);
    return () => clearInterval(intervalId);
  }, [currentUser]);

  // Auto-sync when internet comes back online
  useEffect(() => {
    if (isOnline && currentUser && isUsingOfflineData) {
      console.log("[Auto-Sync] Internet tersambung kembali, memperbarui data otomatis...");
      fetchData(true);
    }
  }, [isOnline]);

  if (!currentUser) {
    return <LoginScreen onLoginSuccess={(u) => setCurrentUser(u)} />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans flex flex-col justify-between overflow-x-hidden">
      <NetworkStatusBadge isOfflineData={isUsingOfflineData} />

      {/* Header: Scroll alami di HP agar tidak menutupi layar saat mengetik, Sticky di Tablet/Desktop */}
      <header className="w-full bg-zinc-900 text-white border-b border-zinc-800 shadow-lg md:sticky md:top-0 z-30">
        <div className="max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 py-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Identitas Utama */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-full overflow-hidden bg-zinc-950 border border-yellow-500/50 flex items-center justify-center">
                <LogoElektronika className="w-full h-full object-contain p-0.5 shrink-0" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-yellow-400 leading-tight truncate">
                  Dashboard Personel Elektronika
                </h1>
                <p className="text-[14px] text-zinc-300 leading-snug truncate">
                  {currentUser.pangkatNama} · NRP {currentUser.nrp} · {currentUser.spesialisasi}
                </p>
              </div>
            </div>

            {/* Kontrol Aksesibilitas & Aksi: Toggle Ukuran Teks (100/115/130%), Sinkron Real-Time, Keluar */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Toggle Ukuran Teks */}
              <div
                className="inline-flex items-center bg-zinc-950 border border-zinc-700 rounded-lg p-1 gap-1"
                role="group"
                aria-label="Pilih ukuran teks"
              >
                <span className="px-2 text-zinc-300 flex items-center" aria-hidden="true">
                  <Type className="w-4 h-4" />
                </span>
                {(["100", "115", "130"] as FontScale[]).map((scale) => (
                  <button
                    key={scale}
                    id={`btn-font-scale-${scale}`}
                    type="button"
                    onClick={() => setFontScale(scale)}
                    aria-pressed={fontScale === scale}
                    className={`min-h-[44px] sm:min-h-[48px] px-3 text-[15px] font-bold cursor-pointer whitespace-nowrap tabular-nums ${
                      fontScale === scale
                        ? "btn-level-2-active"
                        : "text-zinc-200 hover:text-white hover:bg-zinc-800"
                    }`}
                  >
                    {scale}%
                  </button>
                ))}
              </div>

              <button
                id="sync-refresh-btn"
                type="button"
                onClick={() => fetchData(true)}
                disabled={loading}
                className="min-h-[52px] px-4 btn-level-1 disabled:opacity-50 cursor-pointer flex items-center gap-2 text-[15px] font-bold whitespace-nowrap"
                title="Sinkronisasi ulang real-time Master Perwira & Master Bintara (anti-cache)"
              >
                <RefreshCw className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
                <span>Sinkron</span>
              </button>

              <PWAInstallButton />

              <button
                id="btn-logout-officer"
                type="button"
                onClick={handleLogout}
                className="min-h-[52px] px-4 btn-level-2-inactive cursor-pointer flex items-center gap-2 text-[15px] font-bold whitespace-nowrap"
                title="Keluar dari sistem"
              >
                <LogOut className="w-5 h-5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Body Stage */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 py-4 space-y-4">
        {/* Pencarian Anti-Jepit & Sinkronisasi Real-Time (Apps Script Proxy + Google Drive Fallback) */}
        <PersonnelSearchAndSync
          onDataSynced={handleGasDataSynced}
          onFilterChange={handleGlobalFilterChange}
          onFallbackSync={fetchData}
          fontScale={Number(fontScale) / 100}
          externalLoading={loading}
          externalSourceLabel={sourceInfo?.fileName || "Master Perwira & Master Bintara"}
          externalLastUpdated={
            sourceInfo?.lastUpdated
              ? new Date(sourceInfo.lastUpdated).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : undefined
          }
        />

        {/* Navigasi Tab Utama (Scroll Horizontal Halus di HP, Touch Target Minimal 52px) */}
        <nav
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          aria-label="Menu utama"
        >
          <button
            id="tab-personel-eksisting"
            type="button"
            onClick={() => setActiveTab("eksisting")}
            className={`min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "eksisting" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Users className="w-5 h-5" />
            <span>Personel ({data.length > 0 ? data.length : "..."})</span>
          </button>

          <button
            id="tab-kaporlap"
            type="button"
            onClick={() => setActiveTab("kaporlap")}
            className={`min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "kaporlap" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Shirt className="w-5 h-5" />
            <span>Kaporlap</span>
          </button>

          <button
            id="tab-satuan-baru"
            type="button"
            onClick={() => setActiveTab("satuan_baru")}
            className={`min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "satuan_baru" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Layers className="w-5 h-5" />
            <span>Satuan Baru (23)</span>
          </button>

          <button
            id="tab-pejabat-pati"
            type="button"
            onClick={() => setActiveTab("pejabat_pati")}
            className={`min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "pejabat_pati" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Star className={`w-5 h-5 ${activeTab === "pejabat_pati" ? "text-yellow-300 fill-yellow-300" : "text-yellow-400"}`} />
            <span>Pejabat PATI</span>
          </button>

          <button
            id="tab-bagan-validasi-tni-au"
            type="button"
            onClick={() => setShowBaganValidasi(true)}
            className="min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 bg-zinc-900 hover:bg-blue-950 text-yellow-300 border-1.5 border-yellow-500/50 md:ml-auto"
          >
            <Building2 className="w-5 h-5 text-yellow-400" />
            <span>Bagan Organisasi</span>
          </button>
        </nav>

        {/* Error State */}
        {error && (
          <div className="bg-red-950/30 text-red-100 p-5 rounded-xl border border-red-700/70 flex flex-col sm:flex-row sm:items-center gap-4">
            <AlertTriangle className="w-6 h-6 text-red-400 shrink-0" />
            <div className="flex-1">
              <h5 className="font-bold text-[17px] text-red-200">Kesalahan Memuat Data</h5>
              <p className="text-[15px] text-red-300 mt-0.5">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => fetchData(true)}
              className="min-h-[52px] px-5 btn-level-1 text-[16px] font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="h-80 flex flex-col items-center justify-center gap-4 bg-zinc-900 p-6 rounded-2xl border border-zinc-800 shadow-xl">
            <RefreshCw className="w-10 h-10 text-sky-400 animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-[17px] font-bold text-white">Memuat Database Personel Terbaru...</p>
              <p className="text-[15px] text-zinc-300">
                {navigator.onLine
                  ? "Menyinkronkan Master Perwira & Master Bintara (anti-cache)..."
                  : "Membaca data cadangan lokal perangkat..."}
              </p>
            </div>
          </div>
        ) : (
          !error && (
            activeTab === "eksisting" ? (
              /* Responsif: 1 kolom di ponsel (< md), split-view di tablet (md+) & desktop (xl+) */
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start animate-fade-in">
                <div className="md:col-span-7 xl:col-span-8 space-y-3 min-w-0" id="personnel-table-section">
                  <div className="flex items-center gap-2 border-b border-zinc-800 pb-2">
                    <Search className="w-5 h-5 text-sky-400" />
                    <h2 className="text-[17px] font-extrabold text-white">
                      Pencarian &amp; Data Personel
                    </h2>
                  </div>
                  <PersonnelTable
                    data={data}
                    selectedSatrad={selectedSatrad}
                    onSelectSatrad={setSelectedSatrad}
                    onOpenKaporlap={handleOpenKaporlap}
                    externalSearchQuery={globalSearchQuery}
                    externalSearchMode={globalSearchMode}
                    hideSearchBar={true}
                  />
                </div>

                <div className="md:col-span-5 xl:col-span-4 space-y-3 min-w-0">
                  <div className="flex items-center gap-2 border-b border-zinc-800 pb-2">
                    <BarChart3 className="w-5 h-5 text-sky-400" />
                    <h2 className="text-[17px] font-extrabold text-white">
                      Ringkasan Kekuatan
                    </h2>
                  </div>
                  <DashboardStats
                    data={data}
                    onNavigateToSatuanBaru={() => setActiveTab("satuan_baru")}
                    onSelectSatrad={(satrad) => {
                      setSelectedSatrad(satrad);
                      const el = document.getElementById("satrad-organigram-section");
                      if (el) el.scrollIntoView({ behavior: "smooth" });
                    }}
                  />
                </div>
              </div>
            ) : activeTab === "kaporlap" ? (
              <KaporlapPanel allPersonnel={data} initialNrp={kaporlapTargetNrp} />
            ) : activeTab === "satuan_baru" ? (
              <SatuanBaruTable />
            ) : (
              <PejabatPatiTable
                allPersonnel={data}
                onOpenBaganValidasi={() => setShowBaganValidasi(true)}
              />
            )
          )
        )}
      </main>

      <OfflineIndicator
        isOnline={isOnline}
        isUsingOfflineData={isUsingOfflineData}
        offlineMeta={offlineMeta}
        onRetrySync={() => fetchData(true)}
        isSyncing={loading}
      />

      <AIAssistant currentUser={currentUser} />

      {showBaganValidasi && (
        <BaganValidasiOrganisasi
          allPersonnel={data}
          onFilterByUnit={() => {
            setActiveTab("eksisting");
          }}
          onClose={() => setShowBaganValidasi(false)}
        />
      )}

      <footer className="bg-zinc-900 border-t border-zinc-800 text-zinc-400 py-5 text-center text-[14px] font-medium">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          &copy; {new Date().getFullYear()} Mabesau · Dinas Komunikasi dan Elektronika Angkatan Udara (DISKOMLEKAU)
        </div>
      </footer>
    </div>
  );
}
