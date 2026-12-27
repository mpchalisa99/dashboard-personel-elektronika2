import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import DashboardStats from "./components/DashboardStats";
import PersonnelTable, { type PersonnelViewSnapshot } from "./components/PersonnelTable";
import {
  SearchMode,
  SyncConnectionStatus,
  SyncNoticeMessage,
} from "./components/PersonnelSearchAndSync";
import KaporlapPanel, { KaporlapRecord } from "./components/KaporlapPanel";
import RegulasiPanel from "./components/RegulasiPanel";
import KasubdisAuthModal from "./components/KasubdisAuthModal";
import UpdateSumberDataModal from "./components/UpdateSumberDataModal";
import UpdateRegulasiModal from "./components/UpdateRegulasiModal";
import UpdateHubChooserModal from "./components/UpdateHubChooserModal";
import AIAssistant from "./components/AIAssistant";
import LoginScreen from "./components/LoginScreen";
import PublicGuestView from "./components/PublicGuestView";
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
  RefreshCw,
  Users,
  Building2,
  Star,
  Shirt,
  Lock,
  Unlock,
  ShieldCheck,
  KeyRound,
  FolderOpen,
  ExternalLink,
  Trash2,
  Sparkles,
  X,
  Eye,
  EyeOff,
  AlertCircle,
  Settings,
  CheckCircle2,
  Info,
  AlertTriangle,
  FileText,
  Target,
  FileDown,
  Loader2,
} from "lucide-react";
import BaganValidasiOrganisasi from "./components/BaganValidasiOrganisasi";
import PejabatPatiTable from "./components/PejabatPatiTable";
import DriveReaderModal from "./components/DriveReaderModal";
import SmartAnalyzerPanel from "./components/SmartAnalyzerPanel";
import SettingsDrawer, { SettingsTab } from "./components/SettingsDrawer";
import OrganisasiSatradView from "./components/OrganisasiSatradView";
import PemenuhanSatuanBaruView from "./components/PemenuhanSatuanBaruView";
import { classifySubKorps } from "./utils/personnelNormalizer";
import { purgeAllLocalCollectionsData } from "./utils/localHubDb";
import {
  computePublicAggregateSummary,
  savePublicAggregateSummary,
} from "./utils/publicSummaryCache";
import {
  clearActiveSessionCryptoPassphrase,
  getActiveDriveVaultPassphrase,
  hasActiveSessionCryptoPassphrase,
  setActiveDriveVaultPassphrase,
} from "./utils/localCrypto";
import { useIdleAutoLock, DEFAULT_IDLE_TIMEOUT_MS } from "./hooks/useIdleAutoLock";
import { exportPersonelElektronikaPptx } from "./utils/exportPersonelPptx";
import type { ActiveScreenContext } from "./utils/aiAnalyticsEngine";
import {
  COLLECTIONS,
  encryptWithCryptoJsAes256CbcAsync,
  getStoredDriveFolderId,
  type CryptoJsEncryptedPayload,
} from "./utils/googleDriveVault";
import {
  syncFromAppsScriptBridge,
  syncAccumulatedRegulationsFromDrive,
  uploadRegulationsVaultToGoogleDrive,
  decryptPendingDriveVaultFiles,
  uploadEncryptedPackageToAppsScript,
  type PendingEncryptedDriveFile,
} from "./utils/driveBridgeSync";
import { resolveActiveRegulationsFromDrive } from "./utils/regulationResolver";
import { setActiveBupRuleOverrides } from "./utils/pensionRules";
import { setActiveCriteriaRuleOverrides } from "./utils/criteriaChecker";

type FontScale = "100" | "115" | "130";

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
    // Kunci dekripsi AES-GCM hanya disimpan di RAM.
    // Saat aplikasi dimuat ulang dan RAM kosong, wajib login ulang agar cache terenkripsi aman.
    if (!hasActiveSessionCryptoPassphrase()) {
      return null;
    }
    try {
      const saved = localStorage.getItem("diskomlekau_auth_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const [showLoginGate, setShowLoginGate] = useState<boolean>(false);
  const [isExportingPersonelPptx, setIsExportingPersonelPptx] = useState<boolean>(false);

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
    | "eksisting"
    | "analisis"
    | "organisasi"
    | "pemenuhan_satuan_baru"
    | "pejabat_pati"
    | "kaporlap"
    | "regulasi"
  >("eksisting");
  const [analisisSubTab, setAnalisisSubTab] = useState<"statistik" | "cerdas">("statistik");
  const [orgInitialSubView, setOrgInitialSubView] = useState<"satrad" | "satuan_baru">("satrad");
  const [showSettingsDrawer, setShowSettingsDrawer] = useState<boolean>(false);
  const [settingsActiveTab, setSettingsActiveTab] = useState<SettingsTab>("sync");
  const [globalSearchMode, setGlobalSearchMode] = useState<SearchMode>("name");
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>("");
  const [kaporlapTargetNrp, setKaporlapTargetNrp] = useState<string>("");
  const [selectedSatrad, setSelectedSatrad] = useState<string | null>(null);
  const [selectedKotamaFilter, setSelectedKotamaFilter] = useState<string | null>(null);
  const [selectedKosekUnitFilter, setSelectedKosekUnitFilter] = useState<string | null>(null);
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
  const [personnelViewSnapshot, setPersonnelViewSnapshot] =
    useState<PersonnelViewSnapshot | null>(null);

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
  const regSyncingRef = useRef(false);
  const lastRegSearchSyncAtRef = useRef(0);

  const clearSessionAndMemory = useCallback(
    async (noticeMessage: string | null) => {
      clearActiveSessionCryptoPassphrase();
      await kasubdis.lock(false, true);
      localStorage.removeItem("diskomlekau_auth_user");
      dataRef.current = [];
      kaporlapRef.current = [];
      regulationsRef.current = [];
      dataCountRef.current = 0;
      setData([]);
      setKaporlapList([]);
      setRegulations([]);
      setAuditLog([]);
      setPendingVaultFiles([]);
      setVaultPassInput("");
      setVaultPassError(null);
      setShowSettingsDrawer(false);
      setShowKasubdisModal(false);
      setShowUpdateChooser(false);
      setShowUpdateDataModal(false);
      setShowUpdateRegulasiModal(false);
      setShowDriveReaderModal(false);
      setShowResetConfirmModal(false);
      setShowBaganValidasi(false);
      setLockNotice(noticeMessage);
      setCurrentUser(null);
    },
    [kasubdis]
  );

  const handleLogout = useCallback(async () => {
    setShowLoginGate(false);
    await clearSessionAndMemory(null);
  }, [clearSessionAndMemory]);

  const handleAutoLock = useCallback(() => {
    setShowLoginGate(true);
    void clearSessionAndMemory(
      "Sesi dikunci otomatis karena tidak ada aktivitas selama 10 menit. Silakan masuk kembali."
    );
  }, [clearSessionAndMemory]);

  useIdleAutoLock(Boolean(currentUser), handleAutoLock, DEFAULT_IDLE_TIMEOUT_MS);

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

  // Sinkronisasi khusus dokumen regulasi akumulasi dari Google Drive (doGet)
  const runRegulationDriveSync = useCallback(async (initiatedByUser = false) => {
    if (regSyncingRef.current || syncingRef.current) return;
    regSyncingRef.current = true;
    setSyncing(true);
    try {
      const res = await syncAccumulatedRegulationsFromDrive({
        existingRegulations: regulationsRef.current,
        forceFullResync: initiatedByUser,
        passphrase: getActiveDriveVaultPassphrase(),
      });
      setLastCheckedAt(res.syncedAt);
      if (res.offline) {
        setIsNetworkOnline(false);
      } else {
        setIsNetworkOnline(true);
      }
      if (res.ok) {
        regulationsRef.current = res.regulations;
        setRegulations(res.regulations);
        setLastSyncedAt(res.syncedAt);
        setActiveVersionAt((prev) => prev || res.syncedAt);
        if (res.pendingEncryptedFiles.length > 0) {
          setVaultPassError(null);
          setPendingVaultFiles(res.pendingEncryptedFiles);
        }
      }
      if (initiatedByUser) {
        setSyncNotice({
          type: res.ok ? "success" : res.offline ? "info" : "warning",
          text: res.message,
        });
      }
    } finally {
      regSyncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const handleThrottledRegSearchSync = useCallback(() => {
    const now = Date.now();
    if (now - lastRegSearchSyncAtRef.current < 15000) return;
    lastRegSearchSyncAtRef.current = now;
    void runRegulationDriveSync(false);
  }, [runRegulationDriveSync]);

  // Terapkan aturan BUP/UKP/Pendidikan dinamis dari regulasi Google Drive aktif ke seluruh kalkulator
  useEffect(() => {
    const resolved = resolveActiveRegulationsFromDrive(regulations);
    setActiveBupRuleOverrides(resolved.aggregatedRuleSet);
    setActiveCriteriaRuleOverrides(resolved.aggregatedRuleSet);
  }, [regulations]);

  // Tarik regulasi terbaru dari Google Drive setiap kali membuka tab Regulasi, Pemenuhan Satuan Baru, atau Analisis Cerdas
  useEffect(() => {
    if (!currentUser) return;
    if (
      activeTab === "regulasi" ||
      activeTab === "pemenuhan_satuan_baru" ||
      (activeTab === "analisis" && analisisSubTab === "cerdas")
    ) {
      void runRegulationDriveSync(false);
    }
  }, [currentUser, activeTab, analisisSubTab, runRegulationDriveSync]);

  useEffect(() => {
    if (kasubdis.isUnlocked && pendingOutboxCount > 0) {
      void flushOutboxIfPossible();
    }
  }, [kasubdis.isUnlocked, pendingOutboxCount, flushOutboxIfPossible]);

  // Simpan ringkasan agregat NON-PII (statistik umum + regulasi Umum/Publik) untuk Mode Publik/Tamu
  useEffect(() => {
    if (!currentUser || loading) return;
    if (data.length === 0 && regulations.length === 0) return;
    const summary = computePublicAggregateSummary(
      data as Personnel[],
      regulations,
      lastSyncedAt || activeVersionAt || new Date().toISOString()
    );
    savePublicAggregateSummary(summary);
  }, [currentUser, loading, data, regulations, lastSyncedAt, activeVersionAt]);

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
      setActiveDriveVaultPassphrase(pass);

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
    async (
      doc: Partial<LocalRegulationDoc> & { replaceOldId?: string },
      passphrase?: string
    ): Promise<{ ok: boolean; error?: string; syncedToDrive?: boolean }> => {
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
        isPublic: Boolean(doc.isPublic),
        isSeedData: false,
        sourceOrigin: "google_drive",
        uploadedAt: doc.uploadedAt || now,
        updatedAt: now,
        updatedBy: "Administrator",
      };
      const updatedList = regulations.map((r) =>
        doc.replaceOldId && r.id === doc.replaceOldId
          ? { ...r, status: "Dicabut" as const, replacedById: fallbackId, updatedAt: now }
          : r
      );
      const merged = [localDoc, ...updatedList.filter((r) => r.id !== fallbackId)];
      regulationsRef.current = merged;
      setRegulations(merged);
      await saveLocalRegulations(merged);

      const effectivePass = (passphrase || getActiveDriveVaultPassphrase() || "").trim();
      if (effectivePass) {
        setActiveDriveVaultPassphrase(effectivePass);
      }

      let syncedToDrive = false;
      if (effectivePass) {
        const driveUp = await uploadRegulationsVaultToGoogleDrive({
          regulations: merged,
          passphrase: effectivePass,
        });
        if (driveUp.ok && !driveUp.queued) {
          syncedToDrive = true;
          setLastSyncedAt(driveUp.uploadedAt);
          setLastCheckedAt(driveUp.uploadedAt);
          setActiveVersionAt(driveUp.uploadedAt);
          setSyncStatus("synced");
          setSyncDetail("Regulasi tersimpan di Google Drive Aktif");
        } else {
          setPendingOutboxCount(await getOutboxCount());
          setSyncStatus(
            typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "pending_upload"
          );
          if (driveUp.reason) {
            setSyncNotice({ type: "warning", text: driveUp.reason });
          }
        }
      }

      const fsRes = await upsertRegulationToFirestore(localDoc, doc.replaceOldId, merged.length);
      if (!fsRes.ok && !syncedToDrive) {
        await enqueueOutboxMutation({
          op: "regulation_upsert",
          body: { ...localDoc, replaceOldId: doc.replaceOldId },
          summary: `Regulasi ${localDoc.nomorDokumen}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        if (!effectivePass) {
          setSyncStatus(
            typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
          );
        }
        return { ok: true, syncedToDrive };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        if (!syncedToDrive) {
          setLastSyncedAt(fsRes.meta.syncedAt);
          setLastCheckedAt(fsRes.meta.syncedAt);
          await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
        }
      }
      if (syncedToDrive || fsRes.ok) {
        setSyncStatus("synced");
      }
      return { ok: true, syncedToDrive };
    },
    [kasubdis.isUnlocked, regulations]
  );

  const handleDeleteRegulation = useCallback(
    async (
      id: string,
      passphrase?: string
    ): Promise<{ ok: boolean; error?: string; syncedToDrive?: boolean }> => {
      if (!kasubdis.isUnlocked) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
      }
      const nextList = regulations.filter((r) => r.id !== id);
      regulationsRef.current = nextList;
      setRegulations(nextList);
      await saveLocalRegulations(nextList);

      const effectivePass = (passphrase || getActiveDriveVaultPassphrase() || "").trim();
      if (effectivePass) {
        setActiveDriveVaultPassphrase(effectivePass);
      }

      let syncedToDrive = false;
      if (effectivePass) {
        const driveUp = await uploadRegulationsVaultToGoogleDrive({
          regulations: nextList,
          passphrase: effectivePass,
        });
        if (driveUp.ok && !driveUp.queued) {
          syncedToDrive = true;
          setLastSyncedAt(driveUp.uploadedAt);
          setLastCheckedAt(driveUp.uploadedAt);
          setActiveVersionAt(driveUp.uploadedAt);
          setSyncStatus("synced");
        } else {
          setPendingOutboxCount(await getOutboxCount());
        }
      }

      const fsRes = await deleteRegulationFromFirestore(id, nextList.length);
      if (!fsRes.ok && !syncedToDrive) {
        await enqueueOutboxMutation({
          op: "regulation_delete",
          body: { id },
          summary: `Hapus regulasi ${id}`,
        });
        setPendingOutboxCount(await getOutboxCount());
        setLastCheckedAt(await touchLocalCheckTimestamp(dataCountRef.current));
        if (!effectivePass) {
          setSyncStatus(
            typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "local_fallback"
          );
        }
        return { ok: true, syncedToDrive };
      }

      if (fsRes.meta) {
        setHubRevision(fsRes.meta.revision);
        if (!syncedToDrive) {
          setLastSyncedAt(fsRes.meta.syncedAt);
          setLastCheckedAt(fsRes.meta.syncedAt);
          await touchLocalCheckTimestamp(dataCountRef.current, fsRes.meta.syncedAt);
        }
      }
      if (syncedToDrive || fsRes.ok) {
        setSyncStatus("synced");
      }
      return { ok: true, syncedToDrive };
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
    clearActiveSessionCryptoPassphrase();
    await kasubdis.lock(false, true);
    localStorage.removeItem("diskomlekau_auth_user");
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
    setShowSettingsDrawer(false);
    setShowResetConfirmModal(false);
    setShowUpdateDataModal(false);
    setShowUpdateRegulasiModal(false);
    setShowDriveReaderModal(false);
    const online = typeof navigator !== "undefined" ? navigator.onLine : true;
    setSyncStatus(online ? "local_fallback" : "offline");
    setSyncDetail(online ? "Cache Lokal Bersih (0 Data)" : "Offline · Cache IndexedDB");
    setSyncNotice(null);
    setShowLoginGate(true);
    setLockNotice(
      "Memori HP berhasil dikosongkan dan sesi login telah direset. Silakan masuk kembali."
    );
    setCurrentUser(null);
    return { ok: true, summary: "Seluruh data lokal & sesi login berhasil dikosongkan." };
  }, [kasubdis]);

  const handleOpenSettings = useCallback((tab: SettingsTab = "sync") => {
    setSettingsActiveTab(tab);
    setShowSettingsDrawer(true);
  }, []);

  const handleExportCsvGlobal = useCallback(() => {
    const rows = dataRef.current;
    if (!rows || rows.length === 0) {
      setSyncNotice({
        type: "info",
        text: "Belum ada data personel untuk diekspor ke CSV.",
      });
      return;
    }
    const headers = [
      "NRP",
      "NAMA",
      "PANGKAT",
      "SUB_KORPS",
      "JABATAN",
      "KOTAMA",
      "KOTAS",
      "SATUAN",
      "STATUS_DINAS",
      "PENDIDIKAN",
      "SUMBER_MASUK",
      "TAHUN_LULUS",
    ];
    const csvRows = [headers.join(",")];
    for (const row of rows as any[]) {
      const vals = headers.map((h) => {
        const val =
          h === "SUB_KORPS"
            ? classifySubKorps(row)
            : h === "SUMBER_MASUK"
              ? row.sumber_masuk || row.SUMBER_PA || ""
              : h === "TAHUN_LULUS"
                ? row.tahun_lulus || row.TAHUN_LULUS || ""
                : row[h] ?? "";
        return `"${String(val).replace(/"/g, '""')}"`;
      });
      csvRows.push(vals.join(","));
    }
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `SIP_Korps_Lek_Personel_${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const handleExportPersonelPptx = useCallback(async () => {
    const rows = dataRef.current as Personnel[];
    if (!rows || rows.length === 0) {
      setSyncNotice({
        type: "info",
        text: "Belum ada data personel aktif untuk diekspor ke PowerPoint.",
      });
      return;
    }
    if (isExportingPersonelPptx) return;
    setIsExportingPersonelPptx(true);
    try {
      const result = await exportPersonelElektronikaPptx(rows);
      setSyncNotice({
        type: "success",
        text: `Presentasi "${result.filename}" berhasil dibuat dari ${result.totalPersonnel.toLocaleString("id-ID")} data personel.`,
      });
    } catch (err) {
      const errorName = err instanceof Error ? err.name : "";
      if (errorName === "AbortError") {
        return;
      }
      const message =
        err instanceof Error ? err.message : "Gagal membuat file PowerPoint.";
      setSyncNotice({
        type: "error",
        text: `Ekspor PPT gagal: ${message}`,
      });
    } finally {
      setIsExportingPersonelPptx(false);
    }
  }, [isExportingPersonelPptx]);

  const handlePrintRekap = useCallback(() => {
    window.print();
  }, []);

  const activeScreenContext: ActiveScreenContext = useMemo(() => {
    const TAB_LABEL_MAP: Record<typeof activeTab, string> = {
      eksisting: "Personel",
      analisis:
        analisisSubTab === "cerdas"
          ? "Analisis & Statistik (Analisis Cerdas)"
          : "Analisis & Statistik",
      organisasi: "Organisasi & Satrad",
      pemenuhan_satuan_baru: "Pemenuhan Satuan Baru",
      pejabat_pati: "Pejabat PATI",
      kaporlap: "Kaporlap",
      regulasi: "Regulasi",
    };

    if (activeTab === "eksisting" && personnelViewSnapshot) {
      return {
        tabId: activeTab,
        tabLabel: TAB_LABEL_MAP[activeTab],
        filterAktif: personnelViewSnapshot.filterAktif,
        jumlahBarisTampil: personnelViewSnapshot.jumlahBarisTampil,
        sampelBarisTampil: personnelViewSnapshot.sampelBarisTampil,
      };
    }

    const extraFilters: Record<string, string | string[] | boolean> = {};
    if (selectedSatrad) extraFilters["Satrad"] = selectedSatrad;
    if (selectedKotamaFilter) extraFilters["Kotama"] = selectedKotamaFilter;
    if (selectedKosekUnitFilter) extraFilters["Kosek"] = selectedKosekUnitFilter;
    if (globalSearchQuery.trim()) extraFilters["Pencarian"] = globalSearchQuery.trim();

    if (activeTab === "pemenuhan_satuan_baru") {
      return {
        tabId: activeTab,
        tabLabel: TAB_LABEL_MAP[activeTab],
        filterAktif: { Sumber: "Binproflek (Diskomlekau)" },
        jumlahBarisTampil: 41,
        sampelBarisTampil: [],
        catatanLayar:
          "Pengguna sedang melihat menu Pemenuhan Personel Satuan Baru (2.725 kebutuhan: Alpalhankam 2.103 + Organisasi 622; 16 baris Alpalhan Baru + 25 unit Radar GCI; skenario 100% vs 80%; proyeksi 2026–2029).",
      };
    }

    if (activeTab === "regulasi") {
      return {
        tabId: activeTab,
        tabLabel: TAB_LABEL_MAP[activeTab],
        filterAktif: extraFilters,
        jumlahBarisTampil: regulations.length,
        sampelBarisTampil: [],
        catatanLayar: `Pengguna sedang melihat ${regulations.length} dokumen regulasi aktif.`,
      };
    }

    if (activeTab === "kaporlap") {
      return {
        tabId: activeTab,
        tabLabel: TAB_LABEL_MAP[activeTab],
        filterAktif: extraFilters,
        jumlahBarisTampil: kaporlapList.length,
        sampelBarisTampil: [],
        catatanLayar: `Pengguna sedang melihat ${kaporlapList.length} catatan Kaporlap.`,
      };
    }

    return {
      tabId: activeTab,
      tabLabel: TAB_LABEL_MAP[activeTab],
      filterAktif: extraFilters,
      jumlahBarisTampil: data.length,
      sampelBarisTampil: (personnelViewSnapshot?.sampelBarisTampil || []).slice(0, 12),
    };
  }, [
    activeTab,
    analisisSubTab,
    personnelViewSnapshot,
    selectedSatrad,
    selectedKotamaFilter,
    selectedKosekUnitFilter,
    globalSearchQuery,
    regulations.length,
    kaporlapList.length,
    data.length,
  ]);

  if (!currentUser) {
    if (showLoginGate || Boolean(lockNotice)) {
      return (
        <LoginScreen
          lockNotice={lockNotice}
          onBackToPublic={() => {
            setLockNotice(null);
            setShowLoginGate(false);
          }}
          onLoginSuccess={(u) => {
            setLockNotice(null);
            setShowLoginGate(false);
            setCurrentUser(u);
          }}
        />
      );
    }
    return <PublicGuestView onOpenLogin={() => setShowLoginGate(true)} />;
  }

  const wibClock = formatWibClock(clockNow);
  const shortDateLabel = (() => {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(clockNow);
    } catch {
      return wibClock.dateLabel;
    }
  })();
  const isPendingSync = syncStatus === "pending_upload" || pendingOutboxCount > 0;
  const isOfflineSync = !isNetworkOnline || syncStatus === "offline";
  const syncPillDotClass = isPendingSync
    ? "bg-amber-400"
    : isOfflineSync
      ? "bg-zinc-400"
      : syncing || syncStatus === "syncing"
        ? "bg-sky-400 animate-pulse"
        : syncStatus === "local_fallback"
          ? "bg-amber-400"
          : "bg-emerald-400";
  const syncPillText = isPendingSync
    ? `Pending · ${pendingOutboxCount || 1}`
    : isOfflineSync
      ? `Offline · ${data.length.toLocaleString("id-ID")}`
      : syncing || syncStatus === "syncing"
        ? "Sync..."
        : syncStatus === "local_fallback"
          ? `Lokal · ${data.length.toLocaleString("id-ID")}`
          : `Sync OK · ${data.length.toLocaleString("id-ID")}`;

  const subKorpsSummary = (() => {
    let radar = 0;
    let komunikasi = 0;
    let avionik = 0;
    let belum = 0;
    data.forEach((p) => {
      const s = classifySubKorps(p as Personnel);
      if (s === "Radar") radar++;
      else if (s === "Komunikasi") komunikasi++;
      else if (s === "Avionik") avionik++;
      else belum++;
    });
    return { radar, komunikasi, avionik, belum };
  })();

  return (
    <div className="min-h-screen theme-shell font-sans flex flex-col justify-between overflow-x-hidden">
      {/* Header Utama: Ringkas 1 Baris (Logo + Judul | Status Sync Mini | Jam, Profil & Pengaturan) */}
      <header className="w-full theme-header text-[var(--theme-text-primary)] border-b shadow-md sticky top-0 z-30 no-print">
        <div className="max-w-[1720px] mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Kiri: Logo + Judul Ringkas */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-1">
            <img
              src="/tni_au.svg?v=12"
              alt="Logo TNI AU"
              className="w-9 h-10 sm:w-10 sm:h-11 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(250,204,21,0.32)]"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0 leading-tight">
              <h1 className="theme-header-title text-[14px] sm:text-[16px] lg:text-[17px] font-black tracking-tight text-[var(--theme-text-primary)] truncate">
                SIP Korps Elektronika TNI AU
              </h1>
              <p className="theme-header-subtitle text-[11px] font-medium text-[var(--theme-text-muted)] truncate hidden sm:block">
                Sistem Informasi Personel
              </p>
            </div>
          </div>

          {/* Tengah: Status Sinkronisasi Mini (klik membuka Pengaturan -> Sinkronisasi & Drive) */}
          <button
            id="btn-header-sync-pill"
            type="button"
            onClick={() => handleOpenSettings("sync")}
            title="Klik untuk membuka Pengaturan Sinkronisasi & Drive"
            className={`theme-header-control hidden md:inline-flex items-center gap-2 px-3 min-h-[34px] rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              isPendingSync
                ? "border-amber-500/45 bg-amber-950/35 text-amber-200"
                : isOfflineSync
                  ? "border-zinc-500/45 bg-zinc-800/40 text-zinc-200"
                  : syncStatus === "local_fallback"
                    ? "border-amber-500/35 bg-amber-950/25 text-amber-200"
                    : "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
            }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${syncPillDotClass}`} />
            <span className="tabular-nums">{syncPillText}</span>
          </button>

          {/* Kanan: Jam/Tanggal Ringkas + Chip Profil User + 1 Tombol Pengaturan */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-1.5 text-[12px] font-medium text-[var(--theme-text-secondary)] tabular-nums whitespace-nowrap pr-1">
              <span>{shortDateLabel}</span>
              <span className="opacity-45">·</span>
              <span className="font-mono font-bold">{wibClock.time.slice(0, 5)} WIB</span>
            </div>

            {/* Mobile sync dot trigger */}
            <button
              type="button"
              onClick={() => handleOpenSettings("sync")}
              aria-label={`Status sinkronisasi: ${syncPillText}`}
              title={syncPillText}
              className="md:hidden theme-header-control min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] cursor-pointer shrink-0"
            >
              <span className={`w-2.5 h-2.5 rounded-full ${syncPillDotClass}`} />
            </button>

            {/* Chip Profil User Aktif (tanpa duplikasi sapaan) */}
            <button
              type="button"
              onClick={() => handleOpenSettings("appearance")}
              title={`${currentUser.pangkatNama} · NRP ${currentUser.nrp}${kasubdis.isUnlocked ? " · Admin" : ""}`}
              className="theme-header-control hidden sm:flex items-center gap-2 px-2.5 min-h-[38px] rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] cursor-pointer max-w-[260px]"
            >
              <div className="w-6 h-6 rounded-full bg-[var(--theme-accent-soft)] flex items-center justify-center shrink-0">
                {kasubdis.isUnlocked ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5 text-[var(--theme-brand-title)]" />
                )}
              </div>
              <div className="min-w-0 text-left leading-tight">
                <div className="text-[12px] font-bold text-[var(--theme-text-primary)] truncate">
                  {currentUser.pangkatNama}
                </div>
                <div className="text-[10.5px] text-[var(--theme-text-muted)] truncate tabular-nums">
                  {currentUser.nrp}
                  {kasubdis.isUnlocked ? (
                    <>
                      {" · "}
                      <span className="text-emerald-400 font-bold">Admin</span>
                    </>
                  ) : null}
                </div>
              </div>
            </button>

            {/* 1 Tombol Pengaturan */}
            <button
              id="btn-open-settings"
              type="button"
              onClick={() => handleOpenSettings("sync")}
              className="theme-header-control min-h-[38px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center gap-1.5 text-[13px] font-bold cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Buka Pengaturan"
            >
              <Settings className="w-4 h-4 shrink-0 text-[var(--theme-brand-title)]" />
              <span className="hidden sm:inline">Pengaturan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigasi Utama: Maksimal 6 Tab Horizontal, Responsif & Tanpa Terpotong */}
      <nav
        className="theme-nav-bar w-full border-b border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/75 no-print"
        aria-label="Menu utama"
      >
        <div className="max-w-[1720px] mx-auto px-3 sm:px-5 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              {
                id: "eksisting",
                label: `Personel (${data.length.toLocaleString("id-ID")})`,
                icon: <Users className="w-4 h-4 shrink-0" />,
                htmlId: "tab-personel-eksisting",
              },
              {
                id: "analisis",
                label: "Analisis & Statistik",
                icon: <BarChart3 className="w-4 h-4 shrink-0" />,
                htmlId: "tab-analisis-statistik",
              },
              {
                id: "organisasi",
                label: "Organisasi & Satrad",
                icon: <Building2 className="w-4 h-4 shrink-0" />,
                htmlId: "tab-organisasi-satrad",
              },
              {
                id: "pemenuhan_satuan_baru",
                label: "Pemenuhan Satuan Baru",
                icon: <Target className="w-4 h-4 shrink-0 text-amber-400" />,
                htmlId: "tab-pemenuhan-satuan-baru",
              },
              {
                id: "pejabat_pati",
                label: "Pejabat PATI",
                icon: <Star className="w-4 h-4 shrink-0 text-amber-400" />,
                htmlId: "tab-pejabat-pati",
              },
              {
                id: "kaporlap",
                label: `Kaporlap (${kaporlapList.length.toLocaleString("id-ID")})`,
                icon: <Shirt className="w-4 h-4 shrink-0" />,
                htmlId: "tab-kaporlap",
              },
              {
                id: "regulasi",
                label: `Regulasi (${regulations.length.toLocaleString("id-ID")})`,
                icon: <FileText className="w-4 h-4 shrink-0" />,
                htmlId: "tab-regulasi",
              },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={tab.htmlId}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[46px] px-3.5 py-2 text-[13.5px] flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 border-b-2 transition-colors rounded-none! ${
                  isActive
                    ? "border-[var(--theme-accent-border)] text-[var(--theme-accent-soft-text)] font-extrabold bg-[var(--theme-accent-soft)]/50"
                    : "border-transparent text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] font-semibold"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Body Stage */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-3 sm:px-5 py-3 space-y-3 no-print">
        {/* Notice Sinkronisasi Ringkas (hanya muncul saat ada pesan aktif) */}
        {syncNotice && (
          <div
            role="status"
            className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-[13px] font-medium animate-fade-in ${
              syncNotice.type === "success"
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                : syncNotice.type === "warning"
                  ? "border-amber-500/45 bg-amber-950/35 text-amber-200"
                  : "border-sky-500/35 bg-sky-950/30 text-sky-200"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {syncNotice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : syncNotice.type === "warning" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              ) : (
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
              )}
              <span className="leading-snug">{syncNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="p-1 rounded-md opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Loading State hanya jika sedang memuat awal */}
        {loading && data.length === 0 ? (
          <div className="h-72 flex flex-col items-center justify-center gap-4 bg-[var(--theme-card-bg)] p-6 rounded-2xl border border-[var(--theme-card-border)] shadow-lg">
            <RefreshCw className="w-9 h-9 text-sky-400 animate-spin" />
            <div className="text-center space-y-1">
              <p className="text-[16px] font-bold text-[var(--theme-text-primary)]">
                Membuka Penyimpanan Lokal Aman...
              </p>
              <p className="text-[14px] text-[var(--theme-text-muted)]">
                Memeriksa IndexedDB perangkat...
              </p>
            </div>
          </div>
        ) : !loading && data.length === 0 && activeTab === "eksisting" ? (
          <div className="flex flex-col items-center justify-center text-center p-8 sm:p-10 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] shadow-lg space-y-5 max-w-2xl mx-auto my-6 animate-fade-in">
            <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <FolderOpen className="w-8 h-8" />
            </div>
            <div className="space-y-1.5 max-w-lg">
              <h2 className="text-xl sm:text-2xl font-black text-[var(--theme-text-primary)]">
                Aplikasi Super Ringan (Drive-Only)
              </h2>
              <p className="text-[14px] sm:text-[15px] text-[var(--theme-text-muted)] leading-relaxed">
                Penyimpanan lokal bersih (<strong>0 Personel &amp; 0 Regulasi</strong>). Sinkronkan otomatis atau pilih berkas dari Folder Google Drive resmi Korps Elektronika.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 w-full sm:w-auto">
              <button
                id="btn-zero-sync-now"
                type="button"
                onClick={() => void runAppsScriptDriveSync(true)}
                disabled={syncing}
                className="w-full sm:w-auto min-h-[48px] px-5 btn-level-1 font-extrabold text-[14.5px] flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${syncing ? "animate-spin" : ""}`} />
                <span>Sinkronkan Sekarang</span>
              </button>
              <button
                id="btn-zero-drive-reader"
                type="button"
                onClick={() => setShowDriveReaderModal(true)}
                className="w-full sm:w-auto min-h-[48px] px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[14.5px] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Muat &amp; Analisis dari Drive</span>
              </button>
              <a
                id="btn-zero-open-drive"
                href="https://drive.google.com/drive/folders/1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-[48px] px-4 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
                <span>Folder Drive</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
            </div>
          </div>
        ) : activeTab === "eksisting" ? (
          <div id="personnel-table-section" className="min-w-0 animate-fade-in">
            <PersonnelTable
              data={data as Personnel[]}
              kaporlapList={kaporlapList}
              selectedSatrad={selectedSatrad}
              onSelectSatrad={setSelectedSatrad}
              externalKotamaFilter={selectedKotamaFilter}
              onClearExternalKotama={() => setSelectedKotamaFilter(null)}
              externalKosekUnitFilter={selectedKosekUnitFilter}
              onClearExternalKosekUnit={() => setSelectedKosekUnitFilter(null)}
              onOpenKaporlap={handleOpenKaporlap}
              onQuickEditPersonnel={handleQuickEditPersonnel}
              onPrintRekap={handlePrintRekap}
              onOpenBaganOrganisasi={() => setShowBaganValidasi(true)}
              externalSearchQuery={globalSearchQuery || undefined}
              externalSearchMode={globalSearchQuery ? globalSearchMode : undefined}
              hideSearchBar={false}
              resultsScrollNonce={searchScrollNonce}
              isAdminUnlocked={kasubdis.isUnlocked}
              onViewSnapshotChange={setPersonnelViewSnapshot}
            />
          </div>
        ) : activeTab === "analisis" ? (
          <div className="space-y-4 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  id="analisis-subtab-statistik"
                  type="button"
                  onClick={() => setAnalisisSubTab("statistik")}
                  className={`min-h-[42px] px-4 text-[13.5px] font-bold flex items-center gap-2 cursor-pointer ${
                    analisisSubTab === "statistik" ? "btn-level-2-active" : "btn-level-2-inactive"
                  }`}
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Statistik &amp; Grafik Kekuatan</span>
                </button>
                <button
                  id="analisis-subtab-cerdas"
                  type="button"
                  onClick={() => setAnalisisSubTab("cerdas")}
                  className={`min-h-[42px] px-4 text-[13.5px] font-bold flex items-center gap-2 cursor-pointer ${
                    analisisSubTab === "cerdas" ? "btn-level-2-active" : "btn-level-2-inactive"
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Analisis Cerdas (UKP · BUP · Anomali)</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-[var(--theme-text-muted)] px-2 tabular-nums">
                  Basis data aktif: {data.length.toLocaleString("id-ID")} personel
                </span>
                <button
                  id="btn-export-personel-pptx"
                  type="button"
                  onClick={() => void handleExportPersonelPptx()}
                  disabled={isExportingPersonelPptx || data.length === 0}
                  className="min-h-[40px] px-3.5 rounded-lg border border-[var(--theme-accent-border)] bg-[var(--theme-accent-soft)] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--theme-text-primary)] text-[13px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all"
                >
                  {isExportingPersonelPptx ? (
                    <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                  ) : (
                    <FileDown className="w-4 h-4 shrink-0 text-[var(--theme-brand-title)]" />
                  )}
                  <span>
                    {isExportingPersonelPptx
                      ? "Membuat PPT..."
                      : "Unduh PPT Personel Elektronika"}
                  </span>
                </button>
              </div>
            </div>

            {analisisSubTab === "statistik" ? (
              <DashboardStats
                data={data as Personnel[]}
                onNavigateToSatuanBaru={() => {
                  setOrgInitialSubView("satuan_baru");
                  setActiveTab("organisasi");
                }}
                onSelectSatrad={(satrad) => {
                  setSelectedSatrad(satrad);
                  setActiveTab("eksisting");
                }}
              />
            ) : (
              <SmartAnalyzerPanel
                personnel={data as Personnel[]}
                kaporlapList={kaporlapList}
                regulations={regulations}
                isOnline={isNetworkOnline}
                onOpenDriveReader={() => setShowDriveReaderModal(true)}
                lastDriveSyncAt={lastSyncedAt}
                isDriveSyncing={syncing}
                onSyncDriveNow={() => void runRegulationDriveSync(true)}
              />
            )}
          </div>
        ) : activeTab === "organisasi" ? (
          <OrganisasiSatradView
            allPersonnel={data as Personnel[]}
            initialSubView={orgInitialSubView}
            onOpenBaganValidasi={() => setShowBaganValidasi(true)}
            onFilterPersonnelBySatrad={(satrad) => {
              setSelectedKotamaFilter(null);
              setSelectedKosekUnitFilter(null);
              setSelectedSatrad(satrad);
              setActiveTab("eksisting");
            }}
            onFilterPersonnelByKosekUnit={(unit) => {
              setSelectedSatrad(null);
              setSelectedKotamaFilter(null);
              setSelectedKosekUnitFilter(unit);
              setActiveTab("eksisting");
            }}
            onFilterPersonnelByKotama={(kotama) => {
              setSelectedSatrad(null);
              setSelectedKosekUnitFilter(null);
              setSelectedKotamaFilter(kotama);
              setActiveTab("eksisting");
            }}
          />
        ) : activeTab === "pejabat_pati" ? (
          <PejabatPatiTable
            allPersonnel={data as Personnel[]}
            onOpenBaganValidasi={() => setShowBaganValidasi(true)}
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
        ) : activeTab === "pemenuhan_satuan_baru" ? (
          <PemenuhanSatuanBaruView
            regulations={regulations}
            lastDriveSyncAt={lastSyncedAt}
            isDriveSyncing={syncing}
            onSyncRegulationsDrive={() => void runRegulationDriveSync(true)}
            onOpenManageRegulations={() => openUpdateTarget("regulasi")}
          />
        ) : (
          <RegulasiPanel
            regulations={regulations}
            lastSyncedAt={lastSyncedAt}
            isSyncing={syncing}
            isOnline={isNetworkOnline}
            pendingOutboxCount={pendingOutboxCount}
            onSyncFromDrive={() => runRegulationDriveSync(true)}
            onSearchSyncDrive={handleThrottledRegSearchSync}
            onOpenUpdateRegulasi={() => openUpdateTarget("regulasi")}
          />
        )}
      </main>

      {/* Ringkasan Cetak Rekap Bulanan (tampil hanya saat Print / PDF) */}
      <section className="hidden print:block p-8 bg-white text-black space-y-4">
        <div className="border-b-2 border-black pb-3">
          <h1 className="text-xl font-black uppercase">
            Rekapitulasi Bulanan Personel Korps Elektronika (Lek) TNI AU
          </h1>
          <p className="text-sm">
            Dicetak: {wibClock.dateLabel} · {wibClock.time} WIB · Oleh: {currentUser.pangkatNama} (NRP{" "}
            {currentUser.nrp})
          </p>
        </div>
        <div className="grid grid-cols-4 gap-3 text-center">
          <div className="border border-black p-3">
            <div className="text-xs font-bold uppercase">Total Personel</div>
            <div className="text-2xl font-black">{data.length.toLocaleString("id-ID")}</div>
          </div>
          <div className="border border-black p-3">
            <div className="text-xs font-bold uppercase">Radar</div>
            <div className="text-2xl font-black">{subKorpsSummary.radar.toLocaleString("id-ID")}</div>
          </div>
          <div className="border border-black p-3">
            <div className="text-xs font-bold uppercase">Komunikasi</div>
            <div className="text-2xl font-black">{subKorpsSummary.komunikasi.toLocaleString("id-ID")}</div>
          </div>
          <div className="border border-black p-3">
            <div className="text-xs font-bold uppercase">Avionik</div>
            <div className="text-2xl font-black">{subKorpsSummary.avionik.toLocaleString("id-ID")}</div>
          </div>
        </div>
        <p className="text-xs">
          Belum Terpetakan: {subKorpsSummary.belum.toLocaleString("id-ID")} personel · Kaporlap Tercatat:{" "}
          {kaporlapList.length.toLocaleString("id-ID")} · Dokumen Regulasi:{" "}
          {regulations.length.toLocaleString("id-ID")}.
        </p>
      </section>

      <SettingsDrawer
        isOpen={showSettingsDrawer}
        activeTab={settingsActiveTab}
        onChangeTab={setSettingsActiveTab}
        onClose={() => setShowSettingsDrawer(false)}
        syncStatus={syncStatus}
        syncDetail={syncDetail}
        isSyncing={syncing}
        isNetworkOnline={isNetworkOnline}
        totalPersonnel={data.length}
        totalRegulations={regulations.length}
        totalKaporlap={kaporlapList.length}
        lastSyncedAt={lastSyncedAt}
        lastCheckedAt={lastCheckedAt}
        activeVersionAt={activeVersionAt}
        pendingOutboxCount={pendingOutboxCount}
        onSyncNow={() => void runAppsScriptDriveSync(true)}
        onOpenDriveReader={() => setShowDriveReaderModal(true)}
        driveFolderUrl="https://drive.google.com/drive/folders/1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp"
        isAdminUnlocked={kasubdis.isUnlocked}
        onOpenUpdateDataAndRegulasi={() => {
          if (kasubdis.isUnlocked) {
            openUpdateTarget("smart");
          } else {
            setPendingUpdateTarget("smart");
            setShowKasubdisModal(true);
          }
        }}
        onOpenJsonTransfer={() => {
          setUpdateDataInitialSection("backup");
          setShowUpdateDataModal(true);
        }}
        onExportCsv={handleExportCsvGlobal}
        onExportPersonelPptx={() => void handleExportPersonelPptx()}
        isExportingPersonelPptx={isExportingPersonelPptx}
        onPrintRekap={handlePrintRekap}
        theme={theme}
        onChangeTheme={setTheme}
        fontScale={fontScale}
        onChangeFontScale={setFontScale}
        currentUserLabel={currentUser.pangkatNama}
        currentUserNrp={currentUser.nrp}
        onOpenAdminPanel={() => setShowKasubdisModal(true)}
        onLockAdmin={() => void kasubdis.lock(false, true)}
        onRequestPurgeLocal={() => setShowResetConfirmModal(true)}
        onLogout={() => void handleLogout()}
      />

      <AIAssistant
        currentUser={currentUser}
        personnel={data as Personnel[]}
        kaporlapList={kaporlapList}
        regulations={regulations}
        activeScreenContext={activeScreenContext}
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
        onSyncDriveNow={() => runRegulationDriveSync(true)}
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
            setAnalisisSubTab("cerdas");
            setActiveTab("analisis");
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
                  Tindakan ini akan menghapus seluruh cache terenkripsi personel, kaporlap, dan regulasi dari penyimpanan lokal (IndexedDB) perangkat ini serta <strong>mereset sesi login</strong> Anda (kembali ke halaman masuk).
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
