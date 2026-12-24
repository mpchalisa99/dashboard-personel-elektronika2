import CryptoJS from "crypto-js";
import { COLLECTIONS } from "./vaultCollections";
import {
  loadLocalHubState,
  saveSnapshotToLocalDB,
  type LocalPersonnelRecord,
  type LocalKaporlapRecord,
  type LocalRegulationDoc,
  type LocalAuditEntry,
} from "./localHubDb";

export { COLLECTIONS };

export const DEFAULT_DRIVE_FOLDER_ID = "1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp";
export const DEFAULT_APPS_SCRIPT_BRIDGE_URL =
  "https://script.google.com/macros/s/AKfycbx9dQsDA1i93jX-OfYHOmOttanwjU0JdpXEw2TOkGTMzxpUqe18VwnLAfA1IQ096dOX/exec";

const DRIVE_FOLDER_KEY = "diskomlekau_drive_folder_id_v1";
const APPS_SCRIPT_URL_KEY = "diskomlekau_apps_script_url_v1";

export interface CryptoJsEncryptedPayload {
  fileName: string;
  mimeType: string;
  iv: string;
  encryptedData: string;
}

export const APPS_SCRIPT_DOPOST_SNIPPET = `function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("Payload POST kosong.");
    }

    var body = JSON.parse(e.postData.contents);
    var folderId = body.folderId || "1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp";
    var fileName = String(body.fileName || body.name || ("LEK_ENCRYPTED_" + Date.now() + ".enc")).trim();
    var iv = String(body.iv || "").trim();
    var encryptedData = String(body.encryptedData || "").trim();

    if (!iv || !encryptedData) {
      throw new Error("Data enkripsi tidak lengkap (iv dan encryptedData wajib ada).");
    }

    var folder = DriveApp.getFolderById(folderId);
    var filePayload = JSON.stringify({
      fileName: fileName,
      mimeType: String(body.mimeType || "application/json"),
      iv: iv,
      encryptedData: encryptedData,
      uploadedAt: new Date().toISOString()
    });

    var newFile = folder.createFile(fileName, filePayload, MimeType.PLAIN_TEXT);

    return ContentService
      .createTextOutput(JSON.stringify({
        status: "success",
        fileId: newFile.getId(),
        fileName: newFile.getName(),
        modifiedTime: newFile.getLastUpdated().toISOString()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        status: "error",
        message: err && err.message ? err.message : String(err)
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

export function getStoredDriveFolderId(): string {
  if (typeof window === "undefined") return DEFAULT_DRIVE_FOLDER_ID;
  return localStorage.getItem(DRIVE_FOLDER_KEY) || DEFAULT_DRIVE_FOLDER_ID;
}

export function setStoredDriveFolderId(folderId: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(DRIVE_FOLDER_KEY, folderId.trim() || DEFAULT_DRIVE_FOLDER_ID);
}

export function getStoredAppsScriptUrl(): string {
  if (typeof window === "undefined") return DEFAULT_APPS_SCRIPT_BRIDGE_URL;
  return localStorage.getItem(APPS_SCRIPT_URL_KEY) || DEFAULT_APPS_SCRIPT_BRIDGE_URL;
}

export function setStoredAppsScriptUrl(url: string): void {
  if (typeof window === "undefined") return;
  const cleaned = url.trim();
  if (!cleaned) {
    localStorage.setItem(APPS_SCRIPT_URL_KEY, DEFAULT_APPS_SCRIPT_BRIDGE_URL);
    return;
  }
  localStorage.setItem(APPS_SCRIPT_URL_KEY, cleaned);
}

export function resetDriveConnectionDefaults(): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(DRIVE_FOLDER_KEY, DEFAULT_DRIVE_FOLDER_ID);
  localStorage.setItem(APPS_SCRIPT_URL_KEY, DEFAULT_APPS_SCRIPT_BRIDGE_URL);
}

/**
 * Enkripsi sisi klien AES-256-CBC menggunakan CryptoJS dengan IV acak 16-byte (128-bit).
 * Menghasilkan payload JSON { fileName, mimeType, iv, encryptedData }.
 */
export function encryptWithCryptoJsAes256Cbc(params: {
  fileName: string;
  mimeType?: string;
  data: Record<string, any> | string;
  passphrase: string;
}): CryptoJsEncryptedPayload {
  const cleanPass = String(params.passphrase || "").trim();
  if (!cleanPass) {
    throw new Error("Enkripsi gagal: Passphrase AES-256-CBC wajib diisi.");
  }

  try {
    const plaintext =
      typeof params.data === "string" ? params.data : JSON.stringify(params.data);
    if (!plaintext) {
      throw new Error("Konten yang akan dienkripsi kosong.");
    }

    const key = CryptoJS.SHA256(cleanPass);
    const ivWord = CryptoJS.lib.WordArray.random(16);
    const encrypted = CryptoJS.AES.encrypt(plaintext, key, {
      iv: ivWord,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });

    const ivHex = ivWord.toString(CryptoJS.enc.Hex);
    const encryptedBase64 = encrypted.ciphertext.toString(CryptoJS.enc.Base64);

    if (!ivHex || !encryptedBase64) {
      throw new Error("Output ciphertext AES-256-CBC kosong.");
    }

    return {
      fileName: params.fileName,
      mimeType: params.mimeType || "application/json",
      iv: ivHex,
      encryptedData: encryptedBase64,
    };
  } catch (err: any) {
    const reason = err instanceof Error ? err.message : String(err || "Kesalahan tidak diketahui");
    throw new Error(`Enkripsi CryptoJS AES-256-CBC gagal: ${reason}`);
  }
}

/**
 * Dekripsi payload JSON { iv, encryptedData } yang dienkripsi oleh encryptWithCryptoJsAes256Cbc.
 */
export function decryptWithCryptoJsAes256Cbc(
  payload: { iv: string; encryptedData: string },
  passphrase: string
): Record<string, any> {
  const cleanPass = String(passphrase || "").trim();
  if (!cleanPass) {
    throw new Error("Passphrase AES-256-CBC wajib diisi.");
  }
  const ivHex = String(payload?.iv || "").trim();
  const cipherB64 = String(payload?.encryptedData || "").trim();
  if (!ivHex || !cipherB64) {
    throw new Error("Berkas terenkripsi tidak valid (iv atau encryptedData kosong).");
  }

  try {
    const key = CryptoJS.SHA256(cleanPass);
    const ivWord = CryptoJS.enc.Hex.parse(ivHex);
    const cipherParams = CryptoJS.lib.CipherParams.create({
      ciphertext: CryptoJS.enc.Base64.parse(cipherB64),
    });
    const decrypted = CryptoJS.AES.decrypt(cipherParams, key, {
      iv: ivWord,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });
    const plaintext = decrypted.toString(CryptoJS.enc.Utf8);
    if (!plaintext) {
      throw new Error("Passphrase salah atau isi ciphertext rusak.");
    }
    return JSON.parse(plaintext);
  } catch (err: any) {
    if (err instanceof SyntaxError) {
      throw new Error("Passphrase tidak cocok atau format JSON hasil dekripsi rusak.");
    }
    throw new Error(
      err instanceof Error
        ? err.message
        : "Gagal mendekripsi berkas AES-256-CBC."
    );
  }
}

async function deriveKeyFromPassphrase(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as unknown as ArrayBuffer,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...Array.from(slice)));
  }
  return btoa(parts.join(""));
}

export async function encryptVaultPackageToBytes(
  payload: Record<string, any>,
  passphrase: string
): Promise<Uint8Array> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error("Passphrase AES-256-GCM wajib diisi.");
  }
  const jsonStr = JSON.stringify(payload);
  const enc = new TextEncoder();
  const encoded = enc.encode(jsonStr);

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const key = await deriveKeyFromPassphrase(cleanPass, salt);
  const ciphertext = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as unknown as ArrayBuffer,
    },
    key,
    encoded
  );

  const combined = new Uint8Array(salt.byteLength + iv.byteLength + ciphertext.byteLength);
  combined.set(salt, 0);
  combined.set(iv, salt.byteLength);
  combined.set(new Uint8Array(ciphertext), salt.byteLength + iv.byteLength);
  return combined;
}

export async function encryptVaultPackage(payload: Record<string, any>, passphrase: string): Promise<Blob> {
  const combined = await encryptVaultPackageToBytes(payload, passphrase);
  return new Blob([combined as unknown as BlobPart], { type: "application/octet-stream" });
}

export async function encryptVaultPackageToBase64(
  payload: Record<string, any>,
  passphrase: string
): Promise<{ base64: string; byteLength: number }> {
  const combined = await encryptVaultPackageToBytes(payload, passphrase);
  return {
    base64: uint8ArrayToBase64(combined),
    byteLength: combined.byteLength,
  };
}

export async function decryptVaultPackage(arrayBuffer: ArrayBuffer, passphrase: string): Promise<Record<string, any>> {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.byteLength < 28) {
    throw new Error("File .lekenc tidak valid atau rusak (ukuran terlalu kecil).");
  }

  const salt = bytes.slice(0, 16);
  const iv = bytes.slice(16, 28);
  const ciphertext = bytes.slice(28);

  const key = await deriveKeyFromPassphrase(passphrase, salt);
  const decrypted = await window.crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv as unknown as ArrayBuffer,
    },
    key,
    ciphertext
  );

  const dec = new TextDecoder();
  const jsonStr = dec.decode(decrypted);
  return JSON.parse(jsonStr);
}

export async function gatherVaultDataUsingCollections(): Promise<Record<string, any>> {
  const state = await loadLocalHubState();
  const folderId = getStoredDriveFolderId();

  return {
    format: "diskomlekau_vault_lekenc_v1",
    exportedAt: new Date().toISOString(),
    driveFolderId: folderId,
    collections: {
      [COLLECTIONS.MASTER_PERWIRA]: state.personnel || [],
      [COLLECTIONS.KAPORLAP]: state.kaporlap || [],
      [COLLECTIONS.REGULATIONS]: state.regulations || [],
      [COLLECTIONS.AUDIT_LOGS]: state.auditLog || [],
      master_bata_records: state.personnel || [],
    },
    meta: state.meta || {
      revision: 1,
      lastSyncedAt: new Date().toISOString(),
      lastUpdatedBy: "Administrator",
      totalPersonnel: state.personnel.length,
    },
  };
}

export async function restoreVaultDataUsingCollections(payload: Record<string, any>): Promise<{ ok: boolean; summary: string }> {
  const cols = payload.collections || {};
  const personnel = (cols[COLLECTIONS.MASTER_PERWIRA] || cols.master_bata_records || []) as LocalPersonnelRecord[];
  const kaporlap = (cols[COLLECTIONS.KAPORLAP] || []) as LocalKaporlapRecord[];
  const regulations = (cols[COLLECTIONS.REGULATIONS] || []) as LocalRegulationDoc[];
  const auditLog = (cols[COLLECTIONS.AUDIT_LOGS] || []) as LocalAuditEntry[];

  const meta = payload.meta || {
    revision: Date.now(),
    lastSyncedAt: new Date().toISOString(),
    lastUpdatedBy: "Dekripsi Vault GDrive",
  };

  await saveSnapshotToLocalDB({
    personnel,
    kaporlap,
    regulations,
    auditLog,
    revision: Number(meta.revision || Date.now()),
    syncedAt: String(meta.lastSyncedAt || new Date().toISOString()),
    lastUpdatedBy: String(meta.lastUpdatedBy || "Administrator"),
  });

  return {
    ok: true,
    summary: `Brankas GDrive berhasil dipulihkan: ${personnel.length} personel, ${kaporlap.length} Kaporlap, ${regulations.length} regulasi.`,
  };
}
