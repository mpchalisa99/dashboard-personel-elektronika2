import React, { useState, useEffect, useCallback, useRef } from "react";
import DashboardStats from "./components/DashboardStats";
import PersonnelTable from "./components/PersonnelTable";
import {
  PersonnelSearchAndSync,
  SearchMode,
  SyncConnectionStatus,
  SyncNoticeMessage,
} from "./components/PersonnelSearchAndSync";
import SatuanBaruTable from "./components/SatuanBaruTable";
import KaporlapPanel, { KaporlapRecord } from "./components/KaporlapPanel";
import RegulasiPanel from "./components/RegulasiPanel";
import KasubdisAuthModal from "./components/KasubdisAuthModal";
import UpdateSumberDataModal from "./components/UpdateSumberDataModal";
import UpdateRegulasiModal from "./components/UpdateRegulasiModal";
import UpdateHubChooserModal from "./components/UpdateHubChooserModal";
import AIAssistant from "./components/AIAssistant";
import LoginScreen from "./components/LoginScreen";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { LogoElektronika } from "./components/LogoElektronika";
import { Personnel, mockPersonnelData } from "./mockData";
import { UserProfile } from "./data/users";
import { useKasubdisAuth } from "./hooks/useKasubdisAuth";
import {
  BackupPackageV1,
  LocalAuditEntry,
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
  PersonnelCategory,
  clearLocalRegulationsDB,
  enqueueOutboxMutation,
  formatIndonesianTimestamp,
  formatSyncError,
  getOutboxCount,
  inferPersonnelCategory,
  loadLocalHubState,
  removeOutboxItem,
  resetLocalCacheDB,
  saveLocalKaporlap,
  saveLocalPersonnel,
  saveLocalRegulations,
  saveSnapshotToLocalDB,
  touchLocalCheckTimestamp,
} from "./utils/localHubDb";
import {
  SyncEndpointConfig,
  buildSyncApiUrl,
  getSyncEndpointConfig,
  isEndpointUnavailableResponse,
  resetSyncEndpointConfig,
  saveCustomSyncEndpoint,
  setLocalOnlySyncMode,
} from "./utils/syncConfig";
import {
  BarChart3,
  Search,
  RefreshCw,
  AlertTriangle,
  Users,
  Layers,
  LogOut,
  Building2,
  Star,
  Shirt,
  Type,
  Lock,
  Unlock,
  Upload,
  FileText,
  ChevronDown,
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

  const kasubdis = useKasubdisAuth();

  // State Data Local-First (IndexedDB + Pos Sinkronisasi Pusat)
  const [data, setData] = useState<LocalPersonnelRecord[]>([]);
  const [kaporlapList, setKaporlapList] = useState<LocalKaporlapRecord[]>([]);
  const [regulations, setRegulations] = useState<LocalRegulationDoc[]>([]);
  const [auditLog, setAuditLog] = useState<LocalAuditEntry[]>([]);
  const [hubRevision, setHubRevision] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [lastCheckedAt, setLastCheckedAt] = useState<string>("");
  const [pendingOutboxCount, setPendingOutboxCount] = useState<number>(0);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncConnectionStatus>("idle");
  const [syncDetail, setSyncDetail] = useState<string>("");
  const [syncNotice, setSyncNotice] = useState<SyncNoticeMessage | null>(null);
  const [syncEndpointConfig, setSyncEndpointConfig] = useState<SyncEndpointConfig>(() =>
    getSyncEndpointConfig()
  );
  const [showEndpointPanel, setShowEndpointPanel] = useState<boolean>(false);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "eksisting" | "kaporlap" | "regulasi" | "satuan_baru" | "pejabat_pati"
  >("eksisting");
  const [globalSearchMode, setGlobalSearchMode] = useState<SearchMode>("name");
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>("");
  const [kaporlapTargetNrp, setKaporlapTargetNrp] = useState<string>("");
  const [selectedSatrad, setSelectedSatrad] = useState<string | null>(null);
  const [showBaganValidasi, setShowBaganValidasi] = useState<boolean>(false);
  const [showKasubdisModal, setShowKasubdisModal] = useState<boolean>(false);
  const [showUpdateChooser, setShowUpdateChooser] = useState<boolean>(false);
  const [showUpdateDataModal, setShowUpdateDataModal] = useState<boolean>(false);
  const [updateDataInitialSection, setUpdateDataInitialSection] = useState<
    "upload" | "single" | "backup"
  >("upload");
  const [showUpdateRegulasiModal, setShowUpdateRegulasiModal] = useState<boolean>(false);
  const [pendingUpdateTarget, setPendingUpdateTarget] = useState<
    "data" | "regulasi" | "sync_config" | null
  >(null);
  const [searchScrollNonce, setSearchScrollNonce] = useState<number>(0);

  const revisionRef = useRef<number>(0);
  revisionRef.current = hubRevision;
  const dataCountRef = useRef<number>(0);
  dataCountRef.current = data.length;
  const syncingRef = useRef(false);

  const handleLogout = async () => {
    await kasubdis.lock(false);
    localStorage.removeItem("diskomlekau_auth_user");
    setCurrentUser(null);
  };

  const handleOpenKaporlap = (nrp: string) => {
    setKaporlapTargetNrp(nrp);
    setActiveTab("kaporlap");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openUpdateTarget = useCallback((target: "data" | "regulasi" | "sync_config") => {
    if (target === "data") {
      setUpdateDataInitialSection("upload");
      setShowUpdateDataModal(true);
    } else if (target === "regulasi") {
      setShowUpdateRegulasiModal(true);
    } else {
      setShowEndpointPanel(true);
    }
  }, []);

  const handleSelectUpdateTarget = useCallback(
    (target: "data" | "regulasi" | "sync_config") => {
      setShowUpdateChooser(false);
      if (kasubdis.isUnlocked) {
        openUpdateTarget(target);
      } else {
        setPendingUpdateTarget(target);
        setShowKasubdisModal(true);
      }
    },
    [kasubdis.isUnlocked, openUpdateTarget]
  );

  const handleKasubdisUnlockSuccess = useCallback(() => {
    if (pendingUpdateTarget) {
      const target = pendingUpdateTarget;
      setPendingUpdateTarget(null);
      setShowKasubdisModal(false);
      openUpdateTarget(target);
    }
  }, [pendingUpdateTarget, openUpdateTarget]);

  // Kirim antrean perubahan offline ke pos pusat jika koneksi & sesi Kasubdis server tersedia
  const flushOutboxIfPossible = useCallback(async () => {
    if (!kasubdis.isUnlocked || kasubdis.isLocalFallback) return;
    const cfg = getSyncEndpointConfig();
    if (cfg.mode === "local_only") return;

    const localState = await loadLocalHubState();
    if (localState.outbox.length === 0) {
      setPendingOutboxCount(0);
      return;
    }

    for (const item of localState.outbox) {
      try {
        const res = await fetch(buildSyncApiUrl(item.endpoint), {
          method: item.method,
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          break;
        }
        if (res.ok) {
          await removeOutboxItem(item.id);
        } else if (res.status === 401 || res.status === 403) {
          break;
        }
      } catch {
        break;
      }
    }
    setPendingOutboxCount(await getOutboxCount());
  }, [kasubdis]);

  // Sinkronisasi dengan Pos Pusat (env/config + fallback eksplisit ke Mode Lokal Aman IndexedDB)
  const syncWithCentralHub = useCallback(
    async (forceFull = false, initiatedByUser = false) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      setError(null);

      const cfg = getSyncEndpointConfig();
      setSyncEndpointConfig(cfg);

      try {
        if (cfg.mode === "local_only") {
          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          const outboxCnt = await getOutboxCount();
          setLastCheckedAt(checkedIso);
          setPendingOutboxCount(outboxCnt);
          setSyncStatus("endpoint_unavailable");
          setSyncDetail("Mode Lokal Eksplisit (tanpa server sync)");
          if (initiatedByUser) {
            setSyncNotice({
              type: "info",
              text: `Cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}). Mode Lokal Aman aktif dengan ${dataCountRef.current} personel di IndexedDB${outboxCnt > 0 ? ` dan ${outboxCnt} antrean perubahan tersimpan` : ""}. Gunakan "Atur Endpoint Sync" atau "Ekspor/Impor Paket JSON Lokal" untuk sinkronisasi antarperangkat.`,
            });
          }
          return;
        }

        // 1. Jika Kasubdis server aktif & ada antrean offline, kirim dulu
        if (kasubdis.isUnlocked && !kasubdis.isLocalFallback) {
          await flushOutboxIfPossible();
        }

        const sinceQuery = !forceFull && revisionRef.current > 0 ? `&sinceRevision=${revisionRef.current}` : "";
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);

        const res = await fetch(buildSyncApiUrl(`/api/hub/snapshot?_t=${Date.now()}${sinceQuery}`), {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
          },
        });
        clearTimeout(timeoutId);

        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");

        if (isEndpointUnavailableResponse(res, isJson)) {
          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          const outboxCnt = await getOutboxCount();
          const detailText =
            !isJson && res.ok
              ? "Deployment statis (tanpa server API)"
              : `HTTP ${res.status}`;
          setLastCheckedAt(checkedIso);
          setPendingOutboxCount(outboxCnt);
          setSyncStatus("endpoint_unavailable");
          setSyncDetail(detailText);
          if (initiatedByUser) {
            setSyncNotice({
              type: "info",
              text: `Cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}). Server sync belum aktif (${detailText}) — ${dataCountRef.current} personel tetap aman di IndexedDB${outboxCnt > 0 ? ` dan ${outboxCnt} antrean perubahan tersimpan di IndexedDB` : ""}. Gunakan "Atur Endpoint Sync" atau "Ekspor/Impor Paket JSON Lokal".`,
            });
          }
          return;
        }

        if (!res.ok) {
          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          const outboxCnt = await getOutboxCount();
          setLastCheckedAt(checkedIso);
          setPendingOutboxCount(outboxCnt);
          setSyncStatus("error");
          setSyncDetail(`HTTP ${res.status}`);
          if (initiatedByUser) {
            setSyncNotice({
              type: "warning",
              text: `Server sync mengembalikan HTTP ${res.status}. Cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}); data lokal & ${outboxCnt} antrean IndexedDB tetap aman.`,
            });
          }
          return;
        }

        const payload = await res.json();
        if (!payload?.ok) {
          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          const errText = formatSyncError(payload?.error, "Respons tidak valid");
          setLastCheckedAt(checkedIso);
          setSyncStatus("error");
          setSyncDetail(errText);
          if (initiatedByUser) {
            setSyncNotice({
              type: "warning",
              text: `Sinkronisasi gagal (${errText}). Cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}).`,
            });
          }
          return;
        }

        setIsNetworkOnline(true);
        setSyncStatus("synced");
        setSyncDetail("");

        const syncedIso = payload.syncedAt || new Date().toISOString();
        setLastCheckedAt(syncedIso);

        if (payload.unchanged) {
          setLastSyncedAt(syncedIso);
          await touchLocalCheckTimestamp(dataCountRef.current, syncedIso);
          if (initiatedByUser) {
            const outboxCnt = await getOutboxCount();
            setSyncNotice({
              type: outboxCnt > 0 && kasubdis.isLocalFallback ? "warning" : "success",
              text:
                outboxCnt > 0 && kasubdis.isLocalFallback
                  ? `Server sync terhubung (${formatIndonesianTimestamp(syncedIso)}). Kunci & buka ulang Akses Kasubdis untuk mengirim ${outboxCnt} antrean perubahan IndexedDB ke server.`
                  : `Data sudah mutakhir dengan server sync (${formatIndonesianTimestamp(syncedIso)}).`,
            });
          }
          return;
        }

        const personnelRows: LocalPersonnelRecord[] = Array.isArray(payload.personnel)
          ? payload.personnel
          : [];
        const kaporlapRows: LocalKaporlapRecord[] = Array.isArray(payload.kaporlap)
          ? payload.kaporlap
          : [];
        const regRows: LocalRegulationDoc[] = Array.isArray(payload.regulations)
          ? payload.regulations
          : [];
        const auditRows: LocalAuditEntry[] = Array.isArray(payload.auditLog)
          ? payload.auditLog
          : [];

        setData(personnelRows);
        setKaporlapList(kaporlapRows);
        setRegulations(regRows);
        setAuditLog(auditRows);
        setHubRevision(Number(payload.revision || 1));
        setLastSyncedAt(syncedIso);

        await saveSnapshotToLocalDB({
          personnel: personnelRows,
          kaporlap: kaporlapRows,
          regulations: regRows,
          auditLog: auditRows,
          revision: Number(payload.revision || 1),
          syncedAt: syncedIso,
          lastUpdatedBy: payload.lastUpdatedBy || "Pos Pusat",
        });

        if (initiatedByUser) {
          const outboxCnt = await getOutboxCount();
          setSyncNotice({
            type: outboxCnt > 0 && kasubdis.isLocalFallback ? "warning" : "success",
            text:
              outboxCnt > 0 && kasubdis.isLocalFallback
                ? `Snapshot berhasil dimuat (${personnelRows.length} personel). Masih ada ${outboxCnt} antrean lokal di IndexedDB — buka ulang Akses Kasubdis terhadap server untuk mengunggah antrean.`
                : `Sinkronisasi berhasil (${formatIndonesianTimestamp(syncedIso)} · ${personnelRows.length} personel).`,
          });
        }
      } catch (err) {
        // Pisahkan status jaringan nyata dari Mode Lokal Aman
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
        const outboxCnt = await getOutboxCount();
        setLastCheckedAt(checkedIso);
        setPendingOutboxCount(outboxCnt);
        setIsNetworkOnline(online);
        if (!online) {
          setSyncStatus("offline");
          setSyncDetail("Jaringan terputus");
          if (initiatedByUser) {
            setSyncNotice({
              type: "warning",
              text: `Perangkat sedang offline. Cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}); ${dataCountRef.current} personel & ${outboxCnt} antrean perubahan tetap aman di IndexedDB.`,
            });
          }
        } else {
          const errMsg = formatSyncError(err, "Server tidak terjangkau");
          setSyncStatus("error");
          setSyncDetail(errMsg);
          if (initiatedByUser) {
            setSyncNotice({
              type: "warning",
              text: `Server sync belum terjangkau (${errMsg}). Cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}); data & ${outboxCnt} antrean perubahan tetap aman di IndexedDB.`,
            });
          }
        }
      } finally {
        setPendingOutboxCount(await getOutboxCount());
        syncingRef.current = false;
        setSyncing(false);
        setLoading(false);
      }
    },
    [kasubdis.isUnlocked, kasubdis.isLocalFallback, flushOutboxIfPossible]
  );

  // Boot Local-First: Muat segera dari IndexedDB lalu sinkronkan delta dengan Pos Pusat
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    (async () => {
      const local = await loadLocalHubState();
      if (!cancelled) {
        if (local.personnel.length > 0) {
          setData(local.personnel);
          setKaporlapList(local.kaporlap);
          setRegulations(local.regulations);
          setAuditLog(local.auditLog);
          setPendingOutboxCount(local.outbox.length);
          if (local.meta) {
            setHubRevision(local.meta.revision);
            setLastSyncedAt(local.meta.lastSyncedAt);
            if (local.meta.lastCheckedAt || local.meta.lastSyncedAt) {
              setLastCheckedAt(local.meta.lastCheckedAt || local.meta.lastSyncedAt);
            }
          }
          setLoading(false);
        } else {
          setData(mockPersonnelData);
        }
      }
      await syncWithCentralHub(true, false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

  // Sinkronisasi otomatis antar-APK/PWA setiap 30 detik (cek revision ringan)
  useEffect(() => {
    if (!currentUser) return;
    const interval = window.setInterval(async () => {
      const cfg = getSyncEndpointConfig();
      if (cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsNetworkOnline(false);
        setSyncStatus("offline");
        return;
      }
      try {
        const res = await fetch(buildSyncApiUrl(`/api/hub/status?_t=${Date.now()}`), {
          cache: "no-store",
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          setSyncDetail(!isJson && res.ok ? "Deployment statis (tanpa server API)" : `HTTP ${res.status}`);
          return;
        }
        if (!res.ok) {
          setSyncStatus("error");
          setSyncDetail(`HTTP ${res.status}`);
          return;
        }
        const status = await res.json();
        setIsNetworkOnline(true);
        setSyncStatus("synced");
        setSyncDetail("");
        if (status?.ok && Number(status.revision) > revisionRef.current) {
          await syncWithCentralHub(false, false);
        }
      } catch {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        setIsNetworkOnline(online);
        setSyncStatus(online ? "error" : "offline");
        setSyncDetail(online ? "Server tidak terjangkau" : "Jaringan terputus");
      }
    }, 30 * 1000);
    return () => window.clearInterval(interval);
  }, [currentUser, syncWithCentralHub]);

  // Pantau status jaringan nyata (navigator.onLine) secara real-time
  useEffect(() => {
    if (!currentUser) return;
    const onOnline = () => {
      setIsNetworkOnline(true);
      void syncWithCentralHub(false);
    };
    const onOffline = () => {
      setIsNetworkOnline(false);
      setSyncStatus("offline");
      setSyncDetail("Jaringan terputus");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [currentUser, syncWithCentralHub]);

  useEffect(() => {
    if (kasubdis.isUnlocked && !kasubdis.isLocalFallback && pendingOutboxCount > 0) {
      void flushOutboxIfPossible().then(() => syncWithCentralHub(false));
    }
  }, [kasubdis.isUnlocked, kasubdis.isLocalFallback, pendingOutboxCount, flushOutboxIfPossible, syncWithCentralHub]);

  const handleGlobalSearchSubmit = useCallback(
    (mode: SearchMode, query: string) => {
      setGlobalSearchMode(mode);
      setGlobalSearchQuery(query);
      if (query.length > 0) {
        setActiveTab("eksisting");
        setSearchScrollNonce((n) => n + 1);
      }
    },
    []
  );

  const handleGlobalSearchReset = useCallback(() => {
    setGlobalSearchQuery("");
    setSelectedSatrad(null);
  }, []);

  // ===== HANDLER MUTASI DATA (KHUSUS KASUBDIS BINPROFLEK) =====

  const handleApplyPersonnelImport = useCallback(
    async (params: {
      category: PersonnelCategory;
      mode: "merge" | "replace";
      records: LocalPersonnelRecord[];
      sourceFileName: string;
    }) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Akses Kasubdis Binproflek belum dibuka." };
      }

      // Perbarui IndexedDB lokal lebih dulu agar langsung terasa cepat
      const now = new Date().toISOString();
      const map = new Map<string, LocalPersonnelRecord>();
      for (const p of data) {
        const cat = p.kategori || inferPersonnelCategory(p.PANGKAT);
        if (params.mode === "replace" && cat === params.category) continue;
        map.set(p.NRP, p);
      }
      for (const rec of params.records) {
        const existing = map.get(rec.NRP);
        map.set(rec.NRP, {
          ...(existing || {}),
          ...rec,
          kategori: params.category,
          updatedAt: now,
          updatedBy: "Kasubdis Binproflek",
        });
      }
      const nextLocal = Array.from(map.values());
      setData(nextLocal);
      await saveLocalPersonnel(nextLocal);

      const cfg = getSyncEndpointConfig();
      const queueLocally = async (reason: string) => {
        await enqueueOutboxMutation({
          endpoint: "/api/hub/personnel/import",
          method: "POST",
          body: params,
          summary: `Impor ${params.category} (${params.records.length} baris)`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(nextLocal.length));
        return {
          ok: true,
          summary: `Tersimpan di perangkat lokal (${params.records.length} baris, Kaporlap terjaga) dan masuk antrean IndexedDB · ${reason}`,
        };
      };

      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await queueLocally("Mode Lokal Aman (tanpa server sync).");
      }

      // Kirim ke Pos Sinkronisasi Pusat (atau antrekan ke outbox jika offline/server nonaktif)
      try {
        const res = await fetch(buildSyncApiUrl("/api/hub/personnel/import"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: JSON.stringify(params),
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await queueLocally(`Mode Lokal Aman (HTTP ${res.status}).`);
        }
        const payload = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok || !payload?.ok) {
          if (res.status === 401 || res.status === 403) {
            await kasubdis.lock(true);
            return { ok: false, error: formatSyncError(payload?.error, "Sesi Kasubdis telah berakhir.") };
          }
          throw new Error(formatSyncError(payload?.error, "Gagal menyinkronkan impor ke pos pusat."));
        }
        await syncWithCentralHub(true, false);
        return {
          ok: true,
          summary: `Berhasil: +${payload.added} baru, ${payload.updated} diperbarui (Kaporlap tetap terjaga) · Tersinkron ke seluruh perangkat.`,
        };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await queueLocally("Akan disinkronkan otomatis saat server & koneksi tersedia.");
      }
    },
    [data, kasubdis, syncWithCentralHub]
  );

  const handleSaveSinglePersonnel = useCallback(
    async (record: LocalPersonnelRecord) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      const nrp = String(record.NRP || "").trim();
      if (!nrp || !String(record.NAMA || "").trim()) {
        return { ok: false, error: "NRP dan NAMA wajib diisi." };
      }
      const now = new Date().toISOString();
      const nextRec: LocalPersonnelRecord = {
        ...record,
        NRP: nrp,
        kategori: record.kategori || inferPersonnelCategory(record.PANGKAT),
        updatedAt: now,
        updatedBy: "Kasubdis Binproflek",
      };
      const nextList = [nextRec, ...data.filter((p) => p.NRP !== nrp)];
      setData(nextList);
      await saveLocalPersonnel(nextList);

      const cfg = getSyncEndpointConfig();
      const queueLocally = async (note: string) => {
        await enqueueOutboxMutation({
          endpoint: `/api/hub/personnel/${encodeURIComponent(nrp)}`,
          method: "PUT",
          body: nextRec,
          summary: `Edit personel NRP ${nrp}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(nextList.length));
        return {
          ok: true,
          summary: `Data ${nextRec.PANGKAT} ${nextRec.NAMA} (NRP ${nrp}) disimpan di IndexedDB & masuk antrean lokal · ${note}`,
        };
      };

      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await queueLocally("Mode Lokal Aman.");
      }

      try {
        const res = await fetch(buildSyncApiUrl(`/api/hub/personnel/${encodeURIComponent(nrp)}`), {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: JSON.stringify(nextRec),
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await queueLocally(`Mode Lokal Aman (HTTP ${res.status}).`);
        }
        const payload = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok || !payload?.ok) {
          if (res.status === 401 || res.status === 403) {
            await kasubdis.lock(true);
            return { ok: false, error: formatSyncError(payload?.error, "Sesi Kasubdis telah berakhir.") };
          }
          throw new Error(formatSyncError(payload?.error));
        }
        await syncWithCentralHub(true, false);
        return { ok: true, summary: `Data ${nextRec.PANGKAT} ${nextRec.NAMA} (NRP ${nrp}) disimpan & disinkronkan.` };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await queueLocally("Menunggu koneksi & server sync.");
      }
    },
    [data, kasubdis, syncWithCentralHub]
  );

  const handleSaveKaporlap = useCallback(
    async (record: KaporlapRecord) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      const nextItem: LocalKaporlapRecord = {
        ...record,
        updatedAt: new Date().toISOString(),
        updatedBy: "Kasubdis Binproflek",
      };
      const nextList = [nextItem, ...kaporlapList.filter((k) => k.nrp !== record.nrp)];
      setKaporlapList(nextList);
      await saveLocalKaporlap(nextList);

      const cfg = getSyncEndpointConfig();
      const queueLocally = async () => {
        await enqueueOutboxMutation({
          endpoint: `/api/hub/kaporlap/${encodeURIComponent(record.nrp)}`,
          method: "PUT",
          body: nextItem,
          summary: `Kaporlap NRP ${record.nrp}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        return { ok: true };
      };

      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await queueLocally();
      }

      try {
        const res = await fetch(buildSyncApiUrl(`/api/hub/kaporlap/${encodeURIComponent(record.nrp)}`), {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: JSON.stringify(nextItem),
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await queueLocally();
        }
        const payload = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok || !payload?.ok) {
          if (res.status === 401 || res.status === 403) {
            await kasubdis.lock(true);
            return { ok: false, error: formatSyncError(payload?.error, "Sesi Kasubdis telah berakhir.") };
          }
          throw new Error(formatSyncError(payload?.error));
        }
        await syncWithCentralHub(true, false);
        return { ok: true };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await queueLocally();
      }
    },
    [kasubdis, kaporlapList, syncWithCentralHub]
  );

  const handleDeleteKaporlap = useCallback(
    async (nrp: string) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      const nextList = kaporlapList.filter((k) => k.nrp !== nrp);
      setKaporlapList(nextList);
      await saveLocalKaporlap(nextList);

      const cfg = getSyncEndpointConfig();
      const queueLocally = async () => {
        await enqueueOutboxMutation({
          endpoint: `/api/hub/kaporlap/${encodeURIComponent(nrp)}`,
          method: "DELETE",
          summary: `Hapus Kaporlap NRP ${nrp}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        return { ok: true };
      };

      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await queueLocally();
      }

      try {
        const res = await fetch(buildSyncApiUrl(`/api/hub/kaporlap/${encodeURIComponent(nrp)}`), {
          method: "DELETE",
          headers: { ...kasubdis.authHeaders() },
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await queueLocally();
        }
        if (res.status === 401 || res.status === 403) {
          await kasubdis.lock(true);
          return { ok: false, error: "Sesi Kasubdis telah berakhir." };
        }
        if (res.ok) await syncWithCentralHub(true, false);
        return { ok: true };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await queueLocally();
      }
    },
    [kasubdis, kaporlapList, syncWithCentralHub]
  );

  const handleSaveRegulation = useCallback(
    async (doc: Partial<LocalRegulationDoc> & { replaceOldId?: string }) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }

      const saveLocalFallback = async (queueToOutbox: boolean) => {
        const now = new Date().toISOString();
        const fallbackId =
          doc.id ||
          `reg-${String(doc.nomorDokumen || Date.now()).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        const localDoc: LocalRegulationDoc = {
          id: fallbackId,
          jenis: doc.jenis || "Peraturan",
          nomorDokumen: doc.nomorDokumen || "",
          judul: doc.judul || "",
          tanggalTerbit: doc.tanggalTerbit || now.slice(0, 10),
          effectiveDate: doc.effectiveDate || doc.tanggalTerbit || now.slice(0, 10),
          tahun: doc.tahun || new Date().getFullYear(),
          status: doc.status || "Berlaku",
          version: doc.version || 1,
          ringkasan: doc.ringkasan || "",
          lampiranNama: doc.lampiranNama,
          lampiranUrl: doc.lampiranUrl,
          lampiranText: doc.lampiranText,
          lampiranDataUrl: doc.lampiranDataUrl,
          replacedById: doc.replacedById,
          isSeedData: false,
          updatedAt: now,
          updatedBy: "Kasubdis Binproflek",
        };
        const updatedList = regulations.map((r) =>
          doc.replaceOldId && r.id === doc.replaceOldId
            ? { ...r, status: "Dicabut" as const, replacedById: fallbackId, updatedAt: now }
            : r
        );
        const merged = [localDoc, ...updatedList.filter((r) => r.id !== fallbackId)];
        setRegulations(merged);
        await saveLocalRegulations(merged);
        if (queueToOutbox) {
          await enqueueOutboxMutation({
            endpoint: doc.id ? `/api/hub/regulations/${encodeURIComponent(doc.id)}` : "/api/hub/regulations",
            method: doc.id ? "PUT" : "POST",
            body: doc,
            summary: `Regulasi ${doc.nomorDokumen}`,
          });
          setPendingOutboxCount(await getOutboxCount());
        }
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        return { ok: true };
      };

      const cfg = getSyncEndpointConfig();
      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await saveLocalFallback(true);
      }

      try {
        const method = doc.id ? "PUT" : "POST";
        const endpoint = doc.id
          ? `/api/hub/regulations/${encodeURIComponent(doc.id)}`
          : "/api/hub/regulations";
        const res = await fetch(buildSyncApiUrl(endpoint), {
          method,
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: JSON.stringify(doc),
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await saveLocalFallback(true);
        }
        const payload = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok || !payload?.ok) {
          if (res.status === 401 || res.status === 403) {
            await kasubdis.lock(true);
          }
          return { ok: false, error: formatSyncError(payload?.error, "Gagal menyimpan regulasi.") };
        }
        await syncWithCentralHub(true, false);
        return { ok: true };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await saveLocalFallback(true);
      }
    },
    [kasubdis, regulations, syncWithCentralHub]
  );

  const handleDeleteRegulation = useCallback(
    async (id: string) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      const nextList = regulations.filter((r) => r.id !== id);
      setRegulations(nextList);
      await saveLocalRegulations(nextList);

      const cfg = getSyncEndpointConfig();
      const queueLocally = async () => {
        await enqueueOutboxMutation({
          endpoint: `/api/hub/regulations/${encodeURIComponent(id)}`,
          method: "DELETE",
          summary: `Hapus regulasi ${id}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        return { ok: true };
      };

      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await queueLocally();
      }
      try {
        const res = await fetch(buildSyncApiUrl(`/api/hub/regulations/${encodeURIComponent(id)}`), {
          method: "DELETE",
          headers: { ...kasubdis.authHeaders() },
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await queueLocally();
        }
        if (res.status === 401 || res.status === 403) {
          await kasubdis.lock(true);
          return { ok: false, error: "Sesi Kasubdis telah berakhir." };
        }
        if (res.ok) await syncWithCentralHub(true, false);
        return { ok: true };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await queueLocally();
      }
    },
    [kasubdis, regulations, syncWithCentralHub]
  );

  const handleBuildBackup = useCallback((): BackupPackageV1 => {
    return {
      format: "diskomlekau_backup_v1",
      exportedAt: new Date().toISOString(),
      revision: hubRevision,
      personnel: data,
      kaporlap: kaporlapList,
      regulations,
      auditLog,
    };
  }, [hubRevision, data, kaporlapList, regulations, auditLog]);

  const handleRestoreBackup = useCallback(
    async (pkg: BackupPackageV1, mode: "merge" | "replace") => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      const restoreLocally = async () => {
        if (pkg.personnel.length > 0) {
          setData(pkg.personnel);
          await saveLocalPersonnel(pkg.personnel);
        }
        if (pkg.kaporlap.length > 0) {
          setKaporlapList(pkg.kaporlap);
          await saveLocalKaporlap(pkg.kaporlap);
        }
        if (pkg.regulations.length > 0) {
          setRegulations(pkg.regulations);
          await saveLocalRegulations(pkg.regulations);
        }
      };

      const queueRestore = async (note: string) => {
        await restoreLocally();
        await enqueueOutboxMutation({
          endpoint: "/api/hub/restore",
          method: "POST",
          body: {
            mode,
            personnel: pkg.personnel,
            kaporlap: pkg.kaporlap,
            regulations: pkg.regulations,
          },
          summary: `Restore backup (${mode})`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(pkg.personnel.length || dataCountRef.current));
        return {
          ok: true,
          summary: `Backup dipulihkan ke IndexedDB (${pkg.personnel.length} personel, ${pkg.kaporlap.length} Kaporlap, ${pkg.regulations.length} regulasi) & masuk antrean lokal · ${note}`,
        };
      };

      const cfg = getSyncEndpointConfig();
      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        setSyncStatus("endpoint_unavailable");
        return await queueRestore("Mode Lokal Aman.");
      }

      try {
        const res = await fetch(buildSyncApiUrl("/api/hub/restore"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: JSON.stringify({
            mode,
            personnel: pkg.personnel,
            kaporlap: pkg.kaporlap,
            regulations: pkg.regulations,
          }),
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          setSyncStatus("endpoint_unavailable");
          return await queueRestore(`Mode Lokal Aman (HTTP ${res.status}).`);
        }
        const payload = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok || !payload?.ok) {
          if (res.status === 401 || res.status === 403) {
            await kasubdis.lock(true);
          }
          return { ok: false, error: formatSyncError(payload?.error, "Gagal memulihkan backup.") };
        }
        await syncWithCentralHub(true, false);
        return {
          ok: true,
          summary: `Backup berhasil dipulihkan (${payload.restored?.personnel || 0} personel, ${payload.restored?.kaporlap || 0} Kaporlap, ${payload.restored?.regulations || 0} regulasi).`,
        };
      } catch {
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return await queueRestore("Menunggu koneksi & server sync.");
      }
    },
    [kasubdis, syncWithCentralHub]
  );

  const handleClearRegulations = useCallback(async () => {
    if (!kasubdis.isUnlocked) {
      return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
    }

    const removed = regulations.length;
    const queueClearLocally = async (note: string) => {
      setRegulations([]);
      await clearLocalRegulationsDB();
      await enqueueOutboxMutation({
        endpoint: "/api/hub/regulations/clear",
        method: "POST",
        body: {},
        summary: "Kosongkan pustaka regulasi",
      });
      setPendingOutboxCount(await getOutboxCount());
      setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
      return {
        ok: true,
        summary: `Pustaka regulasi lokal dikosongkan (${removed} dokumen). Master Personel & Kaporlap tetap aman · ${note}`,
      };
    };

    const cfg = getSyncEndpointConfig();
    if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
      setSyncStatus("endpoint_unavailable");
      return await queueClearLocally("Mode Lokal Aman.");
    }

    try {
      const res = await fetch(buildSyncApiUrl("/api/hub/regulations/clear"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...kasubdis.authHeaders(),
        },
      });
      const contentType = res.headers.get("content-type") || "";
      const isJson = contentType.includes("application/json");
      if (isEndpointUnavailableResponse(res, isJson)) {
        setSyncStatus("endpoint_unavailable");
        return await queueClearLocally(`Mode Lokal Aman (HTTP ${res.status}).`);
      }
      const payload = isJson ? await res.json().catch(() => null) : null;
      if (!res.ok || !payload?.ok) {
        if (res.status === 401 || res.status === 403) {
          await kasubdis.lock(true);
        }
        return { ok: false, error: formatSyncError(payload?.error, "Gagal mengosongkan pustaka regulasi.") };
      }
      setRegulations([]);
      await clearLocalRegulationsDB();
      await syncWithCentralHub(true, false);
      return {
        ok: true,
        summary: `Pustaka regulasi dikosongkan (${payload.cleared ?? 0} dokumen dihapus). Master Personel & Kaporlap tetap aman.`,
      };
    } catch {
      setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
      setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
      return await queueClearLocally("Masuk antrean IndexedDB untuk disinkronkan.");
    }
  }, [kasubdis, regulations.length, syncWithCentralHub]);

  const handleResetLocalCache = useCallback(
    async (options: { includePersonnelAndKaporlap: boolean }) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      const includeMaster = options.includePersonnelAndKaporlap === true;

      const applyLocalReset = async () => {
        await resetLocalCacheDB({
          clearRegulations: true,
          clearOutbox: true,
          clearAudit: true,
          clearPersonnel: includeMaster,
          clearKaporlap: includeMaster,
        });
        setRegulations([]);
        setAuditLog([]);
        setPendingOutboxCount(0);
        if (includeMaster) {
          setData([]);
          setKaporlapList([]);
        }
        setLastCheckedAt(await touchLocalCheckTimestamp(includeMaster ? 0 : dataCountRef.current));
      };

      const cfg = getSyncEndpointConfig();
      if (kasubdis.isLocalFallback || cfg.mode === "local_only") {
        await applyLocalReset();
        setSyncStatus("endpoint_unavailable");
        return {
          ok: true,
          summary: includeMaster
            ? "Cache & IndexedDB lokal (termasuk personel & Kaporlap) telah dibersihkan · Mode Lokal Aman."
            : "Cache lokal, regulasi, antrean offline, dan log audit lokal telah dibersihkan. Master Personel & Kaporlap tetap aman · Mode Lokal Aman.",
        };
      }

      try {
        const res = await fetch(buildSyncApiUrl("/api/hub/reset-cache"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...kasubdis.authHeaders(),
          },
          body: JSON.stringify({
            clearRegulations: true,
            clearAudit: true,
            clearPersonnel: includeMaster,
            clearKaporlap: includeMaster,
          }),
        });
        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");
        if (isEndpointUnavailableResponse(res, isJson)) {
          await applyLocalReset();
          setSyncStatus("endpoint_unavailable");
          return {
            ok: true,
            summary: includeMaster
              ? "Cache & IndexedDB lokal (termasuk personel & Kaporlap) telah dibersihkan · Mode Lokal Aman."
              : "Cache lokal, regulasi, antrean offline, dan log audit lokal telah dibersihkan. Master Personel & Kaporlap tetap aman · Mode Lokal Aman.",
          };
        }
        const payload = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok || !payload?.ok) {
          if (res.status === 401 || res.status === 403) {
            await kasubdis.lock(true);
          }
          return { ok: false, error: formatSyncError(payload?.error, "Gagal mereset cache pusat.") };
        }

        await applyLocalReset();
        await syncWithCentralHub(true, false);
        return {
          ok: true,
          summary: includeMaster
            ? "Cache, regulasi, log audit uji coba, personel, dan Kaporlap berhasil direset."
            : "Cache lokal, regulasi, antrean sinkronisasi, dan log audit uji coba berhasil direset. Master Personel & Kaporlap tetap terjaga.",
        };
      } catch {
        await applyLocalReset();
        setIsNetworkOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
        setSyncStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        return {
          ok: true,
          summary: includeMaster
            ? "Cache & IndexedDB lokal (termasuk personel & Kaporlap) telah dibersihkan."
            : "Cache lokal, regulasi, antrean offline, dan log audit lokal telah dibersihkan. Master Personel & Kaporlap tetap aman.",
        };
      }
    },
    [kasubdis, syncWithCentralHub]
  );

  const handleSaveEndpointUrl = useCallback(
    async (url: string) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      if (!url.trim()) {
        const cfg = resetSyncEndpointConfig();
        setSyncEndpointConfig(cfg);
        await syncWithCentralHub(true, true);
        return { ok: true, message: "Endpoint dikembalikan ke konfigurasi default & diuji." };
      }
      const saved = saveCustomSyncEndpoint(url);
      if (!saved.ok || !saved.config) {
        return { ok: false, error: saved.error || "URL endpoint tidak valid." };
      }
      setSyncEndpointConfig(saved.config);
      await syncWithCentralHub(true, true);
      return { ok: true, message: `Endpoint disimpan (${saved.config.baseUrl}) dan diuji.` };
    },
    [kasubdis.isUnlocked, syncWithCentralHub]
  );

  const handleSetLocalOnlySync = useCallback(async () => {
    if (!kasubdis.isUnlocked) return;
    const cfg = setLocalOnlySyncMode();
    setSyncEndpointConfig(cfg);
    await syncWithCentralHub(false, true);
  }, [kasubdis.isUnlocked, syncWithCentralHub]);

  const handleResetEndpointUrl = useCallback(async () => {
    if (!kasubdis.isUnlocked) return;
    const cfg = resetSyncEndpointConfig();
    setSyncEndpointConfig(cfg);
    await syncWithCentralHub(true, true);
  }, [kasubdis.isUnlocked, syncWithCentralHub]);

  if (!currentUser) {
    return <LoginScreen onLoginSuccess={(u) => setCurrentUser(u)} />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans flex flex-col justify-between overflow-x-hidden">
      {/* Header: Scroll alami di HP, Sticky di Tablet/Desktop */}
      <header className="w-full bg-zinc-900 text-white border-b border-zinc-800 shadow-lg md:sticky md:top-0 z-30">
        <div className="max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 py-3">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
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
                  {currentUser.pangkatNama} · NRP {currentUser.nrp}
                  {kasubdis.isUnlocked && (
                    <>
                      {" "}· <span className="text-emerald-300 font-bold">Akses Kasubdis Binproflek</span>
                      {kasubdis.isLocalFallback && (
                        <span className="text-sky-300 font-medium"> · Mode Lokal (API 404 fallback)</span>
                      )}
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Kontrol Aksesibilitas, Hak Akses Kasubdis & Update Data */}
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

              {/* Tombol Akses / Kunci Kasubdis Binproflek */}
              <button
                id="btn-kasubdis-access"
                type="button"
                onClick={() => setShowKasubdisModal(true)}
                className={`min-h-[52px] px-4 rounded-xl text-[15px] font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap border transition-colors ${
                  kasubdis.isUnlocked
                    ? "bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400"
                    : "bg-zinc-950 hover:bg-zinc-800 text-amber-300 border-amber-500/50"
                }`}
              >
                {kasubdis.isUnlocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                <span>
                  {kasubdis.isUnlocked ? "Kasubdis Aktif / Kunci" : "Akses Kasubdis Binproflek"}
                </span>
              </button>

              {/* Tombol Update Data & Regulasi (Membuka Pilihan 2 Menu) */}
              <button
                id="btn-open-update-hub"
                type="button"
                onClick={() => setShowUpdateChooser(true)}
                aria-haspopup="dialog"
                aria-expanded={showUpdateChooser}
                className="min-h-[48px] sm:min-h-[52px] px-4 btn-level-1 cursor-pointer flex items-center gap-2 text-[15px] font-bold whitespace-nowrap shrink-0"
              >
                <Upload className="w-5 h-5 shrink-0" />
                <span>Update Data &amp; Regulasi</span>
                <ChevronDown className="w-4 h-4 shrink-0" />
              </button>

              <PWAInstallButton />

              <button
                id="btn-logout-officer"
                type="button"
                onClick={() => void handleLogout()}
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
        {/* Status Mode Lokal Aman & Pencarian Anti-Jepit */}
        <PersonnelSearchAndSync
          onSearchSubmit={handleGlobalSearchSubmit}
          onResetSearch={handleGlobalSearchReset}
          activeQuery={globalSearchQuery}
          onSyncNow={() => syncWithCentralHub(true, true)}
          totalPersonnel={data.length}
          lastSyncedAt={lastSyncedAt}
          lastCheckedAt={lastCheckedAt}
          isSyncing={syncing}
          pendingOutboxCount={pendingOutboxCount}
          isNetworkOnline={isNetworkOnline}
          syncStatus={syncStatus}
          syncDetail={syncDetail}
          syncNotice={syncNotice}
          onDismissSyncNotice={() => setSyncNotice(null)}
          syncEndpointConfig={syncEndpointConfig}
          isKasubdisUnlocked={kasubdis.isUnlocked}
          showEndpointPanel={showEndpointPanel}
          onToggleEndpointPanel={(open) =>
            setShowEndpointPanel((prev) => (typeof open === "boolean" ? open : !prev))
          }
          onRequestUnlockForSync={() => handleSelectUpdateTarget("sync_config")}
          onSaveEndpointUrl={handleSaveEndpointUrl}
          onSetLocalOnlySync={handleSetLocalOnlySync}
          onResetEndpointUrl={handleResetEndpointUrl}
          onOpenLocalJsonTransfer={() => {
            setUpdateDataInitialSection("backup");
            setShowUpdateDataModal(true);
          }}
          fontScale={Number(fontScale) / 100}
        />

        {/* Navigasi Tab Utama */}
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
            <span>Personel ({data.length})</span>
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
            <span>Kaporlap ({kaporlapList.length})</span>
          </button>

          <button
            id="tab-regulasi"
            type="button"
            onClick={() => setActiveTab("regulasi")}
            className={`min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "regulasi" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <FileText className="w-5 h-5" />
            <span>Regulasi ({regulations.length})</span>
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
            <Star
              className={`w-5 h-5 ${
                activeTab === "pejabat_pati" ? "text-yellow-300 fill-yellow-300" : "text-yellow-400"
              }`}
            />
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
              <h5 className="font-bold text-[17px] text-red-200">Catatan Data</h5>
              <p className="text-[15px] text-red-300 mt-0.5">{formatSyncError(error)}</p>
            </div>
            <button
              type="button"
              onClick={() => void syncWithCentralHub(true)}
              className="min-h-[52px] px-5 btn-level-1 text-[16px] font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Loading State hanya jika belum ada data lokal sama sekali */}
        {loading && data.length === 0 ? (
          <div className="h-80 flex flex-col items-center justify-center gap-4 bg-zinc-900 p-6 rounded-2xl border border-zinc-800 shadow-xl">
            <RefreshCw className="w-10 h-10 text-sky-400 animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-[17px] font-bold text-white">Membuka Penyimpanan Lokal Aman...</p>
              <p className="text-[15px] text-zinc-300">
                Menyiapkan Master Perwira, Bintara, Tamtama, Kaporlap &amp; Regulasi...
              </p>
            </div>
          </div>
        ) : activeTab === "eksisting" ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start animate-fade-in">
            <div className="md:col-span-7 xl:col-span-8 space-y-3 min-w-0" id="personnel-table-section">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                <div className="flex items-center gap-2">
                  <Search className="w-5 h-5 text-sky-400" />
                  <h2 className="text-[17px] font-extrabold text-white">
                    Pencarian &amp; Data Personel
                  </h2>
                </div>
                {globalSearchQuery && (
                  <span className="text-[14px] font-semibold text-sky-300">
                    Hasil {globalSearchMode === "nrp" ? "NRP" : "Nama"}: &ldquo;{globalSearchQuery}&rdquo;
                  </span>
                )}
              </div>
              <PersonnelTable
                data={data as Personnel[]}
                selectedSatrad={selectedSatrad}
                onSelectSatrad={setSelectedSatrad}
                onOpenKaporlap={handleOpenKaporlap}
                externalSearchQuery={globalSearchQuery}
                externalSearchMode={globalSearchMode}
                hideSearchBar={true}
                resultsScrollNonce={searchScrollNonce}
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
                data={data as Personnel[]}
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
          <KaporlapPanel
            allPersonnel={data as Personnel[]}
            initialNrp={kaporlapTargetNrp}
            isUnlocked={kasubdis.isUnlocked}
            onRequestUnlock={() => setShowKasubdisModal(true)}
            externalRecords={kaporlapList as KaporlapRecord[]}
            onSaveKaporlap={handleSaveKaporlap}
            onDeleteKaporlap={handleDeleteKaporlap}
          />
        ) : activeTab === "regulasi" ? (
          <RegulasiPanel regulations={regulations} />
        ) : activeTab === "satuan_baru" ? (
          <SatuanBaruTable />
        ) : (
          <PejabatPatiTable
            allPersonnel={data as Personnel[]}
            onOpenBaganValidasi={() => setShowBaganValidasi(true)}
          />
        )}
      </main>

      <AIAssistant currentUser={currentUser} />

      <UpdateHubChooserModal
        isOpen={showUpdateChooser}
        isUnlocked={kasubdis.isUnlocked}
        onClose={() => setShowUpdateChooser(false)}
        onSelectData={() => handleSelectUpdateTarget("data")}
        onSelectRegulasi={() => handleSelectUpdateTarget("regulasi")}
      />

      <KasubdisAuthModal
        isOpen={showKasubdisModal}
        onClose={() => {
          setShowKasubdisModal(false);
          setPendingUpdateTarget(null);
        }}
        isUnlocked={kasubdis.isUnlocked}
        isLocalFallback={kasubdis.isLocalFallback}
        actor={kasubdis.actor}
        expiresAt={kasubdis.expiresAt}
        auditLog={auditLog}
        redirectLabel={
          pendingUpdateTarget === "data"
            ? "Update Data / Backup"
            : pendingUpdateTarget === "regulasi"
              ? "Update Regulasi"
              : pendingUpdateTarget === "sync_config"
                ? "Atur Endpoint Sync"
                : null
        }
        onUnlockSuccess={handleKasubdisUnlockSuccess}
        onUnlock={kasubdis.unlock}
        onLock={() => {
          setShowEndpointPanel(false);
          return kasubdis.lock(false);
        }}
        onChangePassword={kasubdis.changePassword}
      />

      <UpdateSumberDataModal
        isOpen={showUpdateDataModal}
        initialSection={updateDataInitialSection}
        onClose={() => setShowUpdateDataModal(false)}
        isUnlocked={kasubdis.isUnlocked}
        onRequestUnlock={() => {
          setShowUpdateDataModal(false);
          setPendingUpdateTarget("data");
          setShowKasubdisModal(true);
        }}
        currentPersonnel={data}
        currentKaporlap={kaporlapList}
        currentRegulationsCount={regulations.length}
        onApplyImport={handleApplyPersonnelImport}
        onSaveSinglePersonnel={handleSaveSinglePersonnel}
        onBuildBackup={handleBuildBackup}
        onRestoreBackup={handleRestoreBackup}
        onClearRegulations={handleClearRegulations}
        onResetLocalCache={handleResetLocalCache}
      />

      <UpdateRegulasiModal
        isOpen={showUpdateRegulasiModal}
        onClose={() => setShowUpdateRegulasiModal(false)}
        isUnlocked={kasubdis.isUnlocked}
        onRequestUnlock={() => {
          setShowUpdateRegulasiModal(false);
          setPendingUpdateTarget("regulasi");
          setShowKasubdisModal(true);
        }}
        regulations={regulations}
        onSaveRegulation={handleSaveRegulation}
        onDeleteRegulation={handleDeleteRegulation}
      />

      {showBaganValidasi && (
        <BaganValidasiOrganisasi
          allPersonnel={data as Personnel[]}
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
