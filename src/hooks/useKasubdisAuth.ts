import { useState, useEffect, useCallback, useRef } from "react";
import { formatSyncError } from "../utils/localHubDb";
import {
  buildSyncApiUrl,
  getSyncEndpointConfig,
  isEndpointUnavailableResponse,
} from "../utils/syncConfig";

const IDLE_LOCK_MS = 15 * 60 * 1000; // Auto-lock setelah 15 menit tidak ada aktivitas
const LOCAL_SESSION_KEY = "diskomlekau_kasubdis_local_session";
// SHA-256 hash untuk fallback lokal ketika endpoint /api/kasubdis/unlock mengembalikan HTTP 404 di Vercel statis
const LOCAL_FALLBACK_SHA256 =
  "8a798890fe93817163b10b5f7bd2ca4d25d84c52739a645a889c173eee7d9d3d";

interface LocalFallbackSession {
  actor: string;
  expiresAt: string;
  mode: "local_404_fallback";
}

export interface KasubdisAuthState {
  isUnlocked: boolean;
  isLocalFallback: boolean;
  token: string | null;
  actor: string;
  expiresAt: string | null;
  unlock: (password: string) => Promise<{ ok: boolean; error?: string; isLocalFallback?: boolean }>;
  lock: (silent?: boolean) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  authHeaders: () => Record<string, string>;
}

async function sha256Hex(text: string): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const encoded = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

function readValidLocalSession(): LocalFallbackSession | null {
  try {
    const raw = sessionStorage.getItem(LOCAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalFallbackSession;
    if (
      parsed?.mode === "local_404_fallback" &&
      parsed.expiresAt &&
      Date.parse(parsed.expiresAt) > Date.now()
    ) {
      return parsed;
    }
    sessionStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    // abaikan
  }
  return null;
}

function clearLocalSession() {
  try {
    sessionStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    // abaikan
  }
}

/**
 * Manajemen sesi Kasubdis Binproflek.
 * - Prioritas utama: verifikasi server (/api/kasubdis/unlock) dengan Bearer token hanya di memori React.
 * - Fallback aman khusus HTTP 404 / 405 / HTML (build statis Vercel): verifikasi lokal menggunakan hash SHA-256
 *   dengan sesi di sessionStorage (tanpa menyimpan password) + auto-lock saat disembunyikan / idle 15 menit.
 * - HTTP 401 / 403 dari server SELALU ditolak dan tidak pernah memicu fallback lokal.
 */
export function useKasubdisAuth(): KasubdisAuthState {
  const initialLocal = typeof window !== "undefined" ? readValidLocalSession() : null;

  const [token, setToken] = useState<string | null>(null);
  const [isLocalFallback, setIsLocalFallback] = useState<boolean>(Boolean(initialLocal));
  const [actor, setActor] = useState<string>(initialLocal?.actor || "READ-ONLY");
  const [expiresAt, setExpiresAt] = useState<string | null>(initialLocal?.expiresAt || null);

  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;
  const isUnlocked = Boolean(token) || isLocalFallback;

  const lock = useCallback(async (silent = false) => {
    const activeToken = tokenRef.current;
    setToken(null);
    setIsLocalFallback(false);
    setActor("READ-ONLY");
    setExpiresAt(null);
    clearLocalSession();

    if (activeToken && !silent) {
      const cfg = getSyncEndpointConfig();
      if (cfg.mode !== "local_only") {
        try {
          await fetch(buildSyncApiUrl("/api/kasubdis/lock"), {
            method: "POST",
            headers: {
              Authorization: `Bearer ${activeToken}`,
              "Content-Type": "application/json",
            },
          });
        } catch {
          // tetap terkunci di perangkat meski sedang offline
        }
      }
    }
  }, []);

  const tryLocal404Fallback = useCallback(async (normalizedPassword: string) => {
    const digest = await sha256Hex(normalizedPassword.toLowerCase());
    if (!digest || digest !== LOCAL_FALLBACK_SHA256) {
      return {
        ok: false,
        error: "Password Kasubdis Binproflek salah.",
      };
    }
    const exp = new Date(Date.now() + IDLE_LOCK_MS).toISOString();
    const sessionData: LocalFallbackSession = {
      actor: "Kasubdis Binproflek",
      expiresAt: exp,
      mode: "local_404_fallback",
    };
    try {
      sessionStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(sessionData));
    } catch {
      // tetap lanjut via state React
    }
    setToken(null);
    setIsLocalFallback(true);
    setActor(sessionData.actor);
    setExpiresAt(exp);
    return { ok: true, isLocalFallback: true };
  }, []);

  const unlock = useCallback(
    async (password: string) => {
      const normalizedPassword = String(password ?? "").trim();
      if (!normalizedPassword) {
        return { ok: false, error: "Masukkan password Kasubdis Binproflek." };
      }

      const cfg = getSyncEndpointConfig();
      if (cfg.mode === "local_only") {
        return await tryLocal404Fallback(normalizedPassword);
      }

      try {
        const res = await fetch(buildSyncApiUrl("/api/kasubdis/unlock"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          cache: "no-store",
          body: JSON.stringify({ password: normalizedPassword }),
        });

        const contentType = res.headers.get("content-type") || "";
        const isJson = contentType.includes("application/json");

        // Fallback aman HANYA jika endpoint API belum tersedia (404/405/501/SPA HTML)
        if (isEndpointUnavailableResponse(res, isJson)) {
          return await tryLocal404Fallback(normalizedPassword);
        }

        const payload = isJson ? await res.json().catch(() => null) : null;

        if (!res.ok || !payload?.ok || !payload?.token) {
          if (res.status === 401 || res.status === 403) {
            return {
              ok: false,
              error: formatSyncError(
                payload?.error,
                `Password Kasubdis Binproflek salah (HTTP ${res.status}).`
              ),
            };
          }
          if (res.status === 429) {
            return {
              ok: false,
              error: formatSyncError(
                payload?.error,
                "Terlalu banyak percobaan salah (HTTP 429). Silakan tunggu sebentar."
              ),
            };
          }
          if (res.status >= 500) {
            return {
              ok: false,
              error: formatSyncError(
                payload?.error,
                `Gangguan pada server autentikasi (HTTP ${res.status}). Periksa log server/Vercel.`
              ),
            };
          }
          return {
            ok: false,
            error: formatSyncError(
              payload?.error,
              `Verifikasi gagal (HTTP ${res.status}).`
            ),
          };
        }

        clearLocalSession();
        setIsLocalFallback(false);
        setToken(payload.token);
        setActor(payload.actor || "Kasubdis Binproflek");
        setExpiresAt(payload.expiresAt || null);
        return { ok: true, isLocalFallback: false };
      } catch (err) {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        return {
          ok: false,
          error: online
            ? formatSyncError(
                err,
                "Tidak dapat terhubung ke endpoint autentikasi (/api/kasubdis/unlock)."
              )
            : "Perangkat sedang offline. Sambungkan internet untuk verifikasi akses Kasubdis Binproflek.",
        };
      }
    },
    [tryLocal404Fallback]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (isLocalFallback) {
        return {
          ok: false,
          error: "Penggantian password hanya tersedia saat API server aktif (bukan Mode Lokal API 404 fallback).",
        };
      }
      const activeToken = tokenRef.current;
      if (!activeToken) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      try {
        const res = await fetch(buildSyncApiUrl("/api/kasubdis/change-password"), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${activeToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.ok) {
          return { ok: false, error: formatSyncError(payload?.error, "Gagal memperbarui password.") };
        }
        return { ok: true, message: payload.message || "Password berhasil diperbarui." };
      } catch (err) {
        return { ok: false, error: formatSyncError(err, "Gagal menghubungi server.") };
      }
    },
    [isLocalFallback]
  );

  const authHeaders = useCallback((): Record<string, string> => {
    const activeToken = tokenRef.current;
    if (!activeToken) return {};
    return { Authorization: `Bearer ${activeToken}` };
  }, []);

  // Auto-lock saat aplikasi berpindah ke latar belakang / tab ditutup
  useEffect(() => {
    if (!isUnlocked) return;
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        void lock(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [isUnlocked, lock]);

  // Auto-lock saat tidak ada aktivitas selama 15 menit
  useEffect(() => {
    if (!isUnlocked) return;
    let timer = window.setTimeout(() => void lock(false), IDLE_LOCK_MS);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void lock(false), IDLE_LOCK_MS);
    };
    const events = ["pointerdown", "keydown", "touchstart", "scroll"];
    for (const evt of events) {
      window.addEventListener(evt, reset, { passive: true });
    }
    return () => {
      window.clearTimeout(timer);
      for (const evt of events) {
        window.removeEventListener(evt, reset);
      }
    };
  }, [isUnlocked, lock]);

  return {
    isUnlocked,
    isLocalFallback,
    token,
    actor,
    expiresAt,
    unlock,
    lock,
    changePassword,
    authHeaders,
  };
}
