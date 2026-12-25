import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  type Firestore,
} from "firebase/firestore";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";

const ENV_FIREBASE_API_KEY =
  (typeof import.meta !== "undefined" &&
    (import.meta as any).env &&
    String((import.meta as any).env.VITE_FIREBASE_API_KEY || "").trim()) ||
  "";

const ENV_FIREBASE_ADMIN_EMAILS =
  (typeof import.meta !== "undefined" &&
    (import.meta as any).env &&
    String((import.meta as any).env.VITE_FIREBASE_ADMIN_EMAILS || "").trim()) ||
  "";

export const firebaseConfig = {
  apiKey: ENV_FIREBASE_API_KEY,
  authDomain: "data-personel-8bd3b.firebaseapp.com",
  projectId: "data-personel-8bd3b",
  storageBucket: "data-personel-8bd3b.firebasestorage.app",
  messagingSenderId: "890800696072",
  appId: "1:890800696072:web:fdc4c1073e77d1f3875abd",
};

export function hasFirebaseApiKey(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.apiKey.trim().length > 0);
}

export function getConfiguredAdminEmails(): string[] {
  if (!ENV_FIREBASE_ADMIN_EMAILS) return [];
  return ENV_FIREBASE_ADMIN_EMAILS.split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  projectId: string;
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    projectId: firebaseConfig.projectId,
  };
}

export function logFirestoreWarning(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const info = buildFirestoreErrorInfo(error, operationType, path);
  console.warn("[Firestore Offline/Fallback]", JSON.stringify(info));
  return info;
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;

function ensureFirebaseApp(): FirebaseApp | null {
  if (!hasFirebaseApiKey()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function getFirebaseDb(): Firestore | null {
  const app = ensureFirebaseApp();
  if (!app) return null;
  try {
    if (!cachedDb) {
      cachedDb = getFirestore(app);
    }
    return cachedDb;
  } catch (err) {
    logFirestoreWarning(err, OperationType.GET, "init");
    return null;
  }
}

export function getFirebaseAuth(): Auth | null {
  const app = ensureFirebaseApp();
  if (!app) return null;
  try {
    if (!cachedAuth) {
      cachedAuth = getAuth(app);
    }
    return cachedAuth;
  } catch (err) {
    console.warn("[Firebase Auth Init]", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export type FirebaseAdminSource =
  | "claims"
  | "allowlist"
  | "firestore_doc"
  | "unverified"
  | "none";

export interface FirebaseAdminVerification {
  isSignedIn: boolean;
  isVerifiedAdmin: boolean;
  uid: string | null;
  email: string | null;
  displayName: string | null;
  source: FirebaseAdminSource;
  reason?: string;
}

/**
 * Verifikasi hak akses Administrator berbasis Firebase Authentication:
 * 1) Custom claims (admin === true || role === "admin" || role === "kasubdis" || kasubdis === true)
 * 2) Allowlist email resmi di VITE_FIREBASE_ADMIN_EMAILS
 * 3) Dokumen admin di Firestore (diskomlekau_admins/{uid} atau diskomlekau_admins/{email})
 */
export async function verifyFirebaseAdminUser(
  user: User | null
): Promise<FirebaseAdminVerification> {
  if (!user) {
    return {
      isSignedIn: false,
      isVerifiedAdmin: false,
      uid: null,
      email: null,
      displayName: null,
      source: "none",
      reason: "Belum masuk dengan akun Firebase Auth.",
    };
  }

  const email = user.email ? user.email.trim().toLowerCase() : null;
  const displayName = user.displayName || user.email || user.uid;

  try {
    const tokenResult = await user.getIdTokenResult();
    const claims = tokenResult.claims || {};
    const claimRole = String(claims.role || "").trim().toLowerCase();
    if (
      claims.admin === true ||
      claims.kasubdis === true ||
      claimRole === "admin" ||
      claimRole === "kasubdis" ||
      claimRole === "administrator"
    ) {
      return {
        isSignedIn: true,
        isVerifiedAdmin: true,
        uid: user.uid,
        email,
        displayName,
        source: "claims",
      };
    }
  } catch (err) {
    console.warn("[Firebase Claims Check]", err instanceof Error ? err.message : String(err));
  }

  const allowlist = getConfiguredAdminEmails();
  if (email && allowlist.includes(email)) {
    const isGoogleOrThirdParty = user.providerData.some(
      (p) => p.providerId && p.providerId !== "password"
    );
    if (!isGoogleOrThirdParty || user.emailVerified) {
      return {
        isSignedIn: true,
        isVerifiedAdmin: true,
        uid: user.uid,
        email,
        displayName,
        source: "allowlist",
      };
    }
  }

  // Cek opsional koleksi diskomlekau_admins di Firestore (server dulu, lalu cache lokal bila offline)
  const db = getFirebaseDb();
  if (db) {
    const candidateIds = [user.uid, email].filter(Boolean) as string[];
    for (const candidateId of candidateIds) {
      try {
        let snap;
        try {
          snap = await Promise.race([
            getDocFromServer(doc(db, "diskomlekau_admins", candidateId)),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("admin check timeout")), 3500)
            ),
          ]);
        } catch {
          snap = await getDoc(doc(db, "diskomlekau_admins", candidateId));
        }
        if (snap.exists()) {
          const data = snap.data() as { active?: boolean; role?: string } | undefined;
          const roleVal = String(data?.role || "admin").toLowerCase();
          if (data?.active !== false && roleVal !== "readonly" && roleVal !== "viewer") {
            return {
              isSignedIn: true,
              isVerifiedAdmin: true,
              uid: user.uid,
              email,
              displayName,
              source: "firestore_doc",
            };
          }
        }
      } catch {
        // Koleksi tidak ada, offline, atau ditolak rules — lanjut aman
      }
    }
  }

  return {
    isSignedIn: true,
    isVerifiedAdmin: false,
    uid: user.uid,
    email,
    displayName,
    source: "unverified",
    reason: email
      ? `Akun ${email} tidak memiliki hak Administrator (belum memiliki klaim admin / belum terdaftar di daftar admin).`
      : "Akun Firebase ini tidak memiliki hak Administrator.",
  };
}

export function subscribeFirebaseAdminAuth(
  onUpdate: (verification: FirebaseAdminVerification, user: User | null) => void
): () => void {
  const auth = getFirebaseAuth();
  if (!auth) {
    onUpdate(
      {
        isSignedIn: false,
        isVerifiedAdmin: false,
        uid: null,
        email: null,
        displayName: null,
        source: "none",
      },
      null
    );
    return () => {};
  }

  let active = true;
  let unsub: (() => void) | null = null;

  const start = async () => {
    try {
      if (typeof (auth as any).authStateReady === "function") {
        await (auth as any).authStateReady();
      }
    } catch {
      // abaikan error persistence di iframe/preview
    }
    if (!active) return;
    unsub = onAuthStateChanged(auth, async (user) => {
      const result = await verifyFirebaseAdminUser(user);
      if (active) {
        onUpdate(result, user);
      }
    });
  };

  void start();

  return () => {
    active = false;
    if (unsub) unsub();
  };
}

function formatFirebaseAuthError(err: unknown): string {
  const code = String((err as any)?.code || "");
  const msg = err instanceof Error ? err.message : String(err);
  if (code === "auth/popup-closed-by-user") {
    return "Jendela login Google ditutup sebelum selesai.";
  }
  if (code === "auth/popup-blocked") {
    return "Popup login diblokir browser. Izinkan popup atau gunakan Email & Password.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "Email atau password Firebase tidak cocok.";
  }
  if (code === "auth/invalid-email") {
    return "Format email tidak valid.";
  }
  if (code === "auth/too-many-requests") {
    return "Terlalu banyak percobaan login. Silakan tunggu sebentar.";
  }
  if (code === "auth/network-request-failed") {
    return "Koneksi jaringan gagal. Perangkat tetap aman di Mode Lokal (Baca).";
  }
  if (code === "auth/operation-not-allowed") {
    return "Metode login ini belum diaktifkan di Firebase Authentication Console.";
  }
  return msg || "Gagal masuk ke Firebase Authentication.";
}

export async function signInAdminWithGoogle(): Promise<{
  ok: boolean;
  verification?: FirebaseAdminVerification;
  error?: string;
}> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return { ok: false, error: "VITE_FIREBASE_API_KEY belum terisi." };
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cred = await signInWithPopup(auth, provider);
    const verification = await verifyFirebaseAdminUser(cred.user);
    return { ok: true, verification };
  } catch (err) {
    return { ok: false, error: formatFirebaseAuthError(err) };
  }
}

export async function signInAdminWithEmailPassword(
  email: string,
  password: string
): Promise<{
  ok: boolean;
  verification?: FirebaseAdminVerification;
  error?: string;
}> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return { ok: false, error: "VITE_FIREBASE_API_KEY belum terisi." };
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const verification = await verifyFirebaseAdminUser(cred.user);
    return { ok: true, verification };
  } catch (err) {
    return { ok: false, error: formatFirebaseAuthError(err) };
  }
}

export async function signOutFirebaseAdmin(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  try {
    await signOut(auth);
  } catch (err) {
    console.warn("[Firebase SignOut]", err instanceof Error ? err.message : String(err));
  }
}

export async function testFirestoreConnection(): Promise<{ ok: boolean; reason?: string }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, reason: "offline" };
  }
  const db = getFirebaseDb();
  if (!db) {
    return { ok: false, reason: "VITE_FIREBASE_API_KEY belum terisi" };
  }
  try {
    await Promise.race([
      getDocFromServer(doc(db, "diskomlekau_meta", "hub_state")),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Firestore connection timeout")), 7000)
      ),
    ]);
    return { ok: true };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.GET, "diskomlekau_meta/hub_state");
    return { ok: false, reason: info.error };
  }
}
