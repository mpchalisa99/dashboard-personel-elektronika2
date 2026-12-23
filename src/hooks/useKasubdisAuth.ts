import { useState, useEffect, useCallback, useRef } from "react";
import { formatSyncError } from "../utils/localHubDb";

const IDLE_LOCK_MS = 15 * 60 * 1000; // Auto-lock setelah 15 menit tidak ada aktivitas

export interface KasubdisAuthState {
  isUnlocked: boolean;
  token: string | null;
  actor: string;
  expiresAt: string | null;
  unlock: (password: string) => Promise<{ ok: boolean; error?: string }>;
  lock: (silent?: boolean) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  authHeaders: () => Record<string, string>;
}

/**
 * Manajemen sesi Kasubdis Binproflek.
 * - Token disimpan HANYA di memori React (tidak pernah di localStorage/sessionStorage).
 * - Password diverifikasi hanya di server (/api/kasubdis/unlock).
 * - Auto-lock saat aplikasi ditutup/disembunyikan atau idle 15 menit.
 */
export function useKasubdisAuth(): KasubdisAuthState {
  const [token, setToken] = useState<string | null>(null);
  const [actor, setActor] = useState<string>("READ-ONLY");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const lock = useCallback(async (silent = false) => {
    const activeToken = tokenRef.current;
    setToken(null);
    setActor("READ-ONLY");
    setExpiresAt(null);

    if (activeToken && !silent) {
      try {
        await fetch("/api/kasubdis/lock", {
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
  }, []);

  const unlock = useCallback(async (password: string) => {
    const normalizedPassword = String(password ?? "").trim();
    if (!normalizedPassword) {
      return { ok: false, error: "Masukkan password Kasubdis Binproflek." };
    }

    try {
      const res = await fetch("/api/kasubdis/unlock", {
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
      const payload = isJson ? await res.json().catch(() => null) : null;

      if (!res.ok || !payload?.ok || !payload?.token) {
        if (res.status === 404 || res.status === 405) {
          return {
            ok: false,
            error: `Endpoint autentikasi tidak tersedia di server ini (HTTP ${res.status}). Pastikan API /api/kasubdis/unlock aktif di build produksi Vercel.`,
          };
        }
        if (!isJson && res.status === 200) {
          return {
            ok: false,
            error: "Server mengembalikan halaman HTML bukan JSON. Pastikan routing API /api/kasubdis/unlock tidak tertimpa rewrite SPA di Vercel.",
          };
        }
        if (res.status === 401) {
          return {
            ok: false,
            error: formatSyncError(
              payload?.error,
              "Password Kasubdis Binproflek salah (HTTP 401)."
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

      setToken(payload.token);
      setActor(payload.actor || "Kasubdis Binproflek");
      setExpiresAt(payload.expiresAt || null);
      return { ok: true };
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
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const activeToken = tokenRef.current;
      if (!activeToken) {
        return { ok: false, error: "Buka akses Kasubdis Binproflek terlebih dahulu." };
      }
      try {
        const res = await fetch("/api/kasubdis/change-password", {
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
    []
  );

  const authHeaders = useCallback((): Record<string, string> => {
    const activeToken = tokenRef.current;
    if (!activeToken) return {};
    return { Authorization: `Bearer ${activeToken}` };
  }, []);

  // Auto-lock saat aplikasi berpindah ke latar belakang / tab ditutup
  useEffect(() => {
    if (!token) return;
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        void lock(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [token, lock]);

  // Auto-lock saat tidak ada aktivitas selama 15 menit
  useEffect(() => {
    if (!token) return;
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
  }, [token, lock]);

  return {
    isUnlocked: Boolean(token),
    token,
    actor,
    expiresAt,
    unlock,
    lock,
    changePassword,
    authHeaders,
  };
}
