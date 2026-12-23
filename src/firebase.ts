import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getFirestore, doc, getDocFromServer, type Firestore } from "firebase/firestore";

const ENV_FIREBASE_API_KEY =
  (typeof import.meta !== "undefined" &&
    (import.meta as any).env &&
    String((import.meta as any).env.VITE_FIREBASE_API_KEY || "").trim()) ||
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

export function getFirebaseDb(): Firestore | null {
  if (!hasFirebaseApiKey()) {
    return null;
  }
  try {
    if (!cachedApp) {
      cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    }
    if (!cachedDb) {
      cachedDb = getFirestore(cachedApp);
    }
    return cachedDb;
  } catch (err) {
    logFirestoreWarning(err, OperationType.GET, "init");
    return null;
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
