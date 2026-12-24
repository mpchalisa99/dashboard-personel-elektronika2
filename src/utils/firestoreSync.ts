import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  setDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import {
  OperationType,
  getFirebaseDb,
  hasFirebaseApiKey,
  logFirestoreWarning,
} from "../firebase";
import {
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
  OutboxMutation,
  isLegacyOrSeedRegulation,
} from "./localHubDb";
import { normalizePersonnelList } from "./personnelNormalizer";

const META_COLLECTION = "diskomlekau_meta";
const META_DOC_ID = "hub_state";
const PERSONNEL_CHUNKS_COLLECTION = "diskomlekau_personnel_chunks";
const KAPORLAP_COLLECTION = "diskomlekau_kaporlap";
const REGULATIONS_COLLECTION = "diskomlekau_regulations";

const PERSONNEL_CHUNK_SIZE = 350;
const FIRESTORE_BATCH_LIMIT = 400;
const MAX_INLINE_ATTACHMENT_CHARS = 700_000;

export interface FirestoreHubMeta {
  revision: number;
  syncedAt: string;
  lastUpdatedBy: string;
  totalPersonnel: number;
  personnelChunkCount: number;
  kaporlapCount: number;
  regulationsCount: number;
}

export function safeDocId(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  return cleaned || `doc_${Date.now()}`;
}

export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || k === "_SOURCE_META") continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out as T;
  }
  return value;
}

function sanitizeRegulationForFirestore(docData: LocalRegulationDoc): LocalRegulationDoc {
  const cleaned = sanitizeForFirestore({ ...docData, isSeedData: false });
  if (
    cleaned.lampiranDataUrl &&
    cleaned.lampiranDataUrl.length > MAX_INLINE_ATTACHMENT_CHARS
  ) {
    // Jaga agar dokumen Firestore tetap di bawah batas 1 MiB (lampiran penuh tetap di IndexedDB)
    delete cleaned.lampiranDataUrl;
  }
  return cleaned;
}

function ensureOnlineDb(): { db: Firestore | null; reason?: string } {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { db: null, reason: "Perangkat sedang offline" };
  }
  if (!hasFirebaseApiKey()) {
    return { db: null, reason: "VITE_FIREBASE_API_KEY belum terisi" };
  }
  const db = getFirebaseDb();
  if (!db) {
    return { db: null, reason: "Firestore belum siap" };
  }
  return { db };
}

async function readHubMetaDoc(db: Firestore): Promise<FirestoreHubMeta | null> {
  const snap = await Promise.race([
    getDocFromServer(doc(db, META_COLLECTION, META_DOC_ID)),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Firestore meta timeout")), 8000)
    ),
  ]);
  if (!snap.exists()) return null;
  const d = snap.data() as Partial<FirestoreHubMeta>;
  return {
    revision: Number(d.revision || 1),
    syncedAt: String(d.syncedAt || new Date().toISOString()),
    lastUpdatedBy: String(d.lastUpdatedBy || "Administrator"),
    totalPersonnel: Number(d.totalPersonnel || 0),
    personnelChunkCount: Number(d.personnelChunkCount || 0),
    kaporlapCount: Number(d.kaporlapCount || 0),
    regulationsCount: Number(d.regulationsCount || 0),
  };
}

async function writeHubMetaDoc(
  db: Firestore,
  patch: Partial<FirestoreHubMeta>
): Promise<FirestoreHubMeta> {
  const existing = await readHubMetaDoc(db).catch(() => null);
  const now = new Date().toISOString();
  const nextMeta: FirestoreHubMeta = {
    revision: (existing?.revision || 0) + 1,
    syncedAt: now,
    lastUpdatedBy: patch.lastUpdatedBy || existing?.lastUpdatedBy || "Administrator",
    totalPersonnel: patch.totalPersonnel ?? existing?.totalPersonnel ?? 0,
    personnelChunkCount: patch.personnelChunkCount ?? existing?.personnelChunkCount ?? 0,
    kaporlapCount: patch.kaporlapCount ?? existing?.kaporlapCount ?? 0,
    regulationsCount: patch.regulationsCount ?? existing?.regulationsCount ?? 0,
  };
  await setDoc(doc(db, META_COLLECTION, META_DOC_ID), sanitizeForFirestore(nextMeta));
  return nextMeta;
}

export async function fetchFirestoreStatus(): Promise<{
  ok: boolean;
  initialized?: boolean;
  revision?: number;
  syncedAt?: string;
  reason?: string;
}> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  try {
    const meta = await readHubMetaDoc(db);
    if (!meta) {
      return { ok: true, initialized: false, revision: 0 };
    }
    return {
      ok: true,
      initialized: true,
      revision: meta.revision,
      syncedAt: meta.syncedAt,
    };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.GET, `${META_COLLECTION}/${META_DOC_ID}`);
    return { ok: false, reason: info.error };
  }
}

export interface PullSnapshotResult {
  ok: boolean;
  initialized?: boolean;
  unchanged?: boolean;
  revision?: number;
  syncedAt?: string;
  lastUpdatedBy?: string;
  personnel?: LocalPersonnelRecord[];
  kaporlap?: LocalKaporlapRecord[];
  regulations?: LocalRegulationDoc[];
  reason?: string;
}

export async function pullSnapshotFromFirestore(
  sinceRevision = 0
): Promise<PullSnapshotResult> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason: reason || "Offline" };

  try {
    const meta = await readHubMetaDoc(db);
    if (!meta) {
      return {
        ok: true,
        initialized: false,
        revision: 0,
        syncedAt: "",
        lastUpdatedBy: "",
        personnel: [],
        kaporlap: [],
        regulations: [],
      };
    }

    if (sinceRevision > 0 && meta.revision <= sinceRevision) {
      return {
        ok: true,
        initialized: true,
        unchanged: true,
        revision: meta.revision,
        syncedAt: meta.syncedAt,
        lastUpdatedBy: meta.lastUpdatedBy,
        personnel: [],
        kaporlap: [],
        regulations: [],
      };
    }

    const [chunkSnap, kaporlapSnap, regSnap] = await Promise.all([
      getDocs(query(collection(db, PERSONNEL_CHUNKS_COLLECTION), limit(100))),
      getDocs(query(collection(db, KAPORLAP_COLLECTION), limit(10000))),
      getDocs(query(collection(db, REGULATIONS_COLLECTION), limit(1000))),
    ]);

    const chunkDocs = chunkSnap.docs
      .map((d) => d.data() as { index?: number; records?: LocalPersonnelRecord[] })
      .sort((a, b) => Number(a.index || 0) - Number(b.index || 0));

    const personnel: LocalPersonnelRecord[] = [];
    for (const chunk of chunkDocs) {
      if (Array.isArray(chunk.records)) {
        for (const rec of chunk.records) {
          if (rec?.NRP) personnel.push(rec);
        }
      }
    }

    const kaporlap: LocalKaporlapRecord[] = [];
    for (const d of kaporlapSnap.docs) {
      const rec = d.data() as LocalKaporlapRecord;
      if (rec?.nrp) kaporlap.push(rec);
    }

    const regulations: LocalRegulationDoc[] = [];
    for (const d of regSnap.docs) {
      const reg = d.data() as LocalRegulationDoc;
      if (reg?.id && !isLegacyOrSeedRegulation(reg)) {
        regulations.push(reg);
      }
    }
    regulations.sort((a, b) =>
      String(b.effectiveDate || b.tanggalTerbit || "").localeCompare(
        String(a.effectiveDate || a.tanggalTerbit || "")
      )
    );

    const normalizedPersonnel = normalizePersonnelList(personnel, {
      sourceLabel: "Firebase Firestore",
    }) as LocalPersonnelRecord[];

    return {
      ok: true,
      initialized: true,
      unchanged: false,
      revision: meta.revision,
      syncedAt: meta.syncedAt,
      lastUpdatedBy: meta.lastUpdatedBy,
      personnel: normalizedPersonnel,
      kaporlap,
      regulations,
    };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.LIST, "snapshot");
    return { ok: false, reason: info.error };
  }
}

export async function pushAllPersonnelToFirestore(
  records: LocalPersonnelRecord[],
  lastUpdatedBy = "Administrator"
): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };

  try {
    const existingChunks = await getDocs(
      query(collection(db, PERSONNEL_CHUNKS_COLLECTION), limit(100))
    );
    const totalChunks = Math.ceil(records.length / PERSONNEL_CHUNK_SIZE);
    const ops: Array<() => Promise<void>> = [];

    let batch = writeBatch(db);
    let opCount = 0;

    const commitBatchIfNeeded = async () => {
      if (opCount >= FIRESTORE_BATCH_LIMIT) {
        const currentBatch = batch;
        ops.push(() => currentBatch.commit());
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    for (let i = 0; i < totalChunks; i += 1) {
      const slice = records.slice(i * PERSONNEL_CHUNK_SIZE, (i + 1) * PERSONNEL_CHUNK_SIZE);
      const ref = doc(db, PERSONNEL_CHUNKS_COLLECTION, `chunk_${i}`);
      batch.set(
        ref,
        sanitizeForFirestore({
          index: i,
          count: slice.length,
          records: slice,
          updatedAt: new Date().toISOString(),
        })
      );
      opCount += 1;
      await commitBatchIfNeeded();
    }

    // Hapus chunk lama berlebih jika jumlah total mengecil
    for (const oldDoc of existingChunks.docs) {
      const match = /^chunk_(\d+)$/.exec(oldDoc.id);
      const idx = match ? Number(match[1]) : -1;
      if (idx >= totalChunks || idx < 0) {
        batch.delete(oldDoc.ref);
        opCount += 1;
        await commitBatchIfNeeded();
      }
    }

    if (opCount > 0) {
      const finalBatch = batch;
      ops.push(() => finalBatch.commit());
    }

    for (const run of ops) {
      await run();
    }

    const meta = await writeHubMetaDoc(db, {
      totalPersonnel: records.length,
      personnelChunkCount: totalChunks,
      lastUpdatedBy,
    });

    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.WRITE, PERSONNEL_CHUNKS_COLLECTION);
    return { ok: false, reason: info.error };
  }
}

export async function upsertSinglePersonnelToFirestore(
  record: LocalPersonnelRecord,
  allPersonnel: LocalPersonnelRecord[]
): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  // Jika jumlah keseluruhan kecil atau Firestore belum terinisialisasi, sinkronkan chunk penuh;
  // jika sudah terinisialisasi, perbarui chunk yang berisi NRP terkait agar hemat write.
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };

  try {
    const meta = await readHubMetaDoc(db);
    if (!meta || meta.personnelChunkCount === 0) {
      return await pushAllPersonnelToFirestore(allPersonnel, record.updatedBy || "Administrator");
    }

    const idx = allPersonnel.findIndex((p) => p.NRP === record.NRP);
    if (idx < 0) {
      return await pushAllPersonnelToFirestore(allPersonnel, record.updatedBy || "Administrator");
    }

    const chunkIdx = Math.floor(idx / PERSONNEL_CHUNK_SIZE);
    const totalChunks = Math.ceil(allPersonnel.length / PERSONNEL_CHUNK_SIZE);
    if (totalChunks !== meta.personnelChunkCount) {
      return await pushAllPersonnelToFirestore(allPersonnel, record.updatedBy || "Administrator");
    }

    const slice = allPersonnel.slice(
      chunkIdx * PERSONNEL_CHUNK_SIZE,
      (chunkIdx + 1) * PERSONNEL_CHUNK_SIZE
    );
    await setDoc(
      doc(db, PERSONNEL_CHUNKS_COLLECTION, `chunk_${chunkIdx}`),
      sanitizeForFirestore({
        index: chunkIdx,
        count: slice.length,
        records: slice,
        updatedAt: new Date().toISOString(),
      })
    );
    const nextMeta = await writeHubMetaDoc(db, {
      totalPersonnel: allPersonnel.length,
      personnelChunkCount: totalChunks,
      lastUpdatedBy: record.updatedBy || "Administrator",
    });
    return { ok: true, meta: nextMeta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.UPDATE, PERSONNEL_CHUNKS_COLLECTION);
    return { ok: false, reason: info.error };
  }
}

export async function upsertKaporlapToFirestore(
  record: LocalKaporlapRecord,
  totalKaporlapCount?: number
): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  const docId = safeDocId(record.nrp);
  try {
    await setDoc(
      doc(db, KAPORLAP_COLLECTION, docId),
      sanitizeForFirestore(record)
    );
    const meta = await writeHubMetaDoc(db, {
      kaporlapCount: totalKaporlapCount,
      lastUpdatedBy: record.updatedBy || "Administrator",
    });
    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.WRITE, `${KAPORLAP_COLLECTION}/${docId}`);
    return { ok: false, reason: info.error };
  }
}

export async function deleteKaporlapFromFirestore(
  nrp: string,
  totalKaporlapCount?: number
): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  const docId = safeDocId(nrp);
  try {
    await deleteDoc(doc(db, KAPORLAP_COLLECTION, docId));
    const meta = await writeHubMetaDoc(db, {
      kaporlapCount: totalKaporlapCount,
      lastUpdatedBy: "Administrator",
    });
    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.DELETE, `${KAPORLAP_COLLECTION}/${docId}`);
    return { ok: false, reason: info.error };
  }
}

export async function upsertRegulationToFirestore(
  regDoc: LocalRegulationDoc,
  replaceOldId?: string,
  totalRegulationsCount?: number
): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  const docId = safeDocId(regDoc.id);
  try {
    await setDoc(
      doc(db, REGULATIONS_COLLECTION, docId),
      sanitizeRegulationForFirestore(regDoc)
    );
    if (replaceOldId) {
      const oldDocId = safeDocId(replaceOldId);
      await setDoc(
        doc(db, REGULATIONS_COLLECTION, oldDocId),
        sanitizeForFirestore({
          status: "Dicabut",
          replacedById: regDoc.id,
          updatedAt: regDoc.updatedAt,
        }),
        { merge: true }
      );
    }
    const meta = await writeHubMetaDoc(db, {
      regulationsCount: totalRegulationsCount,
      lastUpdatedBy: regDoc.updatedBy || "Administrator",
    });
    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.WRITE, `${REGULATIONS_COLLECTION}/${docId}`);
    return { ok: false, reason: info.error };
  }
}

export async function deleteRegulationFromFirestore(
  id: string,
  totalRegulationsCount?: number
): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  const docId = safeDocId(id);
  try {
    await deleteDoc(doc(db, REGULATIONS_COLLECTION, docId));
    const meta = await writeHubMetaDoc(db, {
      regulationsCount: totalRegulationsCount,
      lastUpdatedBy: "Administrator",
    });
    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.DELETE, `${REGULATIONS_COLLECTION}/${docId}`);
    return { ok: false, reason: info.error };
  }
}

export async function clearRegulationsInFirestore(): Promise<{
  ok: boolean;
  cleared?: number;
  meta?: FirestoreHubMeta;
  reason?: string;
}> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  try {
    const snap = await getDocs(query(collection(db, REGULATIONS_COLLECTION), limit(1000)));
    let batch = writeBatch(db);
    let count = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      count += 1;
      if (count % FIRESTORE_BATCH_LIMIT === 0) {
        await batch.commit();
        batch = writeBatch(db);
      }
    }
    if (count % FIRESTORE_BATCH_LIMIT !== 0) {
      await batch.commit();
    }
    const meta = await writeHubMetaDoc(db, {
      regulationsCount: 0,
      lastUpdatedBy: "Administrator",
    });
    return { ok: true, cleared: snap.size, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.DELETE, REGULATIONS_COLLECTION);
    return { ok: false, reason: info.error };
  }
}

export async function restoreBackupToFirestore(params: {
  mode: "merge" | "replace";
  personnel: LocalPersonnelRecord[];
  kaporlap: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
}): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };

  try {
    // 1. Personnel
    if (params.personnel.length > 0 || params.mode === "replace") {
      const pRes = await pushAllPersonnelToFirestore(params.personnel, "Administrator");
      if (!pRes.ok) return pRes;
    }

    // 2. Kaporlap
    if (params.mode === "replace") {
      const existingK = await getDocs(query(collection(db, KAPORLAP_COLLECTION), limit(10000)));
      let batch = writeBatch(db);
      let c = 0;
      for (const d of existingK.docs) {
        batch.delete(d.ref);
        c += 1;
        if (c % FIRESTORE_BATCH_LIMIT === 0) {
          await batch.commit();
          batch = writeBatch(db);
        }
      }
      if (c % FIRESTORE_BATCH_LIMIT !== 0) await batch.commit();
    }
    if (params.kaporlap.length > 0) {
      let batch = writeBatch(db);
      let c = 0;
      for (const k of params.kaporlap) {
        if (!k?.nrp) continue;
        batch.set(doc(db, KAPORLAP_COLLECTION, safeDocId(k.nrp)), sanitizeForFirestore(k));
        c += 1;
        if (c % FIRESTORE_BATCH_LIMIT === 0) {
          await batch.commit();
          batch = writeBatch(db);
        }
      }
      if (c % FIRESTORE_BATCH_LIMIT !== 0) await batch.commit();
    }

    // 3. Regulations
    if (params.mode === "replace") {
      await clearRegulationsInFirestore();
    }
    const cleanRegs = params.regulations.filter((r) => r?.id && !isLegacyOrSeedRegulation(r));
    if (cleanRegs.length > 0) {
      let batch = writeBatch(db);
      let c = 0;
      for (const r of cleanRegs) {
        batch.set(doc(db, REGULATIONS_COLLECTION, safeDocId(r.id)), sanitizeRegulationForFirestore(r));
        c += 1;
        if (c % FIRESTORE_BATCH_LIMIT === 0) {
          await batch.commit();
          batch = writeBatch(db);
        }
      }
      if (c % FIRESTORE_BATCH_LIMIT !== 0) await batch.commit();
    }

    const meta = await writeHubMetaDoc(db, {
      totalPersonnel: params.personnel.length,
      kaporlapCount: params.kaporlap.length,
      regulationsCount: cleanRegs.length,
      lastUpdatedBy: "Administrator",
    });

    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.WRITE, "restore_backup");
    return { ok: false, reason: info.error };
  }
}

export async function resetCacheInFirestore(options: {
  clearRegulations: boolean;
  clearPersonnel: boolean;
  clearKaporlap: boolean;
}): Promise<{ ok: boolean; meta?: FirestoreHubMeta; reason?: string }> {
  const { db, reason } = ensureOnlineDb();
  if (!db) return { ok: false, reason };
  try {
    if (options.clearRegulations) {
      const r = await clearRegulationsInFirestore();
      if (!r.ok) return r;
    }
    if (options.clearPersonnel) {
      const p = await pushAllPersonnelToFirestore([], "Administrator");
      if (!p.ok) return p;
    }
    if (options.clearKaporlap) {
      const existingK = await getDocs(query(collection(db, KAPORLAP_COLLECTION), limit(10000)));
      let batch = writeBatch(db);
      let c = 0;
      for (const d of existingK.docs) {
        batch.delete(d.ref);
        c += 1;
        if (c % FIRESTORE_BATCH_LIMIT === 0) {
          await batch.commit();
          batch = writeBatch(db);
        }
      }
      if (c % FIRESTORE_BATCH_LIMIT !== 0) await batch.commit();
    }
    const meta = await writeHubMetaDoc(db, {
      lastUpdatedBy: "Administrator",
      ...(options.clearPersonnel ? { totalPersonnel: 0, personnelChunkCount: 0 } : {}),
      ...(options.clearKaporlap ? { kaporlapCount: 0 } : {}),
      ...(options.clearRegulations ? { regulationsCount: 0 } : {}),
    });
    return { ok: true, meta };
  } catch (err) {
    const info = logFirestoreWarning(err, OperationType.DELETE, "reset_cache");
    return { ok: false, reason: info.error };
  }
}

export async function replayOutboxItemToFirestore(
  item: OutboxMutation,
  currentContext: {
    personnel: LocalPersonnelRecord[];
    kaporlap: LocalKaporlapRecord[];
    regulations: LocalRegulationDoc[];
  }
): Promise<{ ok: boolean; reason?: string }> {
  const op = item.op;
  const endpoint = item.endpoint || "";
  const method = item.method || "";

  if (op === "drive_upload_lekenc") {
    return { ok: false, reason: "Antrean unggah .lekenc ditangani oleh Google Drive Bridge." };
  }

  if (op === "personnel_import" || endpoint === "/api/hub/personnel/import") {
    return await pushAllPersonnelToFirestore(currentContext.personnel, "Administrator");
  }
  if (op === "personnel_upsert" || (endpoint.startsWith("/api/hub/personnel/") && method === "PUT")) {
    const rec = item.body as LocalPersonnelRecord;
    if (!rec?.NRP) return { ok: true };
    return await upsertSinglePersonnelToFirestore(rec, currentContext.personnel);
  }
  if (op === "kaporlap_upsert" || (endpoint.startsWith("/api/hub/kaporlap/") && method === "PUT")) {
    const rec = item.body as LocalKaporlapRecord;
    if (!rec?.nrp) return { ok: true };
    return await upsertKaporlapToFirestore(rec, currentContext.kaporlap.length);
  }
  if (op === "kaporlap_delete" || (endpoint.startsWith("/api/hub/kaporlap/") && method === "DELETE")) {
    const nrp = item.body?.nrp || decodeURIComponent(endpoint.replace("/api/hub/kaporlap/", ""));
    if (!nrp) return { ok: true };
    return await deleteKaporlapFromFirestore(nrp, currentContext.kaporlap.length);
  }
  if (
    op === "regulation_upsert" ||
    endpoint === "/api/hub/regulations" ||
    (endpoint.startsWith("/api/hub/regulations/") && method === "PUT")
  ) {
    const docData = item.body as LocalRegulationDoc & { replaceOldId?: string };
    if (!docData?.id) return { ok: true };
    return await upsertRegulationToFirestore(
      docData,
      docData.replaceOldId,
      currentContext.regulations.length
    );
  }
  if (
    op === "regulation_delete" ||
    (endpoint.startsWith("/api/hub/regulations/") && method === "DELETE")
  ) {
    const id = item.body?.id || decodeURIComponent(endpoint.replace("/api/hub/regulations/", ""));
    if (!id) return { ok: true };
    return await deleteRegulationFromFirestore(id, currentContext.regulations.length);
  }
  if (op === "regulations_clear" || endpoint === "/api/hub/regulations/clear") {
    return await clearRegulationsInFirestore();
  }
  if (op === "restore_backup" || endpoint === "/api/hub/restore") {
    const body = item.body || {};
    return await restoreBackupToFirestore({
      mode: body.mode || "merge",
      personnel: currentContext.personnel,
      kaporlap: currentContext.kaporlap,
      regulations: currentContext.regulations,
    });
  }
  if (op === "reset_cache" || endpoint === "/api/hub/reset-cache") {
    const body = item.body || {};
    return await resetCacheInFirestore({
      clearRegulations: body.clearRegulations !== false,
      clearPersonnel: body.clearPersonnel === true,
      clearKaporlap: body.clearKaporlap === true,
    });
  }

  return { ok: true };
}
