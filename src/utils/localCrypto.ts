/**
 * Utilitas Enkripsi Lokal & Paket JSON (Web Crypto API: PBKDF2 + AES-GCM 256-bit)
 * Kunci enkripsi diturunkan dari NRP (6 digit) / passphrase pengguna dan HANYA disimpan di RAM.
 */

export const AES_GCM_ENVELOPE_FORMAT = "diskomlekau_aes_gcm_v1" as const;
const DEFAULT_PBKDF2_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface AesGcmEnvelope {
  format: typeof AES_GCM_ENVELOPE_FORMAT;
  alg: "AES-GCM-256";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
  createdAt: string;
}

// Kunci sesi aktif HANYA disimpan di memori (RAM) — dibersihkan saat logout / auto-lock / kosongkan memori
let activeSessionPassphrase: string | null = null;
let activeDriveVaultPassphrase: string | null = null;

export function setActiveSessionCryptoPassphrase(passphrase: string | null): void {
  const cleaned = passphrase ? passphrase.trim() : "";
  activeSessionPassphrase = cleaned.length > 0 ? cleaned : null;
}

export function getActiveSessionCryptoPassphrase(): string | null {
  return activeSessionPassphrase;
}

export function setActiveDriveVaultPassphrase(passphrase: string | null): void {
  const cleaned = passphrase ? passphrase.trim() : "";
  activeDriveVaultPassphrase = cleaned.length > 0 ? cleaned : null;
}

export function getActiveDriveVaultPassphrase(): string | null {
  return activeDriveVaultPassphrase;
}

export function clearActiveSessionCryptoPassphrase(): void {
  activeSessionPassphrase = null;
  activeDriveVaultPassphrase = null;
}

export function hasActiveSessionCryptoPassphrase(): boolean {
  return Boolean(activeSessionPassphrase && activeSessionPassphrase.length > 0);
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function ensureWebCrypto(): SubtleCrypto {
  if (typeof window === "undefined" || !window.crypto?.subtle) {
    throw new Error("Web Crypto API (AES-GCM) tidak didukung pada perangkat ini.");
  }
  return window.crypto.subtle;
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = ensureWebCrypto();
  const encoder = new TextEncoder();
  const normalizedPass = passphrase.trim();
  if (!normalizedPass) {
    throw new Error("NRP / passphrase enkripsi tidak boleh kosong.");
  }
  const keyMaterial = await subtle.importKey(
    "raw",
    encoder.encode(normalizedPass),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  // Salin salt ke ArrayBuffer baru agar tipe TypeScript selalu BufferSource standar
  const saltBuf = new Uint8Array(salt.byteLength);
  saltBuf.set(salt);

  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBuf,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    usage
  );
}

export function isAesGcmEnvelope(value: unknown): value is AesGcmEnvelope {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.format === AES_GCM_ENVELOPE_FORMAT &&
    typeof obj.salt === "string" &&
    typeof obj.iv === "string" &&
    typeof obj.ciphertext === "string"
  );
}

export async function encryptJsonWithAesGcm(
  payload: unknown,
  passphrase: string
): Promise<AesGcmEnvelope> {
  const subtle = ensureWebCrypto();
  const salt = window.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = window.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesGcmKey(passphrase, salt, DEFAULT_PBKDF2_ITERATIONS, ["encrypt"]);

  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(JSON.stringify(payload));
  const encryptedBuffer = await subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintextBytes
  );

  return {
    format: AES_GCM_ENVELOPE_FORMAT,
    alg: "AES-GCM-256",
    kdf: "PBKDF2-SHA256",
    iterations: DEFAULT_PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    createdAt: new Date().toISOString(),
  };
}

export async function decryptJsonWithAesGcm<T = unknown>(
  envelope: AesGcmEnvelope,
  passphrase: string
): Promise<T> {
  if (!isAesGcmEnvelope(envelope)) {
    throw new Error("Format paket terenkripsi AES-GCM tidak valid.");
  }
  const cleanPass = (passphrase || "").trim();
  if (!cleanPass) {
    throw new Error("Masukkan NRP (6 digit) atau passphrase untuk mendekripsi.");
  }

  const subtle = ensureWebCrypto();
  const salt = base64ToBytes(envelope.salt);
  const ivRaw = base64ToBytes(envelope.iv);
  const cipherRaw = base64ToBytes(envelope.ciphertext);
  const iterations =
    typeof envelope.iterations === "number" && envelope.iterations >= 10_000
      ? envelope.iterations
      : DEFAULT_PBKDF2_ITERATIONS;

  const key = await deriveAesGcmKey(cleanPass, salt, iterations, ["decrypt"]);

  const iv = new Uint8Array(ivRaw.byteLength);
  iv.set(ivRaw);
  const ciphertext = new Uint8Array(cipherRaw.byteLength);
  ciphertext.set(cipherRaw);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext
    );
  } catch {
    throw new Error("NRP / passphrase salah atau data terenkripsi telah rusak.");
  }

  const decoder = new TextDecoder();
  const text = decoder.decode(decryptedBuffer);
  return JSON.parse(text) as T;
}
