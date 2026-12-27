import React, { useMemo, useState } from "react";
import {
  FileText,
  Search,
  ExternalLink,
  Download,
  ArrowRight,
  X,
} from "lucide-react";
import {
  LocalRegulationDoc,
  RegulationStatus,
  RegulationType,
  formatIndonesianTimestamp,
} from "../utils/localHubDb";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import { isRawPdfGarbage, SCANNED_PDF_NOTICE } from "../utils/smartUploadEngine";

interface RegulasiPanelProps {
  regulations: LocalRegulationDoc[];
}

const REG_TYPES: RegulationType[] = [
  "Peraturan",
  "Keputusan",
  "Surat Edaran",
  "Instruksi",
  "Juknis/Jukmin",
];

const REG_STATUSES: RegulationStatus[] = ["Berlaku", "Revisi", "Dicabut"];

function getSafeHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export default function RegulasiPanel({ regulations }: RegulasiPanelProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("Semua");
  const [yearFilter, setYearFilter] = useState<string>("Semua");
  const [statusFilter, setStatusFilter] = useState<string>("Semua");

  const years = useMemo(() => {
    const set = new Set<number>();
    for (const r of regulations) {
      if (r.tahun) set.add(r.tahun);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [regulations]);

  const byId = useMemo(() => {
    const map = new Map<string, LocalRegulationDoc>();
    for (const r of regulations) map.set(r.id, r);
    return map;
  }, [regulations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return regulations.filter((r) => {
      if (typeFilter !== "Semua" && r.jenis !== typeFilter) return false;
      if (yearFilter !== "Semua" && String(r.tahun) !== yearFilter) return false;
      if (statusFilter !== "Semua" && r.status !== statusFilter) return false;
      if (q) {
        const hay = `${r.nomorDokumen} ${r.judul} ${r.jenis} ${r.ringkasan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [regulations, search, typeFilter, yearFilter, statusFilter]);

  return (
    <div className="space-y-4 pb-keyboard-safe">
      {/* Header Daftar Regulasi */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5">
        <h2 className="text-[19px] font-extrabold text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-sky-400 shrink-0" />
          <span>Daftar Regulasi</span>
        </h2>
        <p className="text-[15px] text-zinc-300 mt-1">
          Peraturan, Keputusan, Surat Edaran, Instruksi, dan Juknis/Jukmin terbaru ({regulations.length} dokumen).
        </p>
      </div>

      {/* Pencarian & Filter Regulasi */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
        <div className="relative flex min-w-0 items-center rounded-xl border-2 border-zinc-700 bg-zinc-950 px-3.5 focus-within:border-sky-400">
          <Search className="w-5 h-5 text-zinc-400 shrink-0 mr-2.5" />
          <input
            type="search"
            value={search}
            onFocus={(e) => scrollInputIntoView(e.currentTarget)}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor dokumen, judul, atau isi regulasi..."
            className="min-h-[52px] w-full min-w-0 bg-transparent text-[18px] text-white placeholder-zinc-400 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              aria-label="Hapus pencarian regulasi"
              onClick={() => setSearch("")}
              className="min-h-[44px] min-w-[44px] rounded-lg text-zinc-300 hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            aria-label="Filter jenis regulasi"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[15px] font-bold text-white"
          >
            <option value="Semua">Semua Jenis</option>
            {REG_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          <select
            aria-label="Filter tahun regulasi"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[15px] font-bold text-white"
          >
            <option value="Semua">Semua Tahun</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>

          <select
            aria-label="Filter status berlaku"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[15px] font-bold text-white"
          >
            <option value="Semua">Semua Status</option>
            {REG_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Daftar Dokumen Regulasi (Tanpa Tombol Tambah/Edit/Cabut/Hapus) */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center text-[15px] text-zinc-300">
            {regulations.length === 0
              ? "Belum ada regulasi resmi. Gunakan menu Update Data & Regulasi -> Update Regulasi."
              : "Tidak ada dokumen regulasi yang cocok dengan pencarian atau filter."}
          </div>
        ) : (
          filtered.map((doc) => {
            const safeUrl = getSafeHref(doc.lampiranUrl);
            const replacement = doc.replacedById ? byId.get(doc.replacedById) : undefined;
            const statusClass =
              doc.status === "Berlaku"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : doc.status === "Revisi"
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/40";

            const displayNomor = isRawPdfGarbage(doc.nomorDokumen)
              ? doc.lampiranNama || "Dokumen Regulasi"
              : doc.nomorDokumen;
            const displayJudul = isRawPdfGarbage(doc.judul)
              ? (doc.lampiranNama ? doc.lampiranNama.replace(/\.[^.]+$/, "") : "Dokumen Regulasi")
              : doc.judul;
            const displayRingkasan = isRawPdfGarbage(doc.ringkasan)
              ? SCANNED_PDF_NOTICE
              : doc.ringkasan;
            const displayLampiranText =
              doc.lampiranText && !isRawPdfGarbage(doc.lampiranText) ? doc.lampiranText : "";

            return (
              <article
                key={doc.id}
                className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[14px]">
                    <span className="font-bold text-sky-300">{doc.jenis}</span>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span className="font-mono font-bold text-white">{displayNomor}</span>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span className="font-mono text-zinc-300">v{doc.version || 1}</span>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span className={doc.isPublic ? "text-emerald-300 font-semibold" : "text-zinc-400"}>
                      {doc.isPublic ? "Umum/Publik" : "Internal"}
                    </span>
                  </div>
                  <span className={`px-3 py-1 rounded-lg border text-[14px] font-bold ${statusClass}`}>
                    {doc.status}
                  </span>
                </div>

                <h3 className="text-[18px] font-extrabold text-white leading-snug">{displayJudul}</h3>

                {displayRingkasan && (
                  <p className="text-[15px] text-zinc-200 leading-relaxed">{displayRingkasan}</p>
                )}

                {displayLampiranText && (
                  <details className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-[14px] text-zinc-200">
                    <summary className="cursor-pointer font-bold text-sky-300">
                      Baca teks lampiran ({doc.lampiranNama || "Teks"})
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto">
                      {displayLampiranText}
                    </pre>
                  </details>
                )}

                {replacement && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-[14px] text-rose-200">
                    <ArrowRight className="w-4 h-4 shrink-0" />
                    <span>
                      Diganti oleh: <strong className="text-white">{replacement.nomorDokumen}</strong> — {replacement.judul}
                    </span>
                  </div>
                )}

                <div className="text-[14px] text-zinc-400 font-mono tabular-nums flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-800 pt-2.5">
                  <span>Terbit: {doc.tanggalTerbit}</span>
                  <span>Efektif: {doc.effectiveDate || doc.tanggalTerbit}</span>
                  <span>Diperbarui: {formatIndonesianTimestamp(doc.updatedAt)}</span>
                </div>

                {(safeUrl || doc.lampiranDataUrl) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[48px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sky-300 text-[15px] font-bold inline-flex items-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Buka Tautan</span>
                      </a>
                    )}

                    {doc.lampiranDataUrl && (
                      <a
                        href={doc.lampiranDataUrl}
                        download={doc.lampiranNama || `${doc.nomorDokumen}.pdf`}
                        className="min-h-[48px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-emerald-300 text-[15px] font-bold inline-flex items-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        <span>Unduh {doc.lampiranNama || "PDF"}</span>
                      </a>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
