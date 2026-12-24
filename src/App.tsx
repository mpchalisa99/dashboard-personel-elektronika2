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
import ThemeSwitcher from "./components/ThemeSwitcher";
import { DashboardTheme, applyTheme, getStoredTheme } from "./utils/theme";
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
  appendLocalAuditEntry,
  clearLocalRegulationsDB,
  enqueueDriveUploadOutbox,
  enqueueOutboxMutation,
  formatIndonesianTimestamp,
  getOutboxCount,
  inferPersonnelCategory,
  loadDriveFileManifest,
  loadLocalHubState,
  removeOutboxItem,
  resetLocalCacheDB,
  saveDriveFileManifest,
  saveLocalKaporlap,
  saveLocalPersonnel,
  saveLocalRegulations,
  saveSnapshotToLocalDB,
  touchLocalCheckTimestamp,
  updateHubMetaFields,
} from "./utils/localHubDb";
import {
  mergeNormalizedPersonnel,
  normalizeNrp,
  normalizePersonnelList,
} from "./utils/personnelNormalizer";
import type { SmartBatchCommitPayload } from "./components/SmartAutoUploadPanel";
import {
  clearRegulationsInFirestore,
  deleteKaporlapFromFirestore,
  deleteRegulationFromFirestore,
  fetchFirestoreStatus,
  pullSnapshotFromFirestore,
  pushAllPersonnelToFirestore,
  replayOutboxItemToFirestore,
  resetCacheInFirestore,
  restoreBackupToFirestore,
  upsertKaporlapToFirestore,
  upsertRegulationToFirestore,
  upsertSinglePersonnelToFirestore,
} from "./utils/firestoreSync";
import {
  BarChart3,
  Search,
  RefreshCw,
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
  ShieldCheck,
  KeyRound,
  Database,
  FolderOpen,
  ExternalLink,
  Trash2,
  Sparkles,
  X,
  Eye,
  EyeOff,
  AlertCircle,
} from "lucide-react";
import BaganValidasiOrganisasi from "./components/BaganValidasiOrganisasi";
import PejabatPatiTable from "./components/PejabatPatiTable";
import DriveReaderModal from "./components/DriveReaderModal";
import SmartAnalyzerPanel from "./components/SmartAnalyzerPanel";
import { purgeAllLocalCollectionsData } from "./utils/localHubDb";
import {
  COLLECTIONS,
  encryptWithCryptoJsAes256CbcAsync,
  getStoredDriveFolderId,
  type CryptoJsEncryptedPayload,
} from "./utils/googleDriveVault";
import {
  syncFromAppsScriptBridge,
  decryptPendingDriveVaultFiles,
  uploadEncryptedPackageToAppsScript,
  type PendingEncryptedDriveFile,
} from "./utils/driveBridgeSync";

type FontScale = "100" | "115" | "130";

function getTimeGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour >= 4 && hour < 11) return "Selamat Pagi";
  if (hour >= 11 && hour < 15) return "Selamat Siang";
  if (hour >= 15 && hour < 18) return "Selamat Sore";
  return "Selamat Malam";
}

function formatWibClock(date: Date): { time: string; dateLabel: string } {
  try {
    const time = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
      .format(date)
      .replace(/\./g, ":");

    const dateLabel = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);

    return { time, dateLabel: `${dateLabel} WIB` };
  } catch {
    return {
      time: date.toTimeString().slice(0, 8),
      dateLabel: `${date.toLocaleDateString("id-ID")} WIB`,
    };
  }
}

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

  const [theme, setTheme] = useState<DashboardTheme>(() => getStoredTheme());
  const [clockNow, setClockNow] = useState<Date>(() => new Date());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const kasubdis = useKasubdisAuth();

  // State Data Local-First (IndexedDB + Pos Sinkronisasi Pusat)
  const [data, setData] = useState<LocalPersonnelRecord[]>([]);
  const [kaporlapList, setKaporlapList] = useState<LocalKaporlapRecord[]>([]);
  const [regulations, setRegulations] = useState<LocalRegulationDoc[]>([]);
  const [auditLog, setAuditLog] = useState<LocalAuditEntry[]>([]);
  const [hubRevision, setHubRevision] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [lastCheckedAt, setLastCheckedAt] = useState<string>("");
  const [activeVersionAt, setActiveVersionAt] = useState<string>("");
  const [pendingOutboxCount, setPendingOutboxCount] = useState<number>(0);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncConnectionStatus>("idle");
  const [syncDetail, setSyncDetail] = useState<string>("");
  const [syncNotice, setSyncNotice] = useState<SyncNoticeMessage | null>(null);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "eksisting" | "analisis_cerdas" | "kaporlap" | "regulasi" | "satuan_baru" | "pejabat_pati"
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
    "smart" | "upload" | "single" | "backup"
  >("upload");
  const [quickEditNrp, setQuickEditNrp] = useState<string>("");
  const [showUpdateRegulasiModal, setShowUpdateRegulasiModal] = useState<boolean>(false);
  const [showDriveReaderModal, setShowDriveReaderModal] = useState<boolean>(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState<boolean>(false);
  const [pendingVaultFiles, setPendingVaultFiles] = useState<PendingEncryptedDriveFile[]>([]);
  const [vaultPassInput, setVaultPassInput] = useState("");
  const [showVaultPass, setShowVaultPass] = useState(false);
  const [vaultPassBusy, setVaultPassBusy] = useState(false);
  const [vaultPassError, setVaultPassError] = useState<string | null>(null);
  const [pendingUpdateTarget, setPendingUpdateTarget] = useState<
    "smart" | "data" | "regulasi" | null
  >(null);
  const [searchScrollNonce, setSearchScrollNonce] = useState<number>(0);

  const revisionRef = useRef<number>(0);
  revisionRef.current = hubRevision;
  const dataRef = useRef<LocalPersonnelRecord[]>([]);
  dataRef.current = data;
  const kaporlapRef = useRef<LocalKaporlapRecord[]>([]);
  kaporlapRef.current = kaporlapList;
  const regulationsRef = useRef<LocalRegulationDoc[]>([]);
  regulationsRef.current = regulations;
  const dataCountRef = useRef<number>(0);
  dataCountRef.current = data.length;
  const syncingRef = useRef(false);

  const handleLogout = async () => {
    await kasubdis.lock(false, true);
    localStorage.removeItem("diskomlekau_auth_user");
    setCurrentUser(null);
  };

  const handleOpenKaporlap = (nrp: string) => {
    setKaporlapTargetNrp(nrp);
    setActiveTab("kaporlap");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openUpdateTarget = useCallback((target: "smart" | "data" | "regulasi") => {
    if (target === "smart") {
      setQuickEditNrp("");
      setUpdateDataInitialSection("smart");
      setShowUpdateDataModal(true);
    } else if (target === "data") {
      setQuickEditNrp("");
      setUpdateDataInitialSection("upload");
      setShowUpdateDataModal(true);
    } else {
      setShowUpdateRegulasiModal(true);
    }
  }, []);

  const handleQuickEditPersonnel = useCallback(
    (nrp: string) => {
      if (!kasubdis.isUnlocked) {
        setShowKasubdisModal(true);
        return;
      }
      setQuickEditNrp(nrp);
      setUpdateDataInitialSection("single");
      setShowUpdateDataModal(true);
    },
    [kasubdis.isUnlocked]
  );

  const handleSelectUpdateTarget = useCallback(
    (target: "smart" | "data" | "regulasi") => {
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

  // Kirim antrean perubahan offline di IndexedDB ke Firebase Firestore saat online
  const flushOutboxIfPossible = useCallback(async () => {
    if (!kasubdis.isUnlocked) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const localState = await loadLocalHubState();
    if (localState.outbox.length === 0) {
      setPendingOutboxCount(0);
      return;
    }

    for (const item of localState.outbox) {
      if (item.op === "drive_upload_lekenc") {
        continue;
      }
      const res = await replayOutboxItemToFirestore(item, {
        personnel: dataRef.current,
        kaporlap: kaporlapRef.current,
        regulations: regulationsRef.current,
      });
      if (res.ok) {
        await removeOutboxItem(item.id);
      } else {
        break;
      }
    }
    setPendingOutboxCount(await getOutboxCount());
  }, [kasubdis.isUnlocked]);

  // Sinkronisasi Offline-First: IndexedDB utama + Firebase Firestore (tanpa error merah besar)
  const syncWithCentralHub = useCallback(
    async (forceFull = false, initiatedByUser = false) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);

      try {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        setIsNetworkOnline(online);

        if (!online) {
          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          const outboxCnt = await getOutboxCount();
          setLastCheckedAt(checkedIso);
          setPendingOutboxCount(outboxCnt);
          setSyncStatus("offline");
          setSyncDetail("Mode Lokal Aman · Offline");
          if (initiatedByUser) {
            setSyncNotice({
              type: "info",
              text: `Perangkat offline — Mode Lokal Aman aktif (${formatIndonesianTimestamp(checkedIso)}). ${dataCountRef.current} personel${outboxCnt > 0 ? ` dan ${outboxCnt} antrean perubahan` : ""} tersimpan aman di IndexedDB.`,
            });
          }
          return;
        }

        // 1. Jika Kasubdis aktif & ada antrean lokal di IndexedDB, kirim ke Firestore dulu
        if (kasubdis.isUnlocked) {
          await flushOutboxIfPossible();
        }

        const pullRes = await pullSnapshotFromFirestore(forceFull ? 0 : revisionRef.current);
        if (!pullRes.ok) {
          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          const outboxCnt = await getOutboxCount();
          setLastCheckedAt(checkedIso);
          setPendingOutboxCount(outboxCnt);
          setSyncStatus("local_fallback");
          setSyncDetail(pullRes.reason || "Mode Lokal Aman");
          if (initiatedByUser) {
            setSyncNotice({
              type: "info",
              text: `Mode Lokal Aman aktif — cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}). Data ${dataCountRef.current} personel${outboxCnt > 0 ? ` & ${outboxCnt} antrean lokal` : ""} tersimpan aman di IndexedDB.`,
            });
          }
          return;
        }

        setIsNetworkOnline(true);

        if (!pullRes.initialized) {
          // Firestore belum memiliki snapshot awal; jaga data lokal IndexedDB tetap utuh
          if (kasubdis.isUnlocked && initiatedByUser && dataRef.current.length > 0) {
            const seedRes = await restoreBackupToFirestore({
              mode: "replace",
              personnel: dataRef.current,
              kaporlap: kaporlapRef.current,
              regulations: regulationsRef.current,
            });
            if (seedRes.ok && seedRes.meta) {
              setHubRevision(seedRes.meta.revision);
              setLastSyncedAt(seedRes.meta.syncedAt);
              setLastCheckedAt(seedRes.meta.syncedAt);
              setSyncStatus("synced");
              setSyncDetail("");
              setSyncNotice({
                type: "success",
                text: `Database Firestore berhasil disinkronkan (${formatIndonesianTimestamp(seedRes.meta.syncedAt)} · ${dataRef.current.length} personel).`,
              });
              return;
            }
          }

          const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
          setLastCheckedAt(checkedIso);
          setSyncStatus("synced");
          setSyncDetail("");
          if (initiatedByUser) {
            setSyncNotice({
              type: "info",
              text: `Firestore terhubung (${formatIndonesianTimestamp(checkedIso)}). Data lokal (${dataCountRef.current} personel) tetap terjaga di IndexedDB.`,
            });
          }
          return;
        }

        setSyncStatus("synced");
        setSyncDetail("");
        const syncedIso = pullRes.syncedAt || new Date().toISOString();
        setLastCheckedAt(syncedIso);

        if (pullRes.unchanged) {
          setLastSyncedAt(syncedIso);
          await touchLocalCheckTimestamp(dataCountRef.current, syncedIso);
          if (initiatedByUser) {
            const outboxCnt = await getOutboxCount();
            setSyncNotice({
              type: "success",
              text:
                outboxCnt > 0
                  ? `Firestore terhubung (${formatIndonesianTimestamp(syncedIso)}). Buka akses Kasubdis untuk menyinkronkan ${outboxCnt} antrean lokal.`
                  : `Data IndexedDB sudah mutakhir dengan Firestore (${formatIndonesianTimestamp(syncedIso)}).`,
            });
          }
          return;
        }

        const nextPersonnel =
          pullRes.personnel.length > 0 || pullRes.revision > revisionRef.current
            ? pullRes.personnel
            : dataRef.current;

        setData(nextPersonnel);
        setKaporlapList(pullRes.kaporlap);
        setRegulations(pullRes.regulations);
        setHubRevision(pullRes.revision);
        setLastSyncedAt(syncedIso);

        await saveSnapshotToLocalDB({
          personnel: nextPersonnel,
          kaporlap: pullRes.kaporlap,
          regulations: pullRes.regulations,
          revision: pullRes.revision,
          syncedAt: syncedIso,
          lastUpdatedBy: pullRes.lastUpdatedBy || "Firestore",
        });

        if (initiatedByUser) {
          setSyncNotice({
            type: "success",
            text: `Sinkronisasi Firestore berhasil (${formatIndonesianTimestamp(syncedIso)} · ${nextPersonnel.length} personel).`,
          });
        }
      } catch {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
        const outboxCnt = await getOutboxCount();
        setLastCheckedAt(checkedIso);
        setPendingOutboxCount(outboxCnt);
        setIsNetworkOnline(online);
        setSyncStatus(online ? "local_fallback" : "offline");
        setSyncDetail("Mode Lokal Aman");
        if (initiatedByUser) {
          setSyncNotice({
            type: "info",
            text: `Mode Lokal Aman aktif — cek lokal diperbarui (${formatIndonesianTimestamp(checkedIso)}). Data ${dataCountRef.current} personel${outboxCnt > 0 ? ` dan ${outboxCnt} antrean lokal` : ""} tersimpan aman di IndexedDB.`,
          });
        }
      } finally {
        setPendingOutboxCount(await getOutboxCount());
        syncingRef.current = false;
        setSyncing(false);
        setLoading(false);
      }
    },
    [kasubdis.isUnlocked, flushOutboxIfPossible]
  );

  // Auto-Sync Google Drive via Google Apps Script Web App (/exec): flush antrean pending_upload + Latest-Wins doGet
  const runAppsScriptDriveSync = useCallback(
    async (initiatedByUser = false, forceFullResync = false) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      setSyncStatus("syncing");
      setSyncDetail("Menyinkronkan data & antrean Google Drive...");

      try {
        const res = await syncFromAppsScriptBridge({
          existingPersonnel: dataRef.current,
          existingKaporlap: kaporlapRef.current,
          existingRegulations: regulationsRef.current,
          forceFullResync,
        });

        setLastCheckedAt(res.syncedAt);
        setPendingOutboxCount(res.remainingPendingCount);
        if (res.uploadedAt) {
          setActiveVersionAt(res.uploadedAt);
        }

        if (res.offline) {
          setIsNetworkOnline(false);
          setSyncStatus(res.remainingPendingCount > 0 ? "pending_upload" : "offline");
          setSyncDetail(
            res.remainingPendingCount > 0
              ? `Offline · ${res.remainingPendingCount} antrean pending_upload`
              : "Offline · Cache IndexedDB"
          );
          if (initiatedByUser) {
            setSyncNotice({
              type: "info",
              text: `${res.message} (${dataRef.current.length} Personel, ${regulationsRef.current.length} Regulasi).`,
            });
          }
          return;
        }

        setIsNetworkOnline(true);

        if (!res.ok) {
          setSyncStatus(res.remainingPendingCount > 0 ? "pending_upload" : "local_fallback");
          setSyncDetail(
            res.remainingPendingCount > 0
              ? `${res.remainingPendingCount} antrean pending_upload`
              : "Cache Lokal IndexedDB"
          );
          if (initiatedByUser || res.failedFiles.length > 0) {
            setSyncNotice({
              type: res.failedFiles.length > 0 ? "warning" : "info",
              text: res.message,
            });
          }
          return;
        }

        dataRef.current = res.personnel;
        kaporlapRef.current = res.kaporlap;
        regulationsRef.current = res.regulations;
        dataCountRef.current = res.personnel.length;

        setData(res.personnel);
        setKaporlapList(res.kaporlap);
        setRegulations(res.regulations);
        setLastSyncedAt(res.syncedAt);
        setSyncStatus(res.remainingPendingCount > 0 ? "pending_upload" : "synced");
        setSyncDetail(
          res.remainingPendingCount > 0
            ? `${res.remainingPendingCount} antrean pending_upload`
            : res.failedFiles.length > 0
              ? `Sync Parsial (${res.failedFiles.length} kendala)`
              : res.upToDate
                ? "Versi Terbaru Aktif (Sync OK)"
                : "Latest-Wins Sync OK"
        );

        if (res.pendingEncryptedFiles.length > 0) {
          setVaultPassError(null);
          setPendingVaultFiles(res.pendingEncryptedFiles);
        }

        if (
          initiatedByUser ||
          !res.upToDate ||
          res.flushedUploadCount > 0 ||
          res.pendingEncryptedFiles.length > 0 ||
          res.failedFiles.length > 0
        ) {
          setSyncNotice({
            type:
              res.failedFiles.length > 0
                ? "warning"
                : res.pendingEncryptedFiles.length > 0
                  ? "info"
                  : "success",
            text: res.message,
          });
        }
      } catch {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        const checkedIso = await touchLocalCheckTimestamp(dataCountRef.current);
        const remaining = await getOutboxCount();
        setLastCheckedAt(checkedIso);
        setPendingOutboxCount(remaining);
        setIsNetworkOnline(online);
        setSyncStatus(
          remaining > 0 ? "pending_upload" : online ? "local_fallback" : "offline"
        );
        setSyncDetail(
          remaining > 0
            ? `${remaining} antrean pending_upload`
            : online
              ? "Cache Lokal IndexedDB"
              : "Offline · Cache IndexedDB"
        );
        if (initiatedByUser) {
          setSyncNotice({
            type: "info",
            text: "Menggunakan cache IndexedDB terakhir. Anda juga dapat memilih berkas manual dari Drive.",
          });
        }
      } finally {
        syncingRef.current = false;
        setSyncing(false);
        setLoading(false);
      }
    },
    []
  );

  // Boot Local-First: Muat segera dari IndexedDB (non-blocking), lalu auto-sync inkremental via Apps Script (/exec)
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    (async () => {
      const local = await loadLocalHubState();
      if (cancelled) return;

      dataRef.current = local.personnel;
      kaporlapRef.current = local.kaporlap;
      regulationsRef.current = local.regulations;
      dataCountRef.current = local.personnel.length;

      setAuditLog(local.auditLog);
      setPendingOutboxCount(local.outbox.length);

      if (local.meta) {
        setHubRevision(local.meta.revision);
        setLastSyncedAt(local.meta.lastSyncedAt || "");
        setLastCheckedAt(local.meta.lastCheckedAt || local.meta.lastSyncedAt || "");
        setActiveVersionAt(
          local.meta.uploadedAt ||
            local.meta.activePersonnelVersionAt ||
            local.meta.activeRegulationVersionAt ||
            local.meta.lastSyncedAt ||
            ""
        );
        if (local.outbox.length > 0 || local.meta.syncStatus === "pending_upload") {
          setSyncStatus("pending_upload");
          setSyncDetail(`${local.outbox.length || 1} antrean pending_upload`);
        }
      }

      if (local.personnel.length > 0 || local.regulations.length > 0 || local.kaporlap.length > 0) {
        setData(local.personnel);
        setKaporlapList(local.kaporlap);
        setRegulations(local.regulations);
      } else {
        setData([]);
        setKaporlapList([]);
        setRegulations([]);
      }
      setLoading(false);

      // Jalankan Auto-Sync non-blocking setelah cache lokal tampil
      void runAppsScriptDriveSync(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser, runAppsScriptDriveSync]);

  // Pantau status jaringan nyata (navigator.onLine) & picu auto-sync saat online kembali
  useEffect(() => {
    if (!currentUser) return;
    const onOnline = () => {
      setIsNetworkOnline(true);
      void runAppsScriptDriveSync(false);
    };
    const onOffline = () => {
      setIsNetworkOnline(false);
      setSyncStatus("offline");
      setSyncDetail("Offline · Cache IndexedDB");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [currentUser, runAppsScriptDriveSync]);

  useEffect(() => {
    if (kasubdis.isUnlocked && pendingOutboxCount > 0) {
      void flushOutboxIfPossible();
    }
  }, [kasubdis.isUnlocked, pendingOutboxCount, flushOutboxIfPossible]);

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
        return { ok: false, error: "Akses Administrator belum dibuka." };
      }

      // Perbarui IndexedDB lokal lebih dulu dengan Coalesce Non-Destructive (Master Perwira/Bata saling melengkapi)
      const map = new Map<string, LocalPersonnelRecord>();
      let addedCount = 0;
      let updatedCount = 0;
      for (const p of data) {
        const cat = p.kategori || inferPersonnelCategory(p.PANGKAT);
        if (params.mode === "replace" && cat === params.category) continue;
        map.set(normalizeNrp(p.NRP), p);
      }
      for (const rec of params.records) {
        const nrpKey = normalizeNrp(rec.NRP);
        if (!nrpKey) continue;
        const existing = map.get(nrpKey);
        if (existing) updatedCount += 1;
        else addedCount += 1;
        const merged = mergeNormalizedPersonnel(existing, rec, {
          categoryHint: params.category,
          sourceLabel: params.sourceFileName || `Master ${params.category}`,
          updatedBy: "Administrator",
        });
        if (merged) {
          map.set(nrpKey, merged as LocalPersonnelRecord);
        }
      }
      const nextLocal = Array.from(map.values());
      setData(nextLocal);
      await saveLocalPersonnel(nextLocal);

      const auditEntry = await appendLocalAuditEntry({
        category: "Data",
        targetId: params.category,
        action: `IMPOR_${params.mode.toUpperCase()}`,
        summary: `Impor ${params.sourceFileName || params.category}: +${addedCount} baru, ${updatedCount} diperbarui`,
        actor: "Administrator",
      });
      setAuditLog((prev) => [auditEntry, ...prev].slice(0, 200));

      const pushRes = await pushAllPersonnelToFirestore(nextLocal, "Administrator");
      if (!pushRes.ok) {
        await enqueueOutboxMutation({
          op: "personnel_import",
          body: { category: params.category, mode: params.mode, count: params.records.length },
          summary: `Impor ${params.category} (${params.records.length} baris)`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(nextLocal.length));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return {
          ok: true,
          summary: `Tersimpan di Mode Lokal Aman (IndexedDB: +${addedCount} baru, ${updatedCount} merge aman, Kaporlap terjaga) & masuk antrean lokal untuk sinkronisasi Firestore.`,
        };
      }

      if (pushRes.meta) {
        setHubRevision(pushRes.meta.revision);
        setLastSyncedAt(pushRes.meta.syncedAt);
        setLastCheckedAt(pushRes.meta.syncedAt);
        await touchLocalCheckTimestamp(nextLocal.length, pushRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return {
        ok: true,
        summary: `Berhasil: +${addedCount} baru, ${updatedCount} diperbarui (Kaporlap tetap terjaga) · Tersinkron ke Firebase Firestore.`,
      };
    },
    [data, kasubdis.isUnlocked]
  );

  const handleApplySmartBatch = useCallback(
    async (payload: SmartBatchCommitPayload) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }
      if (!payload.batches || payload.batches.length === 0) {
        return { ok: false, error: "Tidak ada batch siap simpan." };
      }
      const pass = (payload.passphrase || "").trim();
      if (!pass) {
        return {
          ok: false,
          error: "Masukkan passphrase enkripsi AES-256-GCM sebelum menyimpan ke Drive.",
        };
      }

      const nowIso = new Date().toISOString();
      const compactStamp = nowIso.replace(/[-:T.]/g, "").slice(0, 14);
      const folderId = getStoredDriveFolderId();

      const replaceCategories = new Set<PersonnelCategory>();
      let replaceKaporlap = false;
      let replaceRegs = false;
      if (payload.mode === "replace") {
        for (const b of payload.batches) {
          if (b.category === "perwira" || b.category === "bintara" || b.category === "tamtama") {
            replaceCategories.add(b.category);
          } else if (b.category === "kaporlap") {
            replaceKaporlap = true;
          } else if (b.category === "regulasi") {
            replaceRegs = true;
          }
        }
      }

      // 1. Gabung / Ganti Personel secara terkontrol (Latest-Wins saat mode replace)
      const pMap = new Map<string, LocalPersonnelRecord>();
      for (const p of data) {
        const cat = p.kategori || inferPersonnelCategory(p.PANGKAT);
        if (replaceCategories.has(cat)) continue;
        pMap.set(normalizeNrp(p.NRP), p);
      }

      let persAdded = 0;
      let persUpdated = 0;
      let hasPersonnelBatch = false;

      // 2. Kaporlap
      const kMap = new Map<string, LocalKaporlapRecord>();
      if (!replaceKaporlap) {
        for (const k of kaporlapList) kMap.set(normalizeNrp(k.nrp), k);
      }
      let kapCount = 0;
      let hasKaporlapBatch = false;

      // 3. Regulasi
      const rMap = new Map<string, LocalRegulationDoc>();
      if (!replaceRegs) {
        for (const r of regulations) rMap.set(r.id, r);
      }
      let regCount = 0;
      let hasRegBatch = false;

      for (const batch of payload.batches) {
        if (batch.personnelRecords.length > 0) {
          hasPersonnelBatch = true;
          const catHint = batch.category as PersonnelCategory;
          for (const rec of batch.personnelRecords) {
            const nrpKey = normalizeNrp(rec.NRP);
            if (!nrpKey) continue;
            const prev = pMap.get(nrpKey);
            if (prev) persUpdated++;
            else persAdded++;
            const merged = mergeNormalizedPersonnel(prev, rec, {
              categoryHint: catHint,
              sourceLabel: batch.sourceLabel,
              updatedBy: "Administrator",
            });
            if (merged) {
              pMap.set(nrpKey, {
                ...(merged as LocalPersonnelRecord),
                uploadedAt: nowIso,
              });
            }
          }
        }
        if (batch.kaporlapRecords.length > 0) {
          hasKaporlapBatch = true;
          for (const k of batch.kaporlapRecords) {
            const nrpKey = normalizeNrp(k.nrp);
            if (!nrpKey) continue;
            kMap.set(nrpKey, { ...k, updatedAt: nowIso, updatedBy: "Administrator" });
            kapCount++;
          }
        }
        if (batch.regulationDocs.length > 0) {
          hasRegBatch = true;
          for (const reg of batch.regulationDocs) {
            if (!reg?.id) continue;
            rMap.set(reg.id, {
              ...reg,
              uploadedAt: nowIso,
              updatedAt: nowIso,
              updatedBy: "Administrator",
            });
            regCount++;
          }
        }
      }

      const nextPersonnel = hasPersonnelBatch
        ? Array.from(pMap.values()).map((p) => ({ ...p, uploadedAt: p.uploadedAt || nowIso }))
        : data;
      const nextKaporlap = hasKaporlapBatch ? Array.from(kMap.values()) : kaporlapList;
      const nextRegs = hasRegBatch
        ? Array.from(rMap.values())
            .map((r) => ({ ...r, uploadedAt: r.uploadedAt || nowIso }))
            .sort((a, b) =>
              String(b.effectiveDate || b.tanggalTerbit || "").localeCompare(
                String(a.effectiveDate || a.tanggalTerbit || "")
              )
            )
        : regulations;

      // Perbarui state memori & simpan ke IndexedDB terlebih dahulu (100% Offline-First)
      dataRef.current = nextPersonnel;
      kaporlapRef.current = nextKaporlap;
      regulationsRef.current = nextRegs;
      dataCountRef.current = nextPersonnel.length;
      setData(nextPersonnel);
      setKaporlapList(nextKaporlap);
      setRegulations(nextRegs);
      setActiveVersionAt(nowIso);

      await saveSnapshotToLocalDB({
        personnel: nextPersonnel,
        kaporlap: nextKaporlap,
        regulations: nextRegs,
        revision: Date.now(),
        syncedAt: lastSyncedAt || nowIso,
        uploadedAt: nowIso,
        activePersonnelVersionAt: hasPersonnelBatch || hasKaporlapBatch ? nowIso : undefined,
        activeRegulationVersionAt: hasRegBatch ? nowIso : undefined,
        syncStatus: "pending_upload",
        lastUpdatedBy: "Satu Pintu Input (Administrator)",
      });

      const summaryParts: string[] = [];
      if (hasPersonnelBatch) summaryParts.push(`Personel (+${persAdded} baru, ${persUpdated} diperbarui)`);
      if (hasKaporlapBatch) summaryParts.push(`Kaporlap (${kapCount} data)`);
      if (hasRegBatch) summaryParts.push(`Regulasi (${regCount} dokumen)`);
      const summaryText = `Satu Pintu (${payload.batches.length} sumber): ${summaryParts.join(", ") || "Selesai"}`;

      const auditEntry = await appendLocalAuditEntry({
        category: hasPersonnelBatch ? "Data" : hasKaporlapBatch ? "Kaporlap" : "Regulasi",
        targetId: `satu-pintu-${compactStamp}`,
        action: "SATU_PINTU_ENCRYPT_UPLOAD",
        summary: summaryText,
        actor: "Administrator",
      });
      setAuditLog((prev) => [auditEntry, ...prev].slice(0, 200));

      // Enkripsi sisi klien AES-256-CBC menggunakan CryptoJS dengan IV acak per paket (passphrase hanya di memori)
      interface EncryptedUploadJob {
        category: "personel" | "regulasi";
        replacePrefix: "LEK_MASTER_" | "LEK_REG_";
        payload: CryptoJsEncryptedPayload;
        recordCount: number;
      }
      const uploadJobs: EncryptedUploadJob[] = [];

      try {
        const PERSONNEL_CHUNK_SIZE = 800;

        if (hasPersonnelBatch || hasKaporlapBatch) {
          const persChunks: typeof nextPersonnel[] = [];
          if (nextPersonnel.length === 0) {
            persChunks.push([]);
          } else {
            for (let i = 0; i < nextPersonnel.length; i += PERSONNEL_CHUNK_SIZE) {
              persChunks.push(nextPersonnel.slice(i, i + PERSONNEL_CHUNK_SIZE));
            }
          }

          const totalParts = persChunks.length;
          for (let idx = 0; idx < totalParts; idx++) {
            const chunk = persChunks[idx];
            const isFirstPart = idx === 0;
            const fileName =
              totalParts > 1
                ? `LEK_MASTER_${compactStamp}_PART${idx + 1}OF${totalParts}.enc`
                : `LEK_MASTER_${compactStamp}.enc`;

            const personnelPkg = {
              format: "diskomlekau_vault_aes256cbc_v1",
              category: "personel",
              batchId: `LEK_MASTER_${compactStamp}`,
              partIndex: idx + 1,
              totalParts,
              uploadedAt: nowIso,
              exportedAt: nowIso,
              driveFolderId: folderId,
              collections: {
                [COLLECTIONS.MASTER_PERWIRA]: chunk,
                [COLLECTIONS.KAPORLAP]: isFirstPart ? nextKaporlap : [],
              },
              meta: {
                uploadedAt: nowIso,
                totalPersonnel: nextPersonnel.length,
                chunkPersonnel: chunk.length,
                totalKaporlap: isFirstPart ? nextKaporlap.length : 0,
                partIndex: idx + 1,
                totalParts,
              },
            };

            const encryptedPers = await encryptWithCryptoJsAes256CbcAsync({
              fileName,
              mimeType: "application/json",
              data: personnelPkg,
              passphrase: pass,
            });
            uploadJobs.push({
              category: "personel",
              replacePrefix: "LEK_MASTER_",
              payload: encryptedPers,
              recordCount: chunk.length,
            });
          }
        }

        if (hasRegBatch) {
          const regPkg = {
            format: "diskomlekau_vault_aes256cbc_v1",
            category: "regulasi",
            uploadedAt: nowIso,
            exportedAt: nowIso,
            driveFolderId: folderId,
            collections: {
              [COLLECTIONS.REGULATIONS]: nextRegs,
            },
            meta: {
              uploadedAt: nowIso,
              totalRegulations: nextRegs.length,
            },
          };
          const encryptedReg = await encryptWithCryptoJsAes256CbcAsync({
            fileName: `LEK_REG_${compactStamp}.enc`,
            mimeType: "application/json",
            data: regPkg,
            passphrase: pass,
          });
          uploadJobs.push({
            category: "regulasi",
            replacePrefix: "LEK_REG_",
            payload: encryptedReg,
            recordCount: nextRegs.length,
          });
        }
      } catch (encErr: any) {
        const errMsg =
          encErr instanceof Error
            ? encErr.message
            : "Proses enkripsi CryptoJS AES-256-CBC gagal.";
        console.error("[Satu Pintu Encryption Error]", encErr);
        setSyncNotice({
          type: "warning",
          text: `Upload dibatalkan — ${errMsg}`,
        });
        return {
          ok: false,
          error: errMsg,
        };
      }

      const online = typeof navigator !== "undefined" ? navigator.onLine : true;
      setIsNetworkOnline(online);

      const uploadedNames: string[] = [];
      const queuedNames: string[] = [];
      const uploadErrors: string[] = [];
      const manifest = await loadDriveFileManifest();

      for (const job of uploadJobs) {
        if (!online) {
          await enqueueDriveUploadOutbox({
            body: {
              category: job.category,
              replacePrefix: job.replacePrefix,
              fileName: job.payload.fileName,
              mimeType: job.payload.mimeType,
              iv: job.payload.iv,
              encryptedData: job.payload.encryptedData,
              compression: job.payload.compression,
              uploadedAt: nowIso,
              syncStatus: "pending_upload",
              recordCount: job.recordCount,
              folderId,
            },
            summary: `Upload terenkripsi ${job.payload.fileName} (${job.recordCount} entitas)`,
          });
          queuedNames.push(job.payload.fileName);
          continue;
        }

        const upRes = await uploadEncryptedPackageToAppsScript({
          folderId,
          payload: {
            fileName: job.payload.fileName,
            mimeType: job.payload.mimeType,
            iv: job.payload.iv,
            encryptedData: job.payload.encryptedData,
            compression: job.payload.compression,
            replacePrefix: job.replacePrefix,
            folderId,
          },
        });

        if (upRes.ok) {
          uploadedNames.push(job.payload.fileName);
          const currentBatchPrefix = `${job.replacePrefix}${compactStamp}`;
          for (const [mId, mRec] of Object.entries(manifest)) {
            const existingName = String(mRec?.name || "");
            if (
              existingName.startsWith(job.replacePrefix) &&
              !existingName.startsWith(currentBatchPrefix)
            ) {
              delete manifest[mId];
            }
          }
          if (upRes.fileId) {
            manifest[upRes.fileId] = {
              id: upRes.fileId,
              name: upRes.name || job.payload.fileName,
              mimeType: job.payload.mimeType,
              modifiedTime: upRes.modifiedTime || nowIso,
              uploadedAt: nowIso,
              lastSyncedAt: nowIso,
              classification: job.category,
            };
          }
        } else {
          const reason = upRes.reason || "Server Apps Script gagal menyimpan file terenkripsi.";
          console.error(`[Satu Pintu Upload Error] ${job.payload.fileName}:`, reason);
          await enqueueDriveUploadOutbox({
            body: {
              category: job.category,
              replacePrefix: job.replacePrefix,
              fileName: job.payload.fileName,
              mimeType: job.payload.mimeType,
              iv: job.payload.iv,
              encryptedData: job.payload.encryptedData,
              compression: job.payload.compression,
              uploadedAt: nowIso,
              syncStatus: "pending_upload",
              recordCount: job.recordCount,
              folderId,
            },
            summary: `Antre ulang ${job.payload.fileName} (${job.recordCount} entitas)`,
          });
          queuedNames.push(job.payload.fileName);
          uploadErrors.push(`${job.payload.fileName}: ${reason}`);
        }
      }

      if (uploadedNames.length > 0) {
        await saveDriveFileManifest(manifest);
      }

      const outboxCnt = await getOutboxCount();
      setPendingOutboxCount(outboxCnt);

      if (uploadErrors.length > 0) {
        const errorText = uploadErrors.join(" | ");
        await updateHubMetaFields({
          uploadedAt: nowIso,
          lastCheckedAt: nowIso,
          syncStatus: "pending_upload",
        });
        setLastCheckedAt(nowIso);
        setSyncStatus("pending_upload");
        setSyncDetail(`Upload Drive Gagal (${outboxCnt} antrean)`);
        setSyncNotice({
          type: "warning",
          text: `Data lokal tersimpan di IndexedDB, namun unggah ke Google Drive GAGAL: ${errorText}`,
        });
        return {
          ok: false,
          error: `Data tersimpan di IndexedDB (${summaryText}), tetapi unggah ke Google Drive GAGAL: ${errorText}`,
        };
      }

      if (queuedNames.length > 0 || outboxCnt > 0) {
        await updateHubMetaFields({
          uploadedAt: nowIso,
          lastCheckedAt: nowIso,
          syncStatus: "pending_upload",
        });
        setLastCheckedAt(nowIso);
        setSyncStatus(online ? "pending_upload" : "offline");
        setSyncDetail(`${outboxCnt || queuedNames.length} antrean pending_upload`);
        setSyncNotice({
          type: "info",
          text: `${summaryText} tersimpan di IndexedDB (pending_upload: ${queuedNames.join(", ")}). Akan otomatis diunggah ke Google Drive saat koneksi kembali online.`,
        });
        return {
          ok: true,
          summary: `${summaryText} · Perangkat offline — tersimpan di IndexedDB dengan status pending_upload (${queuedNames.join(", ")}) dan akan dikirim otomatis saat online.`,
        };
      }

      await updateHubMetaFields({
        uploadedAt: nowIso,
        lastSyncedAt: nowIso,
        lastCheckedAt: nowIso,
        syncStatus: "synced",
      });
      setLastSyncedAt(nowIso);
      setLastCheckedAt(nowIso);
      setSyncStatus("synced");
      setSyncDetail("Versi Terbaru Aktif (Sync OK)");
      setSyncNotice({
        type: "success",
        text: `${summaryText} · Paket terenkripsi AES-256-CBC (${uploadedNames.join(", ")}) berhasil diunggah ke Google Drive.`,
      });
      return {
        ok: true,
        summary: `${summaryText} · Terenkripsi AES-256-CBC (${uploadedNames.join(", ")}) & berhasil diunggah ke Google Drive.`,
      };
    },
    [kasubdis.isUnlocked, data, kaporlapList, regulations, lastSyncedAt]
  );

  const handleSaveSinglePersonnel = useCallback(
    async (record: LocalPersonnelRecord) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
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
        updatedBy: "Administrator",
      };
      const nextList = [nextRec, ...data.filter((p) => p.NRP !== nrp)];
      setData(nextList);
      await saveLocalPersonnel(nextList);

      const fsRes = await upsertSinglePersonnelToFirestore(nextRec, nextList);
      if (!fsRes.ok) {
        await enqueueOutboxMutation({
          op: "personnel_upsert",
          body: nextRec,
          summary: `Edit personel NRP ${nrp}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(nextList.length));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return {
          ok: true,
          summary: `Data ${nextRec.PANGKAT} ${nextRec.NAMA} (NRP ${nrp}) disimpan di Mode Lokal Aman (IndexedDB) & masuk antrean lokal.`,
        };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
        await touchLocalCheckTimestamp(nextList.length, fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return {
        ok: true,
        summary: `Data ${nextRec.PANGKAT} ${nextRec.NAMA} (NRP ${nrp}) disimpan & disinkronkan ke Firestore.`,
      };
    },
    [data, kasubdis.isUnlocked]
  );

  const handleSaveKaporlap = useCallback(
    async (record: KaporlapRecord) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }
      const nextItem: LocalKaporlapRecord = {
        ...record,
        updatedAt: new Date().toISOString(),
        updatedBy: "Administrator",
      };
      const nextList = [nextItem, ...kaporlapList.filter((k) => k.nrp !== record.nrp)];
      setKaporlapList(nextList);
      await saveLocalKaporlap(nextList);

      const fsRes = await upsertKaporlapToFirestore(nextItem, nextList.length);
      if (!fsRes.ok) {
        await enqueueOutboxMutation({
          op: "kaporlap_upsert",
          body: nextItem,
          summary: `Kaporlap NRP ${record.nrp}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return { ok: true };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
        await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return { ok: true };
    },
    [kasubdis.isUnlocked, kaporlapList]
  );

  const handleDeleteKaporlap = useCallback(
    async (nrp: string) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }
      const nextList = kaporlapList.filter((k) => k.nrp !== nrp);
      setKaporlapList(nextList);
      await saveLocalKaporlap(nextList);

      const fsRes = await deleteKaporlapFromFirestore(nrp, nextList.length);
      if (!fsRes.ok) {
        await enqueueOutboxMutation({
          op: "kaporlap_delete",
          body: { nrp },
          summary: `Hapus Kaporlap NRP ${nrp}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return { ok: true };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
        await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return { ok: true };
    },
    [kasubdis.isUnlocked, kaporlapList]
  );

  const handleSaveRegulation = useCallback(
    async (doc: Partial<LocalRegulationDoc> & { replaceOldId?: string }) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }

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
        lampiranMime: doc.lampiranMime,
        lampiranDataUrl: doc.lampiranDataUrl,
        replacedById: doc.replacedById,
        isSeedData: false,
        updatedAt: now,
        updatedBy: "Administrator",
      };
      const updatedList = regulations.map((r) =>
        doc.replaceOldId && r.id === doc.replaceOldId
          ? { ...r, status: "Dicabut" as const, replacedById: fallbackId, updatedAt: now }
          : r
      );
      const merged = [localDoc, ...updatedList.filter((r) => r.id !== fallbackId)];
      setRegulations(merged);
      await saveLocalRegulations(merged);

      const fsRes = await upsertRegulationToFirestore(localDoc, doc.replaceOldId, merged.length);
      if (!fsRes.ok) {
        await enqueueOutboxMutation({
          op: "regulation_upsert",
          body: { ...localDoc, replaceOldId: doc.replaceOldId },
          summary: `Regulasi ${localDoc.nomorDokumen}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return { ok: true };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
        await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return { ok: true };
    },
    [kasubdis.isUnlocked, regulations]
  );

  const handleDeleteRegulation = useCallback(
    async (id: string) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }
      const nextList = regulations.filter((r) => r.id !== id);
      setRegulations(nextList);
      await saveLocalRegulations(nextList);

      const fsRes = await deleteRegulationFromFirestore(id, nextList.length);
      if (!fsRes.ok) {
        await enqueueOutboxMutation({
          op: "regulation_delete",
          body: { id },
          summary: `Hapus regulasi ${id}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return { ok: true };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
        await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return { ok: true };
    },
    [kasubdis.isUnlocked, regulations]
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
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }

      let finalPersonnel = data;
      if (pkg.personnel.length > 0 || mode === "replace") {
        if (mode === "replace") {
          finalPersonnel = normalizePersonnelList(pkg.personnel, {
            sourceLabel: "Restore Backup",
          }) as LocalPersonnelRecord[];
        } else {
          const map = new Map<string, LocalPersonnelRecord>();
          for (const p of data) map.set(normalizeNrp(p.NRP), p);
          for (const p of pkg.personnel) {
            const key = normalizeNrp(p.NRP);
            if (!key) continue;
            const merged = mergeNormalizedPersonnel(map.get(key), p, {
              sourceLabel: "Restore Backup",
              updatedBy: "Administrator",
            });
            if (merged) map.set(key, merged as LocalPersonnelRecord);
          }
          finalPersonnel = Array.from(map.values());
        }
        setData(finalPersonnel);
        await saveLocalPersonnel(finalPersonnel);
      }

      let finalKaporlap = kaporlapList;
      if (pkg.kaporlap.length > 0 || mode === "replace") {
        if (mode === "replace") {
          finalKaporlap = pkg.kaporlap;
        } else {
          const map = new Map<string, LocalKaporlapRecord>();
          for (const k of kaporlapList) map.set(k.nrp, k);
          for (const k of pkg.kaporlap) map.set(k.nrp, k);
          finalKaporlap = Array.from(map.values());
        }
        setKaporlapList(finalKaporlap);
        await saveLocalKaporlap(finalKaporlap);
      }

      let finalRegs = regulations;
      if (pkg.regulations.length > 0 || mode === "replace") {
        if (mode === "replace") {
          finalRegs = pkg.regulations;
        } else {
          const map = new Map<string, LocalRegulationDoc>();
          for (const r of regulations) map.set(r.id, r);
          for (const r of pkg.regulations) map.set(r.id, r);
          finalRegs = Array.from(map.values());
        }
        setRegulations(finalRegs);
        await saveLocalRegulations(finalRegs);
      }

      const fsRes = await restoreBackupToFirestore({
        mode,
        personnel: finalPersonnel,
        kaporlap: finalKaporlap,
        regulations: finalRegs,
      });

      if (!fsRes.ok) {
        await enqueueOutboxMutation({
          op: "restore_backup",
          body: { mode },
          summary: `Restore backup (${mode})`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(finalPersonnel.length));
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return {
          ok: true,
          summary: `Backup dipulihkan ke Mode Lokal Aman IndexedDB (${pkg.personnel.length} personel, ${pkg.kaporlap.length} Kaporlap, ${pkg.regulations.length} regulasi) & masuk antrean lokal.`,
        };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
        await touchLocalCheckTimestamp(finalPersonnel.length, fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return {
        ok: true,
        summary: `Backup berhasil dipulihkan & disinkronkan ke Firestore (${pkg.personnel.length} personel, ${pkg.kaporlap.length} Kaporlap, ${pkg.regulations.length} regulasi).`,
      };
    },
    [kasubdis.isUnlocked, data, kaporlapList, regulations]
  );

  const handleClearRegulations = useCallback(async () => {
    if (!kasubdis.isUnlocked) {
      return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
    }

    const removed = regulations.length;
    setRegulations([]);
    await clearLocalRegulationsDB();

    const fsRes = await clearRegulationsInFirestore();
    if (!fsRes.ok) {
      await enqueueOutboxMutation({
        op: "regulations_clear",
        body: {},
        summary: "Kosongkan pustaka regulasi",
      });
      setPendingOutboxCount(await getOutboxCount());
      setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
      setSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
      );
      return {
        ok: true,
        summary: `Pustaka regulasi lokal dikosongkan (${removed} dokumen). Master Personel & Kaporlap tetap aman · Mode Lokal Aman (antrean lokal).`,
      };
    }

    if (fsRes.meta) {
      setHubRevision(fsRes.meta.revision);
      setLastSyncedAt(fsRes.meta.syncedAt);
      setLastCheckedAt(fsRes.meta.syncedAt);
      await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
    }
    setSyncStatus("synced");
    return {
      ok: true,
      summary: `Pustaka regulasi dikosongkan (${removed} dokumen) & disinkronkan ke Firestore. Master Personel & Kaporlap tetap aman.`,
    };
  }, [kasubdis.isUnlocked, regulations.length]);

  const handleResetLocalCache = useCallback(
    async (options: { includePersonnelAndKaporlap: boolean }) => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }
      const includeMaster = options.includePersonnelAndKaporlap === true;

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

      const fsRes = await resetCacheInFirestore({
        clearRegulations: true,
        clearPersonnel: includeMaster,
        clearKaporlap: includeMaster,
      });

      if (!fsRes.ok) {
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
        );
        return {
          ok: true,
          summary: includeMaster
            ? "Cache & IndexedDB lokal (termasuk personel & Kaporlap) telah dibersihkan · Mode Lokal Aman."
            : "Cache lokal, regulasi, antrean offline, dan log audit lokal telah dibersihkan. Master Personel & Kaporlap tetap aman · Mode Lokal Aman.",
        };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        setLastSyncedAt(fsRes.meta.syncedAt);
        setLastCheckedAt(fsRes.meta.syncedAt);
      }
      setSyncStatus("synced");
      return {
        ok: true,
        summary: includeMaster
          ? "Cache, regulasi, personel, dan Kaporlap berhasil direset pada IndexedDB & Firestore."
          : "Cache lokal, regulasi, antrean sinkronisasi, dan log audit berhasil direset. Master Personel & Kaporlap tetap terjaga.",
      };
    },
    [kasubdis.isUnlocked]
  );

  const handlePurgeAllLocalData = useCallback(async () => {
    await purgeAllLocalCollectionsData();
    dataRef.current = [];
    kaporlapRef.current = [];
    regulationsRef.current = [];
    dataCountRef.current = 0;
    setData([]);
    setKaporlapList([]);
    setRegulations([]);
    setAuditLog([]);
    setPendingOutboxCount(0);
    setPendingVaultFiles([]);
    setVaultPassInput("");
    setVaultPassError(null);
    setHubRevision(1);
    setLastSyncedAt("");
    setLastCheckedAt("");
    setActiveVersionAt("");
    const online = typeof navigator !== "undefined" ? navigator.onLine : true;
    setSyncStatus(online ? "local_fallback" : "offline");
    setSyncDetail(online ? "Cache Lokal Bersih (0 Data)" : "Offline · Cache IndexedDB");
    setSyncNotice({
      type: "success",
      text: "Seluruh data lokal & manifest Drive berhasil dikosongkan. Aplikasi siap disinkronkan ulang.",
    });
    return { ok: true, summary: "Seluruh data lokal berhasil dikosongkan." };
  }, []);

  if (!currentUser) {
    return <LoginScreen onLoginSuccess={(u) => setCurrentUser(u)} />;
  }

  const wibClock = formatWibClock(clockNow);
  const greetingText = getTimeGreeting(clockNow);

  return (
    <div className="min-h-screen theme-shell font-sans flex flex-col justify-between overflow-x-hidden">
      {/* Header: Scroll alami di HP, Sticky di Tablet/Desktop */}
      <header className="w-full theme-header text-[var(--theme-text-primary)] border-b shadow-lg md:sticky md:top-0 z-30">
        <div className="max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 pt-3 pb-2.5 space-y-2.5">
          {/* Baris Atas: Logo Swa Bhuwana Paksa + Logo Korps Lek + Judul + Jam WIB + Identitas User */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
              <img
                src="/tni_au.svg?v=12"
                alt="Logo Swa Bhuwana Paksa TNI AU"
                className="w-12 h-13 sm:w-14 sm:h-15 object-contain shrink-0 drop-shadow-[0_2px_10px_rgba(250,204,21,0.38)]"
                referrerPolicy="no-referrer"
              />

              <div className="flex items-center gap-3 min-w-0">
                <div className="min-w-0">
                  <h1 className="text-base sm:text-xl lg:text-2xl font-black tracking-wide uppercase leading-tight text-[var(--theme-text-primary)] truncate">
                    SISTEM INFORMASI PERSONEL
                  </h1>
                  <p
                    className="text-[12px] sm:text-[13px] font-extrabold tracking-wider uppercase leading-snug truncate"
                    style={{ color: "var(--theme-brand-title)" }}
                  >
                    KORPS ELEKTRONIKA (LEK) TNI ANGKATAN UDARA
                  </p>
                </div>

                <div
                  className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-full overflow-hidden bg-[#030712] border flex items-center justify-center shadow-[0_2px_10px_rgba(250,204,21,0.28)]"
                  style={{ borderColor: "var(--theme-logo-border)" }}
                >
                  <img
                    src="/assets/aistudio/1794622160588_bf320b0e-picsay__1__166e4b0f.png"
                    alt="Logo Petir Korps Elektronika"
                    className="w-full h-full object-cover scale-[1.08]"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            </div>

            {/* Jam WIB + Identitas Pejabat / Administrator */}
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3">
              <div className="text-left sm:text-right shrink-0">
                <div className="text-lg sm:text-xl font-black font-mono tracking-tight text-[var(--theme-text-primary)] tabular-nums leading-none">
                  {wibClock.time}
                </div>
                <div className="text-[12px] font-medium text-[var(--theme-text-muted)] mt-1 tabular-nums">
                  {wibClock.dateLabel}
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3.5 py-2 min-w-0 max-w-full">
                <div className="w-9 h-9 rounded-full border border-[var(--theme-accent-border)]/45 bg-[var(--theme-accent-soft)] flex items-center justify-center shrink-0">
                  {kasubdis.isUnlocked ? (
                    <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <KeyRound className="w-4 h-4 text-[var(--theme-brand-title)]" />
                  )}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[11px] font-semibold text-[var(--theme-text-muted)]">
                    {greetingText},
                  </div>
                  <div className="text-[13px] sm:text-[14px] font-extrabold text-[var(--theme-text-primary)] truncate">
                    {currentUser.pangkatNama}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--theme-text-secondary)] truncate tabular-nums">
                    NRP {currentUser.nrp}
                    {kasubdis.isUnlocked ? (
                      <span className="text-emerald-300 font-bold"> · Administrator Aktif</span>
                    ) : (
                      <span className="text-amber-300 font-semibold"> · Mode Baca</span>
                    )}
                    {kasubdis.isUnlocked && kasubdis.firebaseAdmin.email && (
                      <span className="text-[var(--theme-accent-soft-text)]"> · {kasubdis.firebaseAdmin.email}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Baris Utilitas: Tema, Ukuran Teks, Hak Akses Administrator & Update Data */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--theme-card-border)]/70">
            <div className="flex flex-wrap items-center gap-2">
              <ThemeSwitcher theme={theme} onChangeTheme={setTheme} />

              {/* Toggle Ukuran Teks */}
              <div
                className="inline-flex items-center bg-[var(--theme-inset-bg)] border border-[var(--theme-card-border)] rounded-lg p-1 gap-1"
                role="group"
                aria-label="Pilih ukuran teks"
              >
                <span className="px-2 text-[var(--theme-text-secondary)] flex items-center" aria-hidden="true">
                  <Type className="w-4 h-4" />
                </span>
                {(["100", "115", "130"] as FontScale[]).map((scale) => (
                  <button
                    key={scale}
                    id={`btn-font-scale-${scale}`}
                    type="button"
                    onClick={() => setFontScale(scale)}
                    aria-pressed={fontScale === scale}
                    className={`min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 text-[14px] font-bold cursor-pointer whitespace-nowrap tabular-nums ${
                      fontScale === scale
                        ? "btn-level-2-active"
                        : "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-card-bg)]"
                    }`}
                  >
                    {scale}%
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Label Versi Aktif (Latest-Wins) + Status Pending Upload */}
              <span
                id="header-active-version-badge"
                className={`min-h-[44px] px-3 rounded-xl border text-[12.5px] sm:text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums ${
                  syncStatus === "pending_upload" || pendingOutboxCount > 0
                    ? "border-amber-500/50 bg-amber-950/35 text-amber-200"
                    : activeVersionAt
                      ? "border-sky-500/40 bg-sky-950/30 text-sky-200"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-muted)]"
                }`}
                title="Versi data aktif berdasarkan waktu unggahan terakhir (aturan Latest-Wins)"
              >
                <Database className="w-4 h-4 shrink-0 text-sky-400" />
                <span>
                  Versi Aktif:{" "}
                  {activeVersionAt ? formatIndonesianTimestamp(activeVersionAt) : "Belum ada data"}
                </span>
                {(syncStatus === "pending_upload" || pendingOutboxCount > 0) && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-[11px] font-extrabold text-amber-200">
                    pending_upload
                  </span>
                )}
              </span>

              {/* Badge Status Peran Ringkas di Header */}
              <span
                id="header-role-status-badge"
                className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  kasubdis.isUnlocked
                    ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
                    : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)]"
                }`}
              >
                {kasubdis.isUnlocked ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span>{kasubdis.isUnlocked ? "Administrator Aktif" : "Mode Baca"}</span>
              </span>

              {/* Tombol Masuk Administrator / Keluar & Kunci */}
              {kasubdis.isUnlocked ? (
                <>
                  <button
                    id="btn-kasubdis-access"
                    type="button"
                    onClick={() => setShowKasubdisModal(true)}
                    className="min-h-[48px] px-3.5 rounded-xl text-[14px] font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap border bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 transition-colors"
                  >
                    <Unlock className="w-4 h-4 shrink-0" />
                    <span>Panel Admin</span>
                  </button>
                  <button
                    id="btn-header-lock-admin"
                    type="button"
                    onClick={() => void kasubdis.lock(false, true)}
                    className="min-h-[48px] px-3.5 rounded-xl text-[14px] font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap border bg-amber-600/20 hover:bg-amber-600/35 text-amber-200 border-amber-500/50 transition-colors"
                    title="Kunci sesi tulis dan bersihkan status Administrator di memori"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Keluar / Kunci</span>
                  </button>
                </>
              ) : (
                <button
                  id="btn-kasubdis-access"
                  type="button"
                  onClick={() => setShowKasubdisModal(true)}
                  className="min-h-[48px] px-4 rounded-xl text-[14px] sm:text-[15px] font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap border bg-[var(--theme-inset-bg)] hover:bg-[var(--theme-card-bg)] text-amber-300 border-amber-500/50 transition-colors"
                >
                  <Lock className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>Masuk Administrator</span>
                </button>
              )}

              {/* Tombol Update Data & Regulasi (Langsung Satu Pintu Input Terenkripsi) */}
              <button
                id="btn-open-update-hub"
                type="button"
                disabled={!kasubdis.isUnlocked}
                onClick={() => {
                  if (!kasubdis.isUnlocked) return;
                  openUpdateTarget("smart");
                }}
                aria-haspopup="dialog"
                aria-expanded={showUpdateDataModal}
                title={
                  kasubdis.isUnlocked
                    ? "Buka Satu Pintu Input (Personel & Regulasi sekaligus + Enkripsi AES-256-GCM ke Google Drive)"
                    : "Terkunci di Mode Baca — Masuk sebagai Administrator untuk membuka menu tulis"
                }
                className="min-h-[48px] px-4 btn-level-1 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2 text-[14px] sm:text-[15px] font-bold whitespace-nowrap shrink-0"
              >
                {kasubdis.isUnlocked ? (
                  <Upload className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                )}
                <span>Update Data &amp; Regulasi</span>
                <ChevronDown className="w-4 h-4 shrink-0" />
              </button>

              {/* Tombol Aksi Google Drive Utama: Buka Folder Drive */}
              <a
                id="btn-header-open-drive"
                href="https://drive.google.com/drive/folders/1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-3.5 sm:px-4 rounded-xl text-[14px] sm:text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap border bg-[var(--theme-inset-bg)] hover:bg-[var(--theme-card-bg)] text-sky-400 border-sky-500/40 transition-colors shadow-sm"
                title="Buka Folder Google Drive Resmi Korps Elektronika (1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp)"
              >
                <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
                <span className="hidden sm:inline">Buka Folder Drive</span>
                <span className="sm:hidden">Drive</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>

              {/* Tombol Aksi Google Drive Utama: Muat & Analisis dari Drive */}
              <button
                id="btn-header-drive-reader"
                type="button"
                onClick={() => setShowDriveReaderModal(true)}
                className="min-h-[48px] px-3.5 sm:px-4 rounded-xl text-[14px] sm:text-[15px] font-extrabold flex items-center gap-2 cursor-pointer whitespace-nowrap border bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white border-sky-400 shadow-md transition-all active:scale-95"
                title="Muat & pilah data personel + regulasi langsung dari Folder Google Drive (.lekenc / Excel / CSV / Word / PDF / Gambar)"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Muat &amp; Analisis dari Drive</span>
              </button>

              {/* Tombol Reset / Kosongkan Memori HP */}
              <button
                id="btn-header-purge-local"
                type="button"
                onClick={() => setShowResetConfirmModal(true)}
                className="min-h-[48px] px-3 sm:px-3.5 rounded-xl text-[13px] sm:text-[14px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap border bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30 transition-colors"
                title="Kosongkan seluruh data lokal di HP (kembali ke 0 data untuk HP super ringan)"
              >
                <Trash2 className="w-4 h-4 shrink-0 text-rose-400" />
                <span className="hidden sm:inline">Kosongkan Memori HP</span>
                <span className="sm:hidden">Reset HP</span>
              </button>

              <PWAInstallButton />

              <button
                id="btn-logout-officer"
                type="button"
                onClick={() => void handleLogout()}
                className="min-h-[48px] px-3.5 sm:px-4 btn-level-2-inactive cursor-pointer flex items-center gap-2 text-[14px] sm:text-[15px] font-bold whitespace-nowrap"
                title="Keluar dari sistem"
              >
                <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Body Stage */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-3 sm:px-5 lg:px-6 py-4 space-y-4">
        {/* Panel HUD Sapaan, Status Mode Lokal Aman & Pencarian Anti-Jepit */}
        <PersonnelSearchAndSync
          onSearchSubmit={handleGlobalSearchSubmit}
          onResetSearch={handleGlobalSearchReset}
          activeQuery={globalSearchQuery}
          onSyncNow={() => runAppsScriptDriveSync(true)}
          totalPersonnel={data.length}
          lastSyncedAt={lastSyncedAt}
          lastCheckedAt={lastCheckedAt}
          activeVersionAt={activeVersionAt}
          isSyncing={syncing}
          pendingOutboxCount={pendingOutboxCount}
          isPendingUpload={syncStatus === "pending_upload" || pendingOutboxCount > 0}
          isNetworkOnline={isNetworkOnline}
          syncStatus={syncStatus}
          syncDetail={syncDetail}
          syncNotice={syncNotice}
          onDismissSyncNotice={() => setSyncNotice(null)}
          onOpenLocalJsonTransfer={() => {
            setUpdateDataInitialSection("backup");
            setShowUpdateDataModal(true);
          }}
          onOpenManualDriveReader={() => setShowDriveReaderModal(true)}
          fontScale={Number(fontScale) / 100}
          greetingTitle={greetingText}
          userLabel={currentUser.pangkatNama}
          isAdminUnlocked={kasubdis.isUnlocked}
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
            id="tab-analisis-cerdas"
            type="button"
            onClick={() => setActiveTab("analisis_cerdas")}
            className={`min-h-[52px] px-4 text-[15px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "analisis_cerdas" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Sparkles className="w-5 h-5 text-sky-400" />
            <span>Analisis Cerdas</span>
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

        {/* Loading State hanya jika sedang memuat awal */}
        {loading && data.length === 0 ? (
          <div className="h-80 flex flex-col items-center justify-center gap-4 bg-zinc-900 p-6 rounded-2xl border border-zinc-800 shadow-xl">
            <RefreshCw className="w-10 h-10 text-sky-400 animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-[17px] font-bold text-white">Membuka Penyimpanan Lokal Aman...</p>
              <p className="text-[15px] text-zinc-300">
                Memeriksa IndexedDB perangkat...
              </p>
            </div>
          </div>
        ) : !loading && data.length === 0 && activeTab === "eksisting" ? (
          <div className="flex flex-col items-center justify-center text-center p-8 sm:p-12 rounded-3xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-xl space-y-6 max-w-3xl mx-auto my-6 animate-fade-in">
            <div className="w-20 h-20 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shadow-inner">
              <FolderOpen className="w-10 h-10" />
            </div>
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl sm:text-3xl font-black text-[var(--theme-text-primary)]">
                Aplikasi Super Ringan (Drive-Only Smart Analyzer)
              </h2>
              <p className="text-[15px] sm:text-[16px] text-[var(--theme-text-muted)] leading-relaxed">
                Penyimpanan lokal perangkat dalam kondisi bersih (<strong>0 Personel &amp; 0 Regulasi</strong>) agar memori HP tetap enteng. Pilih banyak berkas sekaligus dari Folder Google Drive resmi Korps Elektronika untuk dipilah dan dianalisis otomatis.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto pt-2">
              <a
                id="btn-zero-open-drive"
                href="https://drive.google.com/drive/folders/1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-[52px] px-6 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-extrabold text-[15px] flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-transform active:scale-95"
              >
                <FolderOpen className="w-5 h-5 shrink-0" />
                <span>Buka Folder Drive</span>
                <ExternalLink className="w-4 h-4 opacity-80" />
              </a>

              <button
                id="btn-zero-drive-reader"
                type="button"
                onClick={() => setShowDriveReaderModal(true)}
                className="w-full sm:w-auto min-h-[52px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[15px] flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-transform active:scale-95"
              >
                <Sparkles className="w-5 h-5 shrink-0" />
                <span>Muat &amp; Analisis dari Drive</span>
              </button>
            </div>

            <div className="pt-4 border-t border-[var(--theme-card-border)]/60 text-[13px] text-[var(--theme-text-muted)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Mendukung Brankas .lekenc (AES-256-GCM), Excel/CSV, Word (.docx), PDF, JPG/PNG, &amp; Pagination 25 baris/halaman.</span>
            </div>
          </div>
        ) : activeTab === "eksisting" ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start animate-fade-in">
            <div className="md:col-span-7 xl:col-span-8 space-y-3 min-w-0" id="personnel-table-section">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--theme-card-border)] pb-2">
                <div className="flex items-center gap-2">
                  <Search className="w-5 h-5 text-[var(--theme-accent-soft-text)]" />
                  <h2 className="text-[17px] font-extrabold text-[var(--theme-text-primary)]">
                    Pencarian &amp; Data Personel
                  </h2>
                </div>
                {globalSearchQuery && (
                  <span className="text-[14px] font-semibold text-[var(--theme-accent-soft-text)]">
                    Hasil {globalSearchMode === "nrp" ? "NRP" : "Nama"}: &ldquo;{globalSearchQuery}&rdquo;
                  </span>
                )}
              </div>
              <PersonnelTable
                data={data as Personnel[]}
                kaporlapList={kaporlapList}
                selectedSatrad={selectedSatrad}
                onSelectSatrad={setSelectedSatrad}
                onOpenKaporlap={handleOpenKaporlap}
                onQuickEditPersonnel={handleQuickEditPersonnel}
                externalSearchQuery={globalSearchQuery}
                externalSearchMode={globalSearchMode}
                hideSearchBar={true}
                resultsScrollNonce={searchScrollNonce}
                isAdminUnlocked={kasubdis.isUnlocked}
              />
            </div>

            <div className="md:col-span-5 xl:col-span-4 space-y-3 min-w-0">
              <div className="flex items-center gap-2 border-b border-[var(--theme-card-border)] pb-2">
                <BarChart3 className="w-5 h-5 text-[var(--theme-accent-soft-text)]" />
                <h2 className="text-[17px] font-extrabold text-[var(--theme-text-primary)]">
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
        ) : activeTab === "analisis_cerdas" ? (
          <SmartAnalyzerPanel
            personnel={data as Personnel[]}
            kaporlapList={kaporlapList}
            regulations={regulations}
            isOnline={isNetworkOnline}
            onOpenDriveReader={() => setShowDriveReaderModal(true)}
          />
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

      <AIAssistant
        currentUser={currentUser}
        personnel={data as Personnel[]}
        kaporlapList={kaporlapList}
        regulations={regulations}
      />

      <UpdateHubChooserModal
        isOpen={showUpdateChooser}
        isUnlocked={kasubdis.isUnlocked}
        onClose={() => setShowUpdateChooser(false)}
        onSelectSmartUpload={() => handleSelectUpdateTarget("smart")}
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
        firebaseAuthConfigured={kasubdis.firebaseAuthConfigured}
        firebaseAuthLoading={kasubdis.firebaseAuthLoading}
        firebaseAdmin={kasubdis.firebaseAdmin}
        actor={kasubdis.actor}
        expiresAt={kasubdis.expiresAt}
        auditLog={auditLog}
        redirectLabel={
          pendingUpdateTarget === "smart"
            ? "Smart Auto-Upload (Satu Inputan)"
            : pendingUpdateTarget === "data"
              ? "Update Data / Backup"
              : pendingUpdateTarget === "regulasi"
                ? "Update Regulasi"
                : null
        }
        onUnlockSuccess={handleKasubdisUnlockSuccess}
        onSignInGoogle={kasubdis.signInGoogle}
        onSignInEmail={kasubdis.signInEmail}
        onSignOutFirebase={kasubdis.signOutFirebase}
        onUnlock={kasubdis.unlock}
        onLock={(alsoSignOut) => kasubdis.lock(false, alsoSignOut)}
        onChangePassword={kasubdis.changePassword}
        onSyncDriveNow={() => runAppsScriptDriveSync(true)}
        onPurgeLocalCache={async () => {
          await handlePurgeAllLocalData();
        }}
        isDriveSyncing={syncing}
      />

      <UpdateSumberDataModal
        isOpen={showUpdateDataModal}
        initialSection={updateDataInitialSection}
        initialSingleNrp={quickEditNrp}
        onClose={() => {
          setShowUpdateDataModal(false);
          setQuickEditNrp("");
        }}
        isUnlocked={kasubdis.isUnlocked}
        onRequestUnlock={() => {
          setShowUpdateDataModal(false);
          setPendingUpdateTarget(updateDataInitialSection === "smart" ? "smart" : "data");
          setShowKasubdisModal(true);
        }}
        currentPersonnel={data}
        currentKaporlap={kaporlapList}
        currentRegulations={regulations}
        currentRegulationsCount={regulations.length}
        onApplySmartBatch={handleApplySmartBatch}
        onApplyImport={handleApplyPersonnelImport}
        onSaveSinglePersonnel={handleSaveSinglePersonnel}
        onBuildBackup={handleBuildBackup}
        onRestoreBackup={handleRestoreBackup}
        onClearRegulations={handleClearRegulations}
        onResetLocalCache={handleResetLocalCache}
        onPurgeAllLocalData={handlePurgeAllLocalData}
        onOpenManageRegulations={() => {
          setShowUpdateDataModal(false);
          setShowUpdateRegulasiModal(true);
        }}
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

      <DriveReaderModal
        isOpen={showDriveReaderModal}
        onClose={() => setShowDriveReaderModal(false)}
        existingPersonnel={data}
        existingKaporlap={kaporlapList}
        existingRegulations={regulations}
        onDataLoaded={(result) => {
          const nowIso = new Date().toISOString();
          dataRef.current = result.personnel;
          kaporlapRef.current = result.kaporlap;
          regulationsRef.current = result.regulations;
          dataCountRef.current = result.personnel.length;
          setData(result.personnel);
          setKaporlapList(result.kaporlap);
          setRegulations(result.regulations);
          setSyncNotice({
            type: "success",
            text: result.summary,
          });
          setLastSyncedAt(nowIso);
          setLastCheckedAt(nowIso);
          setActiveVersionAt(nowIso);
          setSyncStatus("synced");
          setSyncDetail("Data dimuat manual (Sync OK)");
          if (result.openAnalyzerAfter) {
            setActiveTab("analisis_cerdas");
          }
        }}
      />

      {/* Modal Passphrase AES-256-GCM In-Memory untuk File .lekenc Hasil Auto-Sync */}
      {pendingVaultFiles.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in"
        >
          <div className="relative w-full max-w-md rounded-2xl border border-emerald-500/40 bg-[var(--theme-card-bg)] p-6 shadow-2xl text-[var(--theme-text-primary)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-[var(--theme-text-primary)]">
                    Dekripsi Brankas Drive (.lekenc)
                  </h3>
                  <p className="text-[13px] text-[var(--theme-text-muted)]">
                    Ditemukan <strong>{pendingVaultFiles.length}</strong> berkas terenkripsi AES-256-GCM dari sinkronisasi Google Drive. Passphrase hanya digunakan di memori dan tidak pernah disimpan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingVaultFiles([]);
                  setVaultPassInput("");
                  setVaultPassError(null);
                }}
                className="p-2 rounded-lg text-[var(--theme-text-muted)] hover:text-white cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3 text-[12.5px] text-[var(--theme-text-secondary)] space-y-1 max-h-28 overflow-y-auto">
              {pendingVaultFiles.map((item) => (
                <div key={item.remoteMeta.id} className="font-mono truncate">
                  • {item.remoteMeta.name}
                </div>
              ))}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!vaultPassInput.trim() || vaultPassBusy) return;
                setVaultPassBusy(true);
                setVaultPassError(null);
                try {
                  const dec = await decryptPendingDriveVaultFiles({
                    pendingFiles: pendingVaultFiles,
                    passphrase: vaultPassInput,
                    existingPersonnel: dataRef.current,
                    existingKaporlap: kaporlapRef.current,
                    existingRegulations: regulationsRef.current,
                  });
                  const nowIso = new Date().toISOString();
                  dataRef.current = dec.personnel;
                  kaporlapRef.current = dec.kaporlap;
                  regulationsRef.current = dec.regulations;
                  dataCountRef.current = dec.personnel.length;
                  setData(dec.personnel);
                  setKaporlapList(dec.kaporlap);
                  setRegulations(dec.regulations);
                  setLastSyncedAt(nowIso);
                  setLastCheckedAt(nowIso);
                  setActiveVersionAt(dec.uploadedAt || nowIso);
                  setPendingOutboxCount(await getOutboxCount());
                  setSyncStatus("synced");
                  setSyncDetail("Versi Terbaru Aktif (Sync OK)");
                  setSyncNotice({ type: "success", text: dec.message });
                  setPendingVaultFiles([]);
                  setVaultPassInput("");
                } catch (err) {
                  setVaultPassError(
                    err instanceof Error
                      ? err.message
                      : "Passphrase tidak cocok atau berkas .lekenc gagal didekripsi."
                  );
                } finally {
                  setVaultPassBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div className="relative">
                <input
                  type={showVaultPass ? "text" : "password"}
                  value={vaultPassInput}
                  onChange={(e) => setVaultPassInput(e.target.value)}
                  placeholder="Masukkan passphrase AES-256-GCM..."
                  autoFocus
                  className="w-full min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] pl-4 pr-11 text-[14.5px] font-semibold text-[var(--theme-text-primary)] focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  onClick={() => setShowVaultPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] hover:text-white cursor-pointer"
                  aria-label={showVaultPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"}
                >
                  {showVaultPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {vaultPassError && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-[13px] font-semibold text-amber-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>{vaultPassError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--theme-card-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setPendingVaultFiles([]);
                    setVaultPassInput("");
                    setVaultPassError(null);
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] font-bold text-[14px] cursor-pointer"
                >
                  Nanti Saja
                </button>
                <button
                  type="submit"
                  disabled={vaultPassBusy || !vaultPassInput.trim()}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-extrabold text-[14px] flex items-center gap-2 cursor-pointer"
                >
                  {vaultPassBusy ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Unlock className="w-4 h-4" />
                  )}
                  <span>{vaultPassBusy ? "Mendekripsi..." : "Dekripsi di Memori"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Kosongkan Memori HP */}
      {showResetConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in"
        >
          <div className="relative w-full max-w-md rounded-2xl border border-rose-500/40 bg-[var(--theme-card-bg)] p-6 shadow-2xl text-[var(--theme-text-primary)] space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-black text-rose-200">
                  Kosongkan Seluruh Data di HP?
                </h3>
                <p className="text-[13.5px] text-[var(--theme-text-secondary)] leading-relaxed">
                  Tindakan ini akan menghapus seluruh data personel, kaporlap, dan regulasi dari penyimpanan lokal (IndexedDB) perangkat ini agar memori HP kembali super ringan (<strong>0 data</strong>).
                </p>
                <p className="text-[12.5px] text-zinc-400 pt-1">
                  Catatan: Berkas di Google Drive resmi Korps Elektronika tetap aman dan tidak akan terhapus.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--theme-card-border)]">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:bg-[var(--theme-card-bg)] text-[var(--theme-text-secondary)] font-bold text-[14px] cursor-pointer transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowResetConfirmModal(false);
                  await handlePurgeAllLocalData();
                }}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[14px] flex items-center gap-2 cursor-pointer shadow-lg transition-transform active:scale-95"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Ya, Kosongkan Memori HP</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showBaganValidasi && (
        <BaganValidasiOrganisasi
          allPersonnel={data as Personnel[]}
          onFilterByUnit={() => {
            setActiveTab("eksisting");
          }}
          onClose={() => setShowBaganValidasi(false)}
        />
      )}

      <footer className="theme-header border-t text-[var(--theme-text-secondary)] py-5 text-center text-[14px] font-medium">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          &copy; {new Date().getFullYear()} Mabesau · Dinas Komunikasi dan Elektronika Angkatan Udara (DISKOMLEKAU)
        </div>
      </footer>
    </div>
  );
}
