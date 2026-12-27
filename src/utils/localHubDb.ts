import * as XLSX from "xlsx";
import { parseExcelMatrixWithSubheaders } from "./excelMatrixParser";
import { inferSemanticColumnMappings, applySemanticRowMapping } from "./semanticColumnProfiler";
import type { Personnel } from "../mockData";
import { COLLECTIONS } from "./vaultCollections";
import {
  normalizePersonnelList,
  normalizePersonnelRecord,
  type PersonnelSourceMeta,
} from "./personnelNormalizer";
import {
  clearActiveSessionCryptoPassphrase,
  encryptJsonWithAesGcm,
  decryptJsonWithAesGcm,
  getActiveSessionCryptoPassphrase,
  isAesGcmEnvelope,
  type AesGcmEnvelope,
} from "./localCrypto";

const ENCRYPTED_SNAPSHOT_META_KEY = "encrypted_snapshot_v1";

interface DecryptedLocalSnapshot {
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  auditLog: LocalAuditEntry[];
}

async function readEncryptedSnapshotFromDb(db: IDBDatabase): Promise<AesGcmEnvelope | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get(ENCRYPTED_SNAPSHOT_META_KEY);
      req.onsuccess = () => {
        const res = req.result;
        resolve(isAesGcmEnvelope(res) ? res : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeEncryptedSnapshotToDb(
  db: IDBDatabase,
  snapshot: DecryptedLocalSnapshot,
  passphrase: string
): Promise<boolean> {
  try {
    const envelope = await encryptJsonWithAesGcm(snapshot, passphrase);
    const tx = db.transaction(["personnel", "kaporlap", "regulations", "audit_log", "meta"], "readwrite");
    tx.objectStore("meta").put(envelope, ENCRYPTED_SNAPSHOT_META_KEY);
    // Hapus salinan plaintext di object store agar memori lokal HP benar-benar terenkripsi
    tx.objectStore("personnel").clear();
    tx.objectStore("kaporlap").clear();
    tx.objectStore("regulations").clear();
    tx.objectStore("audit_log").clear();
    await txDone(tx);
    return true;
  } catch (err) {
    console.warn("[LocalHubDB] Gagal mengenkripsi snapshot lokal:", err);
    return false;
  }
}

async function readCurrentDecryptedSnapshot(db: IDBDatabase): Promise<DecryptedLocalSnapshot> {
  const passphrase = getActiveSessionCryptoPassphrase();
  const envelope = await readEncryptedSnapshotFromDb(db);
  if (envelope && passphrase) {
    try {
      const decoded = await decryptJsonWithAesGcm<Partial<DecryptedLocalSnapshot>>(envelope, passphrase);
      return {
        personnel: Array.isArray(decoded.personnel) ? decoded.personnel : [],
        kaporlap: Array.isArray(decoded.kaporlap) ? decoded.kaporlap : [],
        regulations: Array.isArray(decoded.regulations) ? decoded.regulations : [],
        auditLog: Array.isArray(decoded.auditLog) ? decoded.auditLog : [],
      };
    } catch {
      // Fallback kosong jika kunci tidak cocok
    }
  }
  const [personnel, kaporlap, regulations, auditLog] = await Promise.all([
    readAllFromStore<LocalPersonnelRecord>(db, "personnel"),
    readAllFromStore<LocalKaporlapRecord>(db, "kaporlap"),
    readAllFromStore<LocalRegulationDoc>(db, "regulations"),
    readAllFromStore<LocalAuditEntry>(db, "audit_log"),
  ]);
  return { personnel, kaporlap, regulations, auditLog };
}

export type PersonnelCategory = "perwira" | "bintara" | "tamtama";
export type RegulationType =
  | "Peraturan"
  | "Keputusan"
  | "Surat Edaran"
  | "Instruksi"
  | "Juknis/Jukmin";
export type RegulationStatus = "Berlaku" | "Revisi" | "Dicabut";

export interface LocalPersonnelRecord extends Personnel {
  kategori?: PersonnelCategory;
  TMT_PERTAMA?: string;
  TRAINING?: string;
  rawData?: Record<string, any>;
  extraFields?: Record<string, any>;
  uploadedAt?: string;
  updatedAt?: string;
  updatedBy?: string;
  _SOURCE_META?: PersonnelSourceMeta;
}

export interface LocalKaporlapRecord {
  nrp: string;
  nama: string;
  pangkat: string;
  subKorps: string;
  satuan: string;
  kotama: string;
  ukuranBajuHuruf: string;
  ukuranKemejaNomor: number;
  ukuranCelana: number;
  ukuranSepatuPdl: number;
  ukuranSepatuPdh: number;
  lingkarKepala: number;
  qtyPdlSet: number;
  qtyPdhSet: number;
  qtyKaosDalam: number;
  qtyKaosKaki: number;
  qtyIkatPinggang: number;
  qtyRansel: number;
  catatan: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface LocalRegulationDoc {
  id: string;
  jenis: RegulationType;
  nomorDokumen: string;
  judul: string;
  tanggalTerbit: string;
  effectiveDate: string;
  tahun: number;
  status: RegulationStatus;
  version: number;
  ringkasan: string;
  lampiranNama?: string;
  lampiranUrl?: string;
  lampiranText?: string;
  lampiranMime?: string;
  lampiranDataUrl?: string;
  lampiranSizeBytes?: number;
  isScannedPdf?: boolean;
  replacedById?: string;
  isPublic?: boolean;
  isSeedData?: boolean;
  driveFileId?: string;
  driveFileName?: string;
  sourceOrigin?: "google_drive" | "apps_script_upload";
  uploadedAt?: string;
  updatedAt: string;
  updatedBy: string;
}

const LEGACY_SEED_REG_IDS = new Set([
  "reg-perpres-84-2025",
  "reg-jukmin-kaporlap-2025",
]);

export function isLegacyOrSeedRegulation(doc?: Partial<LocalRegulationDoc>): boolean {
  if (!doc) return true;
  if (doc.isSeedData === true) return true;
  if (doc.id && LEGACY_SEED_REG_IDS.has(doc.id)) return true;
  if (doc.updatedBy === "Sistem Awal") return true;
  return false;
}

export interface LocalAuditEntry {
  id: string;
  category: "Data" | "Kaporlap" | "Regulasi" | "Backup" | "Akses";
  targetId: string;
  action: string;
  summary: string;
  timestamp: string;
  actor: string;
}

export type OutboxOpType =
  | "drive_upload_lekenc"
  | "personnel_import"
  | "personnel_upsert"
  | "kaporlap_upsert"
  | "kaporlap_delete"
  | "regulation_upsert"
  | "regulation_delete"
  | "regulations_clear"
  | "restore_backup"
  | "reset_cache";

export interface DriveUploadOutboxBody {
  category: "personel" | "regulasi";
  replacePrefix: "LEK_MASTER_" | "LEK_REG_";
  fileName: string;
  mimeType: string;
  compression?: "gzip" | "none";
  iv?: string;
  encryptedData?: string;
  name?: string;
  base64?: string;
  uploadedAt: string;
  syncStatus: "pending_upload";
  recordCount: number;
  folderId?: string;
}

export interface OutboxMutation {
  id: string;
  op?: OutboxOpType;
  endpoint?: string;
  method?: "POST" | "PUT" | "DELETE";
  body?: any;
  summary: string;
  syncStatus?: "pending_upload" | "synced";
  createdAt: string;
}

export interface LocalHubMeta {
  revision: number;
  lastSyncedAt: string;
  lastCheckedAt?: string;
  uploadedAt?: string;
  activePersonnelVersionAt?: string;
  activeRegulationVersionAt?: string;
  syncStatus?: "synced" | "pending_upload" | "offline" | "local_fallback";
  lastUpdatedBy: string;
  totalPersonnel: number;
}

export interface SyncedDriveFileRecord {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  uploadedAt?: string;
  lastSyncedAt: string;
  classification?: string;
}

export interface BackupPackageV1 {
  format: "diskomlekau_backup_v1";
  exportedAt: string;
  revision: number;
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  auditLog?: LocalAuditEntry[];
}

const DB_NAME = "diskomlekau_local_hub_v2";
const DB_VERSION = 1;
const STORES = ["personnel", "kaporlap", "regulations", "audit_log", "outbox", "meta"] as const;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB tidak didukung pada perangkat ini."));
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("personnel")) db.createObjectStore("personnel", { keyPath: "NRP" });
      if (!db.objectStoreNames.contains("kaporlap")) db.createObjectStore("kaporlap", { keyPath: "nrp" });
      if (!db.objectStoreNames.contains("regulations")) db.createObjectStore("regulations", { keyPath: "id" });
      if (!db.objectStoreNames.contains("audit_log")) db.createObjectStore("audit_log", { keyPath: "id" });
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Gagal membuka IndexedDB lokal."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function readAllFromStore<T>(db: IDBDatabase, storeName: (typeof STORES)[number]): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

export function inferPersonnelCategory(pangkat: string): PersonnelCategory {
  const r = String(pangkat || "").toLowerCase();
  if (
    r.includes("mars") ||
    r.includes("kol") ||
    r.includes("letkol") ||
    r.includes("mayor") ||
    r.includes("kapten") ||
    r.includes("lettu") ||
    r.includes("letda")
  ) {
    return "perwira";
  }
  if (
    r.includes("praka") ||
    r.includes("pratu") ||
    r.includes("prada") ||
    r.includes("kopka") ||
    r.includes("koptu") ||
    r.includes("kopda")
  ) {
    return "tamtama";
  }
  return "bintara";
}

export async function saveSnapshotToLocalDB(params: {
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  auditLog?: LocalAuditEntry[];
  revision: number;
  syncedAt: string;
  uploadedAt?: string;
  activePersonnelVersionAt?: string;
  activeRegulationVersionAt?: string;
  syncStatus?: LocalHubMeta["syncStatus"];
  lastUpdatedBy?: string;
}): Promise<void> {
  let prevMeta: LocalHubMeta | null = null;
  try {
    const db = await openDB();
    prevMeta = await new Promise<LocalHubMeta | null>((resolve) => {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get("hub_meta");
      req.onsuccess = () => resolve((req.result as LocalHubMeta) || null);
      req.onerror = () => resolve(null);
    });
    const activePass = getActiveSessionCryptoPassphrase();
    const prevSnapshot = activePass ? await readCurrentDecryptedSnapshot(db) : null;
    const nextSnapshot: DecryptedLocalSnapshot = {
      personnel: params.personnel.map((p) => ({ ...p, NRP: String(p.NRP || "").trim() })).filter((p) => p.NRP),
      kaporlap: params.kaporlap.map((k) => ({ ...k, nrp: String(k.nrp || "").trim() })).filter((k) => k.nrp),
      regulations: params.regulations.filter((r) => r?.id && !isLegacyOrSeedRegulation(r)),
      auditLog: Array.isArray(params.auditLog)
        ? params.auditLog.slice(0, 200).filter((a) => a?.id)
        : prevSnapshot?.auditLog || [],
    };

    const effectiveUploadedAt = params.uploadedAt || prevMeta?.uploadedAt || params.syncedAt;
    const meta: LocalHubMeta = {
      revision: params.revision,
      lastSyncedAt: params.syncedAt,
      lastCheckedAt: params.syncedAt,
      uploadedAt: effectiveUploadedAt,
      activePersonnelVersionAt:
        params.activePersonnelVersionAt ?? prevMeta?.activePersonnelVersionAt,
      activeRegulationVersionAt:
        params.activeRegulationVersionAt ?? prevMeta?.activeRegulationVersionAt,
      syncStatus: params.syncStatus ?? prevMeta?.syncStatus ?? "synced",
      lastUpdatedBy: params.lastUpdatedBy || "Pos Pusat",
      totalPersonnel: params.personnel.length,
    };

    if (activePass) {
      await writeEncryptedSnapshotToDb(db, nextSnapshot, activePass);
      const metaTx = db.transaction("meta", "readwrite");
      metaTx.objectStore("meta").put(meta, "hub_meta");
      await txDone(metaTx);
    } else {
      const tx = db.transaction(["personnel", "kaporlap", "regulations", "audit_log", "meta"], "readwrite");
      const pStore = tx.objectStore("personnel");
      const kStore = tx.objectStore("kaporlap");
      const rStore = tx.objectStore("regulations");
      const aStore = tx.objectStore("audit_log");
      const mStore = tx.objectStore("meta");
      pStore.clear();
      for (const p of nextSnapshot.personnel) pStore.put(p);
      kStore.clear();
      for (const k of nextSnapshot.kaporlap) kStore.put(k);
      rStore.clear();
      for (const r of nextSnapshot.regulations) rStore.put(r);
      if (Array.isArray(params.auditLog)) {
        aStore.clear();
        for (const a of nextSnapshot.auditLog) aStore.put(a);
      }
      mStore.put(meta, "hub_meta");
      await txDone(tx);
    }
  } catch (err) {
    console.warn("[LocalHubDB] Gagal menyimpan snapshot ke IndexedDB:", err);
  }

  // Simpan hanya metadata ringan (tanpa data personel/kaporlap plaintext) di localStorage
  try {
    const effectiveUploadedAt = params.uploadedAt || prevMeta?.uploadedAt || params.syncedAt;
    localStorage.setItem(
      "diskomlekau_hub_meta_v2",
      JSON.stringify({
        revision: params.revision,
        lastSyncedAt: params.syncedAt,
        lastCheckedAt: params.syncedAt,
        uploadedAt: effectiveUploadedAt,
        activePersonnelVersionAt:
          params.activePersonnelVersionAt ?? prevMeta?.activePersonnelVersionAt,
        activeRegulationVersionAt:
          params.activeRegulationVersionAt ?? prevMeta?.activeRegulationVersionAt,
        syncStatus: params.syncStatus ?? prevMeta?.syncStatus ?? "synced",
        lastUpdatedBy: params.lastUpdatedBy || "Pos Pusat",
        totalPersonnel: params.personnel.length,
      })
    );
    localStorage.removeItem("diskomlekau_kaporlap_records");
  } catch {
    // abaikan jika kuota localStorage penuh
  }
}

export async function updateHubMetaFields(
  patch: Partial<LocalHubMeta>
): Promise<LocalHubMeta> {
  const nowIso = new Date().toISOString();
  let updatedMeta: LocalHubMeta = {
    revision: Date.now(),
    lastSyncedAt: "",
    lastCheckedAt: nowIso,
    lastUpdatedBy: "Administrator",
    totalPersonnel: 0,
    ...patch,
  };

  try {
    const db = await openDB();
    const existing = await new Promise<LocalHubMeta | null>((resolve) => {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get("hub_meta");
      req.onsuccess = () => resolve((req.result as LocalHubMeta) || null);
      req.onerror = () => resolve(null);
    });
    if (existing) {
      updatedMeta = {
        ...existing,
        ...patch,
      };
    }
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(updatedMeta, "hub_meta");
    await txDone(tx);
  } catch {
    // fallback ke localStorage
  }

  try {
    const raw = localStorage.getItem("diskomlekau_hub_meta_v2");
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalHubMeta>;
      updatedMeta = {
        ...parsed,
        ...updatedMeta,
      };
    }
    localStorage.setItem("diskomlekau_hub_meta_v2", JSON.stringify(updatedMeta));
  } catch {
    // abaikan
  }

  return updatedMeta;
}

export async function touchLocalCheckTimestamp(
  totalPersonnel?: number,
  checkedIso?: string
): Promise<string> {
  const iso = checkedIso || new Date().toISOString();
  let updatedMeta: LocalHubMeta = {
    revision: 0,
    lastSyncedAt: "",
    lastCheckedAt: iso,
    lastUpdatedBy: "Cek Lokal",
    totalPersonnel: totalPersonnel ?? 0,
  };

  try {
    const db = await openDB();
    const existing = await new Promise<LocalHubMeta | null>((resolve) => {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get("hub_meta");
      req.onsuccess = () => resolve((req.result as LocalHubMeta) || null);
      req.onerror = () => resolve(null);
    });
    if (existing) {
      updatedMeta = {
        ...existing,
        lastCheckedAt: iso,
        totalPersonnel: totalPersonnel ?? existing.totalPersonnel,
      };
    }
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(updatedMeta, "hub_meta");
    await txDone(tx);
  } catch {
    // fallback ke localStorage
  }

  try {
    const raw = localStorage.getItem("diskomlekau_hub_meta_v2");
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalHubMeta>;
      updatedMeta = {
        ...updatedMeta,
        ...parsed,
        lastCheckedAt: iso,
        totalPersonnel: totalPersonnel ?? parsed.totalPersonnel ?? updatedMeta.totalPersonnel,
      };
    }
    localStorage.setItem("diskomlekau_hub_meta_v2", JSON.stringify(updatedMeta));
  } catch {
    // abaikan
  }

  return iso;
}

export async function loadLocalHubState(): Promise<{
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  auditLog: LocalAuditEntry[];
  outbox: OutboxMutation[];
  meta: LocalHubMeta | null;
}> {
  try {
    const db = await openDB();
    const activePass = getActiveSessionCryptoPassphrase();
    const [outbox, encryptedEnvelope, meta] = await Promise.all([
      readAllFromStore<OutboxMutation>(db, "outbox"),
      readEncryptedSnapshotFromDb(db),
      new Promise<LocalHubMeta | null>((resolve) => {
        const tx = db.transaction("meta", "readonly");
        const req = tx.objectStore("meta").get("hub_meta");
        req.onsuccess = () => resolve((req.result as LocalHubMeta) || null);
        req.onerror = () => resolve(null);
      }),
    ]);

    let personnel: LocalPersonnelRecord[] = [];
    let kaporlap: LocalKaporlapRecord[] = [];
    let regulations: LocalRegulationDoc[] = [];
    let auditLog: LocalAuditEntry[] = [];

    if (encryptedEnvelope) {
      if (activePass) {
        try {
          const decoded = await decryptJsonWithAesGcm<Partial<DecryptedLocalSnapshot>>(
            encryptedEnvelope,
            activePass
          );
          personnel = Array.isArray(decoded.personnel) ? decoded.personnel : [];
          kaporlap = Array.isArray(decoded.kaporlap) ? decoded.kaporlap : [];
          regulations = Array.isArray(decoded.regulations) ? decoded.regulations : [];
          auditLog = Array.isArray(decoded.auditLog) ? decoded.auditLog : [];
        } catch (err) {
          console.warn("[LocalHubDB] Gagal mendekripsi cache lokal:", err);
        }
      }
    } else {
      // Baca cache legacy plaintext lalu migrasikan otomatis ke AES-GCM jika kunci sesi tersedia
      const [legP, legK, legR, legA] = await Promise.all([
        readAllFromStore<LocalPersonnelRecord>(db, "personnel"),
        readAllFromStore<LocalKaporlapRecord>(db, "kaporlap"),
        readAllFromStore<LocalRegulationDoc>(db, "regulations"),
        readAllFromStore<LocalAuditEntry>(db, "audit_log"),
      ]);
      personnel = legP;
      kaporlap = legK;
      regulations = legR;
      auditLog = legA;
      if (activePass && (legP.length > 0 || legK.length > 0 || legR.length > 0 || legA.length > 0)) {
        await writeEncryptedSnapshotToDb(
          db,
          { personnel: legP, kaporlap: legK, regulations: legR, auditLog: legA },
          activePass
        );
        try {
          localStorage.removeItem("diskomlekau_kaporlap_records");
        } catch {
          // ignore
        }
      }
    }

    auditLog.sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
    const cleanRegulations = regulations
      .filter((r) => !isLegacyOrSeedRegulation(r))
      .sort((a, b) =>
        String(b.effectiveDate || b.tanggalTerbit || "").localeCompare(
          String(a.effectiveDate || a.tanggalTerbit || "")
        )
      );

    const normalizedPersonnel = normalizePersonnelList(personnel, {
      sourceLabel: "IndexedDB Terenkripsi AES-GCM",
    }) as LocalPersonnelRecord[];

    return {
      personnel: normalizedPersonnel,
      kaporlap,
      regulations: cleanRegulations,
      auditLog,
      outbox,
      meta,
    };
  } catch {
    let fallbackMeta: LocalHubMeta | null = null;
    try {
      const raw = localStorage.getItem("diskomlekau_hub_meta_v2");
      if (raw) fallbackMeta = JSON.parse(raw);
    } catch {
      // ignore
    }
    return {
      personnel: [],
      kaporlap: [],
      regulations: [],
      auditLog: [],
      outbox: [],
      meta: fallbackMeta,
    };
  }
}

export async function saveLocalPersonnel(records: LocalPersonnelRecord[]): Promise<void> {
  const normalized = normalizePersonnelList(records) as LocalPersonnelRecord[];
  try {
    const db = await openDB();
    const activePass = getActiveSessionCryptoPassphrase();
    if (activePass) {
      const current = await readCurrentDecryptedSnapshot(db);
      current.personnel = normalized
        .map((p) => ({ ...p, NRP: String(p.NRP || "").trim() }))
        .filter((p) => p.NRP);
      await writeEncryptedSnapshotToDb(db, current, activePass);
      return;
    }
    const tx = db.transaction("personnel", "readwrite");
    const store = tx.objectStore("personnel");
    store.clear();
    for (const p of normalized) {
      if (p?.NRP) store.put({ ...p, NRP: String(p.NRP).trim() });
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function appendLocalAuditEntry(
  entry: Omit<LocalAuditEntry, "id" | "timestamp"> & { id?: string; timestamp?: string }
): Promise<LocalAuditEntry> {
  const fullEntry: LocalAuditEntry = {
    id: entry.id || `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: entry.timestamp || new Date().toISOString(),
    category: entry.category,
    targetId: entry.targetId,
    action: entry.action,
    summary: entry.summary,
    actor: entry.actor || "Administrator",
  };
  try {
    const db = await openDB();
    const activePass = getActiveSessionCryptoPassphrase();
    if (activePass) {
      const current = await readCurrentDecryptedSnapshot(db);
      current.auditLog = [fullEntry, ...current.auditLog.filter((a) => a.id !== fullEntry.id)].slice(0, 200);
      await writeEncryptedSnapshotToDb(db, current, activePass);
      return fullEntry;
    }
    const tx = db.transaction("audit_log", "readwrite");
    tx.objectStore("audit_log").put(fullEntry);
    await txDone(tx);
  } catch {
    // ignore
  }
  return fullEntry;
}

export async function saveLocalKaporlap(records: LocalKaporlapRecord[]): Promise<void> {
  try {
    const db = await openDB();
    const activePass = getActiveSessionCryptoPassphrase();
    if (activePass) {
      const current = await readCurrentDecryptedSnapshot(db);
      current.kaporlap = records
        .map((k) => ({ ...k, nrp: String(k.nrp || "").trim() }))
        .filter((k) => k.nrp);
      await writeEncryptedSnapshotToDb(db, current, activePass);
      localStorage.removeItem("diskomlekau_kaporlap_records");
      return;
    }
    const tx = db.transaction("kaporlap", "readwrite");
    const store = tx.objectStore("kaporlap");
    store.clear();
    for (const k of records) {
      if (k?.nrp) store.put({ ...k, nrp: String(k.nrp).trim() });
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function saveLocalRegulations(records: LocalRegulationDoc[]): Promise<void> {
  try {
    const db = await openDB();
    const clean = records.filter((r) => r?.id && !isLegacyOrSeedRegulation(r));
    const activePass = getActiveSessionCryptoPassphrase();
    if (activePass) {
      const current = await readCurrentDecryptedSnapshot(db);
      current.regulations = clean;
      await writeEncryptedSnapshotToDb(db, current, activePass);
      return;
    }
    const tx = db.transaction("regulations", "readwrite");
    const store = tx.objectStore("regulations");
    store.clear();
    for (const r of clean) {
      store.put(r);
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function clearLocalRegulationsDB(): Promise<void> {
  try {
    const db = await openDB();
    const activePass = getActiveSessionCryptoPassphrase();
    if (activePass) {
      const current = await readCurrentDecryptedSnapshot(db);
      current.regulations = [];
      await writeEncryptedSnapshotToDb(db, current, activePass);
      return;
    }
    const tx = db.transaction("regulations", "readwrite");
    tx.objectStore("regulations").clear();
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function resetLocalCacheDB(options: {
  clearRegulations?: boolean;
  clearOutbox?: boolean;
  clearAudit?: boolean;
  clearPersonnel?: boolean;
  clearKaporlap?: boolean;
}): Promise<void> {
  const clearRegulations = options.clearRegulations !== false;
  const clearOutbox = options.clearOutbox !== false;
  const clearAudit = options.clearAudit !== false;
  const clearPersonnel = options.clearPersonnel === true;
  const clearKaporlap = options.clearKaporlap === true;

  const storesToOpen: string[] = ["meta"];
  if (clearRegulations) storesToOpen.push("regulations");
  if (clearOutbox) storesToOpen.push("outbox");
  if (clearAudit) storesToOpen.push("audit_log");
  if (clearPersonnel) storesToOpen.push("personnel");
  if (clearKaporlap) storesToOpen.push("kaporlap");

  try {
    const db = await openDB();
    const tx = db.transaction(storesToOpen, "readwrite");
    if (clearRegulations) tx.objectStore("regulations").clear();
    if (clearOutbox) tx.objectStore("outbox").clear();
    if (clearAudit) tx.objectStore("audit_log").clear();
    if (clearPersonnel) tx.objectStore("personnel").clear();
    if (clearKaporlap) tx.objectStore("kaporlap").clear();
    tx.objectStore("meta").delete("hub_meta");
    await txDone(tx);
  } catch {
    // ignore
  }

  try {
    localStorage.removeItem("diskomlekau_hub_meta_v2");
    if (clearKaporlap) {
      localStorage.removeItem("diskomlekau_kaporlap_records");
    }
  } catch {
    // ignore
  }
}

export async function purgeAllLocalCollectionsData(): Promise<void> {
  try {
    const db = await openDB();
    const stores = Array.from(
      new Set([
        COLLECTIONS.MASTER_PERWIRA,
        COLLECTIONS.MASTER_BATA,
        COLLECTIONS.KAPORLAP,
        COLLECTIONS.REGULATIONS,
        COLLECTIONS.AUDIT_LOGS,
        "outbox",
        "meta",
      ])
    );
    const tx = db.transaction(stores, "readwrite");
    for (const s of stores) {
      if (db.objectStoreNames.contains(s)) {
        tx.objectStore(s).clear();
      }
    }
    await txDone(tx);
  } catch (err) {
    console.warn("Gagal membersihkan IndexedDB:", err);
  }

  // Bersihkan seluruh kunci RAM & data cache di localStorage + reset sesi login
  clearActiveSessionCryptoPassphrase();
  try {
    const PRESERVED_KEYS = new Set([
      "diskomlekau_theme",
      "diskomlekau_font_scale",
      "diskomlekau_drive_folder_id_v1",
      "diskomlekau_apps_script_url_v1",
    ]);

    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !PRESERVED_KEYS.has(key)) {
        toRemove.push(key);
      }
    }
    for (const k of toRemove) {
      localStorage.removeItem(k);
    }
  } catch (err) {
    console.warn("Gagal membersihkan localStorage:", err);
  }
}

export async function purgePwaCachesAndServiceWorker(): Promise<{
  clearedCaches: number;
  unregisteredSW: number;
}> {
  let clearedCaches = 0;
  let unregisteredSW = 0;

  if (typeof window !== "undefined") {
    if ("caches" in window) {
      try {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
        clearedCaches = keys.length;
      } catch {
        // ignore
      }
    }

    if ("serviceWorker" in navigator) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
        unregisteredSW = regs.length;
      } catch {
        // ignore
      }
    }

    try {
      localStorage.removeItem("diskomlekau_hub_meta_v2");
    } catch {
      // ignore
    }
  }

  return { clearedCaches, unregisteredSW };
}

const DRIVE_MANIFEST_META_KEY = "drive_file_manifest_v1";
const DRIVE_MANIFEST_LS_KEY = "diskomlekau_drive_manifest_v1";

export async function loadDriveFileManifest(): Promise<Record<string, SyncedDriveFileRecord>> {
  try {
    const db = await openDB();
    const res = await new Promise<Record<string, SyncedDriveFileRecord> | null>((resolve) => {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get(DRIVE_MANIFEST_META_KEY);
      req.onsuccess = () => resolve((req.result as Record<string, SyncedDriveFileRecord>) || null);
      req.onerror = () => resolve(null);
    });
    if (res && typeof res === "object") return res;
  } catch {
    // fallback ke localStorage
  }

  try {
    const raw = localStorage.getItem(DRIVE_MANIFEST_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

export async function saveDriveFileManifest(
  manifest: Record<string, SyncedDriveFileRecord>
): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(manifest, DRIVE_MANIFEST_META_KEY);
    await txDone(tx);
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(DRIVE_MANIFEST_LS_KEY, JSON.stringify(manifest));
  } catch {
    // ignore
  }
}

export async function clearDriveFileManifest(): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction("meta", "readwrite");
    tx.objectStore("meta").delete(DRIVE_MANIFEST_META_KEY);
    await txDone(tx);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(DRIVE_MANIFEST_LS_KEY);
  } catch {
    // ignore
  }
}

export async function enqueueOutboxMutation(
  mutation: Omit<OutboxMutation, "id" | "createdAt">
): Promise<OutboxMutation> {
  const item: OutboxMutation = {
    id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    syncStatus: mutation.syncStatus ?? "pending_upload",
    ...mutation,
  };
  try {
    const db = await openDB();
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").put(item);
    await txDone(tx);
  } catch {
    // ignore
  }
  return item;
}

export async function enqueueDriveUploadOutbox(params: {
  body: DriveUploadOutboxBody;
  summary: string;
}): Promise<OutboxMutation> {
  // Latest-Wins pada antrean lokal juga: ganti antrean lama untuk kategori/replacePrefix yang sama
  try {
    const db = await openDB();
    const existing = await readAllFromStore<OutboxMutation>(db, "outbox");
    const tx = db.transaction("outbox", "readwrite");
    const store = tx.objectStore("outbox");
    for (const oldItem of existing) {
      if (
        oldItem.op === "drive_upload_lekenc" &&
        oldItem.body?.replacePrefix === params.body.replacePrefix
      ) {
        store.delete(oldItem.id);
      }
    }
    const item: OutboxMutation = {
      id: `drv-${params.body.replacePrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      op: "drive_upload_lekenc",
      method: "POST",
      syncStatus: "pending_upload",
      body: params.body,
      summary: params.summary,
      createdAt: params.body.uploadedAt || new Date().toISOString(),
    };
    store.put(item);
    await txDone(tx);
    return item;
  } catch {
    return enqueueOutboxMutation({
      op: "drive_upload_lekenc",
      method: "POST",
      syncStatus: "pending_upload",
      body: params.body,
      summary: params.summary,
    });
  }
}

export async function getDriveUploadOutboxItems(): Promise<OutboxMutation[]> {
  try {
    const db = await openDB();
    const all = await readAllFromStore<OutboxMutation>(db, "outbox");
    return all
      .filter((item) => item.op === "drive_upload_lekenc")
      .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  } catch {
    return [];
  }
}

export async function removeOutboxItem(id: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").delete(id);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function getOutboxCount(): Promise<number> {
  try {
    const db = await openDB();
    return await new Promise<number>((resolve) => {
      const tx = db.transaction("outbox", "readonly");
      const req = tx.objectStore("outbox").count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

export function normalizeUploadedPersonnelRow(
  raw: Record<string, any>,
  category: PersonnelCategory,
  sourceLabel?: string
): LocalPersonnelRecord | null {
  const normalized = normalizePersonnelRecord(raw, {
    categoryHint: category,
    sourceLabel: sourceLabel || `Unggah Manual (${category})`,
    requireName: true,
  });
  if (!normalized) return null;
  return {
    ...normalized,
    kategori: category,
    updatedAt: new Date().toISOString(),
    updatedBy: "Administrator",
  };
}

export async function parsePersonnelUploadFile(
  file: File,
  category: PersonnelCategory
): Promise<LocalPersonnelRecord[]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".json")) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.personnel)
      ? parsed.personnel
      : Array.isArray(parsed?.data)
      ? parsed.data
      : [];
    const sampleHeaders = list[0] && typeof list[0] === "object" ? Object.keys(list[0]) : [];
    const semantic = inferSemanticColumnMappings(sampleHeaders, list);
    const normalizedRows = list
      .map((row: any) =>
        normalizeUploadedPersonnelRow(
          applySemanticRowMapping(row, semantic.columnMappings),
          category,
          file.name
        )
      )
      .filter((r: LocalPersonnelRecord | null): r is LocalPersonnelRecord => r !== null);
    return normalizePersonnelList(normalizedRows, {
      categoryHint: category,
      sourceLabel: file.name,
    }) as LocalPersonnelRecord[];
  }

  // .xlsx / .xls / .csv dibaca langsung di perangkat menggunakan library XLSX + Semantic Column Profiler
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: "array" });
  const collected: LocalPersonnelRecord[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const { headers, rows } = parseExcelMatrixWithSubheaders(sheet);
    if (rows.length === 0) continue;
    const semantic = inferSemanticColumnMappings(headers, rows);
    for (const row of rows) {
      const mappedRow = applySemanticRowMapping(row, semantic.columnMappings);
      const normalized = normalizeUploadedPersonnelRow(mappedRow, category, `${file.name} [${sheetName}]`);
      if (normalized) {
        collected.push(normalized);
      }
    }
  }
  return normalizePersonnelList(collected, {
    categoryHint: category,
    sourceLabel: file.name,
    strictNrp: true,
  }) as LocalPersonnelRecord[];
}

export async function downloadBackupJson(
  pkg: BackupPackageV1,
  passphraseOverride?: string
): Promise<{ filename: string; encrypted: boolean }> {
  const passphrase = (
    passphraseOverride ??
    getActiveSessionCryptoPassphrase() ??
    ""
  ).trim();
  if (!passphrase) {
    throw new Error("Masukkan NRP (6 digit) atau passphrase untuk mengenkripsi Paket JSON.");
  }

  const envelope = await encryptJsonWithAesGcm(pkg, passphrase);
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const filename = `backup-diskomlekau-aesgcm-${stamp}.json`;
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
  return { filename, encrypted: true };
}

export function formatIndonesianTimestamp(iso?: string): string {
  if (!iso) return "Belum tersinkron";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatSyncError(err: unknown, fallback = "Terjadi kendala saat memproses permintaan."): string {
  if (err === null || err === undefined) return fallback;
  if (typeof err === "string") {
    const cleaned = err.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return !cleaned || cleaned === "[object Object]" ? fallback : cleaned;
  }
  if (err instanceof Error) {
    if (err.name === "AbortError" || err.name === "TimeoutError") {
      return "Koneksi timeout. Data lokal tetap tersedia.";
    }
    return formatSyncError(err.message, fallback);
  }
  if (typeof err === "object") {
    const obj = err as Record<string, unknown>;
    for (const k of ["error", "message", "detail", "reason", "msg"]) {
      if (obj[k]) {
        const res = formatSyncError(obj[k], "");
        if (res) return res;
      }
    }
  }
  return fallback;
}
