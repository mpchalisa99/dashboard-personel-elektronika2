import React, { useEffect, useMemo, useState } from "react";
import {
  Upload,
  X,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Download,
  RotateCcw,
  Lock,
  Layers,
  Trash2,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import {
  BackupPackageV1,
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
  PersonnelCategory,
  downloadBackupJson,
  formatSyncError,
  inferPersonnelCategory,
  parsePersonnelUploadFile,
  purgePwaCachesAndServiceWorker,
  purgeAllLocalCollectionsData,
} from "../utils/localHubDb";
import {
  DEFAULT_DRIVE_FOLDER_ID,
  getStoredDriveFolderId,
  setStoredDriveFolderId,
  encryptVaultPackage,
  decryptVaultPackage,
  gatherVaultDataUsingCollections,
  restoreVaultDataUsingCollections,
  COLLECTIONS,
} from "../utils/googleDriveVault";
import SmartAutoUploadPanel, { type SmartBatchCommitPayload } from "./SmartAutoUploadPanel";
import {
  decryptJsonWithAesGcm,
  getActiveSessionCryptoPassphrase,
  isAesGcmEnvelope,
  type AesGcmEnvelope,
} from "../utils/localCrypto";

interface UpdateSumberDataModalProps {
  isOpen: boolean;
  initialSection?: "smart" | "upload" | "single" | "backup" | "vault";
  initialSingleNrp?: string;
  onClose: () => void;
  isUnlocked: boolean;
  onRequestUnlock: () => void;
  currentPersonnel: LocalPersonnelRecord[];
  currentKaporlap: LocalKaporlapRecord[];
  currentRegulations?: LocalRegulationDoc[];
  currentRegulationsCount?: number;
  onApplySmartBatch?: (
    payload: SmartBatchCommitPayload
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onApplyImport: (params: {
    category: PersonnelCategory;
    mode: "merge" | "replace";
    records: LocalPersonnelRecord[];
    sourceFileName: string;
  }) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onSaveSinglePersonnel?: (
    record: LocalPersonnelRecord
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onBuildBackup: () => BackupPackageV1;
  onRestoreBackup: (
    pkg: BackupPackageV1,
    mode: "merge" | "replace"
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onClearRegulations?: () => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onResetLocalCache?: (options: {
    includePersonnelAndKaporlap: boolean;
  }) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onPurgeAllLocalData?: () => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onOpenManageRegulations?: () => void;
}

const CATEGORY_OPTIONS: Array<{ id: PersonnelCategory; label: string; desc: string }> = [
  { id: "perwira", label: "Master Perwira", desc: "Pati, Pamen, Pama (Marsma–Letda)" },
  { id: "bintara", label: "Master Bintara", desc: "Peltu–Serda" },
  { id: "tamtama", label: "Master Tamtama", desc: "Kopka–Prada" },
];

export default function UpdateSumberDataModal({
  isOpen,
  initialSection = "upload",
  initialSingleNrp = "",
  onClose,
  isUnlocked,
  onRequestUnlock,
  currentPersonnel,
  currentKaporlap,
  currentRegulations = [],
  currentRegulationsCount = 0,
  onApplySmartBatch,
  onApplyImport,
  onSaveSinglePersonnel,
  onBuildBackup,
  onRestoreBackup,
  onClearRegulations,
  onResetLocalCache,
  onPurgeAllLocalData,
  onOpenManageRegulations,
}: UpdateSumberDataModalProps) {
  const [section, setSection] = useState<"smart" | "upload" | "single" | "backup" | "vault">(initialSection);

  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [vaultPassphraseConfirm, setVaultPassphraseConfirm] = useState("");
  const [vaultDriveFolderId, setVaultDriveFolderId] = useState(getStoredDriveFolderId());
  const [decryptFile, setDecryptFile] = useState<File | null>(null);
  const [decryptPassphrase, setDecryptPassphrase] = useState("");
  const [backupExportPassphrase, setBackupExportPassphrase] = useState(
    () => getActiveSessionCryptoPassphrase() || ""
  );
  const [pendingEncryptedBackup, setPendingEncryptedBackup] =
    useState<AesGcmEnvelope | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState("");

  const handleEncryptAndSaveVault = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (!vaultPassphrase || vaultPassphrase !== vaultPassphraseConfirm) {
      setResultMsg({ ok: false, text: "Passphrase brankas kosong atau konfirmasi tidak cocok." });
      return;
    }
    setBusy(true);
    setResultMsg(null);
    try {
      setStoredDriveFolderId(vaultDriveFolderId);
      const vaultData = await gatherVaultDataUsingCollections();
      const blob = await encryptVaultPackage(vaultData, vaultPassphrase);

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `diskomlekau_vault_${new Date().toISOString().slice(0, 10)}.lekenc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setResultMsg({
        ok: true,
        text: `Brankas berhasil dienkripsi (AES-256-GCM) menggunakan COLLECTIONS (${Object.keys(vaultData.collections).length} koleksi). File .lekenc diunduh — silakan unggah ke Google Drive folder: ${vaultDriveFolderId}`,
      });
      setVaultPassphrase("");
      setVaultPassphraseConfirm("");
    } catch (err) {
      setResultMsg({ ok: false, text: formatSyncError(err, "Gagal mengenkripsi brankas GDrive.") });
    } finally {
      setBusy(false);
    }
  };

  const handleDecryptAndRestoreVault = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (!decryptFile || !decryptPassphrase) {
      setResultMsg({ ok: false, text: "Pilih file .lekenc dan masukkan passphrase dekripsi." });
      return;
    }
    setBusy(true);
    setResultMsg(null);
    try {
      const buffer = await decryptFile.arrayBuffer();
      const decryptedPayload = await decryptVaultPackage(buffer, decryptPassphrase);
      const res = await restoreVaultDataUsingCollections(decryptedPayload);
      setResultMsg({ ok: true, text: res.summary });
      setDecryptFile(null);
      setDecryptPassphrase("");
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (err) {
      setResultMsg({ ok: false, text: formatSyncError(err, "Gagal mendekripsi file .lekenc (passphrase salah atau file rusak).") });
    } finally {
      setBusy(false);
    }
  };

  const [confirmClearRegs, setConfirmClearRegs] = useState(false);
  const [confirmResetCache, setConfirmResetCache] = useState(false);
  const [confirmPurgeLocal, setConfirmPurgeLocal] = useState(false);
  const [resetIncludeMaster, setResetIncludeMaster] = useState(false);

  const handlePurgeAllLocalData = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    setBusy(true);
    setResultMsg(null);
    try {
      await purgeAllLocalCollectionsData();
      if (onPurgeAllLocalData) {
        await onPurgeAllLocalData();
      }
      setConfirmPurgeLocal(false);
      setResultMsg({
        ok: true,
        text: "Seluruh data lokal berhasil dikosongkan. Aplikasi siap diisi ulang.",
      });
      setTimeout(() => {
        window.location.reload();
      }, 1200);
    } catch (err) {
      setResultMsg({
        ok: false,
        text: formatSyncError(err, "Gagal mengosongkan data lokal di HP."),
      });
    } finally {
      setBusy(false);
    }
  };
  const [category, setCategory] = useState<PersonnelCategory>("perwira");
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState<LocalPersonnelRecord[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Form tambah / edit 1 personel
  const [singleNrp, setSingleNrp] = useState("");
  const [singleNama, setSingleNama] = useState("");
  const [singlePangkat, setSinglePangkat] = useState("Kapten");
  const [singleKorps, setSingleKorps] = useState("Elektronika");
  const [singleJabatan, setSingleJabatan] = useState("");
  const [singleSatuan, setSingleSatuan] = useState("");
  const [singleKotama, setSingleKotama] = useState("");
  const [singleTmpLahir, setSingleTmpLahir] = useState("");
  const [singleTglLahir, setSingleTglLahir] = useState("");
  const [singleTmtPangkat, setSingleTmtPangkat] = useState("");
  const [singleTmtJabatan, setSingleTmtJabatan] = useState("");
  const [singlePendidikan, setSinglePendidikan] = useState("");
  const [singleKat, setSingleKat] = useState<PersonnelCategory>("perwira");

  useEffect(() => {
    if (isOpen) {
      setSection(initialSection);
      setResultMsg(null);
      setParseError(null);
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (isOpen && initialSection === "single" && initialSingleNrp) {
      const cleaned = initialSingleNrp.trim();
      setSingleNrp(cleaned);
      const found = currentPersonnel.find((p) => p.NRP === cleaned);
      if (found) {
        setSingleNama(found.NAMA || "");
        setSinglePangkat(found.PANGKAT || "");
        setSingleKorps(found.SUB_KORPS || found.PROFESI || "Elektronika");
        setSingleJabatan(found.JABATAN || "");
        setSingleSatuan(found.SATUAN || "");
        setSingleKotama(found.KOTAMA || "");
        setSingleTmpLahir(found.TEMPAT_LAHIR || found.TMP_LAHIR || "");
        setSingleTglLahir(found.TGL_LAHIR || "");
        setSingleTmtPangkat(found.TMT_PANGKAT || "");
        setSingleTmtJabatan(found.TMT_JABATAN || found.TGL_SKEP || "");
        setSinglePendidikan(found.PENDIDIKAN || "");
        setSingleKat(found.kategori || inferPersonnelCategory(found.PANGKAT));
      }
    }
  }, [isOpen, initialSection, initialSingleNrp, currentPersonnel]);

  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [restorePkg, setRestorePkg] = useState<BackupPackageV1 | null>(null);
  const [restoreFileName, setRestoreFileName] = useState("");

  const previewStats = useMemo(() => {
    const existingMap = new Map<string, LocalPersonnelRecord>();
    let existingInCategory = 0;
    for (const p of currentPersonnel) {
      existingMap.set(String(p.NRP).trim(), p);
      const cat = p.kategori || inferPersonnelCategory(p.PANGKAT);
      if (cat === category) existingInCategory += 1;
    }

    let added = 0;
    let updated = 0;
    let kaporlapKept = 0;
    const kaporlapSet = new Set(currentKaporlap.map((k) => String(k.nrp).trim()));

    for (const row of parsedRows) {
      if (existingMap.has(row.NRP)) updated += 1;
      else added += 1;
      if (kaporlapSet.has(row.NRP)) kaporlapKept += 1;
    }

    return {
      totalParsed: parsedRows.length,
      existingInCategory,
      added,
      updated,
      kaporlapKept,
    };
  }, [parsedRows, currentPersonnel, currentKaporlap, category]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setResultMsg(null);
    setParseError(null);
    if (!file) return;

    try {
      const rows = await parsePersonnelUploadFile(file, category);
      if (rows.length === 0) {
        setParsedRows([]);
        setFileName(file.name);
        setParseError(
          "Tidak ditemukan baris valid. Pastikan file memiliki kolom NRP dan NAMA."
        );
        return;
      }
      setFileName(file.name);
      setParsedRows(rows);
    } catch (err) {
      setParsedRows([]);
      setParseError(formatSyncError(err, "Gagal membaca file. Gunakan format .xlsx, .csv, atau .json."));
    }
  };

  const handleApply = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (parsedRows.length === 0) return;
    setBusy(true);
    setResultMsg(null);
    const res = await onApplyImport({
      category,
      mode,
      records: parsedRows,
      sourceFileName: fileName || `${category}.xlsx`,
    });
    setBusy(false);
    if (res.ok) {
      setResultMsg({ ok: true, text: res.summary || "Pembaruan berhasil diterapkan." });
      setParsedRows([]);
      setFileName("");
    } else {
      setResultMsg({ ok: false, text: res.error || "Gagal menerapkan pembaruan." });
    }
  };

  const handleExportEncryptedBackup = async () => {
    setResultMsg(null);
    setParseError(null);
    const pass = (backupExportPassphrase || getActiveSessionCryptoPassphrase() || "").trim();
    if (!pass) {
      setParseError("Masukkan NRP (6 digit) atau passphrase untuk mengenkripsi Paket JSON.");
      return;
    }
    setBusy(true);
    try {
      const res = await downloadBackupJson(onBuildBackup(), pass);
      setResultMsg({
        ok: true,
        text: `Paket JSON terenkripsi (AES-GCM 256-bit) berhasil diunduh: ${res.filename}. Simpan NRP/passphrase untuk membuka file ini.`,
      });
    } catch (err) {
      setParseError(formatSyncError(err, "Gagal mengenkripsi Paket JSON."));
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setResultMsg(null);
    setParseError(null);
    setPendingEncryptedBackup(null);
    setRestorePkg(null);
    setRestorePassphrase("");
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      // Paket JSON terenkripsi (PBKDF2 + AES-GCM 256-bit)
      if (isAesGcmEnvelope(parsed)) {
        setRestoreFileName(file.name);
        setPendingEncryptedBackup(parsed);
        return;
      }

      if (!parsed || (!Array.isArray(parsed.personnel) && !Array.isArray(parsed.regulations))) {
        throw new Error("Format file backup JSON tidak dikenali.");
      }
      setRestoreFileName(file.name);
      setRestorePkg({
        format: "diskomlekau_backup_v1",
        exportedAt: parsed.exportedAt || new Date().toISOString(),
        revision: Number(parsed.revision || 1),
        personnel: Array.isArray(parsed.personnel) ? parsed.personnel : [],
        kaporlap: Array.isArray(parsed.kaporlap) ? parsed.kaporlap : [],
        regulations: Array.isArray(parsed.regulations) ? parsed.regulations : [],
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      });
    } catch (err) {
      setRestorePkg(null);
      setPendingEncryptedBackup(null);
      setParseError(formatSyncError(err, "File backup JSON tidak valid."));
    }
  };

  const handleDecryptBackupPackage = async () => {
    if (!pendingEncryptedBackup) return;
    setParseError(null);
    setResultMsg(null);
    const pass = restorePassphrase.trim();
    if (!pass) {
      setParseError("Masukkan NRP (6 digit) atau passphrase untuk mendekripsi Paket JSON.");
      return;
    }
    setBusy(true);
    try {
      const decoded = await decryptJsonWithAesGcm<Partial<BackupPackageV1>>(
        pendingEncryptedBackup,
        pass
      );
      if (!decoded || (!Array.isArray(decoded.personnel) && !Array.isArray(decoded.regulations))) {
        throw new Error("Isi Paket JSON hasil dekripsi tidak sesuai format.");
      }
      setRestorePkg({
        format: "diskomlekau_backup_v1",
        exportedAt: decoded.exportedAt || new Date().toISOString(),
        revision: Number(decoded.revision || 1),
        personnel: Array.isArray(decoded.personnel) ? decoded.personnel : [],
        kaporlap: Array.isArray(decoded.kaporlap) ? decoded.kaporlap : [],
        regulations: Array.isArray(decoded.regulations) ? decoded.regulations : [],
        auditLog: Array.isArray(decoded.auditLog) ? decoded.auditLog : [],
      });
      setPendingEncryptedBackup(null);
      setRestorePassphrase("");
      setResultMsg({
        ok: true,
        text: "Paket JSON berhasil didekripsi. Silakan tinjau lalu klik Terapkan Restore Backup.",
      });
    } catch (err) {
      setParseError(
        formatSyncError(
          err,
          "NRP / passphrase salah atau Paket JSON tidak dapat didekripsi."
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (!restorePkg) return;
    setBusy(true);
    setResultMsg(null);
    const res = await onRestoreBackup(restorePkg, restoreMode);
    setBusy(false);
    if (res.ok) {
      setResultMsg({ ok: true, text: res.summary || "Backup berhasil dipulihkan." });
      setRestorePkg(null);
      setRestoreFileName("");
    } else {
      setResultMsg({ ok: false, text: res.error || "Gagal memulihkan backup." });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-data-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4 bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="update-data-modal-title" className="text-[18px] font-extrabold text-white truncate">
                Update Data &amp; Regulasi (Satu Pintu)
              </h2>
              <p className="text-[13.5px] text-zinc-300">
                Satu pintu input Personel &amp; Regulasi · Enkripsi AES-256-GCM (.lekenc) ke Google Drive
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal update data"
            className="min-h-[52px] min-w-[52px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tab */}
        <div className="flex flex-wrap gap-2 px-5 pt-4">
          <button
            id="tab-smart-auto-upload"
            type="button"
            onClick={() => {
              setSection("smart");
              setResultMsg(null);
              setParseError(null);
            }}
            className={`min-h-[50px] flex-1 min-w-[165px] rounded-xl text-[13.5px] sm:text-[14px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer px-3 ${
              section === "smart" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Satu Pintu Input</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSection("upload");
              setResultMsg(null);
              setParseError(null);
            }}
            className={`min-h-[50px] flex-1 min-w-[125px] rounded-xl text-[13.5px] sm:text-[14px] font-bold flex items-center justify-center gap-1.5 cursor-pointer px-3 ${
              section === "upload" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Impor Manual</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSection("single");
              setResultMsg(null);
              setParseError(null);
            }}
            className={`min-h-[50px] flex-1 min-w-[130px] rounded-xl text-[13.5px] sm:text-[14px] font-bold flex items-center justify-center gap-1.5 cursor-pointer px-3 ${
              section === "single" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Tambah / Edit 1</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSection("backup");
              setResultMsg(null);
              setParseError(null);
            }}
            className={`min-h-[50px] flex-1 min-w-[135px] rounded-xl text-[13.5px] sm:text-[14px] font-bold flex items-center justify-center gap-1.5 cursor-pointer px-3 ${
              section === "backup" ? "bg-sky-600 text-white" : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span>Backup / Restore</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSection("vault");
              setResultMsg(null);
              setParseError(null);
            }}
            className={`min-h-[50px] flex-1 min-w-[145px] rounded-xl text-[13.5px] sm:text-[14px] font-bold flex items-center justify-center gap-1.5 cursor-pointer px-3 ${
              section === "vault" ? "bg-emerald-600 text-white" : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>Brankas GDrive</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {!isUnlocked && section === "upload" && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-[15px] text-amber-200">
              <div className="flex items-start gap-2.5">
                <Lock className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Untuk menerapkan update data personel, buka akses <strong>Administrator</strong> terlebih dahulu.
                </span>
              </div>
              <button
                type="button"
                onClick={onRequestUnlock}
                className="min-h-[48px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold shrink-0 cursor-pointer"
              >
                Buka Akses
              </button>
            </div>
          )}

          {resultMsg && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[15px] ${
                resultMsg.ok
                  ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
                  : "border-rose-500/50 bg-rose-950/40 text-rose-200"
              }`}
            >
              {resultMsg.ok ? <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" /> : <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />}
              <span>{resultMsg.text}</span>
            </div>
          )}

          {parseError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-[15px] text-rose-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {section === "vault" ? (
            <div className="space-y-6">
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-[17px] font-extrabold text-white">Brankas Google Drive (AES-256-GCM)</h3>
                    <p className="text-[13.5px] text-emerald-200/90">
                      Enkripsi client-side tingkat militer untuk seluruh data koleksi sistem personel &amp; regulasi (.lekenc).
                    </p>
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-emerald-500/20">
                  <div>
                    <label className="block text-[13px] font-bold text-zinc-300 mb-1">
                      ID Folder Google Drive (Default &amp; Custom)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={vaultDriveFolderId}
                        onChange={(e) => setVaultDriveFolderId(e.target.value)}
                        placeholder="Contoh: 1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp"
                        className="flex-1 min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                      />
                      <a
                        href={`https://drive.google.com/drive/folders/${vaultDriveFolderId || DEFAULT_DRIVE_FOLDER_ID}`}
                        target="_blank"
                        rel="noreferrer"
                        className="min-h-[46px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-emerald-300 text-sm font-bold flex items-center gap-1.5 shrink-0"
                      >
                        Buka Folder GDrive
                      </a>
                    </div>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      Link Folder: <span className="font-mono text-emerald-400">https://drive.google.com/drive/folders/{vaultDriveFolderId || DEFAULT_DRIVE_FOLDER_ID}</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Action 1: Enkripsi & Simpan */}
              <div className="rounded-2xl border border-zinc-700 bg-zinc-950 p-5 space-y-4">
                <h4 className="text-[15px] font-extrabold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>1. Enkripsi &amp; Simpan ke Google Drive (.lekenc)</span>
                </h4>
                <p className="text-[13.5px] text-zinc-300">
                  Mengenkripsi seluruh data koleksi (<code className="text-emerald-300">COLLECTIONS</code>) menggunakan AES-GCM 256-bit dan PBKDF2 SHA-256 (100.000 iterasi).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[13px] font-bold text-zinc-300 mb-1">Passphrase Brankas</label>
                    <input
                      type="password"
                      value={vaultPassphrase}
                      onChange={(e) => setVaultPassphrase(e.target.value)}
                      placeholder="Masukkan passphrase rahasia"
                      className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[13px] font-bold text-zinc-300 mb-1">Ulangi Passphrase</label>
                    <input
                      type="password"
                      value={vaultPassphraseConfirm}
                      onChange={(e) => setVaultPassphraseConfirm(e.target.value)}
                      placeholder="Konfirmasi passphrase"
                      className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-amber-950/30 border border-amber-500/40 p-3 text-[13px] text-amber-200">
                  <strong>PERINGATAN:</strong> Passphrase wajib diingat! Jika hilang, file <code className="font-mono">.lekenc</code> tidak dapat dibuka oleh siapa pun (zero-knowledge encryption).
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleEncryptAndSaveVault}
                  className="w-full min-h-[50px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" />
                  <span>{busy ? "Memproses Enkripsi..." : "Enkripsi & Simpan ke GDrive (.lekenc)"}</span>
                </button>
              </div>

              {/* Action 2: Ambil & Dekripsi */}
              <div className="rounded-2xl border border-zinc-700 bg-zinc-950 p-5 space-y-4">
                <h4 className="text-[15px] font-extrabold text-white flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-sky-400" />
                  <span>2. Ambil &amp; Dekripsi dari GDrive (.lekenc)</span>
                </h4>
                <p className="text-[13.5px] text-zinc-300">
                  Pilih file <code className="text-sky-300">.lekenc</code> dari perangkat atau Google Drive, masukkan passphrase, dan pulihkan data ke IndexedDB.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[13px] font-bold text-zinc-300 mb-1">Pilih File .lekenc</label>
                    <input
                      type="file"
                      accept=".lekenc"
                      onChange={(e) => setDecryptFile(e.target.files?.[0] || null)}
                      className="w-full text-sm text-zinc-300 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-bold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700 cursor-pointer"
                    />
                    {decryptFile && (
                      <p className="text-[12.5px] text-emerald-400 mt-1">File terpilih: {decryptFile.name}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[13px] font-bold text-zinc-300 mb-1">Passphrase Dekripsi</label>
                    <input
                      type="password"
                      value={decryptPassphrase}
                      onChange={(e) => setDecryptPassphrase(e.target.value)}
                      placeholder="Masukkan passphrase untuk membuka brankas"
                      className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busy || !decryptFile || !decryptPassphrase}
                    onClick={handleDecryptAndRestoreVault}
                    className="w-full min-h-[50px] rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>{busy ? "Mendekripsi & Memulihkan..." : "Ambil & Dekripsi dari GDrive (.lekenc)"}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : section === "smart" ? (
            <div className="space-y-4">
              <SmartAutoUploadPanel
                isUnlocked={isUnlocked}
                onRequestUnlock={onRequestUnlock}
                currentPersonnel={currentPersonnel}
                currentKaporlap={currentKaporlap}
                currentRegulations={currentRegulations}
                onCommitSmartBatch={
                  onApplySmartBatch ||
                  (async () => ({ ok: false, error: "Handler Satu Pintu Input belum terhubung." }))
                }
              />
              {onOpenManageRegulations && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-[13px] text-zinc-300">
                  <span>
                    Perlu mengedit atau menghapus regulasi satuan yang sudah tersimpan ({currentRegulationsCount} dokumen)?
                  </span>
                  <button
                    type="button"
                    onClick={onOpenManageRegulations}
                    className="min-h-[38px] px-3.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 font-bold cursor-pointer"
                  >
                    Kelola Daftar Regulasi
                  </button>
                </div>
              )}
            </div>
          ) : section === "upload" ? (
            <div className="space-y-4">
              {/* 1. Pilih Kategori */}
              <div className="space-y-2">
                <div className="text-[15px] font-bold text-zinc-100">1. Pilih Kategori Master</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {CATEGORY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCategory(opt.id);
                        setParsedRows([]);
                        setFileName("");
                        setResultMsg(null);
                      }}
                      className={`min-h-[60px] rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        category === opt.id
                          ? "border-sky-400 bg-sky-600/20 text-white"
                          : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      <div className="text-[15px] font-extrabold">{opt.label}</div>
                      <div className="text-[13px] text-zinc-400">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Mode Pembaruan */}
              <div className="space-y-2">
                <div className="text-[15px] font-bold text-zinc-100">2. Mode Pembaruan</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("merge")}
                    className={`min-h-[60px] rounded-xl border p-3 text-left cursor-pointer ${
                      mode === "merge"
                        ? "border-emerald-400 bg-emerald-600/20 text-white"
                        : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    <div className="text-[15px] font-extrabold">Perbarui / Merge berdasarkan NRP</div>
                    <div className="text-[13px] text-zinc-300">Menjaga data Kaporlap &amp; NRP lain tetap utuh.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("replace")}
                    className={`min-h-[60px] rounded-xl border p-3 text-left cursor-pointer ${
                      mode === "replace"
                        ? "border-amber-400 bg-amber-600/20 text-white"
                        : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    <div className="text-[15px] font-extrabold">Ganti Total Kategori Ini</div>
                    <div className="text-[13px] text-zinc-300">Ganti seluruh baris kategori terpilih (Kaporlap tetap aman).</div>
                  </button>
                </div>
              </div>

              {/* 3. Unggah File */}
              <div className="space-y-2">
                <label htmlFor="personnel-file-upload" className="block text-[15px] font-bold text-zinc-100">
                  3. Pilih File dari HP / Tablet (.xlsx, .csv, atau .json)
                </label>
                <input
                  id="personnel-file-upload"
                  type="file"
                  accept=".xlsx,.xls,.csv,.json"
                  onChange={handleFileChange}
                  className="block w-full rounded-xl border-2 border-dashed border-zinc-600 bg-zinc-950 p-4 text-[15px] text-zinc-200 file:mr-4 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-sky-600 file:px-4 file:py-2 file:text-[15px] file:font-bold file:text-white hover:file:bg-sky-500 cursor-pointer"
                />
              </div>

              {/* 4. Pratinjau */}
              {parsedRows.length > 0 && (
                <div className="rounded-xl border border-sky-500/40 bg-zinc-950 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[16px] font-extrabold text-white">
                      Pratinjau: {fileName}
                    </h3>
                    <span className="text-[14px] font-mono tabular-nums text-sky-300">
                      {previewStats.totalParsed} baris terbaca
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2.5">
                      <div className="text-[20px] font-extrabold text-emerald-400">{previewStats.added}</div>
                      <div className="text-[13px] text-zinc-300">NRP Baru</div>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2.5">
                      <div className="text-[20px] font-extrabold text-sky-400">{previewStats.updated}</div>
                      <div className="text-[13px] text-zinc-300">Akan Diperbarui</div>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2.5">
                      <div className="text-[20px] font-extrabold text-yellow-300">{previewStats.kaporlapKept}</div>
                      <div className="text-[13px] text-zinc-300">Kaporlap Terjaga</div>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2.5">
                      <div className="text-[20px] font-extrabold text-white">{previewStats.existingInCategory}</div>
                      <div className="text-[13px] text-zinc-300">Saat Ini di Kategori</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-[14px]">
                    <div className="text-zinc-400 font-bold">Contoh 5 baris pertama:</div>
                    <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/60">
                      {parsedRows.slice(0, 5).map((r) => (
                        <div key={r.NRP} className="px-3 py-2 flex flex-wrap justify-between gap-2">
                          <span className="font-bold text-white">
                            {r.PANGKAT} {r.NAMA}
                          </span>
                          <span className="font-mono text-sky-300 tabular-nums">
                            {r.NRP} · {r.JABATAN}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    id="btn-apply-personnel-import"
                    type="button"
                    disabled={!isUnlocked || busy}
                    onClick={handleApply}
                    className="w-full min-h-[54px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[16px] font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isUnlocked ? <CheckCircle2 className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                    <span>
                      {busy
                        ? "Menerapkan Update..."
                        : isUnlocked
                          ? `Terapkan Update (${parsedRows.length} Baris)`
                          : "Terkunci (Masuk Administrator)"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : section === "single" ? (
            <form
              className="space-y-3.5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!isUnlocked) {
                  onRequestUnlock();
                  return;
                }
                if (!onSaveSinglePersonnel) return;
                setBusy(true);
                setResultMsg(null);
                const existing = currentPersonnel.find((p) => p.NRP === singleNrp.trim());
                const res = await onSaveSinglePersonnel({
                  ...(existing || {
                    STATUS_DINAS: "Struktural",
                    TGL_LAHIR: "",
                    TMT_PANGKAT: "",
                    SUMBER_PA: "",
                    TAHUN_LULUS: 0,
                    sumber_masuk: "",
                    tahun_lulus: 0,
                    DIKBANG: "",
                    PENDIDIKAN: "",
                  }),
                  NRP: singleNrp.trim(),
                  NAMA: singleNama.trim(),
                  PANGKAT: singlePangkat.trim(),
                  SUB_KORPS: singleKorps.trim() || "Elektronika",
                  PROFESI: singleKorps.trim() || "Elektronika",
                  JABATAN: singleJabatan.trim() || "-",
                  SATUAN: singleSatuan.trim() || undefined,
                  KOTAMA: singleKotama.trim() || undefined,
                  TMP_LAHIR: singleTmpLahir.trim() || existing?.TMP_LAHIR,
                  TEMPAT_LAHIR: singleTmpLahir.trim() || existing?.TEMPAT_LAHIR,
                  TGL_LAHIR: singleTglLahir.trim() || existing?.TGL_LAHIR || "",
                  TMT_PANGKAT: singleTmtPangkat.trim() || existing?.TMT_PANGKAT || "",
                  TMT_JABATAN: singleTmtJabatan.trim() || existing?.TMT_JABATAN,
                  TGL_SKEP: singleTmtJabatan.trim() || existing?.TGL_SKEP,
                  PENDIDIKAN: singlePendidikan.trim() || existing?.PENDIDIKAN || "",
                  kategori: singleKat,
                });
                setBusy(false);
                if (res.ok) {
                  setResultMsg({ ok: true, text: res.summary || "Data personel disimpan." });
                } else {
                  setResultMsg({ ok: false, text: res.error || "Gagal menyimpan data personel." });
                }
              }}
            >
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-[14px] text-zinc-300">
                Ketik <strong className="text-white">NRP</strong> yang sudah ada untuk mengisi otomatis dan mengeditnya (termasuk TTL, TMT &amp; Pendidikan), atau masukkan NRP baru untuk menambahkan personel.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="single-nrp" className="block text-[15px] font-bold text-zinc-100">NRP *</label>
                  <input
                    id="single-nrp"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={singleNrp}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, "");
                      setSingleNrp(val);
                      const found = currentPersonnel.find((p) => p.NRP === val);
                      if (found) {
                        setSingleNama(found.NAMA || "");
                        setSinglePangkat(found.PANGKAT || "");
                        setSingleKorps(found.SUB_KORPS || found.PROFESI || "Elektronika");
                        setSingleJabatan(found.JABATAN || "");
                        setSingleSatuan(found.SATUAN || "");
                        setSingleKotama(found.KOTAMA || "");
                        setSingleTmpLahir(found.TEMPAT_LAHIR || found.TMP_LAHIR || "");
                        setSingleTglLahir(found.TGL_LAHIR || "");
                        setSingleTmtPangkat(found.TMT_PANGKAT || "");
                        setSingleTmtJabatan(found.TMT_JABATAN || found.TGL_SKEP || "");
                        setSinglePendidikan(found.PENDIDIKAN || "");
                        setSingleKat(found.kategori || inferPersonnelCategory(found.PANGKAT));
                      }
                    }}
                    placeholder="Contoh: 526293"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-kat" className="block text-[15px] font-bold text-zinc-100">Kategori</label>
                  <select
                    id="single-kat"
                    value={singleKat}
                    onChange={(e) => setSingleKat(e.target.value as PersonnelCategory)}
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[16px] text-white"
                  >
                    <option value="perwira">Perwira</option>
                    <option value="bintara">Bintara</option>
                    <option value="tamtama">Tamtama</option>
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="single-nama" className="block text-[15px] font-bold text-zinc-100">Nama Lengkap *</label>
                  <input
                    id="single-nama"
                    type="text"
                    required
                    value={singleNama}
                    onChange={(e) => setSingleNama(e.target.value)}
                    placeholder="Nama & gelar"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-pangkat" className="block text-[15px] font-bold text-zinc-100">Pangkat</label>
                  <input
                    id="single-pangkat"
                    type="text"
                    value={singlePangkat}
                    onChange={(e) => setSinglePangkat(e.target.value)}
                    placeholder="Kolonel / Mayor / Serma..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-korps" className="block text-[15px] font-bold text-zinc-100">Sub-Korps / Profesi</label>
                  <input
                    id="single-korps"
                    type="text"
                    value={singleKorps}
                    onChange={(e) => setSingleKorps(e.target.value)}
                    placeholder="Radar / Komunikasi / Avionik"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="single-jabatan" className="block text-[15px] font-bold text-zinc-100">Jabatan</label>
                  <input
                    id="single-jabatan"
                    type="text"
                    value={singleJabatan}
                    onChange={(e) => setSingleJabatan(e.target.value)}
                    placeholder="Jabatan terbaru..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-satuan" className="block text-[15px] font-bold text-zinc-100">Satuan</label>
                  <input
                    id="single-satuan"
                    type="text"
                    value={singleSatuan}
                    onChange={(e) => setSingleSatuan(e.target.value)}
                    placeholder="Satuan..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-kotama" className="block text-[15px] font-bold text-zinc-100">Kotama</label>
                  <input
                    id="single-kotama"
                    type="text"
                    value={singleKotama}
                    onChange={(e) => setSingleKotama(e.target.value)}
                    placeholder="Kotama..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-tmp-lahir" className="block text-[15px] font-bold text-zinc-100">Tempat Lahir</label>
                  <input
                    id="single-tmp-lahir"
                    type="text"
                    value={singleTmpLahir}
                    onChange={(e) => setSingleTmpLahir(e.target.value)}
                    placeholder="Kota lahir..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[17px] text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-tgl-lahir" className="block text-[15px] font-bold text-zinc-100">Tanggal Lahir (YYYY-MM-DD / DD-MM-YYYY)</label>
                  <input
                    id="single-tgl-lahir"
                    type="text"
                    value={singleTglLahir}
                    onChange={(e) => setSingleTglLahir(e.target.value)}
                    placeholder="Contoh: 1985-08-17"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[17px] text-white font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-tmt-pangkat" className="block text-[15px] font-bold text-zinc-100">TMT Pangkat</label>
                  <input
                    id="single-tmt-pangkat"
                    type="text"
                    value={singleTmtPangkat}
                    onChange={(e) => setSingleTmtPangkat(e.target.value)}
                    placeholder="Contoh: 2023-04-01"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[17px] text-white font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="single-tmt-jabatan" className="block text-[15px] font-bold text-zinc-100">TMT Jabatan</label>
                  <input
                    id="single-tmt-jabatan"
                    type="text"
                    value={singleTmtJabatan}
                    onChange={(e) => setSingleTmtJabatan(e.target.value)}
                    placeholder="Contoh: 2024-01-15"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[17px] text-white font-mono"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="single-pendidikan" className="block text-[15px] font-bold text-zinc-100">Pendidikan Terakhir</label>
                  <input
                    id="single-pendidikan"
                    type="text"
                    value={singlePendidikan}
                    onChange={(e) => setSinglePendidikan(e.target.value)}
                    placeholder="Contoh: S-1 Teknik Elektro / SMA / D-3..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[17px] text-white"
                  />
                </div>
              </div>
              <button
                id="btn-save-single-personnel"
                type="submit"
                disabled={!isUnlocked || busy}
                className="w-full min-h-[54px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[16px] font-extrabold cursor-pointer"
              >
                {busy
                  ? "Menyimpan..."
                  : isUnlocked
                    ? "Simpan Data Personel"
                    : "Terkunci (Masuk Administrator)"}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Export Backup Terenkripsi AES-GCM */}
              <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-3">
                <h3 className="text-[17px] font-extrabold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>Ekspor Paket JSON Terenkripsi (AES-GCM 256-bit)</span>
                </h3>
                <p className="text-[14.5px] text-zinc-300 leading-relaxed">
                  Unduh paket cadangan terenkripsi (<code className="text-sky-300">salt</code>,{" "}
                  <code className="text-sky-300">iv</code>,{" "}
                  <code className="text-sky-300">ciphertext</code>) berisi{" "}
                  <strong className="text-white">{currentPersonnel.length} personel</strong>,{" "}
                  <strong className="text-white">{currentKaporlap.length} catatan Kaporlap</strong>, dan{" "}
                  <strong className="text-white">Regulasi</strong>.
                </p>
                <div className="space-y-1.5">
                  <label
                    htmlFor="input-backup-export-passphrase"
                    className="block text-[13px] font-bold text-zinc-200"
                  >
                    NRP (6 Digit) / Passphrase Enkripsi
                  </label>
                  <input
                    id="input-backup-export-passphrase"
                    type="password"
                    value={backupExportPassphrase}
                    onChange={(e) => setBackupExportPassphrase(e.target.value)}
                    placeholder="Kosongkan untuk pakai NRP sesi aktif"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-zinc-600 bg-zinc-900 text-[15px] text-white placeholder:text-zinc-400 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  id="btn-download-backup-json"
                  type="button"
                  disabled={busy}
                  onClick={() => void handleExportEncryptedBackup()}
                  className="min-h-[54px] w-full sm:w-auto px-6 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[16px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-5 h-5" />
                  <span>{busy ? "Mengenkripsi..." : "Unduh Paket JSON Terenkripsi"}</span>
                </button>
              </div>

              {/* Restore Backup Terenkripsi */}
              <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-3">
                <h3 className="text-[17px] font-extrabold text-white">Impor / Restore Paket JSON</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRestoreMode("merge")}
                    className={`min-h-[52px] rounded-xl border px-3 text-[15px] font-bold cursor-pointer ${
                      restoreMode === "merge"
                        ? "border-emerald-400 bg-emerald-600/20 text-white"
                        : "border-zinc-700 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    Gabungkan (Merge Terbaru)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreMode("replace")}
                    className={`min-h-[52px] rounded-xl border px-3 text-[15px] font-bold cursor-pointer ${
                      restoreMode === "replace"
                        ? "border-amber-400 bg-amber-600/20 text-white"
                        : "border-zinc-700 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    Ganti Total Semua Data
                  </button>
                </div>

                <input
                  id="restore-backup-file"
                  type="file"
                  accept=".json"
                  onChange={handleRestoreFile}
                  className="block w-full rounded-xl border-2 border-dashed border-zinc-600 bg-zinc-900 p-4 text-[15px] text-zinc-200 file:mr-4 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-zinc-700 file:px-4 file:py-2 file:text-[15px] file:font-bold file:text-white cursor-pointer"
                />

                {pendingEncryptedBackup && (
                  <div className="rounded-xl border border-amber-500/45 bg-zinc-900 p-4 space-y-3 text-[14.5px]">
                    <div className="font-extrabold text-amber-200 flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Paket JSON Terenkripsi: {restoreFileName}</span>
                    </div>
                    <p className="text-zinc-300 text-[13.5px]">
                      Masukkan NRP (6 digit) atau passphrase yang digunakan saat mengekspor file ini untuk mendekripsi.
                    </p>
                    <input
                      id="input-restore-decrypt-passphrase"
                      type="password"
                      value={restorePassphrase}
                      onChange={(e) => setRestorePassphrase(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleDecryptBackupPackage();
                        }
                      }}
                      placeholder="Masukkan NRP (6 digit) / passphrase"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-zinc-600 bg-zinc-950 text-[16px] text-white placeholder:text-zinc-400 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      id="btn-decrypt-backup-json"
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDecryptBackupPackage()}
                      className="w-full min-h-[50px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Unlock className="w-5 h-5" />
                      <span>{busy ? "Mendekripsi..." : "Dekripsi & Muat Paket JSON"}</span>
                    </button>
                  </div>
                )}

                {restorePkg && (
                  <div className="rounded-xl border border-sky-500/40 bg-zinc-900 p-4 space-y-3 text-[15px]">
                    <div className="font-bold text-white">Siap Dipulihkan: {restoreFileName}</div>
                    <div className="text-zinc-300 tabular-nums">
                      {restorePkg.personnel.length} personel · {restorePkg.kaporlap.length} Kaporlap · {restorePkg.regulations.length} regulasi
                    </div>
                    <button
                      id="btn-confirm-restore-backup"
                      type="button"
                      disabled={!isUnlocked || busy}
                      onClick={handleConfirmRestore}
                      className="w-full min-h-[54px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isUnlocked ? <RotateCcw className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                      <span>
                        {busy
                          ? "Memulihkan..."
                          : isUnlocked
                            ? "Terapkan Restore Backup"
                            : "Terkunci (Masuk Administrator)"}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Pemeliharaan Pustaka Regulasi & Cache Lokal (Khusus Kasubdis Binproflek) */}
              <div className="rounded-xl border border-rose-500/40 bg-zinc-950 p-4 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-[17px] font-extrabold text-rose-200 flex items-center gap-2">
                    <Trash2 className="w-5 h-5 text-rose-400 shrink-0" />
                    <span>Pemeliharaan Pustaka &amp; Cache Lokal</span>
                  </h3>
                  <p className="text-[14px] text-zinc-300 leading-relaxed">
                    Khusus Administrator terverifikasi. Setiap pembersihan meminta konfirmasi ganda dan dicatat di log audit.
                  </p>
                </div>

                {/* 1. Bersihkan Data Regulasi */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
                  <div>
                    <div className="text-[15px] font-bold text-white">
                      Bersihkan Data Regulasi (Saat ini: {currentRegulationsCount} dokumen)
                    </div>
                    <p className="text-[14px] text-zinc-300 mt-0.5">
                      Mengosongkan pustaka regulasi tanpa menyentuh Master Perwira, Bintara, Tamtama, maupun ukuran Kaporlap.
                    </p>
                  </div>

                  {!confirmClearRegs ? (
                    <button
                      id="btn-open-confirm-clear-regs"
                      type="button"
                      disabled={!isUnlocked || busy}
                      onClick={() => {
                        if (!isUnlocked) {
                          onRequestUnlock();
                          return;
                        }
                        setConfirmResetCache(false);
                        setConfirmClearRegs(true);
                      }}
                      className="min-h-[48px] px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-40 disabled:cursor-not-allowed border border-rose-500/50 text-rose-200 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Bersihkan Data Regulasi (Kosongkan Pustaka)</span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 p-3.5 space-y-3">
                      <p className="text-[14px] font-semibold text-rose-100">
                        Konfirmasi ganda: Kosongkan seluruh pustaka regulasi ({currentRegulationsCount} dokumen)? Master Personel ({currentPersonnel.length}) &amp; Kaporlap ({currentKaporlap.length}) tetap aman.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          id="btn-confirm-clear-regs"
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (!onClearRegulations) return;
                            setBusy(true);
                            setResultMsg(null);
                            const res = await onClearRegulations();
                            setBusy(false);
                            setConfirmClearRegs(false);
                            setResultMsg(
                              res.ok
                                ? { ok: true, text: res.summary || "Pustaka regulasi berhasil dikosongkan." }
                                : { ok: false, text: res.error || "Gagal mengosongkan regulasi." }
                            );
                          }}
                          className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[15px] font-extrabold cursor-pointer"
                        >
                          {busy ? "Membersihkan..." : "Ya, Kosongkan Sekarang"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmClearRegs(false)}
                          className="min-h-[48px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[15px] font-bold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Reset Cache & IndexedDB Lokal */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
                  <div>
                    <div className="text-[15px] font-bold text-white">
                      Reset Cache &amp; IndexedDB Lokal
                    </div>
                    <p className="text-[14px] text-zinc-300 mt-0.5">
                      Membersihkan store regulasi, antrean sinkronisasi offline, dan log audit uji coba. Master Personel &amp; Kaporlap tetap terjaga secara bawaan.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 text-[14px] text-zinc-200 cursor-pointer select-none">
                    <input
                      id="chk-reset-include-master"
                      type="checkbox"
                      checked={resetIncludeMaster}
                      onChange={(e) => setResetIncludeMaster(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-rose-500 shrink-0"
                    />
                    <span>
                      Sertakan hapus Master Personel &amp; Kaporlap (opsional — biarkan tidak dicentang untuk menjaga data personel)
                    </span>
                  </label>

                  {!confirmResetCache ? (
                    <button
                      id="btn-open-confirm-reset-cache"
                      type="button"
                      disabled={!isUnlocked || busy}
                      onClick={() => {
                        if (!isUnlocked) {
                          onRequestUnlock();
                          return;
                        }
                        setConfirmClearRegs(false);
                        setConfirmResetCache(true);
                      }}
                      className="min-h-[48px] px-4 rounded-xl bg-amber-600/20 hover:bg-amber-600/35 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-500/50 text-amber-200 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span>Reset Cache &amp; IndexedDB Lokal</span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-amber-500/60 bg-amber-950/40 p-3.5 space-y-3">
                      <p className="text-[14px] font-semibold text-amber-100">
                        Konfirmasi ganda: Reset regulasi, antrean sinkronisasi, dan log audit uji coba
                        {resetIncludeMaster
                          ? " BESERTA Master Personel & Kaporlap?"
                          : "? Master Personel & Kaporlap tetap aman."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          id="btn-confirm-reset-cache"
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (!onResetLocalCache) return;
                            setBusy(true);
                            setResultMsg(null);
                            const res = await onResetLocalCache({
                              includePersonnelAndKaporlap: resetIncludeMaster,
                            });
                            setBusy(false);
                            setConfirmResetCache(false);
                            setResetIncludeMaster(false);
                            setResultMsg(
                              res.ok
                                ? { ok: true, text: res.summary || "Cache & IndexedDB lokal berhasil direset." }
                                : { ok: false, text: res.error || "Gagal mereset cache lokal." }
                            );
                          }}
                          className="min-h-[48px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-[15px] font-extrabold cursor-pointer"
                        >
                          {busy ? "Mereset..." : "Ya, Reset Sekarang"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmResetCache(false)}
                          className="min-h-[48px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[15px] font-bold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Tombol Utama: Kosongkan Seluruh Data di HP (Buat HP Ringan) */}
                <div className="rounded-xl border border-rose-500/60 bg-rose-950/25 p-4 space-y-3">
                  <div>
                    <div className="text-[16px] font-extrabold text-rose-300 flex items-center gap-2">
                      <Trash2 className="w-5 h-5 text-rose-400 shrink-0" />
                      <span>Kosongkan Seluruh Data di HP (Buat HP Ringan)</span>
                    </div>
                    <p className="text-[14px] text-zinc-300 mt-1 leading-relaxed">
                      Mengosongkan seluruh data lokal (Master Perwira, Bintara, Tamtama, Kaporlap, Regulasi, dan antrean IndexedDB) agar memori HP/browser kembali bersih dan ringan (0 data).
                    </p>
                    <p className="text-[12.5px] text-emerald-400 mt-1 font-medium">
                      ✓ Data di Firebase Firestore (<span className="font-mono">data-personel-8bd3b</span>) dan file cadangan di Google Drive (.lekenc) TIDAK akan terhapus.
                    </p>
                  </div>

                  {!confirmPurgeLocal ? (
                    <button
                      id="btn-purge-local-storage"
                      type="button"
                      disabled={!isUnlocked || busy}
                      onClick={() => {
                        if (!isUnlocked) {
                          onRequestUnlock();
                          return;
                        }
                        setConfirmClearRegs(false);
                        setConfirmResetCache(false);
                        setConfirmPurgeLocal(true);
                      }}
                      className="min-h-[50px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-all"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Kosongkan Data Lokal (Buat HP Ringan)</span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-rose-500 bg-rose-950/70 p-4 space-y-3 animate-fade-in">
                      <div className="text-[15px] font-extrabold text-rose-100">
                        Konfirmasi: Kosongkan seluruh data personel, Kaporlap, &amp; regulasi di perangkat HP ini?
                      </div>
                      <p className="text-[13.5px] text-rose-200/90 leading-snug">
                        Aplikasi akan mulai dari kondisi bersih (0 data) dan tidak membuat HP ngelag. Pengaturan tema dan ID Google Drive tetap dipertahankan.
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          id="btn-confirm-purge-local"
                          type="button"
                          disabled={busy}
                          onClick={handlePurgeAllLocalData}
                          className="min-h-[48px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[15px] font-black flex items-center gap-2 cursor-pointer shadow-xl"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{busy ? "Mengosongkan..." : "Ya, Kosongkan Sekarang"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmPurgeLocal(false)}
                          className="min-h-[48px] px-5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[15px] font-bold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Reset Cache PWA & Service Worker */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
                  <div>
                    <div className="text-[15px] font-bold text-white">
                      Reset Cache &amp; SW (Pembaruan Vercel / PWA)
                    </div>
                    <p className="text-[14px] text-zinc-300 mt-0.5">
                      Menghapus cache aset PWA lama dan melepas Service Worker agar versi terbaru setelah deploy langsung aktif. Data Master Personel, Kaporlap, &amp; Regulasi di IndexedDB tetap aman.
                    </p>
                  </div>
                  <button
                    id="btn-reset-cache-sw"
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setResultMsg(null);
                      const res = await purgePwaCachesAndServiceWorker();
                      setBusy(false);
                      setResultMsg({
                        ok: true,
                        text: `Berhasil membersihkan ${res.clearedCaches} cache browser & ${res.unregisteredSW} Service Worker. Memuat ulang aplikasi...`,
                      });
                      window.setTimeout(() => {
                        window.location.reload();
                      }, 1000);
                    }}
                    className="min-h-[48px] px-4 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/50 text-sky-200 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 shrink-0 ${busy ? "animate-spin" : ""}`} />
                    <span>Reset Cache &amp; SW</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
