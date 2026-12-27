import fs from "fs";
import path from "path";
import crypto from "crypto";
import { KASUBDIS_ACTOR, setCustomPasscodeHash } from "./hubAuth";

export type PersonnelCategory = "perwira" | "bintara" | "tamtama";
export type RegulationType =
  | "Peraturan"
  | "Keputusan"
  | "Surat Edaran"
  | "Instruksi"
  | "Juknis/Jukmin";
export type RegulationStatus = "Berlaku" | "Revisi" | "Dicabut";

export interface HubPersonnelRecord {
  NRP: string;
  NAMA: string;
  PANGKAT: string;
  SUB_KORPS: string;
  PROFESI?: string;
  JABATAN: string;
  KOTAMA?: string;
  KOTAS?: string;
  SATUAN?: string;
  STATUS_DINAS: string;
  TMP_LAHIR?: string;
  TGL_LAHIR: string;
  TMT_PANGKAT: string;
  TMT_JABATAN?: string;
  TGL_SKEP?: string;
  SUMBER_PA: string;
  TAHUN_LULUS: number;
  sumber_masuk: string;
  tahun_lulus: number;
  DIKBANG: string;
  PENDIDIKAN: string;
  TGL_PENSIUN?: string;
  BUP_AGE?: number;
  KETERANGAN_BUP?: string;
  UKP_ELIGIBLE_DATE?: string;
  MDP_DIBUTUHKAN?: number;
  kategori: PersonnelCategory;
  updatedAt: string;
  updatedBy: string;
  [key: string]: any;
}

export interface HubKaporlapRecord {
  nrp: string;
  nama: string;
  pangkat: string;
  subKorps: string;
  satuan: string;
  kotama: string;
  ukuranBajuHuruf: string;
  ukuranKemejaNomor: number;
  ukuranCelana: number;
  ukuranSepatuPdl: number;
  ukuranSepatuPdh: number;
  lingkarKepala: number;
  qtyPdlSet: number;
  qtyPdhSet: number;
  qtyKaosDalam: number;
  qtyKaosKaki: number;
  qtyIkatPinggang: number;
  qtyRansel: number;
  catatan: string;
  updatedAt: string;
  updatedBy: string;
}

export interface HubRegulationDoc {
  id: string;
  jenis: RegulationType;
  nomorDokumen: string;
  judul: string;
  tanggalTerbit: string;
  effectiveDate: string;
  tahun: number;
  status: RegulationStatus;
  version: number;
  ringkasan: string;
  lampiranNama?: string;
  lampiranUrl?: string;
  lampiranText?: string;
  lampiranMime?: string;
  lampiranDataUrl?: string;
  replacedById?: string;
  isPublic?: boolean;
  isSeedData?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface HubAuditEntry {
  id: string;
  category: "Data" | "Kaporlap" | "Regulasi" | "Backup" | "Akses";
  targetId: string;
  action: string;
  summary: string;
  timestamp: string;
  actor: string;
}

interface HubStoreFile {
  revision: number;
  lastSyncedAt: string;
  lastUpdatedBy: string;
  customPassHash?: string;
  customPassSalt?: string;
  personnel: Record<string, HubPersonnelRecord>;
  kaporlap: Record<string, HubKaporlapRecord>;
  regulations: Record<string, HubRegulationDoc>;
  auditLog: HubAuditEntry[];
}

const SUMBER_DIR = path.resolve(process.cwd(), "sumber");
const HUB_STORE_PATH = path.resolve(SUMBER_DIR, "hub_store.json");

// Pastikan path selalu terkunci di dalam folder sumber
function assertInsideSumber(targetPath: string) {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(SUMBER_DIR + path.sep)) {
    throw new Error("Akses path di luar direktori yang diizinkan.");
  }
}

export function inferCategoryFromRank(pangkat: string): PersonnelCategory {
  const r = String(pangkat || "").toLowerCase();
  if (
    r.includes("mars") ||
    r.includes("kol") ||
    r.includes("letkol") ||
    r.includes("mayor") ||
    r.includes("kapten") ||
    r.includes("lettu") ||
    r.includes("letda")
  ) {
    return "perwira";
  }
  if (
    r.includes("praka") ||
    r.includes("pratu") ||
    r.includes("prada") ||
    r.includes("kopka") ||
    r.includes("koptu") ||
    r.includes("kopda")
  ) {
    return "tamtama";
  }
  return "bintara";
}

const LEGACY_SEED_REG_IDS = new Set([
  "reg-perpres-84-2025",
  "reg-jukmin-kaporlap-2025",
]);

function isLegacyOrSeedRegulation(reg: Partial<HubRegulationDoc> | undefined): boolean {
  if (!reg) return true;
  if (reg.isSeedData === true) return true;
  if (reg.id && LEGACY_SEED_REG_IDS.has(reg.id)) return true;
  if (reg.updatedBy === "Sistem Awal") return true;
  return false;
}

function getDefaultRegulations(): Record<string, HubRegulationDoc> {
  // Pustaka regulasi dimulai dalam keadaan kosong (0 dokumen).
  // Tidak ada regulasi seed/dummy bawaan agar tidak tampil sebagai aturan dinas resmi.
  return {};
}

export function sanitizeExternalUrl(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function sanitizeAttachmentDataUrl(dataUrl: unknown): {
  dataUrl?: string;
  mime?: string;
} {
  if (typeof dataUrl !== "string") return {};
  const trimmed = dataUrl.trim();
  if (!trimmed) return {};
  // Batasi hanya PDF / TXT base64 <= 3.5MB karakter
  if (trimmed.length > 3_500_000) return {};
  const allowedPrefixes = [
    { prefix: "data:application/pdf;base64,", mime: "application/pdf" },
    { prefix: "data:text/plain;base64,", mime: "text/plain" },
    { prefix: "data:text/plain;charset=utf-8;base64,", mime: "text/plain" },
  ];
  for (const item of allowedPrefixes) {
    if (trimmed.startsWith(item.prefix)) {
      return { dataUrl: trimmed, mime: item.mime };
    }
  }
  return {};
}

let cachedStore: HubStoreFile | null = null;

function persistStore(store: HubStoreFile) {
  assertInsideSumber(HUB_STORE_PATH);
  if (!fs.existsSync(SUMBER_DIR)) {
    fs.mkdirSync(SUMBER_DIR, { recursive: true });
  }
  const tmpPath = path.resolve(SUMBER_DIR, `hub_store.${process.pid}.${Date.now()}.tmp`);
  assertInsideSumber(tmpPath);
  fs.writeFileSync(tmpPath, JSON.stringify(store), "utf-8");
  fs.renameSync(tmpPath, HUB_STORE_PATH);
  cachedStore = store;
}

export function loadHubStore(): HubStoreFile {
  if (cachedStore) return cachedStore;
  assertInsideSumber(HUB_STORE_PATH);

  if (fs.existsSync(HUB_STORE_PATH)) {
    try {
      const raw = fs.readFileSync(HUB_STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw) as HubStoreFile;
      if (parsed && typeof parsed === "object" && parsed.personnel && parsed.regulations) {
        if (parsed.customPassHash && parsed.customPassSalt) {
          setCustomPasscodeHash(parsed.customPassHash, parsed.customPassSalt);
        }
        parsed.kaporlap = parsed.kaporlap || {};
        parsed.auditLog = Array.isArray(parsed.auditLog) ? parsed.auditLog : [];
        parsed.revision = typeof parsed.revision === "number" ? parsed.revision : 1;

        // Bersihkan otomatis entri regulasi seed/dummy bawaan versi lama (tanpa menyentuh Personel/Kaporlap)
        let removedLegacySeed = 0;
        for (const [regId, regDoc] of Object.entries(parsed.regulations)) {
          if (isLegacyOrSeedRegulation(regDoc)) {
            delete parsed.regulations[regId];
            removedLegacySeed += 1;
          }
        }
        if (removedLegacySeed > 0) {
          parsed.revision += 1;
          parsed.lastSyncedAt = new Date().toISOString();
          parsed.lastUpdatedBy = "Sistem Pembersihan Seed";
          persistStore(parsed);
          console.log(`[Hub Store] Membersihkan ${removedLegacySeed} regulasi seed/dummy lama.`);
          return parsed;
        }

        cachedStore = parsed;
        return parsed;
      }
    } catch (err) {
      console.warn("[Hub Store] Gagal membaca hub_store.json, membuat ulang:", err);
    }
  }

  const initial: HubStoreFile = {
    revision: 1,
    lastSyncedAt: new Date().toISOString(),
    lastUpdatedBy: "Sistem Awal",
    personnel: {},
    kaporlap: {},
    regulations: getDefaultRegulations(),
    auditLog: [
      {
        id: `aud-${Date.now()}`,
        category: "Akses",
        targetId: "hub-init",
        action: "INISIALISASI",
        summary: "Basis data lokal-first & pos sinkronisasi pusat diinisialisasi.",
        timestamp: new Date().toISOString(),
        actor: "Sistem",
      },
    ],
  };
  persistStore(initial);
  return initial;
}

export function saveHubCustomPassword(hashHex: string, saltHex: string, actor = KASUBDIS_ACTOR) {
  const store = loadHubStore();
  store.customPassHash = hashHex;
  store.customPassSalt = saltHex;
  setCustomPasscodeHash(hashHex, saltHex);
  appendAudit(store, {
    category: "Akses",
    targetId: "kasubdis-pass",
    action: "UBAH_PASSWORD",
    summary: "Password akses Administrator diperbarui.",
    actor,
  });
  store.revision += 1;
  store.lastSyncedAt = new Date().toISOString();
  store.lastUpdatedBy = actor;
  persistStore(store);
}

export function appendAudit(
  store: HubStoreFile,
  entry: Omit<HubAuditEntry, "id" | "timestamp">
) {
  const audit: HubAuditEntry = {
    id: `aud-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  store.auditLog.unshift(audit);
  if (store.auditLog.length > 500) {
    store.auditLog = store.auditLog.slice(0, 500);
  }
  return audit;
}

export function recordAccessAudit(action: string, summary: string, actor = KASUBDIS_ACTOR) {
  const store = loadHubStore();
  appendAudit(store, {
    category: "Akses",
    targetId: "kasubdis-session",
    action,
    summary,
    actor,
  });
  store.revision += 1;
  store.lastSyncedAt = new Date().toISOString();
  persistStore(store);
}

export function seedPersonnelIfEmpty(records: any[]) {
  const store = loadHubStore();
  if (Object.keys(store.personnel).length > 0 || !Array.isArray(records) || records.length === 0) {
    return;
  }
  const now = new Date().toISOString();
  for (const raw of records) {
    const nrp = String(raw.NRP || "").trim();
    if (!nrp) continue;
    store.personnel[nrp] = {
      ...raw,
      NRP: nrp,
      kategori: raw.kategori || inferCategoryFromRank(raw.PANGKAT),
      updatedAt: raw.updatedAt || now,
      updatedBy: raw.updatedBy || "Basis Data Lokal Awal",
    };
  }
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = "Basis Data Lokal Awal";
  persistStore(store);
  console.log(`[Hub Store] Seeded ${Object.keys(store.personnel).length} personel ke penyimpanan lokal pusat.`);
}

export function getHubMeta(store: HubStoreFile) {
  const list = Object.values(store.personnel);
  let perwira = 0;
  let bintara = 0;
  let tamtama = 0;
  for (const p of list) {
    const cat = p.kategori || inferCategoryFromRank(p.PANGKAT);
    if (cat === "perwira") perwira += 1;
    else if (cat === "tamtama") tamtama += 1;
    else bintara += 1;
  }
  return {
    revision: store.revision,
    lastSyncedAt: store.lastSyncedAt,
    lastUpdatedBy: store.lastUpdatedBy,
    counts: {
      personnel: list.length,
      perwira,
      bintara,
      tamtama,
      kaporlap: Object.keys(store.kaporlap).length,
      regulations: Object.values(store.regulations).filter((r) => !isLegacyOrSeedRegulation(r)).length,
    },
  };
}

export function getPublicSnapshot() {
  const store = loadHubStore();
  return {
    ok: true,
    revision: store.revision,
    syncedAt: store.lastSyncedAt,
    lastUpdatedBy: store.lastUpdatedBy,
    meta: getHubMeta(store),
    personnel: Object.values(store.personnel),
    kaporlap: Object.values(store.kaporlap),
    regulations: Object.values(store.regulations)
      .filter((r) => !isLegacyOrSeedRegulation(r))
      .sort((a, b) => {
        const dateCmp = String(b.effectiveDate || b.tanggalTerbit || "").localeCompare(
          String(a.effectiveDate || a.tanggalTerbit || "")
        );
        if (dateCmp !== 0) return dateCmp;
        return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
      }),
    auditLog: store.auditLog.slice(0, 150),
  };
}

function isIncomingPersonnelNewer(
  existing: HubPersonnelRecord | undefined,
  incomingUpdatedAt: string
): boolean {
  if (!existing) return true;
  const exMs = Date.parse(existing.updatedAt || "") || 0;
  const inMs = Date.parse(incomingUpdatedAt || "") || Date.now();
  return inMs >= exMs;
}

export function importPersonnelBatch(params: {
  category: PersonnelCategory;
  mode: "merge" | "replace";
  records: any[];
  sourceFileName?: string;
  actor: string;
}) {
  const store = loadHubStore();
  const { category, mode, records, sourceFileName, actor } = params;
  const now = new Date().toISOString();

  if (mode === "replace") {
    // Hapus personel dari kategori yang dipilih saja (menjaga kategori lain & seluruh data Kaporlap!)
    for (const [nrp, rec] of Object.entries(store.personnel)) {
      const recCat = rec.kategori || inferCategoryFromRank(rec.PANGKAT);
      if (recCat === category) {
        delete store.personnel[nrp];
      }
    }
  }

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const raw of records) {
    const nrp = String(raw?.NRP || raw?.nrp || "").trim();
    if (!nrp) {
      skipped += 1;
      continue;
    }
    const existing = store.personnel[nrp];
    const incomingTime = raw?.updatedAt ? String(raw.updatedAt) : now;

    if (mode === "merge" && existing && !isIncomingPersonnelNewer(existing, incomingTime)) {
      skipped += 1;
      continue;
    }

    const normalized: HubPersonnelRecord = {
      ...(existing || {}),
      ...raw,
      NRP: nrp,
      NAMA: String(raw?.NAMA ?? raw?.nama ?? existing?.NAMA ?? "").trim(),
      PANGKAT: String(raw?.PANGKAT ?? raw?.pangkat ?? existing?.PANGKAT ?? "").trim(),
      SUB_KORPS: String(raw?.SUB_KORPS ?? raw?.subKorps ?? existing?.SUB_KORPS ?? "Elektronika").trim(),
      JABATAN: String(raw?.JABATAN ?? raw?.jabatan ?? existing?.JABATAN ?? "-").trim(),
      STATUS_DINAS: String(raw?.STATUS_DINAS ?? raw?.statusDinas ?? existing?.STATUS_DINAS ?? "Struktural").trim(),
      TGL_LAHIR: String(raw?.TGL_LAHIR ?? raw?.tglLahir ?? existing?.TGL_LAHIR ?? "").trim(),
      TMT_PANGKAT: String(raw?.TMT_PANGKAT ?? raw?.tmtPangkat ?? existing?.TMT_PANGKAT ?? "").trim(),
      SUMBER_PA: String(raw?.SUMBER_PA ?? raw?.sumberMasuk ?? existing?.SUMBER_PA ?? "").trim(),
      sumber_masuk: String(raw?.sumber_masuk ?? raw?.SUMBER_PA ?? existing?.sumber_masuk ?? "").trim(),
      TAHUN_LULUS: Number(raw?.TAHUN_LULUS ?? raw?.tahun_lulus ?? existing?.TAHUN_LULUS ?? 0) || 0,
      tahun_lulus: Number(raw?.tahun_lulus ?? raw?.TAHUN_LULUS ?? existing?.tahun_lulus ?? 0) || 0,
      DIKBANG: String(raw?.DIKBANG ?? existing?.DIKBANG ?? "").trim(),
      PENDIDIKAN: String(raw?.PENDIDIKAN ?? existing?.PENDIDIKAN ?? "").trim(),
      kategori: category,
      updatedAt: now,
      updatedBy: actor,
    };

    if (existing) updated += 1;
    else added += 1;
    store.personnel[nrp] = normalized;
  }

  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;

  const labelCat =
    category === "perwira"
      ? "Master Perwira"
      : category === "tamtama"
      ? "Master Tamtama"
      : "Master Bintara";
  appendAudit(store, {
    category: "Data",
    targetId: `${category}:${mode}`,
    action: mode === "replace" ? "GANTI_TOTAL" : "MERGE_UPDATE",
    summary: `${labelCat} (${mode === "replace" ? "Ganti Total" : "Merge NRP"}): +${added} baru, ${updated} diperbarui, ${skipped} dilewati${sourceFileName ? ` · file: ${sourceFileName}` : ""}.`,
    actor,
  });

  persistStore(store);
  return { added, updated, skipped, meta: getHubMeta(store), syncedAt: now };
}

export function upsertSinglePersonnel(record: Partial<HubPersonnelRecord> & { NRP: string }, actor: string) {
  const store = loadHubStore();
  const nrp = String(record.NRP || "").trim();
  if (!nrp) throw new Error("NRP wajib diisi.");

  const now = new Date().toISOString();
  const existing = store.personnel[nrp];
  if (record.updatedAt && existing && !isIncomingPersonnelNewer(existing, record.updatedAt)) {
    return { record: existing, conflict: true, meta: getHubMeta(store) };
  }

  const kategori: PersonnelCategory =
    record.kategori === "perwira" || record.kategori === "bintara" || record.kategori === "tamtama"
      ? record.kategori
      : existing?.kategori || inferCategoryFromRank(record.PANGKAT || existing?.PANGKAT || "");

  const next: HubPersonnelRecord = {
    ...(existing || ({} as HubPersonnelRecord)),
    ...record,
    NRP: nrp,
    NAMA: String(record.NAMA ?? existing?.NAMA ?? "").trim(),
    PANGKAT: String(record.PANGKAT ?? existing?.PANGKAT ?? "").trim(),
    SUB_KORPS: String(record.SUB_KORPS ?? existing?.SUB_KORPS ?? "Elektronika").trim(),
    JABATAN: String(record.JABATAN ?? existing?.JABATAN ?? "-").trim(),
    STATUS_DINAS: String(record.STATUS_DINAS ?? existing?.STATUS_DINAS ?? "Struktural").trim(),
    TGL_LAHIR: String(record.TGL_LAHIR ?? existing?.TGL_LAHIR ?? "").trim(),
    TMT_PANGKAT: String(record.TMT_PANGKAT ?? existing?.TMT_PANGKAT ?? "").trim(),
    SUMBER_PA: String(record.SUMBER_PA ?? existing?.SUMBER_PA ?? "").trim(),
    sumber_masuk: String(record.sumber_masuk ?? record.SUMBER_PA ?? existing?.sumber_masuk ?? "").trim(),
    TAHUN_LULUS: Number(record.TAHUN_LULUS ?? existing?.TAHUN_LULUS ?? 0) || 0,
    tahun_lulus: Number(record.tahun_lulus ?? record.TAHUN_LULUS ?? existing?.tahun_lulus ?? 0) || 0,
    DIKBANG: String(record.DIKBANG ?? existing?.DIKBANG ?? "").trim(),
    PENDIDIKAN: String(record.PENDIDIKAN ?? existing?.PENDIDIKAN ?? "").trim(),
    kategori,
    updatedAt: now,
    updatedBy: actor,
  };

  store.personnel[nrp] = next;
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Data",
    targetId: nrp,
    action: existing ? "EDIT_PERSONEL" : "TAMBAH_PERSONEL",
    summary: `${existing ? "Memperbarui" : "Menambahkan"} data ${next.PANGKAT} ${next.NAMA} (NRP ${nrp}).`,
    actor,
  });
  persistStore(store);
  return { record: next, conflict: false, meta: getHubMeta(store) };
}

export function deleteSinglePersonnel(nrpRaw: string, actor: string) {
  const store = loadHubStore();
  const nrp = String(nrpRaw || "").trim();
  const existing = store.personnel[nrp];
  if (!existing) return { deleted: false, meta: getHubMeta(store) };
  delete store.personnel[nrp];
  const now = new Date().toISOString();
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Data",
    targetId: nrp,
    action: "HAPUS_PERSONEL",
    summary: `Menghapus data ${existing.PANGKAT} ${existing.NAMA} (NRP ${nrp}).`,
    actor,
  });
  persistStore(store);
  return { deleted: true, meta: getHubMeta(store) };
}

export function upsertKaporlap(record: Partial<HubKaporlapRecord> & { nrp: string }, actor: string) {
  const store = loadHubStore();
  const nrp = String(record.nrp || "").trim();
  if (!nrp) throw new Error("NRP Kaporlap wajib diisi.");
  const now = new Date().toISOString();
  const existing = store.kaporlap[nrp];
  const next: HubKaporlapRecord = {
    nrp,
    nama: String(record.nama ?? existing?.nama ?? ""),
    pangkat: String(record.pangkat ?? existing?.pangkat ?? ""),
    subKorps: String(record.subKorps ?? existing?.subKorps ?? ""),
    satuan: String(record.satuan ?? existing?.satuan ?? ""),
    kotama: String(record.kotama ?? existing?.kotama ?? ""),
    ukuranBajuHuruf: String(record.ukuranBajuHuruf ?? existing?.ukuranBajuHuruf ?? "L"),
    ukuranKemejaNomor: Number(record.ukuranKemejaNomor ?? existing?.ukuranKemejaNomor ?? 15.5),
    ukuranCelana: Number(record.ukuranCelana ?? existing?.ukuranCelana ?? 32),
    ukuranSepatuPdl: Number(record.ukuranSepatuPdl ?? existing?.ukuranSepatuPdl ?? 42),
    ukuranSepatuPdh: Number(record.ukuranSepatuPdh ?? existing?.ukuranSepatuPdh ?? 42),
    lingkarKepala: Number(record.lingkarKepala ?? existing?.lingkarKepala ?? 56),
    qtyPdlSet: Number(record.qtyPdlSet ?? existing?.qtyPdlSet ?? 2),
    qtyPdhSet: Number(record.qtyPdhSet ?? existing?.qtyPdhSet ?? 1),
    qtyKaosDalam: Number(record.qtyKaosDalam ?? existing?.qtyKaosDalam ?? 4),
    qtyKaosKaki: Number(record.qtyKaosKaki ?? existing?.qtyKaosKaki ?? 4),
    qtyIkatPinggang: Number(record.qtyIkatPinggang ?? existing?.qtyIkatPinggang ?? 1),
    qtyRansel: Number(record.qtyRansel ?? existing?.qtyRansel ?? 1),
    catatan: String(record.catatan ?? existing?.catatan ?? ""),
    updatedAt: now,
    updatedBy: actor,
  };
  store.kaporlap[nrp] = next;
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Kaporlap",
    targetId: nrp,
    action: existing ? "EDIT_KAPORLAP" : "INPUT_KAPORLAP",
    summary: `${existing ? "Memperbarui" : "Menyimpan"} ukuran Kaporlap ${next.pangkat} ${next.nama} (NRP ${nrp}).`,
    actor,
  });
  persistStore(store);
  return { record: next, meta: getHubMeta(store) };
}

export function deleteKaporlap(nrpRaw: string, actor: string) {
  const store = loadHubStore();
  const nrp = String(nrpRaw || "").trim();
  const existing = store.kaporlap[nrp];
  if (!existing) return { deleted: false, meta: getHubMeta(store) };
  delete store.kaporlap[nrp];
  const now = new Date().toISOString();
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Kaporlap",
    targetId: nrp,
    action: "HAPUS_KAPORLAP",
    summary: `Menghapus data Kaporlap ${existing.pangkat} ${existing.nama} (NRP ${nrp}).`,
    actor,
  });
  persistStore(store);
  return { deleted: true, meta: getHubMeta(store) };
}

function makeRegulationId(nomorDokumen: string, explicitId?: string): string {
  if (explicitId && explicitId.trim()) {
    return explicitId.trim().replace(/[^a-zA-Z0-9_-]/g, "-");
  }
  const slug = String(nomorDokumen || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `reg-${slug || Date.now()}`;
}

export function upsertRegulation(
  input: Partial<HubRegulationDoc> & { replaceOldId?: string },
  actor: string
) {
  const store = loadHubStore();
  const nomor = String(input.nomorDokumen || "").trim();
  if (!nomor) throw new Error("Nomor dokumen regulasi wajib diisi.");
  const judul = String(input.judul || "").trim();
  if (!judul) throw new Error("Judul regulasi wajib diisi.");

  const id = makeRegulationId(nomor, input.id);
  const existing = store.regulations[id];
  const now = new Date().toISOString();

  // Conflict-free versioning: nomor/ID + version + effectiveDate
  const incomingVersion =
    typeof input.version === "number" && input.version > 0
      ? input.version
      : existing
      ? existing.version + 1
      : 1;
  const incomingEff = String(input.effectiveDate || input.tanggalTerbit || now.slice(0, 10));

  if (existing && typeof input.version === "number") {
    if (input.version < existing.version) {
      return { record: existing, conflict: true, meta: getHubMeta(store) };
    }
    if (input.version === existing.version && incomingEff < existing.effectiveDate) {
      return { record: existing, conflict: true, meta: getHubMeta(store) };
    }
  }

  const tanggalTerbit = String(input.tanggalTerbit || existing?.tanggalTerbit || now.slice(0, 10));
  const tahunParsed = Number(input.tahun || tanggalTerbit.slice(0, 4)) || new Date().getFullYear();
  const allowedTypes: RegulationType[] = [
    "Peraturan",
    "Keputusan",
    "Surat Edaran",
    "Instruksi",
    "Juknis/Jukmin",
  ];
  const jenis: RegulationType = allowedTypes.includes(input.jenis as RegulationType)
    ? (input.jenis as RegulationType)
    : existing?.jenis || "Peraturan";

  const allowedStatuses: RegulationStatus[] = ["Berlaku", "Revisi", "Dicabut"];
  const status: RegulationStatus = allowedStatuses.includes(input.status as RegulationStatus)
    ? (input.status as RegulationStatus)
    : existing?.status || "Berlaku";

  const safeData = sanitizeAttachmentDataUrl(input.lampiranDataUrl);

  const next: HubRegulationDoc = {
    id,
    jenis,
    nomorDokumen: nomor,
    judul,
    tanggalTerbit,
    effectiveDate: incomingEff,
    tahun: tahunParsed,
    status,
    version: incomingVersion,
    ringkasan: String(input.ringkasan ?? existing?.ringkasan ?? "").trim(),
    lampiranNama: input.lampiranNama !== undefined ? String(input.lampiranNama || "").trim() || undefined : existing?.lampiranNama,
    lampiranUrl:
      input.lampiranUrl !== undefined
        ? sanitizeExternalUrl(input.lampiranUrl)
        : existing?.lampiranUrl,
    lampiranText: input.lampiranText !== undefined ? String(input.lampiranText || "") || undefined : existing?.lampiranText,
    lampiranMime: safeData.mime || existing?.lampiranMime,
    lampiranDataUrl: safeData.dataUrl !== undefined ? safeData.dataUrl : existing?.lampiranDataUrl,
    replacedById: input.replacedById !== undefined ? input.replacedById || undefined : existing?.replacedById,
    isPublic: input.isPublic !== undefined ? Boolean(input.isPublic) : Boolean(existing?.isPublic),
    isSeedData: false,
    updatedAt: now,
    updatedBy: actor,
  };

  store.regulations[id] = next;

  // Jika menandai regulasi lama sebagai Dicabut / Diganti
  if (input.replaceOldId && store.regulations[input.replaceOldId] && input.replaceOldId !== id) {
    const oldReg = store.regulations[input.replaceOldId];
    oldReg.status = "Dicabut";
    oldReg.replacedById = id;
    oldReg.updatedAt = now;
    oldReg.updatedBy = actor;
    appendAudit(store, {
      category: "Regulasi",
      targetId: oldReg.nomorDokumen,
      action: "DICABUT_DIGANTI",
      summary: `${oldReg.nomorDokumen} ditandai Dicabut/Diganti oleh ${next.nomorDokumen}.`,
      actor,
    });
  }

  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Regulasi",
    targetId: next.nomorDokumen,
    action: existing ? "REVISI_REGULASI" : "TAMBAH_REGULASI",
    summary: `${existing ? "Memperbarui" : "Menambahkan"} ${next.jenis} ${next.nomorDokumen} (v${next.version}, ${next.status}).`,
    actor,
  });

  persistStore(store);
  return { record: next, conflict: false, meta: getHubMeta(store) };
}

export function deleteRegulation(id: string, actor: string) {
  const store = loadHubStore();
  const existing = store.regulations[id];
  if (!existing) return { deleted: false, meta: getHubMeta(store) };
  delete store.regulations[id];
  const now = new Date().toISOString();
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Regulasi",
    targetId: existing.nomorDokumen,
    action: "HAPUS_REGULASI",
    summary: `Menghapus regulasi ${existing.nomorDokumen} (${existing.judul}).`,
    actor,
  });
  persistStore(store);
  return { deleted: true, meta: getHubMeta(store) };
}

export function clearAllRegulations(actor: string) {
  const store = loadHubStore();
  const removedCount = Object.keys(store.regulations).length;
  store.regulations = {};
  const now = new Date().toISOString();
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Regulasi",
    targetId: "all-regulations",
    action: "KOSONGKAN_REGULASI",
    summary: `Mengosongkan pustaka regulasi (${removedCount} dokumen dihapus). Master Personel & Kaporlap tetap aman.`,
    actor,
  });
  persistStore(store);
  return { cleared: removedCount, meta: getHubMeta(store), syncedAt: now };
}

export function resetHubCacheAndLogs(
  options: {
    clearRegulations?: boolean;
    clearAudit?: boolean;
    clearPersonnel?: boolean;
    clearKaporlap?: boolean;
  },
  actor: string
) {
  const store = loadHubStore();
  const clearRegulations = options.clearRegulations !== false;
  const clearAudit = options.clearAudit !== false;
  const clearPersonnel = options.clearPersonnel === true;
  const clearKaporlap = options.clearKaporlap === true;

  const clearedRegCount = clearRegulations ? Object.keys(store.regulations).length : 0;
  const clearedAuditCount = clearAudit ? store.auditLog.length : 0;
  const clearedPersonnelCount = clearPersonnel ? Object.keys(store.personnel).length : 0;
  const clearedKaporlapCount = clearKaporlap ? Object.keys(store.kaporlap).length : 0;

  if (clearRegulations) store.regulations = {};
  if (clearAudit) store.auditLog = [];
  if (clearPersonnel) store.personnel = {};
  if (clearKaporlap) store.kaporlap = {};

  const now = new Date().toISOString();
  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;

  const parts: string[] = [];
  if (clearRegulations) parts.push(`${clearedRegCount} regulasi`);
  if (clearAudit) parts.push(`${clearedAuditCount} log audit uji coba`);
  if (clearPersonnel) parts.push(`${clearedPersonnelCount} personel`);
  if (clearKaporlap) parts.push(`${clearedKaporlapCount} Kaporlap`);

  appendAudit(store, {
    category: "Backup",
    targetId: "hub-cache-reset",
    action: "RESET_CACHE_LOKAL",
    summary: `Reset cache & penyimpanan (${parts.join(", ") || "tidak ada"}).${
      !clearPersonnel && !clearKaporlap ? " Master Personel & Kaporlap tetap terjaga." : ""
    }`,
    actor,
  });

  persistStore(store);
  return {
    cleared: {
      regulations: clearedRegCount,
      auditLog: clearedAuditCount,
      personnel: clearedPersonnelCount,
      kaporlap: clearedKaporlapCount,
    },
    meta: getHubMeta(store),
    syncedAt: now,
  };
}

export function restoreFromBackup(
  payload: {
    mode?: "merge" | "replace";
    personnel?: any[];
    kaporlap?: any[];
    regulations?: any[];
  },
  actor: string
) {
  const store = loadHubStore();
  const mode = payload.mode === "replace" ? "replace" : "merge";
  const now = new Date().toISOString();

  if (mode === "replace") {
    store.personnel = {};
    store.kaporlap = {};
    store.regulations = {};
  }

  let pCount = 0;
  let kCount = 0;
  let rCount = 0;

  if (Array.isArray(payload.personnel)) {
    for (const raw of payload.personnel) {
      const nrp = String(raw?.NRP || "").trim();
      if (!nrp) continue;
      const existing = store.personnel[nrp];
      if (mode === "merge" && existing && !isIncomingPersonnelNewer(existing, raw.updatedAt || "")) {
        continue;
      }
      store.personnel[nrp] = {
        ...raw,
        NRP: nrp,
        kategori: raw.kategori || inferCategoryFromRank(raw.PANGKAT),
        updatedAt: raw.updatedAt || now,
        updatedBy: raw.updatedBy || actor,
      };
      pCount += 1;
    }
  }

  if (Array.isArray(payload.kaporlap)) {
    for (const raw of payload.kaporlap) {
      const nrp = String(raw?.nrp || raw?.NRP || "").trim();
      if (!nrp) continue;
      const existing = store.kaporlap[nrp];
      if (
        mode === "merge" &&
        existing &&
        (Date.parse(raw?.updatedAt || "") || 0) < (Date.parse(existing.updatedAt || "") || 0)
      ) {
        continue;
      }
      store.kaporlap[nrp] = { ...raw, nrp, updatedAt: raw.updatedAt || now, updatedBy: raw.updatedBy || actor };
      kCount += 1;
    }
  }

  if (Array.isArray(payload.regulations)) {
    for (const raw of payload.regulations) {
      const nomor = String(raw?.nomorDokumen || "").trim();
      if (!nomor) continue;
      const id = makeRegulationId(nomor, raw?.id);
      const existing = store.regulations[id];
      const vIn = Number(raw?.version || 1);
      if (mode === "merge" && existing && vIn < existing.version) continue;
      const safeData = sanitizeAttachmentDataUrl(raw?.lampiranDataUrl);
      store.regulations[id] = {
        ...raw,
        id,
        nomorDokumen: nomor,
        version: vIn,
        lampiranUrl: sanitizeExternalUrl(raw?.lampiranUrl),
        lampiranDataUrl: safeData.dataUrl,
        lampiranMime: safeData.mime || raw?.lampiranMime,
        isSeedData: false,
        updatedAt: raw.updatedAt || now,
        updatedBy: raw.updatedBy || actor,
      };
      rCount += 1;
    }
  }

  store.revision += 1;
  store.lastSyncedAt = now;
  store.lastUpdatedBy = actor;
  appendAudit(store, {
    category: "Backup",
    targetId: `restore-${mode}`,
    action: "RESTORE_BACKUP",
    summary: `Restore backup (${mode}): ${pCount} personel, ${kCount} Kaporlap, ${rCount} regulasi.`,
    actor,
  });
  persistStore(store);
  return { restored: { personnel: pCount, kaporlap: kCount, regulations: rCount }, meta: getHubMeta(store) };
}
