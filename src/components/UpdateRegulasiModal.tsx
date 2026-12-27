import React, { useEffect, useMemo, useState } from "react";
import {
  FileText,
  X,
  Plus,
  Edit3,
  ArrowRight,
  Trash2,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Lock,
  ListChecks,
} from "lucide-react";
import {
  LocalRegulationDoc,
  RegulationStatus,
  RegulationType,
  formatIndonesianTimestamp,
} from "../utils/localHubDb";
import { scrollInputIntoView } from "../utils/scrollIntoView";

interface UpdateRegulasiModalProps {
  isOpen: boolean;
  onClose: () => void;
  isUnlocked: boolean;
  onRequestUnlock: () => void;
  regulations: LocalRegulationDoc[];
  onSaveRegulation: (
    doc: Partial<LocalRegulationDoc> & { replaceOldId?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteRegulation: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

const REG_TYPES: RegulationType[] = [
  "Peraturan",
  "Keputusan",
  "Surat Edaran",
  "Instruksi",
  "Juknis/Jukmin",
];

const REG_STATUSES: RegulationStatus[] = ["Berlaku", "Revisi", "Dicabut"];

export default function UpdateRegulasiModal({
  isOpen,
  onClose,
  isUnlocked,
  onRequestUnlock,
  regulations,
  onSaveRegulation,
  onDeleteRegulation,
}: UpdateRegulasiModalProps) {
  const [section, setSection] = useState<"form" | "manage">("form");
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [replaceOldId, setReplaceOldId] = useState<string>("");
  const [jenis, setJenis] = useState<RegulationType>("Peraturan");
  const [nomorDokumen, setNomorDokumen] = useState("");
  const [judul, setJudul] = useState("");
  const [tanggalTerbit, setTanggalTerbit] = useState(new Date().toISOString().slice(0, 10));
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<RegulationStatus>("Berlaku");
  const [version, setVersion] = useState(1);
  const [ringkasan, setRingkasan] = useState("");
  const [lampiranUrl, setLampiranUrl] = useState("");
  const [lampiranText, setLampiranText] = useState("");
  const [lampiranNama, setLampiranNama] = useState("");
  const [lampiranDataUrl, setLampiranDataUrl] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const byId = useMemo(() => {
    const map = new Map<string, LocalRegulationDoc>();
    for (const r of regulations) map.set(r.id, r);
    return map;
  }, [regulations]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const resetForm = () => {
    setEditingId(undefined);
    setReplaceOldId("");
    setJenis("Peraturan");
    setNomorDokumen("");
    setJudul("");
    setTanggalTerbit(new Date().toISOString().slice(0, 10));
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setStatus("Berlaku");
    setVersion(1);
    setRingkasan("");
    setLampiranUrl("");
    setLampiranText("");
    setLampiranNama("");
    setLampiranDataUrl("");
    setIsPublic(false);
  };

  const openEdit = (doc: LocalRegulationDoc, mode: "edit" | "replace") => {
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    setFeedback(null);
    if (mode === "replace") {
      resetForm();
      setJenis(doc.jenis);
      setReplaceOldId(doc.id);
      setJudul(`Revisi / Pengganti: ${doc.judul}`);
      setSection("form");
      return;
    }
    setEditingId(doc.id);
    setReplaceOldId("");
    setJenis(doc.jenis);
    setNomorDokumen(doc.nomorDokumen);
    setJudul(doc.judul);
    setTanggalTerbit(doc.tanggalTerbit);
    setEffectiveDate(doc.effectiveDate || doc.tanggalTerbit);
    setStatus(doc.status);
    setVersion((doc.version || 1) + 1);
    setRingkasan(doc.ringkasan || "");
    setLampiranUrl(doc.lampiranUrl || "");
    setLampiranText(doc.lampiranText || "");
    setLampiranNama(doc.lampiranNama || "");
    setLampiranDataUrl(doc.lampiranDataUrl || "");
    setIsPublic(Boolean(doc.isPublic));
    setSection("form");
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ ok: false, text: "Ukuran lampiran maksimal 2 MB agar tetap ringan di mode offline." });
      return;
    }
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".txt")) {
      const txt = await file.text();
      setLampiranNama(file.name);
      setLampiranText(txt.slice(0, 50000));
      setLampiranDataUrl("");
      return;
    }
    if (lower.endsWith(".pdf")) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setLampiranNama(file.name);
          setLampiranDataUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    setFeedback({ ok: false, text: "Pilih lampiran berformat PDF atau TXT." });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isUnlocked) {
      onRequestUnlock();
      return;
    }
    if (!nomorDokumen.trim() || !judul.trim()) {
      setFeedback({ ok: false, text: "Nomor dokumen dan judul wajib diisi." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onSaveRegulation({
      id: editingId,
      replaceOldId: replaceOldId || undefined,
      jenis,
      nomorDokumen: nomorDokumen.trim(),
      judul: judul.trim(),
      tanggalTerbit,
      effectiveDate: effectiveDate || tanggalTerbit,
      tahun: Number(tanggalTerbit.slice(0, 4)) || new Date().getFullYear(),
      status,
      version,
      ringkasan: ringkasan.trim(),
      lampiranUrl: lampiranUrl.trim() || undefined,
      lampiranText: lampiranText.trim() || undefined,
      lampiranNama: lampiranNama.trim() || undefined,
      lampiranDataUrl: lampiranDataUrl || undefined,
      isPublic,
    });
    setBusy(false);
    if (res.ok) {
      setFeedback({ ok: true, text: "Dokumen regulasi berhasil disimpan & disinkronkan." });
      resetForm();
      setSection("manage");
    } else {
      setFeedback({ ok: false, text: res.error || "Gagal menyimpan regulasi." });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-regulasi-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="update-regulasi-modal-title"
                className="text-[19px] font-extrabold text-white leading-tight truncate"
              >
                Update Regulasi
              </h2>
              <p className="text-[14px] text-zinc-300 truncate">
                Tambah, revisi, cabut, atau hapus dokumen regulasi resmi
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Update Regulasi"
            className="min-h-[48px] min-w-[48px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tab di dalam Modal */}
        <div className="flex flex-wrap gap-2 border-b border-zinc-800 bg-zinc-950/60 px-5 py-3">
          <button
            type="button"
            onClick={() => {
              resetForm();
              setSection("form");
              setFeedback(null);
            }}
            className={`min-h-[48px] flex-1 min-w-[160px] rounded-xl px-4 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer ${
              section === "form"
                ? "bg-sky-600 text-white"
                : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{editingId ? `Revisi (v${version})` : replaceOldId ? "Regulasi Pengganti" : "Tambah Baru"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSection("manage");
              setFeedback(null);
            }}
            className={`min-h-[48px] flex-1 min-w-[160px] rounded-xl px-4 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer ${
              section === "manage"
                ? "bg-sky-600 text-white"
                : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
            }`}
          >
            <ListChecks className="w-4 h-4 shrink-0" />
            <span>Kelola Regulasi ({regulations.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {!isUnlocked && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 text-[15px] text-amber-200">
              <div className="flex items-start gap-2.5">
                <Lock className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Untuk menyimpan perubahan regulasi, verifikasi akses <strong>Administrator</strong> terlebih dahulu.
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

          {feedback && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[15px] ${
                feedback.ok
                  ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
                  : "border-rose-500/50 bg-rose-950/40 text-rose-200"
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {section === "form" ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {replaceOldId && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-[14px] text-amber-200">
                  Menyimpan dokumen ini akan menandai{" "}
                  <strong className="text-white">
                    {byId.get(replaceOldId)?.nomorDokumen || "regulasi lama"}
                  </strong>{" "}
                  sebagai <strong className="text-rose-300">Dicabut</strong> dan menautkannya ke dokumen pengganti ini.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="modal-reg-jenis" className="block text-[15px] font-bold text-zinc-100">
                    Jenis Dokumen
                  </label>
                  <select
                    id="modal-reg-jenis"
                    value={jenis}
                    onChange={(e) => setJenis(e.target.value as RegulationType)}
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[16px] text-white"
                  >
                    {REG_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="modal-reg-status" className="block text-[15px] font-bold text-zinc-100">
                    Status Dokumen
                  </label>
                  <select
                    id="modal-reg-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RegulationStatus)}
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[16px] text-white"
                  >
                    {REG_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="modal-reg-nomor" className="block text-[15px] font-bold text-zinc-100">
                    Nomor Dokumen *
                  </label>
                  <input
                    id="modal-reg-nomor"
                    type="text"
                    required
                    value={nomorDokumen}
                    onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                    onChange={(e) => setNomorDokumen(e.target.value)}
                    placeholder="Contoh: Kep/45/II/2026"
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white placeholder-zinc-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="modal-reg-tgl-terbit" className="block text-[15px] font-bold text-zinc-100">
                    Tanggal Terbit &amp; Efektif
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="modal-reg-tgl-terbit"
                      type="date"
                      value={tanggalTerbit}
                      onChange={(e) => {
                        setTanggalTerbit(e.target.value);
                        if (!effectiveDate) setEffectiveDate(e.target.value);
                      }}
                      className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-[15px] text-white"
                    />
                    <input
                      id="modal-reg-tgl-efektif"
                      type="date"
                      aria-label="Tanggal berlaku efektif"
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-[15px] text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="modal-reg-judul" className="block text-[15px] font-bold text-zinc-100">
                  Judul / Perihal Regulasi *
                </label>
                <input
                  id="modal-reg-judul"
                  type="text"
                  required
                  value={judul}
                  onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: Pedoman Pembinaan Profesi Elektronika..."
                  className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white placeholder-zinc-400"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="modal-reg-ringkasan" className="block text-[15px] font-bold text-zinc-100">
                  Ringkasan Isi
                </label>
                <textarea
                  id="modal-reg-ringkasan"
                  rows={3}
                  value={ringkasan}
                  onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                  onChange={(e) => setRingkasan(e.target.value)}
                  placeholder="Tuliskan poin utama atau perubahan dari regulasi sebelumnya..."
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 text-[18px] text-white placeholder-zinc-400"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="modal-reg-replace-old" className="block text-[15px] font-bold text-zinc-100">
                    Mencabut / Mengganti Regulasi Lama
                  </label>
                  <select
                    id="modal-reg-replace-old"
                    value={replaceOldId}
                    onChange={(e) => setReplaceOldId(e.target.value)}
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-[15px] text-white"
                  >
                    <option value="">-- Tidak mencabut regulasi lain --</option>
                    {regulations
                      .filter((r) => r.id !== editingId)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nomorDokumen} — {r.judul.slice(0, 40)}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="modal-reg-url" className="block text-[15px] font-bold text-zinc-100">
                    Tautan Dokumen (https://...)
                  </label>
                  <input
                    id="modal-reg-url"
                    type="url"
                    value={lampiranUrl}
                    onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                    onChange={(e) => setLampiranUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[16px] text-white placeholder-zinc-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="modal-reg-file" className="block text-[15px] font-bold text-zinc-100 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-sky-400" />
                  <span>Unggah Lampiran PDF / TXT (maks. 2 MB)</span>
                </label>
                <input
                  id="modal-reg-file"
                  type="file"
                  accept=".pdf,.txt"
                  onChange={handleAttachmentUpload}
                  className="block w-full rounded-xl border border-dashed border-zinc-600 bg-zinc-950 p-3 text-[15px] text-zinc-200 file:mr-3 file:min-h-[40px] file:rounded-lg file:border-0 file:bg-sky-600 file:px-3.5 file:text-[14px] file:font-bold file:text-white cursor-pointer"
                />
                {lampiranNama && (
                  <div className="text-[14px] text-emerald-300 font-mono">
                    Lampiran siap: {lampiranNama}
                  </div>
                )}
              </div>

              <label
                htmlFor="modal-reg-is-public"
                className="flex items-start gap-3 rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 cursor-pointer hover:border-sky-500/60"
              >
                <input
                  id="modal-reg-is-public"
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-zinc-600 bg-zinc-900 text-sky-500 accent-sky-500 cursor-pointer shrink-0"
                />
                <div className="space-y-0.5">
                  <div className="text-[15px] font-bold text-white">
                    Tandai sebagai Dokumen Umum / Publik
                  </div>
                  <p className="text-[13px] text-zinc-400 leading-snug">
                    Jika dicentang, dokumen regulasi ini akan tampil di Pustaka Regulasi Umum pada Halaman Publik (Mode Tamu) tanpa perlu login.
                  </p>
                </div>
              </label>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  id="btn-modal-save-regulation"
                  type="submit"
                  disabled={!isUnlocked || busy}
                  title={isUnlocked ? "Simpan & sinkronkan regulasi" : "Masuk sebagai Administrator untuk menyimpan"}
                  className="min-h-[54px] flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[16px] font-extrabold cursor-pointer"
                >
                  {busy
                    ? "Menyimpan..."
                    : isUnlocked
                      ? "Simpan & Sinkronkan Regulasi"
                      : "Terkunci (Masuk Administrator)"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    onClose();
                  }}
                  className="min-h-[54px] px-5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[16px] font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {regulations.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-6 text-center text-[15px] text-zinc-400">
                  Belum ada regulasi resmi tersimpan.
                </div>
              ) : (
                regulations.map((doc) => {
                  const statusClass =
                    doc.status === "Berlaku"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      : doc.status === "Revisi"
                        ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                        : "bg-rose-500/15 text-rose-300 border-rose-500/40";
                  return (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[14px]">
                          <span className="font-bold text-sky-300">{doc.jenis}</span>
                          <span className="text-zinc-600" aria-hidden="true">·</span>
                          <span className="font-mono font-bold text-white">{doc.nomorDokumen}</span>
                          <span className="text-zinc-600" aria-hidden="true">·</span>
                          <span className="font-mono text-zinc-300">v{doc.version || 1}</span>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-lg border text-[13px] font-bold ${statusClass}`}>
                          {doc.status}
                        </span>
                      </div>

                      <div className="text-[16px] font-bold text-white leading-snug">{doc.judul}</div>

                      <div className="text-[13px] text-zinc-400 font-mono tabular-nums">
                        Terbit: {doc.tanggalTerbit} · Diperbarui: {formatIndonesianTimestamp(doc.updatedAt)}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!isUnlocked}
                          onClick={() => openEdit(doc, "edit")}
                          className="min-h-[44px] px-3.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 disabled:opacity-40 disabled:cursor-not-allowed border border-sky-500/40 text-sky-200 text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                          <span>Revisi</span>
                        </button>
                        <button
                          type="button"
                          disabled={!isUnlocked}
                          onClick={() => openEdit(doc, "replace")}
                          className="min-h-[44px] px-3.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/40 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-500/40 text-amber-200 text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowRight className="w-4 h-4" />
                          <span>Ganti / Cabut</span>
                        </button>
                        <button
                          type="button"
                          disabled={!isUnlocked}
                          onClick={async () => {
                            if (!isUnlocked) {
                              onRequestUnlock();
                              return;
                            }
                            const res = await onDeleteRegulation(doc.id);
                            if (res.ok) {
                              setFeedback({ ok: true, text: `Regulasi ${doc.nomorDokumen} telah dihapus.` });
                            } else {
                              setFeedback({ ok: false, text: res.error || "Gagal menghapus regulasi." });
                            }
                          }}
                          className="min-h-[44px] px-3.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 disabled:opacity-40 disabled:cursor-not-allowed border border-rose-500/40 text-rose-200 text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
