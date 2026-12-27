import {
  COLLECTIONS,
  DEFAULT_APPS_SCRIPT_BRIDGE_URL,
  DEFAULT_DRIVE_FOLDER_ID,
  encryptWithCryptoJsAes256CbcAsync,
  getStoredAppsScriptUrl,
  getStoredDriveFolderId,
} from "./googleDriveVault";
import {
  getActiveDriveVaultPassphrase,
  setActiveDriveVaultPassphrase,
} from "./localCrypto";
import {
  enqueueDriveUploadOutbox,
  getDriveUploadOutboxItems,
  loadDriveFileManifest,
  loadLocalHubState,
  removeOutboxItem,
  saveDriveFileManifest,
  saveLocalRegulations,
  saveSnapshotToLocalDB,
  touchLocalCheckTimestamp,
  updateHubMetaFields,
  type DriveUploadOutboxBody,
  type LocalHubMeta,
  type LocalKaporlapRecord,
  type LocalPersonnelRecord,
  type LocalRegulationDoc,
  type SyncedDriveFileRecord,
} from "./localHubDb";
import {
  inspectAndClassifyDriveFiles,
  type DriveClassifiedItemReport,
} from "./driveSmartClassifier";
import { resolveActiveRegulationsFromDrive } from "./regulationResolver";

export interface AppsScriptRemoteFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  uploadedAt?: string;
}

export interface EncryptedDriveUploadPayload {
  fileName: string;
  mimeType: string;
  iv?: string;
  encryptedData?: string;
  compression?: "gzip" | "none";
  name?: string;
  base64?: string;
  replacePrefix?: "LEK_MASTER_" | "LEK_REG_";
  folderId?: string;
}

export interface DriveFailedFileInfo {
  fileName: string;
  reason: string;
}

export interface PendingEncryptedDriveFile {
  remoteMeta: AppsScriptRemoteFile;
  categoryHint: "personel" | "regulasi" | "vault";
  file: File;
}

export interface AppsScriptSyncResult {
  ok: boolean;
  offline?: boolean;
  upToDate?: boolean;
  message: string;
  downloadedCount: number;
  ignoredOlderCount: number;
  flushedUploadCount: number;
  remainingPendingCount: number;
  totalRemoteFiles: number;
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  reports: DriveClassifiedItemReport[];
  pendingEncryptedFiles: PendingEncryptedDriveFile[];
  failedFiles: DriveFailedFileInfo[];
  syncedAt: string;
  uploadedAt?: string;
  activePersonnelVersionAt?: string;
  activeRegulationVersionAt?: string;
  syncStatus: NonNullable<LocalHubMeta["syncStatus"]>;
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

function buildBridgeUploadUrl(bridgeUrl: string, folderId: string): string {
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

function getRemoteTimeIso(f: Pick<AppsScriptRemoteFile, "uploadedAt" | "modifiedTime">): string {
  return String(f.uploadedAt || f.modifiedTime || "").trim();
}

function getRemoteTimeMs(f: Pick<AppsScriptRemoteFile, "uploadedAt" | "modifiedTime">): number {
  const iso = getRemoteTimeIso(f);
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function pickNewestIso(candidates: Array<string | undefined | null>): string {
  let bestIso = "";
  let bestMs = -1;
  for (const c of candidates) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = c;
    }
  }
  return bestIso;
}

export function classifyRemoteFileCategoryHint(
  file: Pick<AppsScriptRemoteFile, "name" | "mimeType">
): "personel" | "regulasi" | "vault" {
  const upper = String(file.name || "").toUpperCase();
  const mime = String(file.mimeType || "").toLowerCase();

  if (upper.startsWith("LEK_MASTER_")) return "personel";
  if (upper.startsWith("LEK_REG_")) return "regulasi";

  if (
    /\b(REGULASI|PERKASAU|PERPANG|PERPRES|PERMENHAN|JUKNIS|JUKMIN|JUKLAK|SKEP|KEP|SURAT|SE_)\b/i.test(
      upper
    ) ||
    /\.(PDF|DOCX|DOC|TXT|JPG|JPEG|PNG|WEBP)$/i.test(upper) ||
    mime.includes("pdf") ||
    mime.includes("wordprocessingml") ||
    mime.startsWith("image/")
  ) {
    return "regulasi";
  }

  if (
    /\b(MASTER|PERSONEL|PERWIRA|BINTARA|TAMTAMA|BATA|KAPORLAP|PRAJURIT|PA|BA|TA)\b/i.test(upper) ||
    /\.(XLSX|XLS|CSV)$/i.test(upper) ||
    mime.includes("spreadsheet") ||
    mime.includes("csv")
  ) {
    return "personel";
  }

  if (upper.endsWith(".ENC") || upper.endsWith(".LEKENC")) return "vault";
  return "personel";
}

function sortFilesNewestFirst(files: AppsScriptRemoteFile[]): AppsScriptRemoteFile[] {
  return [...files].sort((a, b) => {
    const diff = getRemoteTimeMs(b) - getRemoteTimeMs(a);
    if (diff !== 0) return diff;
    return String(b.name || "").localeCompare(String(a.name || ""));
  });
}

function extractBatchGroupKey(name: string): string {
  const raw = String(name || "").trim();
  const partMatch = /^(LEK_(?:MASTER|REG)_[A-Za-z0-9]+)_PART\d+OF\d+/i.exec(raw);
  if (partMatch) {
    return partMatch[1].toUpperCase();
  }
  return raw.replace(/\.[^.]+$/, "").toUpperCase();
}

function extractPartNumber(name: string): number {
  const m = /_PART(\d+)OF\d+/i.exec(String(name || ""));
  return m ? Number(m[1]) || 0 : 0;
}

function isPartOfBatch(name: string, batchKey: string): boolean {
  if (!batchKey) return false;
  return extractBatchGroupKey(name) === batchKey;
}

function mergePersonnelByNrp(
  baseList: LocalPersonnelRecord[],
  incomingList: LocalPersonnelRecord[]
): LocalPersonnelRecord[] {
  const map = new Map<string, LocalPersonnelRecord>();
  const keyOf = (p: LocalPersonnelRecord, idx: number) => {
    const nrp = String(p.NRP || "").replace(/\s+/g, "").toUpperCase();
    return nrp || `${String(p.NAMA || "").trim().toUpperCase()}__${idx}`;
  };
  baseList.forEach((p, idx) => map.set(keyOf(p, idx), p));
  incomingList.forEach((p, idx) => {
    const k = keyOf(p, baseList.length + idx);
    map.set(k, p);
  });
  return Array.from(map.values());
}

export function selectLatestFilesPerCategory(eligibleFiles: AppsScriptRemoteFile[]): {
  targetFiles: Array<{ meta: AppsScriptRemoteFile; categoryHint: "personel" | "regulasi" | "vault" }>;
  latestPersonelFile: AppsScriptRemoteFile | null;
  latestRegulasiFile: AppsScriptRemoteFile | null;
  ignoredOlderCount: number;
} {
  const personelCandidates = sortFilesNewestFirst(
    eligibleFiles.filter((f) => {
      const hint = classifyRemoteFileCategoryHint(f);
      return hint === "personel" || hint === "vault";
    })
  );
  const regulasiCandidates = sortFilesNewestFirst(
    eligibleFiles.filter((f) => {
      const hint = classifyRemoteFileCategoryHint(f);
      return hint === "regulasi" || hint === "vault";
    })
  );

  const latestPersonelFile = personelCandidates[0] || null;
  const latestRegulasiFile = regulasiCandidates[0] || null;

  const targetMap = new Map<
    string,
    { meta: AppsScriptRemoteFile; categoryHint: "personel" | "regulasi" | "vault" }
  >();

  if (latestPersonelFile) {
    const persBatchKey = extractBatchGroupKey(latestPersonelFile.name);
    const sameBatchParts = personelCandidates
      .filter((f) => isPartOfBatch(f.name, persBatchKey))
      .sort((a, b) => extractPartNumber(a.name) - extractPartNumber(b.name));
    const winners = sameBatchParts.length > 0 ? sameBatchParts : [latestPersonelFile];
    for (const w of winners) {
      targetMap.set(w.id, {
        meta: w,
        categoryHint: classifyRemoteFileCategoryHint(w),
      });
    }
  }

  // Untuk REGULASI: ambil SELURUH data akumulasi regulasi di Google Drive
  // (bukan hanya 1 file terakhir) agar penyaringan versi terbaru vs aturan lama berjalan akurat atas seluruh dokumen.
  for (const regFile of regulasiCandidates.slice(0, 60)) {
    const existing = targetMap.get(regFile.id);
    if (existing) {
      existing.categoryHint = "vault";
    } else {
      targetMap.set(regFile.id, {
        meta: regFile,
        categoryHint: classifyRemoteFileCategoryHint(regFile),
      });
    }
  }

  const targetFiles = Array.from(targetMap.values());
  const ignoredOlderCount = Math.max(0, eligibleFiles.length - targetFiles.length);

  return {
    targetFiles,
    latestPersonelFile,
    latestRegulasiFile,
    ignoredOlderCount,
  };
}

/**
 * Mengirim paket terenkripsi { fileName, mimeType, iv, encryptedData } ke Google Apps Script (/exec) via POST.
 * Menggunakan Content-Type: text/plain;charset=utf-8 dan JSON.stringify() untuk menghindari CORS preflight.
 */
export async function uploadEncryptedPackageToAppsScript(params: {
  payload: EncryptedDriveUploadPayload;
  bridgeUrl?: string;
  folderId?: string;
}): Promise<{
  ok: boolean;
  fileId?: string;
  name?: string;
  modifiedTime?: string;
  uploadedAt?: string;
  reason?: string;
}> {
  const bridgeUrl = (
    params.bridgeUrl ||
    getStoredAppsScriptUrl() ||
    DEFAULT_APPS_SCRIPT_BRIDGE_URL
  ).trim();
  const folderId = (
    params.folderId ||
    params.payload.folderId ||
    getStoredDriveFolderId() ||
    DEFAULT_DRIVE_FOLDER_ID
  ).trim();
  const targetUrl = buildBridgeUploadUrl(bridgeUrl, folderId);

  const wirePayload: EncryptedDriveUploadPayload = {
    ...params.payload,
    fileName: params.payload.fileName || params.payload.name || `LEK_ENCRYPTED_${Date.now()}.enc`,
    mimeType: params.payload.mimeType || "application/json",
    folderId,
  };

  if (!wirePayload.iv || !wirePayload.encryptedData) {
    if (!wirePayload.base64) {
      return {
        ok: false,
        reason: "Payload enkripsi tidak valid: iv dan encryptedData kosong.",
      };
    }
  }

  const parseUploadServerResponse = (
    rawText: string,
    httpStatus: number,
    isHttpOk: boolean
  ): {
    explicitJsonError?: boolean;
    ok: boolean;
    fileId?: string;
    name?: string;
    modifiedTime?: string;
    uploadedAt?: string;
    reason?: string;
  } => {
    const trimmed = String(rawText || "").trim();
    if (!trimmed) {
      return {
        ok: false,
        reason: `Apps Script mengembalikan respons kosong (HTTP ${httpStatus}). Pastikan doPost(e) sudah di-deploy ulang sebagai New version.`,
      };
    }

    if (/^\s*</.test(trimmed)) {
      const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(trimmed);
      const hint = titleMatch?.[1]?.trim() || "Halaman HTML / Login Google";
      return {
        ok: false,
        reason: `Apps Script mengembalikan HTML (${hint}, HTTP ${httpStatus}). Periksa Deploy Web App ("Who has access: Anyone") dan pastikan sudah Deploy -> New version.`,
      };
    }

    try {
      const json = JSON.parse(trimmed);
      const statusStr = String(json?.status || "").toLowerCase();
      if (statusStr === "error" || json?.ok === false) {
        return {
          explicitJsonError: true,
          ok: false,
          reason: String(
            json?.pesan ||
              json?.message ||
              json?.error ||
              `Server Apps Script mengembalikan error (HTTP ${httpStatus}).`
          ),
        };
      }
      if (
        statusStr === "sukses" ||
        statusStr === "success" ||
        (isHttpOk && (json?.ok === true || json?.fileId || json?.id))
      ) {
        return {
          ok: true,
          fileId: json.fileId || json.id || undefined,
          name: json.fileName || json.name || wirePayload.fileName,
          modifiedTime: json.modifiedTime || json.uploadedAt || new Date().toISOString(),
          uploadedAt: json.uploadedAt || json.modifiedTime || new Date().toISOString(),
        };
      }
      return {
        explicitJsonError: true,
        ok: false,
        reason: String(
          json?.pesan ||
            json?.message ||
            json?.error ||
            `Respons Apps Script tidak dikenali (HTTP ${httpStatus}): ${trimmed.slice(0, 140)}`
        ),
      };
    } catch {
      return {
        ok: false,
        reason: `Respons server Apps Script bukan JSON valid (HTTP ${httpStatus}): ${trimmed.slice(0, 120)}`,
      };
    }
  };

  let directReason: string | null = null;

  // 1. POST langsung ke Google Apps Script Web App (/exec) dengan text/plain;charset=utf-8 (tanpa CORS preflight)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    const res = await fetch(targetUrl, {
      method: "POST",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(wirePayload),
    });
    clearTimeout(timer);

    const text = await res.text();
    const parsed = parseUploadServerResponse(text, res.status, res.ok);
    if (parsed.ok) {
      return {
        ok: true,
        fileId: parsed.fileId,
        name: parsed.name,
        modifiedTime: parsed.modifiedTime,
        uploadedAt: parsed.uploadedAt,
      };
    }
    directReason = parsed.reason || `HTTP ${res.status}`;
    console.warn("[DriveBridge Upload Direct Error]", directReason);

    if (parsed.explicitJsonError) {
      return { ok: false, reason: directReason };
    }
  } catch (err: any) {
    directReason =
      err?.name === "AbortError"
        ? "Timeout koneksi langsung ke Apps Script (120 detik)."
        : `Koneksi langsung ke Apps Script gagal/terblokir CORS (${err?.message || "Network Error"}).`;
    console.warn("[DriveBridge Upload Direct Exception]", err);
  }

  // 2. Fallback aman melalui server proxy (/api/drive-bridge/upload) yang meneruskan POST text/plain;charset=utf-8
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    const proxyRes = await fetch("/api/drive-bridge/upload", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url: targetUrl,
        payload: wirePayload,
      }),
    });
    clearTimeout(timer);

    const json = await proxyRes.json().catch(() => null);
    const statusStr = String(json?.status || "").toLowerCase();
    const isSuccessStatus =
      statusStr === "sukses" ||
      statusStr === "success" ||
      Boolean(json?.ok === true || json?.fileId || json?.id);
    if (!proxyRes.ok || !json || statusStr === "error" || json.ok === false || !isSuccessStatus) {
      const serverMsg =
        json?.pesan ||
        json?.message ||
        json?.error ||
        `Server proxy gagal mengirim berkas ke Apps Script (HTTP ${proxyRes.status}).`;
      const combinedReason = directReason && directReason !== serverMsg
        ? `${serverMsg} (Detail: ${directReason})`
        : serverMsg;
      console.error("[DriveBridge Upload Proxy Error]", combinedReason);
      return {
        ok: false,
        reason: combinedReason,
      };
    }

    return {
      ok: true,
      fileId: json.fileId || json.id || undefined,
      name: json.fileName || json.name || wirePayload.fileName,
      modifiedTime: json.modifiedTime || json.uploadedAt || new Date().toISOString(),
      uploadedAt: json.uploadedAt || json.modifiedTime || new Date().toISOString(),
    };
  } catch (err: any) {
    const proxyErr =
      err?.name === "AbortError"
        ? "Timeout saat mengirim paket terenkripsi ke Apps Script (120 detik)."
        : `Koneksi ke server Apps Script terputus (${err?.message || "Network Error"}).`;
    const combined = directReason ? `${proxyErr} · ${directReason}` : proxyErr;
    console.error("[DriveBridge Upload Fatal Error]", combined);
    return {
      ok: false,
      reason: combined,
    };
  }
}

/**
 * Mengirim otomatis seluruh antrean unggahan terenkripsi (`syncStatus: "pending_upload"`) di IndexedDB
 * ke Google Drive via POST Apps Script (/exec).
 */
export async function flushPendingDriveUploads(params?: {
  bridgeUrl?: string;
  folderId?: string;
}): Promise<{
  uploadedCount: number;
  remainingCount: number;
  uploadedCategories: Array<"personel" | "regulasi">;
  latestUploadedAt?: string;
  errors: string[];
}> {
  const queue = await getDriveUploadOutboxItems();
  if (queue.length === 0) {
    return {
      uploadedCount: 0,
      remainingCount: 0,
      uploadedCategories: [],
      errors: [],
    };
  }

  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  if (!isOnline) {
    return {
      uploadedCount: 0,
      remainingCount: queue.length,
      uploadedCategories: [],
      errors: ["Perangkat masih offline."],
    };
  }

  let uploadedCount = 0;
  const uploadedCategories: Array<"personel" | "regulasi"> = [];
  const errors: string[] = [];
  let latestUploadedAt = "";
  const metaPatch: Partial<LocalHubMeta> = {};
  const manifest = await loadDriveFileManifest();
  let manifestChanged = false;

  for (const item of queue) {
    const body = item.body as DriveUploadOutboxBody | undefined;
    const fName = body?.fileName || body?.name || "";
    const hasCryptoJs = Boolean(body?.iv && body?.encryptedData);
    const hasLegacyBase64 = Boolean(body?.base64);

    if (!fName || (!hasCryptoJs && !hasLegacyBase64)) {
      await removeOutboxItem(item.id);
      continue;
    }

    const res = await uploadEncryptedPackageToAppsScript({
      bridgeUrl: params?.bridgeUrl,
      folderId: body?.folderId || params?.folderId,
      payload: hasCryptoJs
        ? {
            fileName: fName,
            mimeType: body?.mimeType || "application/json",
            iv: body?.iv,
            encryptedData: body?.encryptedData,
            compression: body?.compression,
            replacePrefix: body?.replacePrefix,
            folderId: body?.folderId || params?.folderId,
          }
        : {
            fileName: fName,
            name: fName,
            mimeType: body?.mimeType || "application/octet-stream",
            base64: body?.base64,
            replacePrefix: body?.replacePrefix,
            folderId: body?.folderId || params?.folderId,
          },
    });

    if (res.ok) {
      await removeOutboxItem(item.id);
      uploadedCount++;
      const cat = body?.category || (body?.replacePrefix === "LEK_REG_" ? "regulasi" : "personel");
      if (!uploadedCategories.includes(cat)) uploadedCategories.push(cat);
      const effectiveTime =
        res.uploadedAt || res.modifiedTime || body?.uploadedAt || new Date().toISOString();
      latestUploadedAt = pickNewestIso([latestUploadedAt, effectiveTime]) || effectiveTime;

      if (cat === "personel") {
        metaPatch.activePersonnelVersionAt = pickNewestIso([
          metaPatch.activePersonnelVersionAt,
          effectiveTime,
        ]);
      } else {
        metaPatch.activeRegulationVersionAt = pickNewestIso([
          metaPatch.activeRegulationVersionAt,
          effectiveTime,
        ]);
      }

      if (res.fileId) {
        manifest[res.fileId] = {
          id: res.fileId,
          name: res.name || fName,
          mimeType: body?.mimeType || "application/json",
          modifiedTime: res.modifiedTime || effectiveTime,
          uploadedAt: effectiveTime,
          lastSyncedAt: new Date().toISOString(),
          classification: cat,
        };
        manifestChanged = true;
      }
    } else {
      errors.push(`${fName}: ${res.reason || "Gagal mengirim ke Apps Script."}`);
    }
  }

  if (manifestChanged) {
    await saveDriveFileManifest(manifest);
  }

  const remaining = await getDriveUploadOutboxItems();
  const nowIso = new Date().toISOString();
  if (uploadedCount > 0) {
    await updateHubMetaFields({
      ...metaPatch,
      uploadedAt: latestUploadedAt || nowIso,
      lastSyncedAt: nowIso,
      lastCheckedAt: nowIso,
      syncStatus: remaining.length > 0 ? "pending_upload" : "synced",
    });
  }

  return {
    uploadedCount,
    remainingCount: remaining.length,
    uploadedCategories,
    latestUploadedAt: latestUploadedAt || undefined,
    errors,
  };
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
        modifiedTime: String(f.modifiedTime || f.uploadedAt || ""),
        uploadedAt: f.uploadedAt ? String(f.uploadedAt) : undefined,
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
    const tsMs = getRemoteTimeMs(meta) || Date.now();
    const file = new File([arrayBuffer], fileName, {
      type: mimeType,
      lastModified: tsMs,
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

function formatFailureSummary(failedFiles: DriveFailedFileInfo[]): string {
  if (failedFiles.length === 0) return "";
  return failedFiles
    .slice(0, 4)
    .map((f) => `• ${f.fileName}: ${f.reason}`)
    .join("\n");
}

/**
 * Sinkronisasi Offline-First + Aturan Latest-Wins via Google Apps Script Web App (/exec).
 * 1. Kirim dulu antrean lokal `pending_upload` (POST) bila perangkat online.
 * 2. Tarik listing Drive (doGet), lalu pilih HANYA versi paling akhir per kategori (Personel & Regulasi).
 * 3. Abaikan file versi lama agar data lama tidak tergabung kembali.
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
  const localState = await loadLocalHubState();
  const localMeta = localState.meta;

  if (!isOnline) {
    const queue = await getDriveUploadOutboxItems();
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    return {
      ok: false,
      offline: true,
      message: "Perangkat sedang offline — menggunakan cache IndexedDB terakhir.",
      downloadedCount: 0,
      ignoredOlderCount: 0,
      flushedUploadCount: 0,
      remainingPendingCount: queue.length,
      totalRemoteFiles: 0,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      failedFiles: [],
      syncedAt: nowIso,
      uploadedAt: localMeta?.uploadedAt,
      activePersonnelVersionAt: localMeta?.activePersonnelVersionAt,
      activeRegulationVersionAt: localMeta?.activeRegulationVersionAt,
      syncStatus: queue.length > 0 ? "pending_upload" : "offline",
    };
  }

  const bridgeUrl = (params.bridgeUrl || getStoredAppsScriptUrl() || DEFAULT_APPS_SCRIPT_BRIDGE_URL).trim();
  const folderId = (params.folderId || getStoredDriveFolderId() || DEFAULT_DRIVE_FOLDER_ID).trim();

  // Langkah 1: Kirim otomatis antrean upload offline (`syncStatus: "pending_upload"`) ke Google Drive via POST
  const flushRes = await flushPendingDriveUploads({ bridgeUrl, folderId });
  const remainingQueue = await getDriveUploadOutboxItems();
  const pendingCategories = new Set(
    remainingQueue.map((q) => (q.body?.category || (q.body?.replacePrefix === "LEK_REG_" ? "regulasi" : "personel")) as "personel" | "regulasi")
  );

  // Langkah 2: Ambil daftar berkas Drive terbaru (doGet)
  const listing = await fetchAppsScriptListing(bridgeUrl, folderId);
  if (!listing.ok) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    const uploadErrText = flushRes.errors.length > 0 ? ` · Kendala unggah: ${flushRes.errors.join("; ")}` : "";
    return {
      ok: flushRes.uploadedCount > 0,
      message:
        flushRes.uploadedCount > 0
          ? `${flushRes.uploadedCount} paket terenkripsi berhasil diunggah ke Drive. Daftar remote belum merespons — memakai cache lokal.`
          : `${listing.reason || "Koneksi Jembatan Drive tertunda — menggunakan cache lokal."}${uploadErrText}`,
      downloadedCount: 0,
      ignoredOlderCount: 0,
      flushedUploadCount: flushRes.uploadedCount,
      remainingPendingCount: remainingQueue.length,
      totalRemoteFiles: 0,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      failedFiles: flushRes.errors.map((err) => ({ fileName: "Antrean Upload", reason: err })),
      syncedAt: nowIso,
      uploadedAt: pickNewestIso([flushRes.latestUploadedAt, localMeta?.uploadedAt]) || localMeta?.uploadedAt,
      activePersonnelVersionAt: localMeta?.activePersonnelVersionAt,
      activeRegulationVersionAt: localMeta?.activeRegulationVersionAt,
      syncStatus: remainingQueue.length > 0 ? "pending_upload" : "local_fallback",
    };
  }

  const eligibleFiles = listing.files.filter(
    (f) => f.mimeType !== "application/vnd.google-apps.folder"
  );

  // Langkah 3: Aturan Latest-Wins — ambil HANYA file paling baru per kategori (Personel & Regulasi)
  const { targetFiles, ignoredOlderCount } = selectLatestFilesPerCategory(eligibleFiles);

  const manifest = params.forceFullResync ? {} : await loadDriveFileManifest();
  const refreshedMeta = (await loadLocalHubState()).meta || localMeta;
  const localPersMs = refreshedMeta?.activePersonnelVersionAt
    ? Date.parse(refreshedMeta.activePersonnelVersionAt) || 0
    : 0;
  const localRegMs = refreshedMeta?.activeRegulationVersionAt
    ? Date.parse(refreshedMeta.activeRegulationVersionAt) || 0
    : 0;

  const isPersEmpty = params.existingPersonnel.length === 0;
  const isRegEmpty = params.existingRegulations.length === 0;

  const changedTargets = targetFiles.filter(({ meta, categoryHint }) => {
    const remoteMs = getRemoteTimeMs(meta);

    // Jangan timpa kategori yang masih memiliki pending_upload lokal yang belum terkirim
    if (categoryHint === "personel" && pendingCategories.has("personel")) return false;
    if (categoryHint === "regulasi" && pendingCategories.has("regulasi")) return false;
    if (categoryHint === "vault" && pendingCategories.size > 0) return false;

    if (params.forceFullResync) return true;
    if (categoryHint === "personel" && isPersEmpty) return true;
    if (categoryHint === "regulasi" && isRegEmpty) return true;
    if (categoryHint === "vault" && (isPersEmpty || isRegEmpty)) return true;

    const prev = manifest[meta.id];
    // Untuk personel (snapshot penuh), abaikan file lebih lama dari versi lokal jika belum ada perubahan manifest
    if (categoryHint === "personel" && localPersMs > remoteMs && remoteMs > 0) return false;
    // Untuk regulasi (akumulasi seluruh folder Drive), selalu unduh bila ID berkas baru atau termodifikasi
    if (!prev) return true;
    if (meta.modifiedTime && prev.modifiedTime !== meta.modifiedTime) return true;
    if (categoryHint === "regulasi" && localRegMs > remoteMs && remoteMs > 0) return false;
    return false;
  });

  const changedBatchKeys = new Set(
    changedTargets.map((t) => extractBatchGroupKey(t.meta.name))
  );
  const fullChangedTargets =
    changedTargets.length === 0
      ? []
      : targetFiles.filter((t) => changedBatchKeys.has(extractBatchGroupKey(t.meta.name)));

  if (fullChangedTargets.length === 0) {
    const latestActiveIso =
      pickNewestIso([
        flushRes.latestUploadedAt,
        refreshedMeta?.uploadedAt,
        refreshedMeta?.activePersonnelVersionAt,
        refreshedMeta?.activeRegulationVersionAt,
        targetFiles[0] ? getRemoteTimeIso(targetFiles[0].meta) : "",
      ]) || refreshedMeta?.uploadedAt;

    if (latestActiveIso && latestActiveIso !== refreshedMeta?.uploadedAt) {
      await updateHubMetaFields({
        uploadedAt: latestActiveIso,
        lastCheckedAt: nowIso,
        syncStatus: remainingQueue.length > 0 ? "pending_upload" : "synced",
      });
    } else {
      await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    }

    const flushText =
      flushRes.uploadedCount > 0
        ? `${flushRes.uploadedCount} antrean offline berhasil diunggah ke Drive · `
        : "";
    const ignoreText =
      ignoredOlderCount > 0 ? ` · ${ignoredOlderCount} file versi lama diabaikan (Latest-Wins)` : "";

    return {
      ok: true,
      upToDate: flushRes.uploadedCount === 0,
      message: `${flushText}Data sudah versi terbaru (Sync OK)${ignoreText}`,
      downloadedCount: 0,
      ignoredOlderCount,
      flushedUploadCount: flushRes.uploadedCount,
      remainingPendingCount: remainingQueue.length,
      totalRemoteFiles: eligibleFiles.length,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      failedFiles: flushRes.errors.map((err) => ({ fileName: "Antrean Upload", reason: err })),
      syncedAt: nowIso,
      uploadedAt: latestActiveIso || nowIso,
      activePersonnelVersionAt: refreshedMeta?.activePersonnelVersionAt,
      activeRegulationVersionAt: refreshedMeta?.activeRegulationVersionAt,
      syncStatus: remainingQueue.length > 0 ? "pending_upload" : "synced",
    };
  }

  // Unduh HANYA file versi terbaru yang berubah
  const downloadedPairs: Array<{
    meta: AppsScriptRemoteFile;
    categoryHint: "personel" | "regulasi" | "vault";
    file: File;
  }> = [];
  const failedFiles: DriveFailedFileInfo[] = flushRes.errors.map((err) => ({
    fileName: "Antrean Upload",
    reason: err,
  }));

  for (const target of fullChangedTargets) {
    const dl = await downloadRemoteDriveFile(bridgeUrl, target.meta);
    if (dl.ok && dl.file) {
      downloadedPairs.push({
        meta: target.meta,
        categoryHint: target.categoryHint,
        file: dl.file,
      });
    } else {
      failedFiles.push({
        fileName: dl.fileName || target.meta.name,
        reason: dl.reason || "Gagal mengunduh berkas dari Apps Script.",
      });
    }
  }

  if (downloadedPairs.length === 0) {
    await touchLocalCheckTimestamp(params.existingPersonnel.length, nowIso);
    const detailText = formatFailureSummary(failedFiles);
    return {
      ok: flushRes.uploadedCount > 0,
      message: detailText
        ? `Gagal mengunduh versi terbaru dari Drive:\n${detailText}`
        : "Berkas terbaru terdeteksi namun gagal diunduh dari Jembatan Apps Script.",
      downloadedCount: 0,
      ignoredOlderCount,
      flushedUploadCount: flushRes.uploadedCount,
      remainingPendingCount: remainingQueue.length,
      totalRemoteFiles: eligibleFiles.length,
      personnel: params.existingPersonnel,
      kaporlap: params.existingKaporlap,
      regulations: params.existingRegulations,
      reports: [],
      pendingEncryptedFiles: [],
      failedFiles,
      syncedAt: nowIso,
      uploadedAt: refreshedMeta?.uploadedAt,
      activePersonnelVersionAt: refreshedMeta?.activePersonnelVersionAt,
      activeRegulationVersionAt: refreshedMeta?.activeRegulationVersionAt,
      syncStatus: remainingQueue.length > 0 ? "pending_upload" : "local_fallback",
    };
  }

  const effectivePassphrase = (params.passphrase || getActiveDriveVaultPassphrase() || "").trim();
  const hasPassphrase = Boolean(effectivePassphrase);
  const isEncryptedVaultFileName = (name: string) => {
    const low = name.toLowerCase();
    return low.endsWith(".enc") || low.endsWith(".lekenc");
  };
  const plainPairs = downloadedPairs.filter((p) => !isEncryptedVaultFileName(p.file.name));
  const encryptedPairs = downloadedPairs.filter((p) => isEncryptedVaultFileName(p.file.name));
  const pairsToProcess = hasPassphrase ? downloadedPairs : plainPairs;

  const allReports: DriveClassifiedItemReport[] = [];
  let nextPersonnel = params.existingPersonnel;
  let nextKaporlap = params.existingKaporlap;

  // Akumulasi regulasi dari file Drive yang masih aktif + file baru yang diunduh
  const remoteFileIds = new Set(eligibleFiles.map((f) => f.id));
  const regAccumMap = new Map<string, LocalRegulationDoc>();
  if (!params.forceFullResync) {
    for (const r of params.existingRegulations) {
      if (!r?.id) continue;
      if (r.driveFileId && !remoteFileIds.has(r.driveFileId)) continue;
      regAccumMap.set(r.id, r);
    }
  }

  let nextPersVerAt = refreshedMeta?.activePersonnelVersionAt || "";
  let nextRegVerAt = refreshedMeta?.activeRegulationVersionAt || "";

  const succeededPairs: Array<{
    meta: AppsScriptRemoteFile;
    report?: DriveClassifiedItemReport;
  }> = [];

  let appliedPersonnelBatchKey = "";

  // Latest-Wins untuk Personel; Akumulasi + Penyaringan Versi Terbaru untuk Regulasi
  for (const pair of pairsToProcess) {
    try {
      const singleRes = await inspectAndClassifyDriveFiles({
        files: [pair.file],
        passphrase: effectivePassphrase,
        enableImageAiVision: isOnline,
      });

      const reports = singleRes.reports;
      const firstWarning = reports.find((r) => Boolean(r.warning))?.warning;
      const totalRecords =
        singleRes.personnel.length + singleRes.kaporlap.length + singleRes.regulations.length;

      allReports.push(...reports);

      // Jika file .json ternyata berisi payload terenkripsi { iv, encryptedData }, antrekan untuk modal passphrase
      if (singleRes.needsPassphraseFiles.length > 0 && !hasPassphrase) {
        encryptedPairs.push(pair);
        continue;
      }

      if (totalRecords === 0 && firstWarning && singleRes.needsPassphraseFiles.length === 0) {
        failedFiles.push({
          fileName: pair.meta.name,
          reason: firstWarning,
        });
        continue;
      }

      const remoteTimeIso = getRemoteTimeIso(pair.meta) || nowIso;
      const batchKey = extractBatchGroupKey(pair.meta.name);

      if (singleRes.personnel.length > 0) {
        const stampedPersonnel = singleRes.personnel.map((p) => ({
          ...p,
          uploadedAt: p.uploadedAt || remoteTimeIso,
        }));
        if (appliedPersonnelBatchKey && appliedPersonnelBatchKey === batchKey) {
          nextPersonnel = mergePersonnelByNrp(nextPersonnel, stampedPersonnel);
        } else {
          nextPersonnel = stampedPersonnel;
          appliedPersonnelBatchKey = batchKey;
        }
        nextPersVerAt = pickNewestIso([nextPersVerAt, remoteTimeIso]) || remoteTimeIso;
      }
      if (singleRes.kaporlap.length > 0) {
        nextKaporlap = singleRes.kaporlap;
      }
      if (singleRes.regulations.length > 0) {
        for (const r of singleRes.regulations) {
          if (!r?.id) continue;
          const stamped: LocalRegulationDoc = {
            ...r,
            driveFileId: r.driveFileId || pair.meta.id,
            driveFileName: r.driveFileName || pair.meta.name,
            sourceOrigin: "google_drive",
            uploadedAt: r.uploadedAt || remoteTimeIso,
          };
          const prev = regAccumMap.get(stamped.id);
          const prevTs = prev ? Date.parse(prev.uploadedAt || prev.updatedAt || "") || 0 : 0;
          const nextTs = Date.parse(stamped.uploadedAt || stamped.updatedAt || "") || 0;
          if (!prev || nextTs >= prevTs) {
            regAccumMap.set(stamped.id, stamped);
          }
        }
        nextRegVerAt = pickNewestIso([nextRegVerAt, remoteTimeIso]) || remoteTimeIso;
      }

      succeededPairs.push({ meta: pair.meta, report: reports[0] });
    } catch (err) {
      failedFiles.push({
        fileName: pair.meta.name,
        reason: err instanceof Error ? err.message : "Format berkas gagal dibaca atau rusak.",
      });
    }
  }

  const nextRegulations = Array.from(regAccumMap.values());

  const latestUploadedIso =
    pickNewestIso([flushRes.latestUploadedAt, nextPersVerAt, nextRegVerAt, refreshedMeta?.uploadedAt]) ||
    nowIso;

  const finalSyncStatus: NonNullable<LocalHubMeta["syncStatus"]> =
    remainingQueue.length > 0 ? "pending_upload" : "synced";

  if (succeededPairs.length > 0) {
    await saveSnapshotToLocalDB({
      personnel: nextPersonnel,
      kaporlap: nextKaporlap,
      regulations: nextRegulations,
      revision: Date.now(),
      syncedAt: nowIso,
      uploadedAt: latestUploadedIso,
      activePersonnelVersionAt: nextPersVerAt || undefined,
      activeRegulationVersionAt: nextRegVerAt || undefined,
      syncStatus: finalSyncStatus,
      lastUpdatedBy: "Latest-Wins Apps Script Drive",
    });

    // Simpan manifest HANYA untuk file aktif terbaru (bersihkan histori file lama yang sudah tergantikan)
    const nextManifest: Record<string, SyncedDriveFileRecord> = {};
    for (const target of targetFiles) {
      if (manifest[target.meta.id]) {
        nextManifest[target.meta.id] = manifest[target.meta.id];
      }
    }
    for (const item of succeededPairs) {
      nextManifest[item.meta.id] = {
        id: item.meta.id,
        name: item.meta.name,
        mimeType: item.meta.mimeType,
        modifiedTime: item.meta.modifiedTime,
        uploadedAt: getRemoteTimeIso(item.meta) || nowIso,
        lastSyncedAt: nowIso,
        classification: item.report?.classification,
      };
    }
    await saveDriveFileManifest(nextManifest);
  } else {
    await touchLocalCheckTimestamp(nextPersonnel.length, nowIso);
  }

  const pendingEncryptedFiles: PendingEncryptedDriveFile[] = hasPassphrase
    ? []
    : encryptedPairs.map((p) => ({
        remoteMeta: p.meta,
        categoryHint: p.categoryHint,
        file: p.file,
      }));

  const processedCount = succeededPairs.length;
  const failDetails = formatFailureSummary(failedFiles);
  const ignoreSuffix =
    ignoredOlderCount > 0 ? ` (${ignoredOlderCount} versi lama diabaikan)` : "";

  let message = "";
  if (processedCount === 0 && pendingEncryptedFiles.length === 0 && failedFiles.length > 0) {
    message = `Gagal memproses berkas terbaru dari Drive:\n${failDetails}`;
  } else if (pendingEncryptedFiles.length > 0) {
    message = `Ditemukan ${pendingEncryptedFiles.length} file .lekenc terbaru menunggu passphrase di memori${ignoreSuffix}.`;
    if (processedCount > 0) {
      message = `${processedCount} file terbaru diproses & ${pendingEncryptedFiles.length} file .lekenc menunggu passphrase di memori${ignoreSuffix}.`;
    }
    if (failDetails) {
      message += `\nKendala ${failedFiles.length} file:\n${failDetails}`;
    }
  } else {
    message = `Latest-Wins Sync selesai: ${processedCount} versi terbaru aktif (${nextPersonnel.length} Personel, ${nextRegulations.length} Regulasi)${ignoreSuffix}.`;
    if (flushRes.uploadedCount > 0) {
      message = `${flushRes.uploadedCount} antrean terenkripsi terkirim & ${message}`;
    }
    if (failDetails) {
      message += `\nKendala ${failedFiles.length} file dilewati:\n${failDetails}`;
    }
  }

  return {
    ok: processedCount > 0 || pendingEncryptedFiles.length > 0 || flushRes.uploadedCount > 0,
    upToDate: false,
    message,
    downloadedCount: processedCount,
    ignoredOlderCount,
    flushedUploadCount: flushRes.uploadedCount,
    remainingPendingCount: remainingQueue.length,
    totalRemoteFiles: eligibleFiles.length,
    personnel: nextPersonnel,
    kaporlap: nextKaporlap,
    regulations: nextRegulations,
    reports: allReports,
    pendingEncryptedFiles,
    failedFiles,
    syncedAt: nowIso,
    uploadedAt: latestUploadedIso,
    activePersonnelVersionAt: nextPersVerAt || undefined,
    activeRegulationVersionAt: nextRegVerAt || undefined,
    syncStatus: finalSyncStatus,
  };
}

/**
 * Mendekripsi file .lekenc versi terbaru yang tertunda di memori menggunakan passphrase sementara
 * (tanpa pernah menyimpan passphrase) dan menerapkannya dengan aturan Latest-Wins per kategori.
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
  uploadedAt: string;
  activePersonnelVersionAt?: string;
  activeRegulationVersionAt?: string;
  message: string;
}> {
  const pass = params.passphrase.trim();
  if (!pass) {
    throw new Error("Masukkan passphrase AES-256-GCM terlebih dahulu.");
  }

  // Simpan passphrase Drive Vault hanya di RAM selama sesi aktif agar sinkronisasi & unggah regulasi berjalan lancar
  setActiveDriveVaultPassphrase(pass);

  const nowIso = new Date().toISOString();
  const localMeta = (await loadLocalHubState()).meta;
  let nextPersonnel = params.existingPersonnel;
  let nextKaporlap = params.existingKaporlap;
  const regAccumMap = new Map<string, LocalRegulationDoc>();
  for (const r of params.existingRegulations) {
    if (r?.id) regAccumMap.set(r.id, r);
  }
  let nextPersVerAt = localMeta?.activePersonnelVersionAt || "";
  let nextRegVerAt = localMeta?.activeRegulationVersionAt || "";

  // Urutkan kronologis terlama -> terbaru agar akumulasi & versi terbaru selalu menang
  const sortedPending = [...params.pendingFiles].sort((a, b) => {
    const diff = getRemoteTimeMs(a.remoteMeta) - getRemoteTimeMs(b.remoteMeta);
    if (diff !== 0) return diff;
    return String(a.remoteMeta.name).localeCompare(String(b.remoteMeta.name));
  });

  const manifest = await loadDriveFileManifest();
  let appliedPersBatchKey = "";

  for (const item of sortedPending) {
    const parsed = await inspectAndClassifyDriveFiles({
      files: [item.file],
      passphrase: pass,
      enableImageAiVision: false,
    });

    const itemTimeIso = getRemoteTimeIso(item.remoteMeta) || nowIso;
    const batchKey = extractBatchGroupKey(item.remoteMeta.name);

    if (parsed.personnel.length > 0 || item.categoryHint === "personel") {
      if (parsed.personnel.length > 0) {
        const stamped = parsed.personnel.map((p) => ({
          ...p,
          uploadedAt: p.uploadedAt || itemTimeIso,
        }));
        if (appliedPersBatchKey && appliedPersBatchKey === batchKey) {
          nextPersonnel = mergePersonnelByNrp(nextPersonnel, stamped);
        } else {
          nextPersonnel = stamped;
          appliedPersBatchKey = batchKey;
        }
      }
      if (parsed.kaporlap.length > 0) {
        nextKaporlap = parsed.kaporlap;
      }
      nextPersVerAt = pickNewestIso([nextPersVerAt, itemTimeIso]) || itemTimeIso;
    }

    if (parsed.regulations.length > 0 || item.categoryHint === "regulasi") {
      for (const r of parsed.regulations) {
        if (!r?.id) continue;
        const stamped: LocalRegulationDoc = {
          ...r,
          driveFileId: r.driveFileId || item.remoteMeta.id,
          driveFileName: r.driveFileName || item.remoteMeta.name,
          sourceOrigin: "google_drive",
          uploadedAt: r.uploadedAt || itemTimeIso,
        };
        regAccumMap.set(stamped.id, stamped);
      }
      nextRegVerAt = pickNewestIso([nextRegVerAt, itemTimeIso]) || itemTimeIso;
    }

    manifest[item.remoteMeta.id] = {
      id: item.remoteMeta.id,
      name: item.remoteMeta.name,
      mimeType: item.remoteMeta.mimeType,
      modifiedTime: item.remoteMeta.modifiedTime,
      uploadedAt: itemTimeIso,
      lastSyncedAt: nowIso,
      classification: item.categoryHint,
    };
  }

  const nextRegulations = Array.from(regAccumMap.values());
  const resolvedRegs = resolveActiveRegulationsFromDrive(nextRegulations);

  const latestUploadedIso =
    pickNewestIso([nextPersVerAt, nextRegVerAt, localMeta?.uploadedAt, nowIso]) || nowIso;

  await saveSnapshotToLocalDB({
    personnel: nextPersonnel,
    kaporlap: nextKaporlap,
    regulations: nextRegulations,
    revision: Date.now(),
    syncedAt: nowIso,
    uploadedAt: latestUploadedIso,
    activePersonnelVersionAt: nextPersVerAt || undefined,
    activeRegulationVersionAt: nextRegVerAt || undefined,
    syncStatus: "synced",
    lastUpdatedBy: "Dekripsi Latest-Wins (.lekenc)",
  });

  await saveDriveFileManifest(manifest);

  return {
    personnel: nextPersonnel,
    kaporlap: nextKaporlap,
    regulations: nextRegulations,
    uploadedAt: latestUploadedIso,
    activePersonnelVersionAt: nextPersVerAt || undefined,
    activeRegulationVersionAt: nextRegVerAt || undefined,
    message: `Brankas Drive terdekripsi: ${nextPersonnel.length} Personel, ${resolvedRegs.activeRegulations.length} Regulasi aktif (${resolvedRegs.ignoredRegulations.length} versi lama/dicabut diabaikan).`,
  };
}

/**
 * Menarik SELURUH data akumulasi regulasi terbaru dari Google Drive (via doGet) setiap kali
 * aplikasi memuat, mencari, atau memvalidasi aturan regulasi.
 */
export async function syncAccumulatedRegulationsFromDrive(params: {
  existingRegulations: LocalRegulationDoc[];
  bridgeUrl?: string;
  folderId?: string;
  forceFullResync?: boolean;
  passphrase?: string;
}): Promise<{
  ok: boolean;
  offline?: boolean;
  regulations: LocalRegulationDoc[];
  activeCount: number;
  ignoredCount: number;
  pendingEncryptedFiles: PendingEncryptedDriveFile[];
  syncedAt: string;
  message: string;
}> {
  const nowIso = new Date().toISOString();
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  if (!isOnline) {
    const resolved = resolveActiveRegulationsFromDrive(params.existingRegulations);
    return {
      ok: false,
      offline: true,
      regulations: params.existingRegulations,
      activeCount: resolved.activeRegulations.length,
      ignoredCount: resolved.ignoredRegulations.length,
      pendingEncryptedFiles: [],
      syncedAt: nowIso,
      message: "Perangkat sedang offline — menggunakan cache regulasi Google Drive terakhir.",
    };
  }

  const bridgeUrl = (
    params.bridgeUrl ||
    getStoredAppsScriptUrl() ||
    DEFAULT_APPS_SCRIPT_BRIDGE_URL
  ).trim();
  const folderId = (
    params.folderId ||
    getStoredDriveFolderId() ||
    DEFAULT_DRIVE_FOLDER_ID
  ).trim();

  const listing = await fetchAppsScriptListing(bridgeUrl, folderId);
  if (!listing.ok) {
    const resolved = resolveActiveRegulationsFromDrive(params.existingRegulations);
    return {
      ok: false,
      regulations: params.existingRegulations,
      activeCount: resolved.activeRegulations.length,
      ignoredCount: resolved.ignoredRegulations.length,
      pendingEncryptedFiles: [],
      syncedAt: nowIso,
      message: listing.reason || "Gagal memeriksa daftar regulasi di Google Drive.",
    };
  }

  const eligibleFiles = listing.files.filter(
    (f) => f.mimeType !== "application/vnd.google-apps.folder"
  );
  const regFiles = sortFilesNewestFirst(
    eligibleFiles.filter((f) => {
      const hint = classifyRemoteFileCategoryHint(f);
      return hint === "regulasi" || hint === "vault";
    })
  ).slice(0, 60);

  const manifest = params.forceFullResync ? {} : await loadDriveFileManifest();
  const remoteFileIds = new Set(eligibleFiles.map((f) => f.id));
  const regMap = new Map<string, LocalRegulationDoc>();
  if (!params.forceFullResync) {
    for (const r of params.existingRegulations) {
      if (!r?.id) continue;
      if (r.driveFileId && !remoteFileIds.has(r.driveFileId)) continue;
      regMap.set(r.id, r);
    }
  }

  const effectivePass = (params.passphrase || getActiveDriveVaultPassphrase() || "").trim();
  const pendingEncryptedFiles: PendingEncryptedDriveFile[] = [];
  let downloadedCount = 0;

  for (const meta of regFiles) {
    const prev = manifest[meta.id];
    const needsDownload =
      params.forceFullResync ||
      params.existingRegulations.length === 0 ||
      !prev ||
      (meta.modifiedTime && prev.modifiedTime !== meta.modifiedTime);

    if (!needsDownload) continue;

    const dl = await downloadRemoteDriveFile(bridgeUrl, meta);
    if (!dl.ok || !dl.file) continue;

    try {
      const parsed = await inspectAndClassifyDriveFiles({
        files: [dl.file],
        passphrase: effectivePass,
        enableImageAiVision: isOnline,
      });

      if (parsed.needsPassphraseFiles.length > 0 && !effectivePass) {
        pendingEncryptedFiles.push({
          remoteMeta: meta,
          categoryHint: "regulasi",
          file: dl.file,
        });
        continue;
      }

      const remoteTimeIso = getRemoteTimeIso(meta) || nowIso;
      for (const r of parsed.regulations) {
        if (!r?.id) continue;
        const stamped: LocalRegulationDoc = {
          ...r,
          driveFileId: r.driveFileId || meta.id,
          driveFileName: r.driveFileName || meta.name,
          sourceOrigin: "google_drive",
          uploadedAt: r.uploadedAt || remoteTimeIso,
        };
        const old = regMap.get(stamped.id);
        const oldTs = old ? Date.parse(old.uploadedAt || old.updatedAt || "") || 0 : 0;
        const newTs = Date.parse(stamped.uploadedAt || stamped.updatedAt || "") || 0;
        if (!old || newTs >= oldTs) {
          regMap.set(stamped.id, stamped);
        }
      }

      manifest[meta.id] = {
        id: meta.id,
        name: meta.name,
        mimeType: meta.mimeType,
        modifiedTime: meta.modifiedTime,
        uploadedAt: remoteTimeIso,
        lastSyncedAt: nowIso,
        classification: "regulasi",
      };
      downloadedCount++;
    } catch {
      // Abaikan file non-regulasi / rusak tanpa menghentikan file lain
    }
  }

  const nextRegulations = Array.from(regMap.values());
  const resolved = resolveActiveRegulationsFromDrive(nextRegulations);

  await saveLocalRegulations(nextRegulations);
  if (downloadedCount > 0) {
    await saveDriveFileManifest(manifest);
  }
  await updateHubMetaFields({
    lastCheckedAt: nowIso,
    lastSyncedAt: nowIso,
    activeRegulationVersionAt: nowIso,
  });

  return {
    ok: true,
    regulations: nextRegulations,
    activeCount: resolved.activeRegulations.length,
    ignoredCount: resolved.ignoredRegulations.length,
    pendingEncryptedFiles,
    syncedAt: nowIso,
    message:
      downloadedCount > 0
        ? `Sinkronisasi Google Drive selesai (${downloadedCount} berkas diperbarui · ${resolved.activeRegulations.length} regulasi aktif, ${resolved.ignoredRegulations.length} aturan lama diabaikan).`
        : `Sumber Google Drive Aktif (${resolved.activeRegulations.length} regulasi berlaku · ${resolved.ignoredRegulations.length} aturan lama diabaikan).`,
  };
}

/**
 * Mengenkripsi & mengunggah paket akumulasi regulasi (`LEK_REG_*.enc`) ke Google Drive
 * melalui endpoint Google Apps Script (doPost). Jika offline/gagal, antrekan ke outbox.
 */
export async function uploadRegulationsVaultToGoogleDrive(params: {
  regulations: LocalRegulationDoc[];
  passphrase: string;
  folderId?: string;
  bridgeUrl?: string;
}): Promise<{
  ok: boolean;
  queued?: boolean;
  fileName: string;
  fileId?: string;
  uploadedAt: string;
  reason?: string;
}> {
  const pass = params.passphrase.trim();
  if (!pass) {
    return {
      ok: false,
      fileName: "",
      uploadedAt: new Date().toISOString(),
      reason: "Passphrase Brankas Drive wajib diisi untuk mengenkripsi & mengunggah regulasi ke Google Drive.",
    };
  }

  setActiveDriveVaultPassphrase(pass);

  const nowIso = new Date().toISOString();
  const compactStamp = nowIso.replace(/[-:T.Z]/g, "").slice(0, 14);
  const fileName = `LEK_REG_${compactStamp}.enc`;
  const folderId = (params.folderId || getStoredDriveFolderId() || DEFAULT_DRIVE_FOLDER_ID).trim();
  const bridgeUrl = (params.bridgeUrl || getStoredAppsScriptUrl() || DEFAULT_APPS_SCRIPT_BRIDGE_URL).trim();

  const regPkg = {
    format: "diskomlekau_vault_aes256cbc_v1",
    category: "regulasi",
    uploadedAt: nowIso,
    exportedAt: nowIso,
    driveFolderId: folderId,
    collections: {
      [COLLECTIONS.REGULATIONS]: params.regulations,
    },
    meta: {
      uploadedAt: nowIso,
      totalRegulations: params.regulations.length,
    },
  };

  const encryptedReg = await encryptWithCryptoJsAes256CbcAsync({
    fileName,
    mimeType: "application/json",
    data: regPkg,
    passphrase: pass,
  });

  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  if (!isOnline) {
    await enqueueDriveUploadOutbox({
      body: {
        category: "regulasi",
        replacePrefix: "LEK_REG_",
        fileName,
        mimeType: encryptedReg.mimeType,
        iv: encryptedReg.iv,
        encryptedData: encryptedReg.encryptedData,
        compression: encryptedReg.compression,
        uploadedAt: nowIso,
        syncStatus: "pending_upload",
        recordCount: params.regulations.length,
        folderId,
      },
      summary: `Upload regulasi ${fileName} (${params.regulations.length} dokumen)`,
    });
    return {
      ok: true,
      queued: true,
      fileName,
      uploadedAt: nowIso,
      reason: "Perangkat sedang offline — paket regulasi diantrekan dan otomatis diunggah ke Google Drive saat online.",
    };
  }

  const upRes = await uploadEncryptedPackageToAppsScript({
    bridgeUrl,
    folderId,
    payload: {
      fileName,
      mimeType: encryptedReg.mimeType,
      iv: encryptedReg.iv,
      encryptedData: encryptedReg.encryptedData,
      compression: encryptedReg.compression,
      replacePrefix: "LEK_REG_",
      folderId,
    },
  });

  if (upRes.ok) {
    const manifest = await loadDriveFileManifest();
    if (upRes.fileId) {
      manifest[upRes.fileId] = {
        id: upRes.fileId,
        name: upRes.name || fileName,
        mimeType: encryptedReg.mimeType,
        modifiedTime: upRes.modifiedTime || nowIso,
        uploadedAt: nowIso,
        lastSyncedAt: nowIso,
        classification: "regulasi",
      };
      await saveDriveFileManifest(manifest);
    }
    await updateHubMetaFields({
      uploadedAt: nowIso,
      lastSyncedAt: nowIso,
      lastCheckedAt: nowIso,
      activeRegulationVersionAt: nowIso,
      syncStatus: "synced",
    });
    return {
      ok: true,
      fileName: upRes.name || fileName,
      fileId: upRes.fileId,
      uploadedAt: nowIso,
    };
  }

  await enqueueDriveUploadOutbox({
    body: {
      category: "regulasi",
      replacePrefix: "LEK_REG_",
      fileName,
      mimeType: encryptedReg.mimeType,
      iv: encryptedReg.iv,
      encryptedData: encryptedReg.encryptedData,
      compression: encryptedReg.compression,
      uploadedAt: nowIso,
      syncStatus: "pending_upload",
      recordCount: params.regulations.length,
      folderId,
    },
    summary: `Antre ulang regulasi ${fileName}`,
  });

  return {
    ok: false,
    queued: true,
    fileName,
    uploadedAt: nowIso,
    reason: upRes.reason || "Gagal mengunggah paket regulasi ke Google Drive (diantrekan ke outbox).",
  };
}
