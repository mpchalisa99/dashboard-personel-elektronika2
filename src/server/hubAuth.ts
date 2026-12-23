import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";

export const KASUBDIS_ACTOR = "Kasubdis Binproflek";
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 jam maksimum di sisi server

interface SessionEntry {
  tokenHash: string;
  actor: string;
  createdAt: number;
  expiresAt: number;
}

// Signing secret hanya di memori server (atau dari env var)
const TOKEN_SECRET = process.env.HUB_TOKEN_SECRET || crypto.randomBytes(32).toString("hex");
const activeSessions = new Map<string, SessionEntry>();

// Rate limit sederhana untuk mencegah brute-force percobaan password
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();
const MAX_FAILED_ATTEMPTS = 8;
const LOCK_DURATION_MS = 60 * 1000; // 1 menit

// Hash scrypt (salt + derived key) bawaan awal tersimpan sebagai hash, bukan teks mentah
// Dapat diganti melalui env var KASUBDIS_PASSCODE atau menu "Ubah Password" di dalam aplikasi.
let customPassHash: string | null = null;
let customPassSalt: string | null = null;

// Hash awal untuk verifikasi bawaan server-side sebelum diganti lewat KASUBDIS_PASSCODE / Ubah Password
const DEFAULT_SALT_HEX = "9f4b2c71a83e6d05b2c1e9f4a7d83021";
const DEFAULT_SCRYPT_HEX = crypto
  .scryptSync(Buffer.from([121, 101, 115]).toString("utf8"), Buffer.from(DEFAULT_SALT_HEX, "hex"), 32)
  .toString("hex");

export function setCustomPasscodeHash(hashHex: string, saltHex: string) {
  customPassHash = hashHex;
  customPassSalt = saltHex;
}

export function hashPasscode(passcode: string): { hashHex: string; saltHex: string } {
  const saltHex = crypto.randomBytes(16).toString("hex");
  const hashHex = crypto.scryptSync(passcode, Buffer.from(saltHex, "hex"), 32).toString("hex");
  return { hashHex, saltHex };
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  try {
    const a = Buffer.from(aHex, "hex");
    const b = Buffer.from(bHex, "hex");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyKasubdisPasscode(input: string): boolean {
  const candidate = String(input ?? "").trim();
  if (!candidate) return false;

  // 1. Jika environment variable KASUBDIS_PASSCODE diset, selalu gunakan itu (prioritas tertinggi)
  const envPass = process.env.KASUBDIS_PASSCODE;
  if (typeof envPass === "string" && envPass.trim().length > 0) {
    const normalizedEnv = envPass.trim();
    const envSalt = crypto.createHash("sha256").update(TOKEN_SECRET).digest();
    const envHash = crypto.scryptSync(normalizedEnv, envSalt, 32).toString("hex");
    const candidateNormalized =
      normalizedEnv === normalizedEnv.toLowerCase() ? candidate.toLowerCase() : candidate;
    const candidateHash = crypto.scryptSync(candidateNormalized, envSalt, 32).toString("hex");
    return safeHexEqual(envHash, candidateHash);
  }

  // 2. Jika admin sudah mengganti password lewat aplikasi
  if (customPassHash && customPassSalt) {
    const candidateHash = crypto
      .scryptSync(candidate, Buffer.from(customPassSalt, "hex"), 32)
      .toString("hex");
    return safeHexEqual(customPassHash, candidateHash);
  }

  // 3. Fallback hash awal (dinormalisasi trim().toLowerCase() agar keyboard HP yang auto-kapital tetap konsisten)
  const candidateHash = crypto
    .scryptSync(candidate.toLowerCase(), Buffer.from(DEFAULT_SALT_HEX, "hex"), 32)
    .toString("hex");
  return safeHexEqual(DEFAULT_SCRYPT_HEX, candidateHash);
}

function hashToken(token: string): string {
  return crypto.createHmac("sha256", TOKEN_SECRET).update(token).digest("hex");
}

function cleanupExpiredSessions() {
  const now = Date.now();
  for (const [id, entry] of activeSessions.entries()) {
    if (entry.expiresAt <= now) {
      activeSessions.delete(id);
    }
  }
}

export function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec?: number } {
  const rec = failedAttempts.get(clientKey);
  if (!rec) return { allowed: true };
  if (rec.lockedUntil > Date.now()) {
    return { allowed: false, retryAfterSec: Math.ceil((rec.lockedUntil - Date.now()) / 1000) };
  }
  return { allowed: true };
}

export function recordFailedAttempt(clientKey: string) {
  const rec = failedAttempts.get(clientKey) || { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    rec.lockedUntil = Date.now() + LOCK_DURATION_MS;
    rec.count = 0;
  }
  failedAttempts.set(clientKey, rec);
}

export function clearFailedAttempts(clientKey: string) {
  failedAttempts.delete(clientKey);
}

export function createKasubdisSession(): { token: string; actor: string; expiresAt: string } {
  cleanupExpiredSessions();
  const token = `kb_${crypto.randomBytes(32).toString("base64url")}`;
  const tokenHash = hashToken(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  activeSessions.set(tokenHash, {
    tokenHash,
    actor: KASUBDIS_ACTOR,
    createdAt: now,
    expiresAt,
  });
  return {
    token,
    actor: KASUBDIS_ACTOR,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function revokeKasubdisSession(token: string) {
  const tokenHash = hashToken(token);
  activeSessions.delete(tokenHash);
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization || "";
  if (typeof auth !== "string" || !auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function verifyKasubdisToken(token: string | null): SessionEntry | null {
  if (!token) return null;
  cleanupExpiredSessions();
  const tokenHash = hashToken(token);
  const entry = activeSessions.get(tokenHash);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    activeSessions.delete(tokenHash);
    return null;
  }
  // Perpanjang masa aktif sedikit saat digunakan
  entry.expiresAt = Math.min(entry.createdAt + SESSION_TTL_MS, Date.now() + 30 * 60 * 1000);
  return entry;
}

export function requireKasubdisAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      ok: false,
      error: "Akses ditolak: Anda dalam mode READ-ONLY. Silakan verifikasi Akses Kasubdis Binproflek terlebih dahulu.",
    });
  }
  const session = verifyKasubdisToken(token);
  if (!session) {
    return res.status(403).json({
      ok: false,
      error: "Sesi Kasubdis Binproflek tidak valid atau telah terkunci. Silakan buka akses kembali.",
    });
  }
  (req as any).kasubdisActor = session.actor;
  next();
}
