import { useState, useEffect, useCallback, useRef } from "react";
import { formatSyncError } from "../utils/localHubDb";
import {
  hasFirebaseApiKey,
  signInAdminWithEmailPassword,
  signInAdminWithGoogle,
  signOutFirebaseAdmin,
  subscribeFirebaseAdminAuth,
  type FirebaseAdminVerification,
} from "../firebase";

const IDLE_LOCK_MS = 30 * 60 * 1000; // Expiry 30 menit, diperpanjang otomatis saat ada aktivitas
const ACTIVITY_REFRESH_THROTTLE_MS = 15 * 1000;
const LOCAL_SESSION_KEY = "diskomlekau_kasubdis_local_session";
// SHA-256 hash untuk fallback lokal ketika endpoint /api/kasubdis/unlock mengembalikan HTTP 404 di Vercel statis
const LOCAL_FALLBACK_SHA256 =
  "8a798890fe93817163b10b5f7bd2ca4d25d84c52739a645a889c173eee7d9d3d";

interface StoredAdminSession {
  token: string | null;
  isLocalFallback: boolean;
  actor: string;
  expiresAt: string;
  mode: "server_token" | "local_404_fallback";
  firebaseVerified?: boolean;
  firebaseUid?: string | null;
  firebaseEmail?: string | null;
  firebaseSource?: string | null;
}

const EMPTY_FIREBASE_ADMIN: FirebaseAdminVerification = {
  isSignedIn: false,
  isVerifiedAdmin: false,
  uid: null,
  email: null,
  displayName: null,
  source: "none",
};

export interface KasubdisAuthState {
  isUnlocked: boolean;
  localGuardUnlocked: boolean;
  isLocalFallback: boolean;
  firebaseAuthConfigured: boolean;
  firebaseAuthLoading: boolean;
  firebaseAdmin: FirebaseAdminVerification;
  token: string | null;
  actor: string;
  expiresAt: string | null;
  signInGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signInEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOutFirebase: () => Promise<void>;
  unlock: (password: string) => Promise<{ ok: boolean; error?: string; isLocalFallback?: boolean }>;
  lock: (silent?: boolean, alsoSignOutFirebase?: boolean) => Promise<void>;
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

function readValidStoredSession(): StoredAdminSession | null {
  try {
    const raw = sessionStorage.getItem(LOCAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminSession>;
    if (!parsed?.expiresAt || Date.parse(parsed.expiresAt) <= Date.now()) {
      sessionStorage.removeItem(LOCAL_SESSION_KEY);
      return null;
    }
    const isLocal =
      parsed.mode === "local_404_fallback" || Boolean(parsed.isLocalFallback);
    const hasToken = typeof parsed.token === "string" && parsed.token.length > 0;
    if (!isLocal && !hasToken) {
      sessionStorage.removeItem(LOCAL_SESSION_KEY);
      return null;
    }
    return {
      token: hasToken ? String(parsed.token) : null,
      isLocalFallback: isLocal,
      actor: String(parsed.actor || "Administrator"),
      expiresAt: String(parsed.expiresAt),
      mode: isLocal ? "local_404_fallback" : "server_token",
      firebaseVerified: Boolean(parsed.firebaseVerified),
      firebaseUid: parsed.firebaseUid || null,
      firebaseEmail: parsed.firebaseEmail || null,
      firebaseSource: parsed.firebaseSource || null,
    };
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredAdminSession) {
  try {
    sessionStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(session));
  } catch {
    // abaikan jika sessionStorage dibatasi
  }
}

function clearStoredSession() {
  try {
    sessionStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    // abaikan
  }
}

/**
 * Manajemen otorisasi berlapis Administrator:
 * 1) Verifikasi Firebase Auth (user / custom claims / allowlist email admin / Firestore admin doc)
 *    ketika VITE_FIREBASE_API_KEY terkonfigurasi.
 * 2) Lapis konfirmasi sesi tulis lokal anti-salah klik (/api/kasubdis/unlock + SHA-256 404 fallback),
 *    disimpan di sessionStorage + memori dengan masa berlaku 30 menit (sliding saat ada aktivitas).
 *    Sengaja tidak mengunci otomatis saat visibilitychange agar file picker / dialog upload tidak memutus sesi.
 */
export function useKasubdisAuth(): KasubdisAuthState {
  const firebaseAuthConfigured = hasFirebaseApiKey();
  const initialStored = typeof window !== "undefined" ? readValidStoredSession() : null;

  const [token, setToken] = useState<string | null>(initialStored?.token || null);
  const [isLocalFallback, setIsLocalFallback] = useState<boolean>(
    Boolean(initialStored?.isLocalFallback)
  );
  const [actor, setActor] = useState<string>(initialStored?.actor || "READ-ONLY");
  const [expiresAt, setExpiresAt] = useState<string | null>(initialStored?.expiresAt || null);
  const [storedFirebaseVerified, setStoredFirebaseVerified] = useState<boolean>(
    Boolean(initialStored?.firebaseVerified)
  );

  const [firebaseAuthLoading, setFirebaseAuthLoading] = useState<boolean>(firebaseAuthConfigured);
  const [firebaseAdmin, setFirebaseAdmin] = useState<FirebaseAdminVerification>(() =>
    initialStored?.firebaseVerified
      ? {
          isSignedIn: true,
          isVerifiedAdmin: true,
          uid: initialStored.firebaseUid || null,
          email: initialStored.firebaseEmail || null,
          displayName: initialStored.firebaseEmail || initialStored.actor || "Administrator",
          source: (initialStored.firebaseSource as FirebaseAdminVerification["source"]) || "allowlist",
        }
      : EMPTY_FIREBASE_ADMIN
  );

  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;
  const isLocalFallbackRef = useRef<boolean>(isLocalFallback);
  isLocalFallbackRef.current = isLocalFallback;
  const actorRef = useRef<string>(actor);
  actorRef.current = actor;
  const firebaseAdminRef = useRef<FirebaseAdminVerification>(firebaseAdmin);
  firebaseAdminRef.current = firebaseAdmin;
  const storedFirebaseVerifiedRef = useRef<boolean>(storedFirebaseVerified);
  storedFirebaseVerifiedRef.current = storedFirebaseVerified;

  const localGuardUnlocked = Boolean(token) || isLocalFallback;
  const effectiveFirebaseVerified =
    !firebaseAuthConfigured ||
    firebaseAdmin.isVerifiedAdmin ||
    (localGuardUnlocked && storedFirebaseVerified);
  const isUnlocked = effectiveFirebaseVerified && localGuardUnlocked;

  const persistActiveSession = useCallback(
    (overrides?: Partial<StoredAdminSession>) => {
      const nextExpiresAt =
        overrides?.expiresAt || new Date(Date.now() + IDLE_LOCK_MS).toISOString();
      const activeToken =
        overrides?.token !== undefined ? overrides.token : tokenRef.current;
      const activeFallback =
        overrides?.isLocalFallback !== undefined
          ? overrides.isLocalFallback
          : isLocalFallbackRef.current;
      const activeActor =
        overrides?.actor !== undefined ? overrides.actor : actorRef.current;
      const activeFb = firebaseAdminRef.current;
      const fbVerified =
        overrides?.firebaseVerified !== undefined
          ? overrides.firebaseVerified
          : activeFb.isVerifiedAdmin || storedFirebaseVerifiedRef.current;

      if (!activeToken && !activeFallback) return nextExpiresAt;

      writeStoredSession({
        token: activeToken,
        isLocalFallback: activeFallback,
        actor: activeActor || "Administrator",
        expiresAt: nextExpiresAt,
        mode: activeFallback ? "local_404_fallback" : "server_token",
        firebaseVerified: fbVerified,
        firebaseUid: overrides?.firebaseUid ?? activeFb.uid,
        firebaseEmail: overrides?.firebaseEmail ?? activeFb.email,
        firebaseSource: overrides?.firebaseSource ?? activeFb.source,
      });
      return nextExpiresAt;
    },
    []
  );

  const lock = useCallback(
    async (silent = false, alsoSignOutFirebase = false) => {
      const activeToken = tokenRef.current;
      setToken(null);
      setIsLocalFallback(false);
      setActor("READ-ONLY");
      setExpiresAt(null);
      setStoredFirebaseVerified(false);
      clearStoredSession();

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

      if (alsoSignOutFirebase && firebaseAuthConfigured) {
        await signOutFirebaseAdmin();
        setFirebaseAdmin(EMPTY_FIREBASE_ADMIN);
      }
    },
    [firebaseAuthConfigured]
  );

  // Pantau status Firebase Authentication secara real-time tanpa memutus sesi lokal secara prematur
  useEffect(() => {
    if (!firebaseAuthConfigured) {
      setFirebaseAuthLoading(false);
      setFirebaseAdmin(EMPTY_FIREBASE_ADMIN);
      return;
    }

    setFirebaseAuthLoading(true);
    const unsub = subscribeFirebaseAdminAuth((verification) => {
      setFirebaseAuthLoading(false);

      if (verification.isVerifiedAdmin) {
        setFirebaseAdmin(verification);
        setStoredFirebaseVerified(true);
        const currentStored = readValidStoredSession();
        if (currentStored) {
          writeStoredSession({
            ...currentStored,
            firebaseVerified: true,
            firebaseUid: verification.uid,
            firebaseEmail: verification.email,
            firebaseSource: verification.source,
          });
        }
        return;
      }

      // Jika saat ini ada sesi admin terverifikasi yang masih berlaku di sessionStorage:
      // - Jangan reset hanya karena onAuthStateChanged mengembalikan user null sementara (offline/preview/iframe)
      // - Jangan reset saat offline bila cek Firestore admin doc gagal dijangkau
      const validSession = readValidStoredSession();
      const isOnline = typeof navigator === "undefined" ? true : navigator.onLine;

      if (!verification.isSignedIn) {
        if (validSession?.firebaseVerified) {
          // Pertahankan status terverifikasi di memori selama sesi 30 menit belum kedaluwarsa
          return;
        }
        setFirebaseAdmin(verification);
        return;
      }

      // verification.isSignedIn === true tetapi bukan admin terverifikasi
      if (
        !isOnline &&
        validSession?.firebaseVerified &&
        (!validSession.firebaseUid || validSession.firebaseUid === verification.uid)
      ) {
        return;
      }

      setFirebaseAdmin(verification);
      // Akun non-admin aktif terverifikasi online -> kunci akses tulis
      setToken(null);
      setIsLocalFallback(false);
      setActor("READ-ONLY");
      setExpiresAt(null);
      setStoredFirebaseVerified(false);
      clearStoredSession();
    });

    return unsub;
  }, [firebaseAuthConfigured]);

  const signInGoogle = useCallback(async () => {
    const res = await signInAdminWithGoogle();
    if (!res.ok || !res.verification) {
      return { ok: false, error: res.error || "Gagal masuk dengan akun Google." };
    }
    setFirebaseAdmin(res.verification);
    if (!res.verification.isVerifiedAdmin) {
      return {
        ok: false,
        error:
          res.verification.reason ||
          "Akun Google ini hanya memiliki hak Mode Baca dan bukan Administrator.",
      };
    }
    setStoredFirebaseVerified(true);
    return { ok: true };
  }, []);

  const signInEmail = useCallback(async (email: string, password: string) => {
    if (!email.trim() || !password) {
      return { ok: false, error: "Masukkan email dan password akun Firebase Administrator." };
    }
    const res = await signInAdminWithEmailPassword(email, password);
    if (!res.ok || !res.verification) {
      return { ok: false, error: res.error || "Gagal masuk dengan email & password." };
    }
    setFirebaseAdmin(res.verification);
    if (!res.verification.isVerifiedAdmin) {
      return {
        ok: false,
        error:
          res.verification.reason ||
          "Akun ini hanya memiliki hak Mode Baca dan bukan Administrator.",
      };
    }
    setStoredFirebaseVerified(true);
    return { ok: true };
  }, []);

  const signOutFirebase = useCallback(async () => {
    await lock(false, true);
  }, [lock]);

  const tryLocal404Fallback = useCallback(
    async (normalizedPassword: string, verifiedLabel: string) => {
      const digest = await sha256Hex(normalizedPassword.toLowerCase());
      if (!digest || digest !== LOCAL_FALLBACK_SHA256) {
        return {
          ok: false,
          error: "Kode konfirmasi Administrator salah.",
        };
      }
      const exp = new Date(Date.now() + IDLE_LOCK_MS).toISOString();
      const fbVerified =
        !firebaseAuthConfigured ||
        firebaseAdminRef.current.isVerifiedAdmin ||
        storedFirebaseVerifiedRef.current;

      writeStoredSession({
        token: null,
        isLocalFallback: true,
        actor: verifiedLabel,
        expiresAt: exp,
        mode: "local_404_fallback",
        firebaseVerified: fbVerified,
        firebaseUid: firebaseAdminRef.current.uid,
        firebaseEmail: firebaseAdminRef.current.email,
        firebaseSource: firebaseAdminRef.current.source,
      });

      setToken(null);
      setIsLocalFallback(true);
      setActor(verifiedLabel);
      setExpiresAt(exp);
      if (fbVerified) setStoredFirebaseVerified(true);
      return { ok: true, isLocalFallback: true };
    },
    [firebaseAuthConfigured]
  );

  const unlock = useCallback(
    async (password: string) => {
      const fbVerifiedNow =
        !firebaseAuthConfigured ||
        firebaseAdmin.isVerifiedAdmin ||
        storedFirebaseVerified;

      if (firebaseAuthConfigured && !fbVerifiedNow) {
        return {
          ok: false,
          error:
            firebaseAdmin.reason ||
            "Masuk terlebih dahulu menggunakan akun Administrator Firebase Auth yang sah.",
        };
      }

      const normalizedPassword = String(password ?? "").trim();
      if (!normalizedPassword) {
        return { ok: false, error: "Masukkan kode konfirmasi Administrator." };
      }

      const verifiedLabel = firebaseAdmin.email
        ? `Administrator (${firebaseAdmin.email})`
        : "Administrator";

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

        // Fallback aman jika endpoint API belum tersedia (404/405/501/SPA HTML)
        if (
          res.status === 404 ||
          res.status === 405 ||
          res.status === 501 ||
          (res.ok && !isJson)
        ) {
          return await tryLocal404Fallback(normalizedPassword, verifiedLabel);
        }

        const payload = isJson ? await res.json().catch(() => null) : null;

        if (!res.ok || !payload?.ok || !payload?.token) {
          if (res.status === 401 || res.status === 403) {
            return {
              ok: false,
              error: formatSyncError(
                payload?.error,
                `Kode konfirmasi Administrator salah (HTTP ${res.status}).`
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

        const slidingExp = new Date(Date.now() + IDLE_LOCK_MS).toISOString();
        const resolvedActor = firebaseAdmin.email
          ? verifiedLabel
          : payload.actor || "Administrator";

        writeStoredSession({
          token: String(payload.token),
          isLocalFallback: false,
          actor: resolvedActor,
          expiresAt: slidingExp,
          mode: "server_token",
          firebaseVerified: fbVerifiedNow,
          firebaseUid: firebaseAdmin.uid,
          firebaseEmail: firebaseAdmin.email,
          firebaseSource: firebaseAdmin.source,
        });

        setIsLocalFallback(false);
        setToken(String(payload.token));
        setActor(resolvedActor);
        setExpiresAt(slidingExp);
        if (fbVerifiedNow) setStoredFirebaseVerified(true);
        return { ok: true, isLocalFallback: false };
      } catch (err) {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        if (!online) {
          // Saat offline, izinkan fallback verifikasi lokal terhadap hash agar sesi tetap bisa dipakai
          return await tryLocal404Fallback(normalizedPassword, verifiedLabel);
        }
        return {
          ok: false,
          error: formatSyncError(
            err,
            "Tidak dapat terhubung ke endpoint autentikasi (/api/kasubdis/unlock)."
          ),
        };
      }
    },
    [
      firebaseAuthConfigured,
      firebaseAdmin.isVerifiedAdmin,
      firebaseAdmin.reason,
      firebaseAdmin.email,
      firebaseAdmin.uid,
      firebaseAdmin.source,
      storedFirebaseVerified,
      tryLocal404Fallback,
    ]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (isLocalFallback) {
        return {
          ok: false,
          error:
            "Penggantian kode konfirmasi lokal hanya tersedia saat API server aktif (bukan Mode Lokal API 404 fallback).",
        };
      }
      const activeToken = tokenRef.current;
      if (!activeToken) {
        return { ok: false, error: "Buka akses Administrator terlebih dahulu." };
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
    [isLocalFallback]
  );

  const authHeaders = useCallback((): Record<string, string> => {
    const activeToken = tokenRef.current;
    if (!activeToken) return {};
    return { Authorization: `Bearer ${activeToken}` };
  }, []);

  // Sliding expiry 30 menit: diperpanjang saat ada aktivitas (termasuk upload / file input change),
  // tanpa me-reset sesi saat OS file picker membuka dialog (visibilitychange dihapus).
  useEffect(() => {
    if (!isUnlocked) return;

    let timer = window.setTimeout(() => void lock(false, false), IDLE_LOCK_MS);
    let lastExtendAt = Date.now();

    const extendSessionOnActivity = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void lock(false, false), IDLE_LOCK_MS);

      const now = Date.now();
      if (now - lastExtendAt >= ACTIVITY_REFRESH_THROTTLE_MS) {
        lastExtendAt = now;
        const nextExp = persistActiveSession();
        setExpiresAt(nextExp);
      }
    };

    const events = ["pointerdown", "keydown", "touchstart", "scroll", "change", "focus"];
    for (const evt of events) {
      window.addEventListener(evt, extendSessionOnActivity, { passive: true });
    }
    return () => {
      window.clearTimeout(timer);
      for (const evt of events) {
        window.removeEventListener(evt, extendSessionOnActivity);
      }
    };
  }, [isUnlocked, lock, persistActiveSession]);

  return {
    isUnlocked,
    localGuardUnlocked,
    isLocalFallback,
    firebaseAuthConfigured,
    firebaseAuthLoading,
    firebaseAdmin,
    token,
    actor,
    expiresAt,
    signInGoogle,
    signInEmail,
    signOutFirebase,
    unlock,
    lock,
    changePassword,
    authHeaders,
  };
}
