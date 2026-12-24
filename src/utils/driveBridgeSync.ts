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
}

export interface DriveFailedFileInfo {
  fileName: string;
  reason: string;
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
  failedFiles: DriveFailedFileInfo[];
  syncedAt: string;
}

function buildBridgeListUrl(bridgeUrl: string, folderId: string): string {
  const base = (bridgeUrl || DEFAULT_APPS_SCRIPT_BRIDGE_URL).trim();
  const fId = (folderId || DEFAULT_DRIVE_FOLDER_ID).trim();
  try {
    const u = new URL(base);
    u.searchParams.delete("fileId");
    if (fId) {
      u.searchParams.set("folderId", fId);
    }
    return u.toString();
  } catch {
    return base;
  }
}

function buildBridgeFileUrl(bridgeUrl: string, fileId: string): string {
  const base = (bridgeUrl || DEFAULT_APPS_SCRIPT_BRIDGE_URL).trim();
  try {
    const u = new URL(base);
    u.searchParams.delete("folderId");
    u.searchParams.set("fileId", fileId);
    return u.toString();
  } catch {
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}fileId=${encodeURIComponent(fileId)}`;
  }
}

function base64ToUint8Array(base64Input: string): Uint8Array {
  let cleaned = base64Input.trim().replace(/\s+/g, "");
  const commaIdx = cleaned.indexOf(",");
  if (cleaned.startsWith("data:") && commaIdx !== -1) {
    cleaned = cleaned.slice(commaIdx + 1);
  }
  cleaned = cleaned.replace(/-/g, "+").replace(/_/g, "/");
  const mod = cleaned.length % 4;
  if (mod > 0) {
    cleaned += "=".repeat(4 - mod);
  }

  const binaryStr = atob(cleaned);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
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
      }));
    return { ok: true, files: normalized };
  };

  // 1. Coba fetch langsung ke URL Apps Script (/exec)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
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
    const timer = setTimeout(() => controller.abort(), 20000);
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

async function fetchAppsScriptFileJson(
  fileUrl: string
): Promise<{ ok: boolean; json?: any; reason?: string }> {
  let directHttpReason: string | null = null;

  // 1. Fetch langsung ke ${APPS_SCRIPT_URL}?fileId=...
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);
    const res = await fetch(fileUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timer);

    const text = await res.text();
    try {
      const json = JSON.parse(text);
      if (json && json.ok === false) {
        return {
          ok: false,
          reason: String(json.error || json.message || `Apps Script menolak unduhan (HTTP ${res.status}).`),
        };
      }
      if (res.ok && json) {
        return { ok: true, json };
      }
      directHttpReason = `HTTP ${res.status}`;
    } catch {
      if (!res.ok) {
        directHttpReason = `HTTP ${res.status}`;
      }
    }
  } catch {
    // Kemungkinan CORS redirect GAS di WebView/browser — lanjutkan melalui proxy lokal
  }

  // 2. Fallback aman melalui server proxy (/api/drive-bridge/list?url=...)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 32000);
    const proxyRes = await fetch(
      `/api/drive-bridge/list?url=${encodeURIComponent(fileUrl)}`,
      {
        method: "GET",
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    const errOrJson = await proxyRes.json().catch(() => null);
    if (!proxyRes.ok) {
      return {
        ok: false,
        reason:
          errOrJson?.error ||
          directHttpReason ||
          `Server proxy gagal mengunduh file (HTTP ${proxyRes.status}).`,
      };
    }
    if (!errOrJson) {
      return {
        ok: false,
        reason: "Respons kosong dari Jembatan Apps Script.",
      };
    }
    if (errOrJson.ok === false) {
      return {
        ok: false,
        reason: String(errOrJson.error || errOrJson.message || "Apps Script gagal membaca berkas."),
      };
    }
    return { ok: true, json: errOrJson };
  } catch (err: any) {
    return {
      ok: false,
      reason:
        err?.name === "AbortError"
          ? "Waktu koneksi habis saat mengunduh berkas dari Apps Script."
          : directHttpReason || "Gagal menghubungi endpoint Apps Script untuk unduhan berkas.",
    };
  }
}

async function downloadRemoteDriveFile(
  bridgeUrl: string,
  meta: AppsScriptRemoteFile
): Promise<{ ok: boolean; file?: File; fileName?: string; reason?: string }> {
  const fileUrl = buildBridgeFileUrl(bridgeUrl, meta.id);
  const fetched = await fetchAppsScriptFileJson(fileUrl);
  if (!fetched.ok) {
    return {
      ok: false,
      fileName: meta.name,
      reason: fetched.reason || "Gagal mengambil berkas dari Apps Script.",
    };
  }

  const payload = fetched.json;
  if (!payload || payload.ok === false) {
    return {
      ok: false,
      fileName: meta.name,
      reason: String(payload?.error || payload?.message || "Respons Apps Script tidak valid."),
    };
  }

  const base64Str = typeof payload.base64 === "string" ? payload.base64 : "";
  if (!base64Str.trim()) {
    return {
      ok: false,
      fileName: meta.name,
      reason: "Respons JSON Apps Script tidak memiliki data base64.",
    };
  }

  try {
    const bytes = base64ToUint8Array(base64Str);
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const fileName = String(payload.name || meta.name);
    const mimeType = String(payload.mimeType || meta.mimeType || "application/octet-stream");
    const file = new File([arrayBuffer], fileName, {
      type: mimeType,
      lastModified: meta.modifiedTime ? new Date(meta.modifiedTime).getTime() || Date.now() : Date.now(),
    });
    return { ok: true, file };
  } catch {
    return {
      ok: false,
      fileName: meta.name,
      reason: "Data base64 tidak dapat dikonversi menjadi berkas biner.",
    };
  }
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

function formatFailureSummary(failedFiles: DriveFailedFileInfo[]): string {
  if (failedFiles.length === 0) return "";
  return failedFiles
    .slice(0, 4)
    .map((f) => `• ${f.fileName}: ${f.reason}`)
    .join("\n");
}

/**
 * Sinkronisasi Inkemental Google Drive via Google Apps Script Web App (/exec).
 * Daftar file diambil dari ?folderId=... dan tiap file baru/berubah diunduh via ?fileId=... (JSON base64).
 * Bila ada 1 file gagal diunduh/dibaca, alasan dicatat jelas dan file lain tetap diproses.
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
      failedFiles: [],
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
      failedFiles: [],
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
      failedFiles: [],
      syncedAt: nowIso,
    };
  }

  const downloadedPairs: Array<{ meta: AppsScriptRemoteFile; file: File }> = [];
  const failedFiles: DriveFailedFileInfo[] = [];

  for (const remoteMeta of changedFiles) {
    const dl = await downloadRemoteDriveFile(bridgeUrl, remoteMeta);
    if (dl.ok && dl.file) {
      downloadedPairs.push({ meta: remoteMeta, file: dl.file });
    } else {
      failedFiles.push({
        fileName: dl.fileName || remoteMeta.name,
        reason: dl.reason || "Gagal mengunduh berkas dari Apps Script.",
      });
    }
  }

  if (downloadedPairs.length === 0) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    const detailText = formatFailureSummary(failedFiles);
    return {
      ok: false,
      message: detailText
        ? `Gagal mengunduh berkas dari Drive:\n${detailText}`
        : "Berkas baru terdeteksi namun gagal diunduh dari Jembatan Apps Script.",
      downloadedCount: 0,
      totalRemoteFiles: eligibleFiles.length,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      failedFiles,
      syncedAt: nowIso,
    };
  }

  const hasPassphrase = Boolean(params.passphrase?.trim());
  const plainPairs = downloadedPairs.filter((p) => !p.file.name.toLowerCase().endsWith(".lekenc"));
  const encryptedPairs = downloadedPairs.filter((p) => p.file.name.toLowerCase().endsWith(".lekenc"));

  const pairsToProcess = hasPassphrase ? downloadedPairs : plainPairs;

  const allReports: DriveClassifiedItemReport[] = [];
  const incomingPersonnel: LocalPersonnelRecord[] = [];
  const incomingKaporlap: LocalKaporlapRecord[] = [];
  const incomingRegulations: LocalRegulationDoc[] = [];
  const succeededPairs: Array<{ meta: AppsScriptRemoteFile; report?: DriveClassifiedItemReport }> = [];

  // Proses per-file agar kegagalan 1 berkas tidak menggagalkan berkas lainnya
  for (const pair of pairsToProcess) {
    try {
      const singleRes = await inspectAndClassifyDriveFiles({
        files: [pair.file],
        passphrase: params.passphrase?.trim() || "",
        enableImageAiVision: isOnline,
      });

      const reports = singleRes.reports;
      const firstWarning = reports.find((r) => Boolean(r.warning))?.warning;
      const totalRecords =
        singleRes.personnel.length + singleRes.kaporlap.length + singleRes.regulations.length;

      allReports.push(...reports);

      if (totalRecords === 0 && firstWarning && singleRes.needsPassphraseFiles.length === 0) {
        failedFiles.push({
          fileName: pair.meta.name,
          reason: firstWarning,
        });
        continue;
      }

      incomingPersonnel.push(...singleRes.personnel);
      incomingKaporlap.push(...singleRes.kaporlap);
      incomingRegulations.push(...singleRes.regulations);
      succeededPairs.push({ meta: pair.meta, report: reports[0] });
    } catch (err) {
      failedFiles.push({
        fileName: pair.meta.name,
        reason: err instanceof Error ? err.message : "Format berkas gagal dibaca atau rusak.",
      });
    }
  }

  const merged = mergeClassifiedIntoExisting({
    existingPersonnel: params.existingPersonnel,
    existingKaporlap: params.existingKaporlap,
    existingRegulations: params.existingRegulations,
    incomingPersonnel,
    incomingKaporlap,
    incomingRegulations,
  });

  if (succeededPairs.length > 0) {
    await saveSnapshotToLocalDB({
      personnel: merged.personnel,
      kaporlap: merged.kaporlap,
      regulations: merged.regulations,
      revision: Date.now(),
      syncedAt: nowIso,
      lastUpdatedBy: "Auto-Sync Apps Script Drive",
    });

    const nextManifest: Record<string, SyncedDriveFileRecord> = { ...manifest };
    for (const item of succeededPairs) {
      nextManifest[item.meta.id] = {
        id: item.meta.id,
        name: item.meta.name,
        mimeType: item.meta.mimeType,
        modifiedTime: item.meta.modifiedTime,
        lastSyncedAt: nowIso,
        classification: item.report?.classification,
      };
    }
    await saveDriveFileManifest(nextManifest);
  } else {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
  }

  const pendingEncryptedFiles: PendingEncryptedDriveFile[] = hasPassphrase
    ? []
    : encryptedPairs.map((p) => ({ remoteMeta: p.meta, file: p.file }));

  const processedCount = succeededPairs.length;
  const failDetails = formatFailureSummary(failedFiles);

  let message = "";
  if (processedCount === 0 && pendingEncryptedFiles.length === 0 && failedFiles.length > 0) {
    message = `Gagal memproses berkas Drive:\n${failDetails}`;
  } else if (pendingEncryptedFiles.length > 0) {
    message = `Sinkronisasi parsial: ${processedCount} file diproses, ${pendingEncryptedFiles.length} file .lekenc menunggu passphrase di memori.`;
    if (failDetails) {
      message += `\nKendala ${failedFiles.length} file:\n${failDetails}`;
    }
  } else {
    message = `Sync Drive selesai: ${processedCount} file diproses (${merged.personnel.length} Personel, ${merged.regulations.length} Regulasi).`;
    if (failDetails) {
      message += `\nKendala ${failedFiles.length} file tetap dilewati agar data lain tetap masuk:\n${failDetails}`;
    }
  }

  return {
    ok: processedCount > 0 || pendingEncryptedFiles.length > 0,
    upToDate: false,
    message,
    downloadedCount: processedCount,
    totalRemoteFiles: eligibleFiles.length,
    personnel: merged.personnel,
    kaporlap: merged.kaporlap,
    regulations: merged.regulations,
    reports: allReports,
    pendingEncryptedFiles,
    failedFiles,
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
