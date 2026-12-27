import React, { useRef, useState } from "react";
import {
  Sparkles,
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Shirt,
  Users,
  BookOpen,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";
import type {
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
  RegulationType,
} from "../utils/localHubDb";
import { formatSyncError } from "../utils/localHubDb";
import {
  analyzeSmartAutoUpload,
  isRawPdfGarbage,
  reclassifyStageBatch,
  SCANNED_PDF_NOTICE,
  type SmartUploadCategory,
  type SmartUploadStageBatch,
} from "../utils/smartUploadEngine";
import { formatIndonesianDateDisplay } from "../utils/personnelNormalizer";

export interface SmartBatchCommitPayload {
  mode: "merge" | "replace";
  batches: SmartUploadStageBatch[];
  passphrase: string;
}

interface SmartAutoUploadPanelProps {
  isUnlocked: boolean;
  onRequestUnlock: () => void;
  currentPersonnel: LocalPersonnelRecord[];
  currentKaporlap: LocalKaporlapRecord[];
  currentRegulations: LocalRegulationDoc[];
  onCommitSmartBatch: (
    payload: SmartBatchCommitPayload
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
}

const CATEGORY_META: Record<
  SmartUploadCategory,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  perwira: {
    label: "Master Perwira",
    badgeClass: "bg-amber-950/50 text-amber-300 border-amber-500/40",
    icon: <Users className="w-3.5 h-3.5" />,
  },
  bintara: {
    label: "Master Bintara",
    badgeClass: "bg-sky-950/50 text-sky-300 border-sky-500/40",
    icon: <Users className="w-3.5 h-3.5" />,
  },
  tamtama: {
    label: "Master Tamtama",
    badgeClass: "bg-rose-950/50 text-rose-300 border-rose-500/40",
    icon: <Users className="w-3.5 h-3.5" />,
  },
  kaporlap: {
    label: "Data Kaporlap",
    badgeClass: "bg-emerald-950/50 text-emerald-300 border-emerald-500/40",
    icon: <Shirt className="w-3.5 h-3.5" />,
  },
  regulasi: {
    label: "Dokumen Regulasi",
    badgeClass: "bg-purple-950/50 text-purple-300 border-purple-500/40",
    icon: <BookOpen className="w-3.5 h-3.5" />,
  },
};

export default function SmartAutoUploadPanel({
  isUnlocked,
  onRequestUnlock,
  currentPersonnel,
  currentKaporlap,
  currentRegulations,
  onCommitSmartBatch,
}: SmartAutoUploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState("");
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [mergeMode, setMergeMode] = useState<"merge" | "replace">("replace");
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [batches, setBatches] = useState<SmartUploadStageBatch[]>([]);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [vaultPassphraseConfirm, setVaultPassphraseConfirm] = useState("");
  const [showVaultPass, setShowVaultPass] = useState(false);

  const appendFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming || []);
    if (arr.length === 0) return;
    setStatusMsg(null);
    setSelectedFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const next = [...prev];
      for (const f of arr) {
        const key = `${f.name}:${f.size}`;
        if (!seen.has(key)) {
          seen.add(key);
          next.push(f);
        }
      }
      return next;
    });
  };

  const runAnalysis = async (filesOverride?: File[]) => {
    const filesToProcess = filesOverride ?? selectedFiles;
    if (filesToProcess.length === 0 && !pastedText.trim()) return;

    setAnalyzing(true);
    setStatusMsg(null);
    setFallbackNotice(null);
    try {
      const res = await analyzeSmartAutoUpload({
        files: filesToProcess,
        pastedText,
        existingPersonnel: currentPersonnel,
        existingKaporlap: currentKaporlap,
        existingRegulations: currentRegulations,
      });
      setBatches(res.batches);
      if (res.usedAiFallbackNotice) {
        setFallbackNotice(res.usedAiFallbackNotice);
      }
      if (res.batches.length === 0) {
        setStatusMsg({
          ok: false,
          text: "Tidak ada tabel atau dokumen yang dapat dibaca dari input. Pastikan file .xlsx, .csv, .json, .pdf, atau .txt tidak kosong.",
        });
      }
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: formatSyncError(err, "Gagal menganalisis berkas secara otomatis."),
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCategoryOverride = (batchId: string, newCat: SmartUploadCategory) => {
    setBatches((prev) =>
      prev.map((b) =>
        b.id === batchId
          ? reclassifyStageBatch({
              batch: b,
              newCategory: newCat,
              existingPersonnel: currentPersonnel,
              existingKaporlap: currentKaporlap,
              existingRegulations: currentRegulations,
            })
          : b
      )
    );
  };

  const handleRemoveBatch = (batchId: string) => {
    setBatches((prev) => prev.filter((b) => b.id !== batchId));
  };

  const handleEditStagedRegulation = (
    batchId: string,
    regId: string,
    patch: Partial<Pick<LocalRegulationDoc, "jenis" | "nomorDokumen" | "judul" | "tanggalTerbit" | "ringkasan">>
  ) => {
    setBatches((prev) =>
      prev.map((batch) => {
        if (batch.id !== batchId) return batch;
        return {
          ...batch,
          regulationDocs: batch.regulationDocs.map((doc) => {
            if (doc.id !== regId) return doc;
            const nextDate = patch.tanggalTerbit !== undefined ? patch.tanggalTerbit : doc.tanggalTerbit;
            const yearParsed = Number(String(nextDate || "").slice(0, 4));
            return {
              ...doc,
              ...patch,
              effectiveDate: nextDate || doc.effectiveDate,
              tahun: Number.isFinite(yearParsed) && yearParsed >= 1900 ? yearParsed : doc.tahun,
              updatedAt: new Date().toISOString(),
            };
          }),
        };
      })
    );
  };

  const handleCommit = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (batches.length === 0) return;

    const cleanPass = vaultPassphrase.trim();
    if (!cleanPass) {
      setStatusMsg({
        ok: false,
        text: "Masukkan passphrase enkripsi AES-256-GCM terlebih dahulu sebelum menyimpan & mengunggah ke Drive.",
      });
      return;
    }
    if (vaultPassphraseConfirm && cleanPass !== vaultPassphraseConfirm.trim()) {
      setStatusMsg({
        ok: false,
        text: "Konfirmasi passphrase AES-256-GCM tidak cocok.",
      });
      return;
    }

    setCommitting(true);
    setStatusMsg(null);
    try {
      const res = await onCommitSmartBatch({
        mode: mergeMode,
        batches,
        passphrase: cleanPass,
      });
      // Segera bersihkan passphrase dari memori React setelah proses enkripsi selesai
      setVaultPassphrase("");
      setVaultPassphraseConfirm("");
      if (res.ok) {
        setStatusMsg({
          ok: true,
          text:
            res.summary ||
            "Seluruh paket terenkripsi CryptoJS AES-256-CBC tersimpan di IndexedDB & berhasil diunggah ke Google Drive.",
        });
        setBatches([]);
        setSelectedFiles([]);
        setPastedText("");
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else {
        setStatusMsg({
          ok: false,
          text: res.error || "Gagal mengenkripsi atau mengunggah data ke Google Drive.",
        });
      }
    } catch (err: any) {
      const msg = formatSyncError(
        err,
        "Terjadi kesalahan saat mengenkripsi atau mengunggah data ke Google Drive."
      );
      console.error("[SmartAutoUploadPanel Commit Error]", err);
      setStatusMsg({
        ok: false,
        text: msg,
      });
    } finally {
      setCommitting(false);
    }
  };

  const totalStagedItems = batches.reduce((acc, b) => acc + b.stats.validCount, 0);

  return (
    <div className="space-y-4">
      {!isUnlocked && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5 text-[14px] text-amber-200">
          <div className="flex items-start gap-2.5">
            <Lock className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Anda dapat memindai &amp; meninjau berkas terlebih dahulu; untuk menyimpan ke database, buka akses <strong className="text-amber-100">Administrator</strong>.
            </span>
          </div>
          <button
            id="btn-smart-upload-open-admin-top"
            type="button"
            onClick={onRequestUnlock}
            className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-extrabold shrink-0 cursor-pointer"
          >
            Masuk Mode Administrator
          </button>
        </div>
      )}

      {statusMsg && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[14px] ${
            statusMsg.ok
              ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
              : "border-rose-500/50 bg-rose-950/40 text-rose-200"
          }`}
        >
          {statusMsg.ok ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {fallbackNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-950/25 px-3.5 py-2.5 text-[13px] text-sky-200">
          <Sparkles className="w-4 h-4 shrink-0 text-sky-400" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      {/* Dropzone Satu Inputan */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            const nextFiles = Array.from<File>(e.dataTransfer.files);
            appendFiles(nextFiles);
            void runAnalysis([...selectedFiles, ...nextFiles]);
          }
        }}
        className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
          isDragging
            ? "border-sky-400 bg-sky-950/30"
            : "border-zinc-600 bg-zinc-950 hover:border-sky-500/70"
        }`}
      >
        <div className="mx-auto w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 flex items-center justify-center mb-2.5">
          <Sparkles className="w-6 h-6" />
        </div>
        <h3 className="text-[16px] font-extrabold text-white">
          Satu Pintu Input (Personel &amp; Regulasi Sekaligus)
        </h3>
        <p className="text-[13px] text-zinc-300 mt-1 max-w-xl mx-auto leading-relaxed">
          Seret atau pilih banyak berkas sekaligus (<strong>.xlsx, .xls, .csv, .docx, .pdf, .jpg/.png, .json, .txt</strong>). Smart Auto-Classifier otomatis memilah Data Personel &amp; Regulasi, lalu mengenkripsi client-side menggunakan <strong>CryptoJS AES-256-CBC</strong> (<code className="text-emerald-300">.enc</code>) sebelum dikirim ke Google Drive.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <label
            htmlFor="smart-auto-upload-input"
            className="min-h-[48px] px-5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[14px] font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Pilih File Personel &amp; Regulasi</span>
          </label>
          <input
            ref={fileInputRef}
            id="smart-auto-upload-input"
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,.docx,.pdf,.jpg,.jpeg,.png,.webp,.json,.txt"
            onChange={(e) => {
              const picked = e.target.files ? Array.from<File>(e.target.files) : [];
              // Reset value input segera agar file yang sama bisa dipilih ulang tanpa konflik form
              e.currentTarget.value = "";
              if (picked.length > 0) {
                const seen = new Set(selectedFiles.map((f) => `${f.name}:${f.size}`));
                const mergedFiles = [...selectedFiles];
                for (const f of picked) {
                  const key = `${f.name}:${f.size}`;
                  if (!seen.has(key)) {
                    seen.add(key);
                    mergedFiles.push(f);
                  }
                }
                appendFiles(picked);
                void runAnalysis(mergedFiles);
              }
            }}
            className="sr-only"
          />

          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="min-h-[48px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-200 text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>{showPasteBox ? "Sembunyikan Tempel Teks" : "Tempel Teks / JSON / CSV"}</span>
          </button>
        </div>

        {/* File chips */}
        {selectedFiles.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
            {selectedFiles.map((f, idx) => (
              <span
                key={`${f.name}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[12px] text-zinc-200"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate max-w-[180px]">{f.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label={`Hapus ${f.name}`}
                  className="text-zinc-400 hover:text-rose-400 font-bold cursor-pointer px-1"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Paste box opsional */}
      {showPasteBox && (
        <div className="space-y-2 rounded-xl border border-zinc-700 bg-zinc-950 p-3.5">
          <label htmlFor="smart-paste-input" className="block text-[14px] font-bold text-zinc-100">
            Tempel Teks Regulasi, JSON, atau Tabel CSV/TSV
          </label>
          <textarea
            id="smart-paste-input"
            rows={4}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Tempel salinan isi Surat Edaran / Perpang / tabel Excel / JSON di sini..."
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-[15px] text-white font-mono"
          />
        </div>
      )}

      {/* Tombol Analisis Ulang + Pilihan Merge Mode */}
      {(selectedFiles.length > 0 || pastedText.trim().length > 0) && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="font-bold text-zinc-300">Aturan Versi:</span>
            <button
              type="button"
              onClick={() => setMergeMode("replace")}
              className={`min-h-[38px] px-3 rounded-lg border font-bold cursor-pointer ${
                mergeMode === "replace"
                  ? "border-amber-400 bg-amber-600/20 text-amber-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-300"
              }`}
            >
              Latest-Wins (Ganti Versi Lama)
            </button>
            <button
              type="button"
              onClick={() => setMergeMode("merge")}
              className={`min-h-[38px] px-3 rounded-lg border font-bold cursor-pointer ${
                mergeMode === "merge"
                  ? "border-emerald-400 bg-emerald-600/20 text-emerald-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-300"
              }`}
            >
              Gabung Aman (Coalesce NRP)
            </button>
          </div>

          <button
            id="btn-smart-analyze"
            type="button"
            disabled={analyzing}
            onClick={() => void runAnalysis()}
            className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[14px] font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${analyzing ? "animate-spin" : ""}`} />
            <span>{analyzing ? "Menganalisis & Memilah..." : "Analisis & Pilah Otomatis"}</span>
          </button>
        </div>
      )}

      {/* Smart File Diagnostic (Diagnosa File Cerdas & User-Friendly) */}
      {batches.length > 0 && (
        <div className="rounded-2xl border border-sky-500/40 bg-zinc-950 p-4 space-y-3">
          {(() => {
            const totalRows = batches.reduce((acc, b) => acc + b.stats.totalInputRows, 0);
            const totalValid = batches.reduce((acc, b) => acc + b.stats.validCount, 0);
            const hasDuplicate = batches.some((b) => b.stats.duplicateInBatchCount > 0);
            const hasScannedPdf = batches.some(
              (b) => b.category === "regulasi" && b.regulationDocs.some((r) => r.isScannedPdf)
            );
            const isMassive = totalRows > 50;

            const healthStatus =
              totalValid === 0
                ? "red"
                : hasScannedPdf || isMassive || hasDuplicate
                  ? "yellow"
                  : "green";

            const healthTitle =
              healthStatus === "green"
                ? "Siap Masuk (Sehat)"
                : healthStatus === "yellow"
                  ? "Perlu Dicek (Perhatian)"
                  : "Diblokir (Data Tidak Valid)";

            const healthReason =
              healthStatus === "green"
                ? `Semua ${totalValid} entitas berhasil divalidasi dan siap diterapkan secara aman.`
                : hasScannedPdf
                  ? "Ditemukan berkas PDF scan/gambar (memerlukan pengisian judul/nomor manual)."
                  : isMassive
                    ? `Pembaruan masif (${totalRows} baris) — pastikan mode simpan sesuai.`
                    : hasDuplicate
                      ? "Ditemukan NRP ganda dalam berkas yang akan digabung otomatis."
                      : "Periksa kembali format baris data sebelum commit.";

            return (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                        healthStatus === "green"
                          ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]"
                          : healthStatus === "yellow"
                            ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]"
                            : "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.6)]"
                      }`}
                    />
                    <h4 className="text-[15px] font-extrabold text-white">
                      Smart File Diagnostic: <span className={healthStatus === "green" ? "text-emerald-300" : healthStatus === "yellow" ? "text-amber-300" : "text-rose-300"}>{healthTitle}</span>
                    </h4>
                  </div>
                  <span className="text-[12.5px] text-zinc-300">
                    {healthReason}
                  </span>
                </div>

                {/* Peta Kolom Otomatis & Deteksi Jebakan Umum */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 space-y-1.5">
                    <div className="font-bold text-sky-300">Peta Kolom &amp; Normalisasi Otomatis</div>
                    <p className="text-zinc-300 text-[12px] leading-relaxed">
                      Sistem mendeteksi kolom baku (<strong className="text-white">NRP, NAMA, PANGKAT, JABATAN, TMT</strong>) menggunakan normalizer terpusat. Kolom non-standar dipetakan secara instan.
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1 font-mono text-[11px] text-zinc-400">
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800">nrp → NRP</span>
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800">nama → NAMA</span>
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800">pkt → PANGKAT</span>
                      <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800">tmt_pkt → TMT_PANGKAT</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 space-y-1.5">
                    <div className="font-bold text-amber-300">Deteksi Jebakan Umum</div>
                    <ul className="list-disc list-inside text-zinc-300 text-[12px] space-y-0.5">
                      <li>NRP ganda dalam batch: <strong className={hasDuplicate ? "text-amber-300" : "text-emerald-400"}>{hasDuplicate ? "Ya (Digabung Otomatis)" : "Aman (Tidak Ada)"}</strong></li>
                      <li>Format PDF Scan / Gambar: <strong className={hasScannedPdf ? "text-amber-300" : "text-emerald-400"}>{hasScannedPdf ? "Terdeteksi (Periksa Staging Regulasi)" : "Bersih / Teks Terbaca"}</strong></li>
                      <li>Volume Baris Masif: <strong className={isMassive ? "text-amber-300" : "text-emerald-400"}>{totalRows} baris</strong></li>
                    </ul>
                  </div>
                </div>

                {/* Aksi Cepat 1-Klik */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-800">
                  <button
                    id="btn-diag-auto-fix"
                    type="button"
                    onClick={() => {
                      setMergeMode("merge");
                      void runAnalysis();
                    }}
                    className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Perbaiki Otomatis (Merge Aman)</span>
                  </button>

                  <button
                    id="btn-diag-hide-invalid"
                    type="button"
                    onClick={() => {
                      setBatches((prev) =>
                        prev.filter((b) => b.stats.validCount > 0)
                      );
                    }}
                    className="min-h-[40px] px-3.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Sembunyikan Baris Bermasalah</span>
                  </button>

                  <button
                    id="btn-diag-download-csv"
                    type="button"
                    onClick={() => {
                      const csvRows = [
                        "BatchID,Sumber File,Kategori,Total Baris,Valid,Baru,Diperbarui,Peringatan",
                      ];
                      for (const b of batches) {
                        csvRows.push(
                          `"${b.id}","${b.sourceLabel}","${b.category}",${b.stats.totalInputRows},${b.stats.validCount},${b.stats.newCount},${b.stats.updatedCount},"${b.warnings.join(" | ")}"`
                        );
                      }
                      const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `Smart_File_Diagnostic_Report_${new Date().toISOString().slice(0, 10)}.csv`;
                      a.click();
                    }}
                    className="min-h-[40px] px-3.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Unduh Laporan Diagnosa (CSV)</span>
                  </button>

                  <button
                    id="btn-diag-backup-json"
                    type="button"
                    onClick={() => {
                      const backupObj = {
                        format: "diskomlekau_diagnostic_backup_v1",
                        exportedAt: new Date().toISOString(),
                        currentPersonnelCount: currentPersonnel.length,
                        currentKaporlapCount: currentKaporlap.length,
                        stagedBatches: batches,
                      };
                      const blob = new Blob([JSON.stringify(backupObj, null, 2)], {
                        type: "application/json;charset=utf-8;",
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `Backup_Staging_SmartUpload_${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                    }}
                    className="min-h-[40px] px-3.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Backup JSON Sebelum Commit</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Staging Review Cards */}
      {batches.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[15px] font-extrabold text-white">
              Pratinjau Staging ({batches.length} sumber · {totalStagedItems} entitas valid)
            </h4>
            <span className="text-[12px] text-zinc-400">
              Anda dapat mengubah kategori target sebelum menekan simpan
            </span>
          </div>

          <div className="space-y-3">
            {batches.map((batch) => {
              const meta = CATEGORY_META[batch.category];
              return (
                <div
                  key={batch.id}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[14px] font-extrabold text-white break-all">
                          {batch.sourceLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${meta.badgeClass}`}
                        >
                          {meta.icon}
                          <span>{meta.label}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-zinc-900 border border-zinc-700 text-sky-300">
                          Keyakinan {batch.confidence}% · {batch.mapperUsed}
                        </span>
                        {batch.detectedSchema && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-950/60 border border-indigo-500/40 text-indigo-200">
                            Skema: {batch.detectedSchema}
                          </span>
                        )}
                        {(batch.totalDetectedColumns || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-emerald-950/50 border border-emerald-500/35 text-emerald-200">
                            {batch.totalDetectedColumns} kolom terbaca
                            {(batch.extraColumnCount || 0) > 0 ? ` (${batch.extraColumnCount} ekstra disimpan)` : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        aria-label={`Ubah kategori untuk ${batch.sourceLabel}`}
                        value={batch.category}
                        onChange={(e) =>
                          handleCategoryOverride(batch.id, e.target.value as SmartUploadCategory)
                        }
                        className="min-h-[38px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[13px] font-bold text-white"
                      >
                        <option value="perwira">Master Perwira</option>
                        <option value="bintara">Master Bintara</option>
                        <option value="tamtama">Master Tamtama</option>
                        <option value="kaporlap">Data Kaporlap</option>
                        <option value="regulasi">Dokumen Regulasi</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleRemoveBatch(batch.id)}
                        aria-label={`Hapus batch ${batch.sourceLabel}`}
                        className="min-h-[38px] min-w-[38px] rounded-lg bg-zinc-900 hover:bg-rose-950/60 border border-zinc-700 text-zinc-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Ringkasan Hitungan */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                      <div className="text-[17px] font-extrabold text-white">{batch.stats.validCount}</div>
                      <div className="text-[11px] text-zinc-400">Siap Terap</div>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                      <div className="text-[17px] font-extrabold text-emerald-400">{batch.stats.newCount}</div>
                      <div className="text-[11px] text-zinc-400">Data Baru</div>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                      <div className="text-[17px] font-extrabold text-sky-400">{batch.stats.updatedCount}</div>
                      <div className="text-[11px] text-zinc-400">Diperbarui (Merge)</div>
                    </div>
                    <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2">
                      <div className="text-[17px] font-extrabold text-amber-300">
                        {batch.stats.skippedCount + batch.stats.duplicateInBatchCount}
                      </div>
                      <div className="text-[11px] text-zinc-400">Lewati / Gabung NRP</div>
                    </div>
                  </div>

                  {/* Peringatan */}
                  {batch.warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-[12px] text-amber-200 space-y-0.5">
                      {batch.warnings.map((w, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Sampel Preview */}
                  {batch.personnelRecords.length > 0 && (
                    <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/60 text-[12px]">
                      {batch.personnelRecords.slice(0, 3).map((r) => (
                        <div key={r.NRP} className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-white">
                            {r.PANGKAT} {r.NAMA}
                          </span>
                          <span className="font-mono text-zinc-300">
                            NRP {r.NRP} · TTL: {r.TMP_LAHIR || "-"}, {formatIndonesianDateDisplay(r.TGL_LAHIR)} · Dik: {r.PENDIDIKAN || "-"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {batch.kaporlapRecords.length > 0 && (
                    <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/60 text-[12px]">
                      {batch.kaporlapRecords.slice(0, 3).map((k) => (
                        <div key={k.nrp} className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-white">
                            {k.pangkat} {k.nama} (NRP {k.nrp})
                          </span>
                          <span className="font-mono text-emerald-300">
                            Baju {k.ukuranBajuHuruf} · Celana {k.ukuranCelana} · PDL {k.ukuranSepatuPdl}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {batch.regulationDocs.length > 0 && (
                    <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/60 text-[13px]">
                      {batch.regulationDocs.map((reg) => {
                        const safeJudul = isRawPdfGarbage(reg.judul) ? "" : reg.judul;
                        const safeNomor = isRawPdfGarbage(reg.nomorDokumen) ? "" : reg.nomorDokumen;
                        const safeRingkasan = isRawPdfGarbage(reg.ringkasan) ? "" : reg.ringkasan;
                        const sizeKb = reg.lampiranSizeBytes
                          ? `${Math.max(1, Math.round(reg.lampiranSizeBytes / 1024))} KB`
                          : null;

                        return (
                          <div key={reg.id} className="p-3.5 space-y-3">
                            {/* Bagian 1: Metadata File Asli (Terpisah dari Teks Ringkasan) */}
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <FileText className="w-4 h-4 text-purple-300 shrink-0" />
                                <span className="font-semibold text-zinc-200 truncate">
                                  File Lampiran: {reg.lampiranNama || batch.fileName}
                                </span>
                                {sizeKb && (
                                  <span className="text-[11px] font-mono text-zinc-400">
                                    ({sizeKb})
                                  </span>
                                )}
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                                  reg.isScannedPdf
                                    ? "border-amber-500/40 bg-amber-950/40 text-amber-200"
                                    : "border-emerald-500/40 bg-emerald-950/40 text-emerald-200"
                                }`}
                              >
                                {reg.isScannedPdf ? "PDF Scan / Gambar" : "Teks Terbaca"}
                              </span>
                            </div>

                            {reg.isScannedPdf && (
                              <div className="flex items-start gap-2 rounded-lg border border-amber-500/45 bg-amber-950/35 px-3 py-2 text-[12.5px] text-amber-100">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                                <span>{SCANNED_PDF_NOTICE}</span>
                              </div>
                            )}

                            {/* Bagian 2: Metadata Regulasi (Dapat Diedit Sebelum Commit) */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                  Jenis Regulasi
                                </label>
                                <select
                                  value={reg.jenis}
                                  onChange={(e) =>
                                    handleEditStagedRegulation(batch.id, reg.id, {
                                      jenis: e.target.value as RegulationType,
                                    })
                                  }
                                  className="w-full min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[13px] font-bold text-white"
                                >
                                  <option value="Peraturan">Peraturan</option>
                                  <option value="Keputusan">Keputusan</option>
                                  <option value="Surat Edaran">Surat Edaran</option>
                                  <option value="Instruksi">Instruksi</option>
                                  <option value="Juknis/Jukmin">Juknis/Jukmin</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                  Nomor Dokumen
                                </label>
                                <input
                                  type="text"
                                  value={safeNomor}
                                  onChange={(e) =>
                                    handleEditStagedRegulation(batch.id, reg.id, {
                                      nomorDokumen: e.target.value,
                                    })
                                  }
                                  placeholder="Contoh: Kep/112/IX/2025"
                                  className="w-full min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[13px] font-mono text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                  Tanggal Terbit
                                </label>
                                <input
                                  type="date"
                                  value={reg.tanggalTerbit || ""}
                                  onChange={(e) =>
                                    handleEditStagedRegulation(batch.id, reg.id, {
                                      tanggalTerbit: e.target.value,
                                    })
                                  }
                                  className="w-full min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[13px] font-mono text-white"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                Judul Regulasi
                              </label>
                              <input
                                type="text"
                                value={safeJudul}
                                onChange={(e) =>
                                  handleEditStagedRegulation(batch.id, reg.id, {
                                    judul: e.target.value,
                                  })
                                }
                                placeholder="Isi judul regulasi..."
                                className="w-full min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[13px] font-semibold text-white"
                              />
                            </div>

                            {/* Bagian 3: Ringkasan Teks Terpisah */}
                            <div>
                              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                Ringkasan Teks Regulasi (Terpisah dari File Lampiran)
                              </label>
                              <textarea
                                rows={2}
                                value={safeRingkasan}
                                onChange={(e) =>
                                  handleEditStagedRegulation(batch.id, reg.id, {
                                    ringkasan: e.target.value,
                                  })
                                }
                                placeholder="Tempel atau ketik ringkasan isi regulasi..."
                                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-[13px] text-zinc-100"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Enkripsi AES-256-CBC Sisi Klien (CryptoJS) sebelum Kirim / Antre ke Google Drive */}
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-[14px] font-extrabold text-emerald-200">
                  Enkripsi CryptoJS AES-256-CBC (.enc) — Passphrase Hanya di Memori
                </div>
                <p className="text-[12.5px] text-zinc-300 leading-snug">
                  Paket Personel (<code className="text-sky-300">LEK_MASTER_</code>) &amp; Regulasi (<code className="text-amber-300">LEK_REG_</code>) dienkripsi di perangkat menjadi JSON <code className="text-emerald-300">{`{ fileName, mimeType, iv, encryptedData }`}</code> dengan IV acak sebelum dikirim ke Google Drive. Jika perangkat offline, data tetap aktif di IndexedDB dengan status <code className="text-amber-300">pending_upload</code>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <label htmlFor="smart-upload-vault-pass" className="block text-[12px] font-bold text-zinc-300 mb-1">
                  Passphrase Enkripsi (AES-256-CBC)
                </label>
                <div className="relative">
                  <input
                    id="smart-upload-vault-pass"
                    type={showVaultPass ? "text" : "password"}
                    value={vaultPassphrase}
                    onChange={(e) => setVaultPassphrase(e.target.value)}
                    placeholder="Masukkan passphrase brankas..."
                    autoComplete="new-password"
                    className="w-full min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-950 pl-3.5 pr-10 text-[14px] text-white focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowVaultPass((v) => !v)}
                    aria-label={showVaultPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showVaultPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="smart-upload-vault-pass-confirm" className="block text-[12px] font-bold text-zinc-300 mb-1">
                  Konfirmasi Passphrase
                </label>
                <input
                  id="smart-upload-vault-pass-confirm"
                  type={showVaultPass ? "text" : "password"}
                  value={vaultPassphraseConfirm}
                  onChange={(e) => setVaultPassphraseConfirm(e.target.value)}
                  placeholder="Ulangi passphrase..."
                  autoComplete="new-password"
                  className="w-full min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[14px] text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {statusMsg && !statusMsg.ok && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-[13.5px] text-rose-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
              <span className="break-words">{statusMsg.text}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              id="btn-commit-smart-upload"
              type="button"
              disabled={!isUnlocked || committing || totalStagedItems === 0 || !vaultPassphrase.trim()}
              onClick={handleCommit}
              title={
                isUnlocked
                  ? "Simpan offline-first ke IndexedDB, enkripsi AES-256-CBC (.enc), lalu kirim ke Google Drive"
                  : "Masuk sebagai Administrator untuk menyimpan"
              }
              className="flex-1 min-h-[54px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer px-4"
            >
              {isUnlocked ? <Lock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              <span>
                {committing
                  ? "Mengenkripsi (.enc) & Mengunggah..."
                  : isUnlocked
                    ? `Simpan, Enkripsi (.enc) & Kirim Drive (${totalStagedItems} Item)`
                    : "Terkunci (Masuk Administrator)"}
              </span>
            </button>

            {!isUnlocked && (
              <button
                id="btn-smart-upload-unlock-commit"
                type="button"
                onClick={onRequestUnlock}
                className="min-h-[54px] px-5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4" />
                <span>Masuk Administrator</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
