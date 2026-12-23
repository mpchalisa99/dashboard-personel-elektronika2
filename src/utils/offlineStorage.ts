import { Personnel } from "../mockData";

const DB_NAME = "diskomlekau_db";
const DB_VERSION = 1;
const STORE_PERSONNEL = "personnel_store";
const STORE_METADATA = "metadata_store";

const LOCAL_STORAGE_KEY = "diskomlekau_offline_personnel";
const LOCAL_STORAGE_META_KEY = "diskomlekau_offline_meta";

export interface OfflineCacheMetadata {
  lastUpdated: string; // ISO string
  formattedDate: string; // Indonesian readable format
  count: number;
  source: "indexeddb" | "localstorage" | "none";
}

/**
 * Format date to standard Indonesian military/office format: e.g. "23 Sep 2026, 20:45 WIB"
 */
function formatIndonesianDateTime(date: Date): string {
  try {
    const day = date.getDate();
    const months = [
      "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
      "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
    ];
    const month = months[date.getMonth()];
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${day} ${month} ${year}, ${hours}:${minutes} WIB`;
  } catch {
    return date.toLocaleString("id-ID");
  }
}

/**
 * Initialize and open IndexedDB
 */
function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB tidak didukung pada browser ini."));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_PERSONNEL)) {
        db.createObjectStore(STORE_PERSONNEL);
      }
      if (!db.objectStoreNames.contains(STORE_METADATA)) {
        db.createObjectStore(STORE_METADATA);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Gagal membuka IndexedDB"));
  });
}

/**
 * Save bank data personel automatically to IndexedDB with LocalStorage fallback
 */
export async function savePersonnelOffline(data: Personnel[]): Promise<boolean> {
  if (!data || !Array.isArray(data) || data.length === 0) {
    return false;
  }

  const now = new Date();
  const meta: OfflineCacheMetadata = {
    lastUpdated: now.toISOString(),
    formattedDate: formatIndonesianDateTime(now),
    count: data.length,
    source: "indexeddb",
  };

  let idbSuccess = false;

  // 1. Primary: Save to IndexedDB
  try {
    const db = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PERSONNEL, STORE_METADATA], "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);

      const personnelStore = tx.objectStore(STORE_PERSONNEL);
      personnelStore.put(data, "personnel_records");

      const metaStore = tx.objectStore(STORE_METADATA);
      metaStore.put(meta, "sync_info");
    });
    idbSuccess = true;
  } catch (idbErr) {
    console.warn("Peringatan IndexedDB:", idbErr);
  }

  // 2. Secondary backup: Always update LocalStorage as immediate zero-delay fallback
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    localStorage.setItem(LOCAL_STORAGE_META_KEY, JSON.stringify({
      ...meta,
      source: "localstorage",
    }));
  } catch (lsErr) {
    // If LocalStorage quota is exceeded (e.g. huge json), keep indexeddb
    console.warn("Peringatan LocalStorage:", lsErr);
  }

  return idbSuccess;
}

/**
 * Load bank data personel from IndexedDB or LocalStorage
 */
export async function loadPersonnelOffline(): Promise<{
  data: Personnel[];
  metadata: OfflineCacheMetadata | null;
}> {
  // 1. Try reading from IndexedDB
  try {
    const db = await openIndexedDB();
    const result = await new Promise<{
      data: Personnel[];
      metadata: OfflineCacheMetadata | null;
    }>((resolve, reject) => {
      const tx = db.transaction([STORE_PERSONNEL, STORE_METADATA], "readonly");
      tx.onerror = () => reject(tx.error);

      const personnelStore = tx.objectStore(STORE_PERSONNEL);
      const metaStore = tx.objectStore(STORE_METADATA);

      const getReq = personnelStore.get("personnel_records");
      const metaReq = metaStore.get("sync_info");

      tx.oncomplete = () => {
        const records = getReq.result as Personnel[] | undefined;
        const meta = metaReq.result as OfflineCacheMetadata | undefined;
        if (records && Array.isArray(records) && records.length > 0) {
          resolve({
            data: records,
            metadata: meta || {
              lastUpdated: new Date().toISOString(),
              formattedDate: "Tersimpan",
              count: records.length,
              source: "indexeddb",
            },
          });
        } else {
          resolve({ data: [], metadata: null });
        }
      };
    });

    if (result.data.length > 0) {
      return result;
    }
  } catch (idbErr) {
    console.warn("Gagal membaca dari IndexedDB, beralih ke LocalStorage:", idbErr);
  }

  // 2. Fallback to LocalStorage
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const rawMeta = localStorage.getItem(LOCAL_STORAGE_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const parsedMeta = rawMeta ? JSON.parse(rawMeta) : null;
        return {
          data: parsed,
          metadata: parsedMeta || {
            lastUpdated: new Date().toISOString(),
            formattedDate: "Tersimpan di Penyimpanan Lokal",
            count: parsed.length,
            source: "localstorage",
          },
        };
      }
    }
  } catch (lsErr) {
    console.warn("Gagal membaca dari LocalStorage:", lsErr);
  }

  return { data: [], metadata: null };
}

/**
 * Read only metadata of cached offline data
 */
export async function getOfflineMetadata(): Promise<OfflineCacheMetadata | null> {
  try {
    const db = await openIndexedDB();
    const meta = await new Promise<OfflineCacheMetadata | null>((resolve) => {
      const tx = db.transaction([STORE_METADATA], "readonly");
      const metaStore = tx.objectStore(STORE_METADATA);
      const req = metaStore.get("sync_info");
      tx.oncomplete = () => resolve(req.result || null);
      tx.onerror = () => resolve(null);
    });
    if (meta) return meta;
  } catch {
    // ignore
  }

  try {
    const rawMeta = localStorage.getItem(LOCAL_STORAGE_META_KEY);
    if (rawMeta) return JSON.parse(rawMeta);
  } catch {
    // ignore
  }

  return null;
}
