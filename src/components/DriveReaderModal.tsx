import React, { useState, useEffect } from "react";
import {
  FolderOpen,
  X,
  ExternalLink,
  Lock,
  Unlock,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Shirt,
} from "lucide-react";
import {
  DEFAULT_DRIVE_FOLDER_ID,
  getStoredDriveFolderId,
} from "../utils/googleDriveVault";
import {
  saveSnapshotToLocalDB,
  formatSyncError,
  type LocalPersonnelRecord,
  type LocalKaporlapRecord,
  type LocalRegulationDoc,
} from "../utils/localHubDb";
import {
  inspectAndClassifyDriveFiles,
  type DriveBatchParseResult,
} from "../utils/driveSmartClassifier";
import { mergeNormalizedPersonnel, normalizeNrp } from "../utils/personnelNormalizer";

interface DriveReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingPersonnel: LocalPersonnelRecord[];
  existingKaporlap: LocalKaporlapRecord[];
  existingRegulations: LocalRegulationDoc[];
  onDataLoaded: (result: {
    personnel: LocalPersonnelRecord[];
    kaporlap: LocalKaporlapRecord[];
    regulations: LocalRegulationDoc[];
    summary: string;
    openAnalyzerAfter?: boolean;
  }) => void;
}

export default function DriveReaderModal({
  isOpen,
  onClose,
  existingPersonnel,
  existingKaporlap,
  existingRegulations,
  onDataLoaded,
}: DriveReaderModalProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [passphrase, setPassphrase] = useState<string>("");
  const [mergeMode, setMergeMode] = useState<"merge" | "replace">("merge");
  const [enableImageAiVision, setEnableImageAiVision] = useState<boolean>(true);
  const [previewResult, setPreviewResult] = useState<DriveBatchParseResult | null>(null);
  const [inspecting, setInspecting] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const folderId = getStoredDriveFolderId() || DEFAULT_DRIVE_FOLDER_ID;
  const driveUrl = `https://drive.google.com/drive/folders/${folderId}`;
  const hasEncryptedFile = selectedFiles.some((f) => {
    const low = f.name.toLowerCase();
    return low.endsWith(".enc") || low.endsWith(".lekenc");
  });

  // Jalankan Smart Auto-Classifier saat file dipilih (untuk non-terenkripsi atau saat passphrase tersedia)
  useEffect(() => {
    if (!isOpen || selectedFiles.length === 0) {
      setPreviewResult(null);
      return;
    }

    let cancelled = false;
    const runPreview = async () => {
      setInspecting(true);
      setErrorMsg(null);
      try {
        const res = await inspectAndClassifyDriveFiles({
          files: selectedFiles,
          passphrase: "", // .lekenc baru didekripsi saat user klik proses agar tidak error saat mengetik
          enableImageAiVision: false,
        });
        if (!cancelled) {
          setPreviewResult(res);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(formatSyncError(err, "Gagal memeriksa berkas yang dipilih."));
        }
      } finally {
        if (!cancelled) setInspecting(false);
      }
    };

    void runPreview();
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedFiles]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length === 0) return;
    setSelectedFiles(list);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleProcessFiles = async (openAnalyzerAfter: boolean) => {
    if (selectedFiles.length === 0) {
      setErrorMsg("Pilih satu atau beberapa berkas dari Google Drive terlebih dahulu.");
      return;
    }
    if (hasEncryptedFile && !passphrase.trim()) {
      setErrorMsg("Masukkan passphrase untuk membuka berkas terenkripsi (.enc / .lekenc).");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const parsed = await inspectAndClassifyDriveFiles({
        files: selectedFiles,
        passphrase: passphrase.trim(),
        enableImageAiVision,
      });

      // Gabungkan dengan data IndexedDB yang ada bila mode === "merge"
      const pMap = new Map<string, LocalPersonnelRecord>();
      if (mergeMode === "merge") {
        for (const p of existingPersonnel) {
          const k = normalizeNrp(p.NRP);
          if (k) pMap.set(k, p);
        }
      }
      for (const incoming of parsed.personnel) {
        const k = normalizeNrp(incoming.NRP);
        if (!k) continue;
        const merged = mergeNormalizedPersonnel(pMap.get(k), incoming, {
          updatedBy: "Drive Smart Analyzer",
        });
        if (merged) pMap.set(k, merged as LocalPersonnelRecord);
      }

      const kMap = new Map<string, LocalKaporlapRecord>();
      if (mergeMode === "merge") {
        for (const k of existingKaporlap) {
          const key = normalizeNrp(k.nrp);
          if (key) kMap.set(key, k);
        }
      }
      for (const k of parsed.kaporlap) {
        const key = normalizeNrp(k.nrp);
        if (key) kMap.set(key, k);
      }

      const rMap = new Map<string, LocalRegulationDoc>();
      if (mergeMode === "merge") {
        for (const r of existingRegulations) {
          if (r?.id) rMap.set(r.id, r);
        }
      }
      for (const r of parsed.regulations) {
        if (r?.id) rMap.set(r.id, r);
      }

      const finalPersonnel = Array.from(pMap.values());
      const finalKaporlap = Array.from(kMap.values());
      const finalRegulations = Array.from(rMap.values());

      await saveSnapshotToLocalDB({
        personnel: finalPersonnel,
        kaporlap: finalKaporlap,
        regulations: finalRegulations,
        auditLog: parsed.auditLog,
        revision: Date.now(),
        syncedAt: new Date().toISOString(),
        lastUpdatedBy: `Drive Smart Reader (${selectedFiles.length} berkas)`,
      });

      // Passphrase langsung dibersihkan dari memori state
      setPassphrase("");
      setSelectedFiles([]);
      setPreviewResult(null);

      const summary = `Berhasil memilah & memuat ${finalPersonnel.length} personel, ${finalKaporlap.length} Kaporlap, dan ${finalRegulations.length} regulasi dari ${parsed.mergedStats.totalFiles} file Drive.`;
      setSuccessMsg(summary);

      setTimeout(() => {
        onDataLoaded({
          personnel: finalPersonnel,
          kaporlap: finalKaporlap,
          regulations: finalRegulations,
          summary,
          openAnalyzerAfter,
        });
        onClose();
      }, 900);
    } catch (err) {
      setErrorMsg(formatSyncError(err, "Gagal memproses berkas dari Drive."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-reader-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col rounded-3xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4 bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/20 border border-sky-500/40 text-sky-400 flex items-center justify-center shrink-0">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 id="drive-reader-title" className="text-[17px] sm:text-[18px] font-extrabold text-white truncate">
                Muat &amp; Analisis dari Google Drive
              </h2>
              <p className="text-[13px] text-zinc-300 truncate">
                Pemilah Otomatis Data Personel × Regulasi Satu Folder (Super Ringan)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela"
            className="min-h-[46px] min-w-[46px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Card Link Google Drive Resmi */}
          <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                  Sumber Tunggal Folder Google Drive
                </span>
                <div className="text-[14px] font-bold text-white font-mono break-all">
                  {folderId}
                </div>
              </div>
              <a
                href={driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[13px] font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-md cursor-pointer"
              >
                <span>Buka Folder Drive</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
            <p className="text-[12.5px] text-zinc-300 leading-snug">
              Pilih sekaligus file personel dan regulasi yang diunduh dari folder di atas (
              <code className="text-sky-300 font-mono">.enc / .lekenc</code>,{" "}
              <code className="text-sky-300 font-mono">.xlsx/.csv</code>,{" "}
              <code className="text-sky-300 font-mono">.docx</code>,{" "}
              <code className="text-sky-300 font-mono">.pdf</code>,{" "}
              <code className="text-sky-300 font-mono">.jpg/.png</code>). Sistem memilah otomatis isi setiap file.
            </p>
          </div>

          {/* Form Pemilihan Multi-File */}
          <div className="space-y-2.5">
            <label className="block text-[14px] font-bold text-white">
              Pilih Satu atau Banyak Berkas Sekaligus:
            </label>
            <div className="relative border-2 border-dashed border-zinc-700 hover:border-sky-500/70 rounded-2xl p-5 text-center bg-zinc-950/60 transition-colors">
              <input
                id="drive-reader-file-input"
                type="file"
                multiple
                accept=".enc,.lekenc,.xlsx,.xls,.csv,.docx,.pdf,.jpg,.jpeg,.png,.webp,.json,.txt"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="w-12 h-12 rounded-xl bg-zinc-800 text-sky-400 flex items-center justify-center">
                  {selectedFiles.length > 0 ? <FileSpreadsheet className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
                </div>
                {selectedFiles.length > 0 ? (
                  <div>
                    <div className="text-[15px] font-extrabold text-emerald-300">
                      {selectedFiles.length} Berkas Dipilih
                    </div>
                    <div className="text-[12px] text-zinc-400 mt-0.5 line-clamp-2">
                      {selectedFiles.map((f) => f.name).join(" · ")}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-[14px] font-bold text-zinc-200">
                      Sentuh untuk memilih banyak berkas dari HP / Drive
                    </div>
                    <div className="text-[12px] text-zinc-400 mt-0.5">
                      Mendukung .enc / .lekenc, Excel/CSV, Word (.docx), PDF, JPG/PNG, &amp; JSON
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Mode Penggabungan & OCR Gambar */}
          {selectedFiles.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-300">Mode Simpan:</span>
                <div className="inline-flex rounded-lg bg-zinc-900 p-0.5 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setMergeMode("merge")}
                    className={`px-2.5 py-1 rounded-md text-[12px] font-bold cursor-pointer ${
                      mergeMode === "merge" ? "bg-sky-600 text-white" : "text-zinc-400"
                    }`}
                  >
                    Gabung (NRP)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeMode("replace")}
                    className={`px-2.5 py-1 rounded-md text-[12px] font-bold cursor-pointer ${
                      mergeMode === "replace" ? "bg-amber-600 text-white" : "text-zinc-400"
                    }`}
                  >
                    Ganti Baru
                  </button>
                </div>
              </div>

              <label className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-bold text-zinc-300">AI OCR Gambar (Online)</span>
                <input
                  type="checkbox"
                  checked={enableImageAiVision}
                  onChange={(e) => setEnableImageAiVision(e.target.checked)}
                  className="w-4 h-4 accent-sky-500"
                />
              </label>
            </div>
          )}

          {/* Pratinjau Pemilah Otomatis (Smart Auto-Classifier) */}
          {inspecting && (
            <div className="flex items-center gap-2.5 rounded-xl border border-sky-500/30 bg-sky-950/20 px-4 py-3 text-[13px] text-sky-200">
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span>Memilah otomatis isi berkas (Personel vs Regulasi)...</span>
            </div>
          )}

          {previewResult && previewResult.reports.length > 0 && !inspecting && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[12.5px] font-bold text-zinc-300 border-b border-zinc-800 pb-2">
                <span>Hasil Pemilahan Otomatis ({previewResult.reports.length} Item)</span>
                <span className="text-sky-300 tabular-nums">
                  {previewResult.mergedStats.personnelCount} Personel · {previewResult.mergedStats.regulationCount} Regulasi
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {previewResult.reports.map((rep) => {
                  const Icon =
                    rep.classification === "personel"
                      ? Users
                      : rep.classification === "kaporlap"
                      ? Shirt
                      : rep.classification === "vault"
                      ? Lock
                      : rep.isScannedOrImage
                      ? ImageIcon
                      : FileText;
                  const labelText =
                    rep.classification === "personel"
                      ? "DATA PERSONEL"
                      : rep.classification === "kaporlap"
                      ? "KAPORLAP"
                      : rep.classification === "vault"
                      ? "BRANKAS .LEKENC"
                      : "REGULASI";
                  const labelTone =
                    rep.classification === "personel"
                      ? "text-sky-300"
                      : rep.classification === "kaporlap"
                      ? "text-purple-300"
                      : rep.classification === "vault"
                      ? "text-amber-300"
                      : "text-emerald-300";

                  return (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-zinc-800/80 bg-zinc-900/80 p-2.5 flex items-start gap-2.5 text-[12.5px]"
                    >
                      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${labelTone}`} />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-white truncate">
                            {rep.fileName}
                            {rep.sheetName ? ` [${rep.sheetName}]` : ""}
                          </span>
                          <span className={`text-[11px] font-extrabold ${labelTone}`}>
                            {labelText}
                          </span>
                        </div>
                        <p className="text-zinc-300 text-[12px] leading-snug">{rep.summary}</p>
                        {rep.matchedSignals.length > 0 && (
                          <div className="text-[11px] text-zinc-400">
                            Pola terdeteksi: {rep.matchedSignals.slice(0, 5).join(" · ")}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Input Passphrase khusus .lekenc */}
          {hasEncryptedFile && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2.5 animate-fade-in">
              <div className="flex items-center gap-2 text-amber-300 text-[14px] font-extrabold">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Passphrase Brankas AES-256-GCM</span>
              </div>
              <p className="text-[12.5px] text-zinc-300">
                Berkas <strong className="text-amber-200">.lekenc</strong> diamankan dengan enkripsi AES-256-GCM. Passphrase hanya diproses di memori dan tidak pernah disimpan.
              </p>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Masukkan passphrase brankas..."
                autoComplete="off"
                className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}

          {/* Pesan Sukses / Error */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-[14px] text-rose-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/50 bg-emerald-950/40 px-4 py-3 text-[14px] text-emerald-200">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Tombol Aksi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy || selectedFiles.length === 0}
              onClick={() => void handleProcessFiles(false)}
              className="min-h-[50px] rounded-2xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {busy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : hasEncryptedFile ? (
                <Unlock className="w-4 h-4 text-amber-300" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-sky-300" />
              )}
              <span>Muat ke Tabel (Paginasi 25)</span>
            </button>

            <button
              type="button"
              disabled={busy || selectedFiles.length === 0}
              onClick={() => void handleProcessFiles(true)}
              className="min-h-[50px] rounded-2xl bg-gradient-to-r from-sky-600 to-emerald-600 hover:from-sky-500 hover:to-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-[14px] flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-transform active:scale-98"
            >
              {busy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>Muat &amp; Buka Analisis Cerdas</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 pt-1 text-[12px] text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Disimpan sementara di IndexedDB (25 baris/hal) · Bebas seed data &amp; ringan di HP.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
