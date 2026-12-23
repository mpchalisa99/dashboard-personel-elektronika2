import * as XLSX from "xlsx";
import type { Personnel } from "../mockData";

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
  updatedAt?: string;
  updatedBy?: string;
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
  replacedById?: string;
  isSeedData?: boolean;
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
  | "personnel_import"
  | "personnel_upsert"
  | "kaporlap_upsert"
  | "kaporlap_delete"
  | "regulation_upsert"
  | "regulation_delete"
  | "regulations_clear"
  | "restore_backup"
  | "reset_cache";

export interface OutboxMutation {
  id: string;
  op?: OutboxOpType;
  endpoint?: string;
  method?: "POST" | "PUT" | "DELETE";
  body?: any;
  summary: string;
  createdAt: string;
}

export interface LocalHubMeta {
  revision: number;
  lastSyncedAt: string;
  lastCheckedAt?: string;
  lastUpdatedBy: string;
  totalPersonnel: number;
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
  lastUpdatedBy?: string;
}): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(["personnel", "kaporlap", "regulations", "audit_log", "meta"], "readwrite");
    const pStore = tx.objectStore("personnel");
    const kStore = tx.objectStore("kaporlap");
    const rStore = tx.objectStore("regulations");
    const aStore = tx.objectStore("audit_log");
    const mStore = tx.objectStore("meta");

    pStore.clear();
    for (const p of params.personnel) {
      if (p?.NRP) pStore.put({ ...p, NRP: String(p.NRP).trim() });
    }

    kStore.clear();
    for (const k of params.kaporlap) {
      if (k?.nrp) kStore.put({ ...k, nrp: String(k.nrp).trim() });
    }

    rStore.clear();
    for (const r of params.regulations) {
      if (r?.id && !isLegacyOrSeedRegulation(r)) rStore.put(r);
    }

    if (Array.isArray(params.auditLog)) {
      aStore.clear();
      for (const a of params.auditLog.slice(0, 200)) {
        if (a?.id) aStore.put(a);
      }
    }

    const meta: LocalHubMeta = {
      revision: params.revision,
      lastSyncedAt: params.syncedAt,
      lastCheckedAt: params.syncedAt,
      lastUpdatedBy: params.lastUpdatedBy || "Pos Pusat",
      totalPersonnel: params.personnel.length,
    };
    mStore.put(meta, "hub_meta");
    await txDone(tx);
  } catch (err) {
    console.warn("[LocalHubDB] Gagal menyimpan snapshot ke IndexedDB:", err);
  }

  // Simpan metadata ringan di localStorage sebagai fallback cepat
  try {
    localStorage.setItem(
      "diskomlekau_hub_meta_v2",
      JSON.stringify({
        revision: params.revision,
        lastSyncedAt: params.syncedAt,
        lastCheckedAt: params.syncedAt,
        lastUpdatedBy: params.lastUpdatedBy || "Pos Pusat",
        totalPersonnel: params.personnel.length,
      })
    );
    localStorage.setItem("diskomlekau_kaporlap_records", JSON.stringify(params.kaporlap));
  } catch {
    // abaikan jika kuota localStorage penuh
  }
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
    const [personnel, kaporlap, regulations, auditLog, outbox] = await Promise.all([
      readAllFromStore<LocalPersonnelRecord>(db, "personnel"),
      readAllFromStore<LocalKaporlapRecord>(db, "kaporlap"),
      readAllFromStore<LocalRegulationDoc>(db, "regulations"),
      readAllFromStore<LocalAuditEntry>(db, "audit_log"),
      readAllFromStore<OutboxMutation>(db, "outbox"),
    ]);

    const meta = await new Promise<LocalHubMeta | null>((resolve) => {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get("hub_meta");
      req.onsuccess = () => resolve((req.result as LocalHubMeta) || null);
      req.onerror = () => resolve(null);
    });

    auditLog.sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
    const cleanRegulations = regulations
      .filter((r) => !isLegacyOrSeedRegulation(r))
      .sort((a, b) =>
        String(b.effectiveDate || b.tanggalTerbit || "").localeCompare(
          String(a.effectiveDate || a.tanggalTerbit || "")
        )
      );

    return { personnel, kaporlap, regulations: cleanRegulations, auditLog, outbox, meta };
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
  try {
    const db = await openDB();
    const tx = db.transaction("personnel", "readwrite");
    const store = tx.objectStore("personnel");
    store.clear();
    for (const p of records) {
      if (p?.NRP) store.put({ ...p, NRP: String(p.NRP).trim() });
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function saveLocalKaporlap(records: LocalKaporlapRecord[]): Promise<void> {
  try {
    const db = await openDB();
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
  try {
    localStorage.setItem("diskomlekau_kaporlap_records", JSON.stringify(records));
  } catch {
    // ignore
  }
}

export async function saveLocalRegulations(records: LocalRegulationDoc[]): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction("regulations", "readwrite");
    const store = tx.objectStore("regulations");
    store.clear();
    for (const r of records) {
      if (r?.id && !isLegacyOrSeedRegulation(r)) store.put(r);
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function clearLocalRegulationsDB(): Promise<void> {
  try {
    const db = await openDB();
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

export async function enqueueOutboxMutation(
  mutation: Omit<OutboxMutation, "id" | "createdAt">
): Promise<OutboxMutation> {
  const item: OutboxMutation = {
    id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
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
  category: PersonnelCategory
): LocalPersonnelRecord | null {
  const upper: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw || {})) {
    const key = k.toUpperCase().trim().replace(/\s+/g, "_");
    upper[key] = typeof v === "string" ? v.trim() : v;
  }

  const nrpRaw =
    upper.NRP ??
    upper["N_R_P"] ??
    upper.NO_NRP ??
    upper.NIP ??
    "";
  const nrp = String(nrpRaw).replace(/\.0$/, "").trim();
  const nama = String(upper.NAMA ?? upper.NAMA_LENGKAP ?? upper.NAME ?? "").trim();
  if (!nrp || !nama) return null;

  const pangkat = String(upper.PANGKAT ?? upper.PKT ?? upper.RANK ?? "").trim();
  const tahunRaw = Number(upper.TAHUN_LULUS ?? upper.LETING ?? upper.TAHUN ?? 0) || 0;
  const sumberMasuk = String(upper.SUMBER_PA ?? upper.SUMBER_MASUK ?? upper.SUMBER ?? "").trim();

  return {
    NRP: nrp,
    NAMA: nama,
    PANGKAT: pangkat,
    SUB_KORPS: String(upper.SUB_KORPS ?? upper.SUB_KORP ?? upper.PROFESI ?? upper.KORPS ?? "Elektronika").trim(),
    PROFESI: String(upper.PROFESI ?? upper.SUB_KORPS ?? upper.SUB_KORP ?? "Elektronika").trim(),
    JABATAN: String(upper.JABATAN ?? upper.JAB ?? "-").trim(),
    KOTAMA: String(upper.KOTAMA ?? "").trim() || undefined,
    KOTAS: String(upper.KOTAS ?? "").trim() || undefined,
    SATUAN: String(upper.SATUAN ?? upper.KESATUAN ?? upper.SATKER ?? "").trim() || undefined,
    STATUS_DINAS: String(upper.STATUS_DINAS ?? upper.STATUS ?? "Struktural").trim(),
    TMP_LAHIR: String(upper.TMP_LAHIR ?? upper.TEMPAT_LAHIR ?? "").trim() || undefined,
    TGL_LAHIR: String(upper.TGL_LAHIR ?? upper.TANGGAL_LAHIR ?? "").trim(),
    TMT_PANGKAT: String(upper.TMT_PANGKAT ?? upper.TMT_PKT ?? "").trim(),
    TMT_JABATAN: String(upper.TMT_JABATAN ?? upper.TMT_JAB ?? "").trim() || undefined,
    TGL_SKEP: String(upper.TGL_SKEP ?? "").trim() || undefined,
    SUMBER_PA: sumberMasuk,
    sumber_masuk: sumberMasuk,
    TAHUN_LULUS: tahunRaw,
    tahun_lulus: tahunRaw,
    DIKBANG: String(upper.DIKBANG ?? upper.DIK_MIL ?? "").trim(),
    PENDIDIKAN: String(upper.PENDIDIKAN ?? upper.DIK_UMUM ?? "").trim(),
    TGL_PENSIUN: String(upper.TGL_PENSIUN ?? upper.PENSIUN ?? "").trim() || undefined,
    kategori: category,
    updatedAt: new Date().toISOString(),
    updatedBy: "Kasubdis Binproflek",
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
    return list
      .map((row: any) => normalizeUploadedPersonnelRow(row, category))
      .filter((r: LocalPersonnelRecord | null): r is LocalPersonnelRecord => r !== null);
  }

  // .xlsx / .xls / .csv dibaca langsung di perangkat menggunakan library XLSX
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: "array" });
  const results: LocalPersonnelRecord[] = [];
  const seen = new Set<string>();

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
    for (const row of rows) {
      const normalized = normalizeUploadedPersonnelRow(row, category);
      if (normalized && !seen.has(normalized.NRP)) {
        seen.add(normalized.NRP);
        results.push(normalized);
      }
    }
  }
  return results;
}

export function downloadBackupJson(pkg: BackupPackageV1) {
  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-diskomlekau-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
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
