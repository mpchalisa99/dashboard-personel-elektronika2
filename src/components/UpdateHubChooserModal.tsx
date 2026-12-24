import React, { useEffect } from "react";
import { Upload, FileText, X, Lock, Unlock, ChevronRight, Sparkles } from "lucide-react";

interface UpdateHubChooserModalProps {
  isOpen: boolean;
  isUnlocked: boolean;
  onClose: () => void;
  onSelectSmartUpload?: () => void;
  onSelectData: () => void;
  onSelectRegulasi: () => void;
}

export default function UpdateHubChooserModal({
  isOpen,
  isUnlocked,
  onClose,
  onSelectSmartUpload,
  onSelectData,
  onSelectRegulasi,
}: UpdateHubChooserModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-chooser-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-5 py-4">
          <div className="min-w-0">
            <h2
              id="update-chooser-title"
              className="text-[19px] font-extrabold text-white leading-tight"
            >
              Update Data &amp; Regulasi
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-[14px] text-zinc-300">
              {isUnlocked ? (
                <>
                  <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300 font-semibold">
                    Akses Administrator aktif
                  </span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Pilih menu untuk verifikasi Administrator
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu update"
            className="min-h-[48px] min-w-[48px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pilihan Utama */}
        <div className="p-4 sm:p-5 space-y-3">
          {onSelectSmartUpload && (
            <button
              id="btn-choose-smart-upload"
              type="button"
              onClick={onSelectSmartUpload}
              className="w-full min-h-[84px] text-left rounded-xl border-2 border-sky-500/60 hover:border-sky-400 bg-sky-950/30 hover:bg-sky-950/50 p-4 flex items-center gap-4 transition-colors cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-400/50 text-sky-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[17px] font-extrabold text-white group-hover:text-sky-200 leading-snug">
                    Smart Auto-Upload (Satu Inputan)
                  </span>
                  <span className="px-2 py-0.5 rounded text-[11px] font-extrabold bg-sky-600 text-white">
                    OTOMATIS
                  </span>
                </div>
                <p className="text-[13.5px] text-zinc-300 leading-snug mt-0.5">
                  Unggah banyak file (.xlsx, .csv, .json, .pdf, .txt) atau tempel teks sekaligus; otomatis terpilah ke Master Perwira, Bata, Kaporlap &amp; Regulasi.
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-sky-300 shrink-0" />
            </button>
          )}

          <button
            id="btn-choose-update-data"
            type="button"
            onClick={onSelectData}
            className="w-full min-h-[84px] text-left rounded-xl border-2 border-zinc-700 hover:border-sky-400 bg-zinc-950 hover:bg-zinc-800/80 p-4 flex items-center gap-4 transition-colors cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 flex items-center justify-center shrink-0">
              <Upload className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[17px] font-extrabold text-white group-hover:text-sky-200 leading-snug">
                Update Data / Backup
              </div>
              <p className="text-[14px] text-zinc-300 leading-snug mt-0.5">
                Impor/merge/ganti Master Personel &amp; Kaporlap (.xlsx, .csv, .json), tambah/edit 1 personel, serta Backup/Restore JSON.
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-zinc-400 group-hover:text-sky-300 shrink-0" />
          </button>

          <button
            id="btn-choose-update-regulasi"
            type="button"
            onClick={onSelectRegulasi}
            className="w-full min-h-[84px] text-left rounded-xl border-2 border-zinc-700 hover:border-amber-400 bg-zinc-950 hover:bg-zinc-800/80 p-4 flex items-center gap-4 transition-colors cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[17px] font-extrabold text-white group-hover:text-amber-200 leading-snug">
                Update Regulasi
              </div>
              <p className="text-[14px] text-zinc-300 leading-snug mt-0.5">
                Tambah, revisi, atau cabut Peraturan, Keputusan, Surat Edaran, Instruksi, dan Juknis/Jukmin.
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-zinc-400 group-hover:text-amber-300 shrink-0" />
          </button>
        </div>

        {/* Footer ringkas */}
        <div className="border-t border-zinc-800 bg-zinc-950/80 px-5 py-3 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[15px] font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
