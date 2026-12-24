import {
  DEFAULT_APPS_SCRIPT_BRIDGE_URL,
  DEFAULT_DRIVE_FOLDER_ID,
  getStoredAppsScriptUrl,
  getStoredDriveFolderId,
} from "./googleDriveVault";
import {
  loadDriveFileManifest,
  saveDriveFileManifest,
  saveSnapshotToLocalDB,
  touchLocalCheckTimestamp,
  type LocalKaporlapRecord,
  type LocalPersonnelRecord,
  type LocalRegulationDoc,
  type SyncedDriveFileRecord,
} from "./localHubDb";
import {
  inspectAndClassifyDriveFiles,
  type DriveClassifiedItemReport,
} from "./driveSmartClassifier";
import { mergeNormalizedPersonnel, normalizeNrp } from "./personnelNormalizer";

export interface AppsScriptRemoteFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  downloadUrl: string;
}

export interface PendingEncryptedDriveFile {
  remoteMeta: AppsScriptRemoteFile;
  file: File;
}

export interface AppsScriptSyncResult {
  ok: boolean;
  offline?: boolean;
  upToDate?: boolean;
  message: string;
  downloadedCount: number;
  totalRemoteFiles: number;
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  reports: DriveClassifiedItemReport[];
  pendingEncryptedFiles: PendingEncryptedDriveFile[];
  syncedAt: string;
}

function buildBridgeListUrl(bridgeUrl: string, folderId: string): string {
  const base = (bridgeUrl || DEFAULT_APPS_SCRIPT_BRIDGE_URL).trim();
  const fId = (folderId || DEFAULT_DRIVE_FOLDER_ID).trim();
  try {
    const u = new URL(base);
    if (fId) {
      u.searchParams.set("folderId", fId);
    }
    return u.toString();
  } catch {
    return base;
  }
}

async function fetchAppsScriptListing(bridgeUrl: string, folderId: string): Promise<{
  ok: boolean;
  files: AppsScriptRemoteFile[];
  reason?: string;
}> {
  const targetUrl = buildBridgeListUrl(bridgeUrl, folderId);

  const parseJsonPayload = (json: any) => {
    if (!json || json.ok === false) {
      return {
        ok: false,
        files: [] as AppsScriptRemoteFile[],
        reason: String(json?.error || json?.message || "Respons Jembatan Apps Script tidak valid."),
      };
    }
    const rawFiles = Array.isArray(json.files) ? json.files : Array.isArray(json) ? json : [];
    const normalized: AppsScriptRemoteFile[] = rawFiles
      .filter((f: any) => f && f.id && f.name)
      .map((f: any) => ({
        id: String(f.id),
        name: String(f.name),
        mimeType: String(f.mimeType || "application/octet-stream"),
        modifiedTime: String(f.modifiedTime || ""),
        downloadUrl: String(
          f.downloadUrl || `https://drive.google.com/uc?export=download&id=${encodeURIComponent(String(f.id))}`
        ),
      }));
    return { ok: true, files: normalized };
  };

  // 1. Coba fetch langsung ke URL Apps Script (/exec)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const res = await fetch(targetUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      return parseJsonPayload(json);
    }
  } catch {
    // Kemungkinan CORS/redirect di preview atau WebView — lanjutkan ke proxy server aman
  }

  // 2. Fallback melalui server proxy (/api/drive-bridge/list) untuk melewati hambatan CORS redirect GAS
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    const proxyRes = await fetch(
      `/api/drive-bridge/list?url=${encodeURIComponent(targetUrl)}`,
      {
        method: "GET",
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!proxyRes.ok) {
      const errBody = await proxyRes.json().catch(() => null);
      return {
        ok: false,
        files: [],
        reason: errBody?.error || `Jembatan Apps Script belum merespons (${proxyRes.status}).`,
      };
    }

    const json = await proxyRes.json();
    return parseJsonPayload(json);
  } catch {
    return {
      ok: false,
      files: [],
      reason: "Tidak dapat terhubung ke Jembatan Apps Script. Menggunakan cache IndexedDB.",
    };
  }
}

async function downloadRemoteDriveFile(meta: AppsScriptRemoteFile): Promise<File | null> {
  const tryFetchBlob = async (url: string): Promise<Blob | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const contentType = res.headers.get("content-type") || "";
      const blob = await res.blob();
      // Pastikan Google Drive download tidak mengembalikan halaman HTML virus-scan warning untuk file biner
      if (
        contentType.includes("text/html") &&
        /\.(xlsx|xls|lekenc|docx|pdf|jpg|jpeg|png|webp)$/i.test(meta.name)
      ) {
        return null;
      }
      return blob;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let blob = await tryFetchBlob(meta.downloadUrl);
  if (!blob) {
    blob = await tryFetchBlob(
      `/api/drive-bridge/download?url=${encodeURIComponent(meta.downloadUrl)}&name=${encodeURIComponent(meta.name)}`
    );
  }
  if (!blob) return null;

  return new File([blob], meta.name, {
    type: meta.mimeType || blob.type || "application/octet-stream",
    lastModified: meta.modifiedTime ? new Date(meta.modifiedTime).getTime() || Date.now() : Date.now(),
  });
}

function mergeClassifiedIntoExisting(params: {
  existingPersonnel: LocalPersonnelRecord[];
  existingKaporlap: LocalKaporlapRecord[];
  existingRegulations: LocalRegulationDoc[];
  incomingPersonnel: LocalPersonnelRecord[];
  incomingKaporlap: LocalKaporlapRecord[];
  incomingRegulations: LocalRegulationDoc[];
}): {
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
} {
  const pMap = new Map<string, LocalPersonnelRecord>();
  for (const p of params.existingPersonnel) {
    const nrp = normalizeNrp(p.NRP);
    if (nrp) pMap.set(nrp, p);
  }
  for (const rec of params.incomingPersonnel) {
    const nrp = normalizeNrp(rec.NRP);
    if (!nrp) continue;
    const merged = mergeNormalizedPersonnel(pMap.get(nrp), rec, {
      sourceLabel: rec._SOURCE_META?.sourceLabels?.[0] || rec.updatedBy || "Auto-Sync Google Drive",
      updatedBy: "Auto-Sync Drive",
    });
    if (merged) pMap.set(nrp, merged as LocalPersonnelRecord);
  }

  const kMap = new Map<string, LocalKaporlapRecord>();
  for (const k of params.existingKaporlap) {
    const nrp = normalizeNrp(k.nrp);
    if (nrp) kMap.set(nrp, k);
  }
  for (const k of params.incomingKaporlap) {
    const nrp = normalizeNrp(k.nrp);
    if (nrp) kMap.set(nrp, k);
  }

  const rMap = new Map<string, LocalRegulationDoc>();
  for (const r of params.existingRegulations) {
    if (r?.id) rMap.set(r.id, r);
  }
  for (const r of params.incomingRegulations) {
    if (r?.id) rMap.set(r.id, r);
  }

  return {
    personnel: Array.from(pMap.values()),
    kaporlap: Array.from(kMap.values()),
    regulations: Array.from(rMap.values()),
  };
}

/**
 * Sinkronisasi Inkemental Google Drive via Google Apps Script Web App (/exec).
 * Hanya mengunduh dan memproses file baru atau yang modifiedTime-nya berubah dibanding manifest IndexedDB.
 */
export async function syncFromAppsScriptBridge(params: {
  existingPersonnel: LocalPersonnelRecord[];
  existingKaporlap: LocalKaporlapRecord[];
  existingRegulations: LocalRegulationDoc[];
  bridgeUrl?: string;
  folderId?: string;
  forceFullResync?: boolean;
  passphrase?: string;
}): Promise<AppsScriptSyncResult> {
  const nowIso = new Date().toISOString();
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

  if (!isOnline) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    return {
      ok: false,
      offline: true,
      message: "Perangkat sedang offline — menggunakan cache IndexedDB terakhir.",
      downloadedCount: 0,
      totalRemoteFiles: 0,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      syncedAt: nowIso,
    };
  }

  const bridgeUrl = (params.bridgeUrl || getStoredAppsScriptUrl() || DEFAULT_APPS_SCRIPT_BRIDGE_URL).trim();
  const folderId = (params.folderId || getStoredDriveFolderId() || DEFAULT_DRIVE_FOLDER_ID).trim();

  const listing = await fetchAppsScriptListing(bridgeUrl, folderId);
  if (!listing.ok) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    return {
      ok: false,
      message: listing.reason || "Koneksi Jembatan Drive tertunda — menggunakan cache lokal.",
      downloadedCount: 0,
      totalRemoteFiles: 0,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      syncedAt: nowIso,
    };
  }

  const remoteFiles = listing.files;
  const manifest = params.forceFullResync ? {} : await loadDriveFileManifest();
  const isLocalEmpty =
    params.existingPersonnel.length === 0 &&
    params.existingRegulations.length === 0 &&
    params.existingKaporlap.length === 0;

  // Abaikan folder Google Drive jika ada entry folder di list
  const eligibleFiles = remoteFiles.filter(
    (f) => f.mimeType !== "application/vnd.google-apps.folder"
  );

  const changedFiles = eligibleFiles.filter((f) => {
    if (isLocalEmpty) return true;
    const prev = manifest[f.id];
    if (!prev) return true;
    if (f.modifiedTime && prev.modifiedTime !== f.modifiedTime) return true;
    return false;
  });

  if (changedFiles.length === 0) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    return {
      ok: true,
      upToDate: true,
      message: `Data sudah mutakhir (Sync OK) · ${eligibleFiles.length} berkas Drive terpantau`,
      downloadedCount: 0,
      totalRemoteFiles: eligibleFiles.length,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      syncedAt: nowIso,
    };
  }

  const downloadedPairs: Array<{ meta: AppsScriptRemoteFile; file: File }> = [];
  for (const remoteMeta of changedFiles) {
    const file = await downloadRemoteDriveFile(remoteMeta);
    if (file) {
      downloadedPairs.push({ meta: remoteMeta, file });
    }
  }

  if (downloadedPairs.length === 0) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    return {
      ok: false,
      message: "Berkas baru terdeteksi namun gagal diunduh sementara. Cache lokal tetap dipertahankan.",
      downloadedCount: 0,
      totalRemoteFiles: eligibleFiles.length,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      syncedAt: nowIso,
    };
  }

  const plainPairs = downloadedPairs.filter((p) => !p.file.name.toLowerCase().endsWith(".lekenc"));
  const encryptedPairs = downloadedPairs.filter((p) => p.file.name.toLowerCase().endsWith(".lekenc"));

  // Proses file non-.lekenc terlebih dahulu (atau termasuk .lekenc bila passphrase sudah diberikan)
  const filesToProcess = params.passphrase?.trim()
    ? downloadedPairs.map((p) => p.file)
    : plainPairs.map((p) => p.file);

  let parsed = {
    reports: [] as DriveClassifiedItemReport[],
    personnel: [] as LocalPersonnelRecord[],
    kaporlap: [] as LocalKaporlapRecord[],
    regulations: [] as LocalRegulationDoc[],
    auditLog: [] as any[],
    needsPassphraseFiles: [] as string[],
    mergedStats: {
      totalFiles: 0,
      personnelCount: 0,
      kaporlapCount: 0,
      regulationCount: 0,
      dedupedNrpCount: 0,
    },
  };

  if (filesToProcess.length > 0) {
    parsed = await inspectAndClassifyDriveFiles({
      files: filesToProcess,
      passphrase: params.passphrase?.trim() || "",
      enableImageAiVision: isOnline,
    });
  }

  const merged = mergeClassifiedIntoExisting({
    existingPersonnel: params.existingPersonnel,
    existingKaporlap: params.existingKaporlap,
    existingRegulations: params.existingRegulations,
    incomingPersonnel: parsed.personnel,
    incomingKaporlap: parsed.kaporlap,
    incomingRegulations: parsed.regulations,
  });

  if (filesToProcess.length > 0) {
    await saveSnapshotToLocalDB({
      personnel: merged.personnel,
      kaporlap: merged.kaporlap,
      regulations: merged.regulations,
      revision: Date.now(),
      syncedAt: nowIso,
      lastUpdatedBy: "Auto-Sync Apps Script Drive",
    });

    const nextManifest: Record<string, SyncedDriveFileRecord> = { ...manifest };
    const processedPairs = params.passphrase?.trim() ? downloadedPairs : plainPairs;
    for (const pair of processedPairs) {
      const reportForFile = parsed.reports.find((r) => r.fileName === pair.meta.name);
      nextManifest[pair.meta.id] = {
        id: pair.meta.id,
        name: pair.meta.name,
        mimeType: pair.meta.mimeType,
        modifiedTime: pair.meta.modifiedTime,
        lastSyncedAt: nowIso,
        classification: reportForFile?.classification,
      };
    }
    await saveDriveFileManifest(nextManifest);
  }

  const pendingEncryptedFiles: PendingEncryptedDriveFile[] = params.passphrase?.trim()
    ? []
    : encryptedPairs.map((p) => ({ remoteMeta: p.meta, file: p.file }));

  const processedCount = params.passphrase?.trim() ? downloadedPairs.length : plainPairs.length;

  return {
    ok: true,
    upToDate: false,
    message:
      pendingEncryptedFiles.length > 0
        ? `Sinkronisasi parsial: ${processedCount} file diproses, ${pendingEncryptedFiles.length} file .lekenc menunggu passphrase di memori.`
        : `Sync Drive selesai: ${processedCount} file baru/berubah diproses (${merged.personnel.length} Personel, ${merged.regulations.length} Regulasi).`,
    downloadedCount: processedCount,
    totalRemoteFiles: eligibleFiles.length,
    personnel: merged.personnel,
    kaporlap: merged.kaporlap,
    regulations: merged.regulations,
    reports: parsed.reports,
    pendingEncryptedFiles,
    syncedAt: nowIso,
  };
}

/**
 * Mendekripsi file .lekenc yang tertunda di memori menggunakan passphrase sementara (tanpa pernah menyimpan passphrase).
 */
export async function decryptPendingDriveVaultFiles(params: {
  pendingFiles: PendingEncryptedDriveFile[];
  passphrase: string;
  existingPersonnel: LocalPersonnelRecord[];
  existingKaporlap: LocalKaporlapRecord[];
  existingRegulations: LocalRegulationDoc[];
}): Promise<{
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  message: string;
}> {
  const pass = params.passphrase.trim();
  if (!pass) {
    throw new Error("Masukkan passphrase AES-256-GCM terlebih dahulu.");
  }

  const parsed = await inspectAndClassifyDriveFiles({
    files: params.pendingFiles.map((p) => p.file),
    passphrase: pass,
    enableImageAiVision: false,
  });

  const merged = mergeClassifiedIntoExisting({
    existingPersonnel: params.existingPersonnel,
    existingKaporlap: params.existingKaporlap,
    existingRegulations: params.existingRegulations,
    incomingPersonnel: parsed.personnel,
    incomingKaporlap: parsed.kaporlap,
    incomingRegulations: parsed.regulations,
  });

  const nowIso = new Date().toISOString();
  await saveSnapshotToLocalDB({
    personnel: merged.personnel,
    kaporlap: merged.kaporlap,
    regulations: merged.regulations,
    revision: Date.now(),
    syncedAt: nowIso,
    lastUpdatedBy: "Dekripsi Brankas Auto-Sync (.lekenc)",
  });

  const manifest = await loadDriveFileManifest();
  for (const item of params.pendingFiles) {
    manifest[item.remoteMeta.id] = {
      id: item.remoteMeta.id,
      name: item.remoteMeta.name,
      mimeType: item.remoteMeta.mimeType,
      modifiedTime: item.remoteMeta.modifiedTime,
      lastSyncedAt: nowIso,
      classification: "vault",
    };
  }
  await saveDriveFileManifest(manifest);

  return {
    personnel: merged.personnel,
    kaporlap: merged.kaporlap,
    regulations: merged.regulations,
    message: `Brankas .lekenc terdekripsi di memori: ${merged.personnel.length} Personel, ${merged.regulations.length} Regulasi.`,
  };
}
