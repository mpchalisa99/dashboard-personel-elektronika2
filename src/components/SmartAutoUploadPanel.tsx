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
} from "lucide-react";
import type {
  LocalKaporlapRecord,
  LocalPersonnelRecord,
  LocalRegulationDoc,
} from "../utils/localHubDb";
import { formatSyncError } from "../utils/localHubDb";
import {
  analyzeSmartAutoUpload,
  reclassifyStageBatch,
  type SmartUploadCategory,
  type SmartUploadStageBatch,
} from "../utils/smartUploadEngine";
import { formatIndonesianDateDisplay } from "../utils/personnelNormalizer";

export interface SmartBatchCommitPayload {
  mode: "merge" | "replace";
  batches: SmartUploadStageBatch[];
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
  const [mergeMode, setMergeMode] = useState<"merge" | "replace">("merge");
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [batches, setBatches] = useState<SmartUploadStageBatch[]>([]);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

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

  const handleCommit = async () => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (batches.length === 0) return;

    setCommitting(true);
    setStatusMsg(null);
    try {
      const res = await onCommitSmartBatch({ mode: mergeMode, batches });
      if (res.ok) {
        setStatusMsg({
          ok: true,
          text: res.summary || "Seluruh batch Smart Auto-Upload berhasil diterapkan ke IndexedDB & antrean sync.",
        });
        setBatches([]);
        setSelectedFiles([]);
        setPastedText("");
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else {
        setStatusMsg({
          ok: false,
          text: res.error || "Gagal menerapkan batch Smart Auto-Upload.",
        });
      }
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
              Anda dapat memindai &amp; meninjau berkas terlebih dahulu. Untuk menyimpan ke database, buka akses <strong>Administrator</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={onRequestUnlock}
            className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold shrink-0 cursor-pointer"
          >
            Buka Akses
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
          Smart Auto-Upload (Satu Inputan Multi-Berkas)
        </h3>
        <p className="text-[13px] text-zinc-300 mt-1 max-w-xl mx-auto leading-relaxed">
          Pilih atau seret satu/banyak berkas sekaligus (<strong>.xlsx, .xls, .csv, .json, .pdf, .txt</strong>). Sistem otomatis memindai sheet, mengenali kolom non-standar, memisahkan TTL, &amp; memilah ke Master Perwira, Bintara, Tamtama, Kaporlap, atau Regulasi.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <label
            htmlFor="smart-auto-upload-input"
            className="min-h-[48px] px-5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[14px] font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Pilih Banyak File / Dokumen</span>
          </label>
          <input
            ref={fileInputRef}
            id="smart-auto-upload-input"
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,.json,.pdf,.txt"
            onChange={(e) => {
              const picked = e.target.files ? Array.from<File>(e.target.files) : [];
              if (picked.length > 0) {
                appendFiles(picked);
                void runAnalysis([...selectedFiles, ...picked]);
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
            <span className="font-bold text-zinc-300">Mode Simpan:</span>
            <button
              type="button"
              onClick={() => setMergeMode("merge")}
              className={`min-h-[38px] px-3 rounded-lg border font-bold cursor-pointer ${
                mergeMode === "merge"
                  ? "border-emerald-400 bg-emerald-600/20 text-emerald-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-300"
              }`}
            >
              Merge Aman (Coalesce NRP)
            </button>
            <button
              type="button"
              onClick={() => setMergeMode("replace")}
              className={`min-h-[38px] px-3 rounded-lg border font-bold cursor-pointer ${
                mergeMode === "replace"
                  ? "border-amber-400 bg-amber-600/20 text-amber-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-300"
              }`}
            >
              Ganti Kategori Terpilih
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
                    <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-900/60 text-[12px]">
                      {batch.regulationDocs.slice(0, 2).map((reg) => (
                        <div key={reg.id} className="px-3 py-2 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-purple-300">
                              [{reg.jenis}] {reg.nomorDokumen}
                            </span>
                            <span className="font-mono text-zinc-400">{reg.tanggalTerbit}</span>
                          </div>
                          <div className="font-semibold text-white">{reg.judul}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            id="btn-commit-smart-upload"
            type="button"
            disabled={committing || totalStagedItems === 0}
            onClick={handleCommit}
            className="w-full min-h-[54px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>
              {committing
                ? "Menyimpan ke IndexedDB & Antrean Sync..."
                : isUnlocked
                  ? `Terapkan ke IndexedDB & Antrekan Sync (${totalStagedItems} Item)`
                  : "Buka Akses Administrator & Terapkan Batch"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
