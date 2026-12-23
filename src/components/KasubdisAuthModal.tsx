import React, { useState } from "react";
import {
  Lock,
  Unlock,
  X,
  Eye,
  EyeOff,
  ShieldCheck,
  History,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import {
  LocalAuditEntry,
  formatIndonesianTimestamp,
  purgePwaCachesAndServiceWorker,
} from "../utils/localHubDb";

interface KasubdisAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  isUnlocked: boolean;
  isLocalFallback?: boolean;
  actor: string;
  expiresAt: string | null;
  auditLog: LocalAuditEntry[];
  redirectLabel?: string | null;
  onUnlockSuccess?: () => void;
  onUnlock: (password: string) => Promise<{ ok: boolean; error?: string; isLocalFallback?: boolean }>;
  onLock: () => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
}

export default function KasubdisAuthModal({
  isOpen,
  onClose,
  isUnlocked,
  isLocalFallback = false,
  actor,
  expiresAt,
  auditLog,
  redirectLabel,
  onUnlockSuccess,
  onUnlock,
  onLock,
  onChangePassword,
}: KasubdisAuthModalProps) {
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"status" | "audit" | "password">("status");

  const [currPass, setCurrPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [passFeedback, setPassFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [swFeedback, setSwFeedback] = useState<string | null>(null);
  const [purgingSw, setPurgingSw] = useState(false);

  if (!isOpen) return null;

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = password.trim();
    if (!cleaned) {
      setErrorMsg("Masukkan password Administrator.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await onUnlock(cleaned);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Password tidak sesuai.");
      return;
    }
    setPassword("");
    setActiveView("status");
    if (onUnlockSuccess) {
      onUnlockSuccess();
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassFeedback(null);
    if (!currPass || newPass.trim().length < 3) {
      setPassFeedback({ ok: false, text: "Password baru minimal 3 karakter." });
      return;
    }
    setBusy(true);
    const res = await onChangePassword(currPass, newPass.trim());
    setBusy(false);
    if (!res.ok) {
      setPassFeedback({ ok: false, text: res.error || "Gagal memperbarui password." });
      return;
    }
    setCurrPass("");
    setNewPass("");
    setPassFeedback({ ok: true, text: res.message || "Password diperbarui." });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kasubdis-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4 bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 ${
                isUnlocked
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-300"
              }`}
            >
              {isUnlocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 id="kasubdis-modal-title" className="text-[18px] font-extrabold text-white leading-tight truncate">
                Akses Administrator
              </h2>
              <p className="text-[14px] text-zinc-300">
                {isUnlocked
                  ? isLocalFallback
                    ? "Mode Tulis Aktif · Mode Lokal (API 404 fallback)"
                    : "Mode Tulis Aktif · Terverifikasi"
                  : "Masukkan password khusus Administrator untuk mengaktifkan akses tulis."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela akses"
            className="min-h-[52px] min-w-[52px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {!isUnlocked ? (
            <form onSubmit={handleUnlockSubmit} className="space-y-4">
              <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 text-[15px] text-zinc-200 leading-relaxed space-y-2">
                <p>
                  Secara bawaan, seluruh pengguna hanya dapat melihat data, Kaporlap, dan regulasi. Masukkan password khusus{" "}
                  <strong className="text-sky-300">Administrator</strong> untuk mengaktifkan akses tulis.
                </p>
                {redirectLabel && (
                  <p className="text-[14px] text-amber-300 font-semibold">
                    Setelah terverifikasi, Anda akan langsung diarahkan ke: {redirectLabel}.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="kasubdis-password-input" className="block text-[15px] font-bold text-zinc-100">
                  Password Administrator
                </label>
                <div className="relative flex min-w-0 items-center rounded-xl border-2 border-sky-500/70 bg-zinc-950 px-3 focus-within:border-sky-400">
                  <input
                    id="kasubdis-password-input"
                    type={showPass ? "text" : "password"}
                    value={password}
                    onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Masukkan password akses..."
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="min-h-[54px] w-full min-w-0 bg-transparent text-[18px] font-semibold text-white placeholder-zinc-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? "Sembunyikan password" : "Tampilkan password"}
                    className="min-h-[44px] min-w-[44px] shrink-0 rounded-lg text-zinc-300 hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-[15px] text-rose-200">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  id="btn-submit-kasubdis-unlock"
                  type="submit"
                  disabled={busy}
                  className="min-h-[52px] flex-1 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[16px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Unlock className="w-5 h-5" />
                  <span>{busy ? "Memverifikasi..." : "Buka Akses Tulis"}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[52px] px-5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[16px] font-bold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Sub-navigasi */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveView("status")}
                  className={`min-h-[48px] px-4 rounded-xl text-[15px] font-bold flex items-center gap-2 cursor-pointer ${
                    activeView === "status"
                      ? "bg-emerald-600 text-white"
                      : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Status Sesi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("audit")}
                  className={`min-h-[48px] px-4 rounded-xl text-[15px] font-bold flex items-center gap-2 cursor-pointer ${
                    activeView === "audit"
                      ? "bg-sky-600 text-white"
                      : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  <History className="w-4 h-4" />
                  <span>Log Audit ({auditLog.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("password")}
                  className={`min-h-[48px] px-4 rounded-xl text-[15px] font-bold flex items-center gap-2 cursor-pointer ${
                    activeView === "password"
                      ? "bg-sky-600 text-white"
                      : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Ubah Password</span>
                </button>
              </div>

              {activeView === "status" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-2 text-[15px]">
                    <div className="font-extrabold text-emerald-300 text-[16px]">
                      Akses Tulis Aktif: {actor}
                    </div>
                    {isLocalFallback && (
                      <div className="inline-flex items-center rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[13px] font-semibold text-amber-200">
                        Mode Lokal (API 404 fallback)
                      </div>
                    )}
                    <p className="text-zinc-200 leading-relaxed">
                      Anda dapat memperbarui Master Perwira/Bintara/Tamtama, menambah/mengubah personel, mengedit ukuran Kaporlap, mengelola Regulasi, serta melakukan Restore Backup.
                    </p>
                    <p className="text-[14px] text-zinc-300 font-mono tabular-nums">
                      Otomatis terkunci saat aplikasi ditutup atau idle 15 menit
                      {expiresAt ? ` · Batas sesi: ${formatIndonesianTimestamp(expiresAt)}` : ""}
                    </p>
                  </div>

                  <button
                    id="btn-lock-kasubdis-now"
                    type="button"
                    onClick={async () => {
                      await onLock();
                      onClose();
                    }}
                    className="w-full min-h-[54px] rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[16px] font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-5 h-5" />
                    <span>Kunci Kembali</span>
                  </button>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 space-y-2.5">
                    <div className="text-[14px] font-bold text-zinc-200">
                      Diagnostik PWA / Cache Deploy
                    </div>
                    <p className="text-[13px] text-zinc-400 leading-relaxed">
                      Bersihkan cache aplikasi dan unregister Service Worker lama setelah pembaruan di Vercel (data IndexedDB tetap aman).
                    </p>
                    <button
                      id="btn-kasubdis-reset-cache-sw"
                      type="button"
                      disabled={purgingSw}
                      onClick={async () => {
                        setPurgingSw(true);
                        const res = await purgePwaCachesAndServiceWorker();
                        setPurgingSw(false);
                        setSwFeedback(
                          `Cache dibersihkan (${res.clearedCaches} cache, ${res.unregisteredSW} SW). Memuat ulang...`
                        );
                        window.setTimeout(() => window.location.reload(), 900);
                      }}
                      className="min-h-[48px] px-4 rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 text-sky-200 text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${purgingSw ? "animate-spin" : ""}`} />
                      <span>{purgingSw ? "Membersihkan Cache & SW..." : "Reset Cache & SW"}</span>
                    </button>
                    {swFeedback && (
                      <div className="text-[13px] text-emerald-300 font-semibold">{swFeedback}</div>
                    )}
                  </div>
                </div>
              )}

              {activeView === "audit" && (
                <div className="space-y-2 max-h-[52vh] overflow-y-auto pr-1">
                  {auditLog.length === 0 ? (
                    <div className="p-6 text-center text-zinc-400 text-[15px] rounded-xl border border-zinc-800 bg-zinc-950">
                      Belum ada riwayat perubahan tercatat.
                    </div>
                  ) : (
                    auditLog.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 space-y-1 text-[14px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-sky-300">
                            {entry.category} · {entry.action}
                          </span>
                          <span className="font-mono text-zinc-400 tabular-nums text-[13px]">
                            {formatIndonesianTimestamp(entry.timestamp)}
                          </span>
                        </div>
                        <p className="text-zinc-100 leading-snug">{entry.summary}</p>
                        <div className="text-[13px] text-zinc-400 font-mono">
                          ID: {entry.targetId} · Aktor: {entry.actor}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeView === "password" && (
                <form onSubmit={handlePasswordChange} className="space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="curr-pass-input" className="block text-[15px] font-bold text-zinc-200">
                      Password Lama
                    </label>
                    <input
                      id="curr-pass-input"
                      type="password"
                      value={currPass}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onChange={(e) => setCurrPass(e.target.value)}
                      className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="new-pass-input" className="block text-[15px] font-bold text-zinc-200">
                      Password Baru (minimal 3 karakter)
                    </label>
                    <input
                      id="new-pass-input"
                      type="password"
                      value={newPass}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-[18px] text-white"
                    />
                  </div>
                  {passFeedback && (
                    <div
                      className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[14px] ${
                        passFeedback.ok
                          ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                          : "border-rose-500/40 bg-rose-950/30 text-rose-200"
                      }`}
                    >
                      {passFeedback.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                      <span>{passFeedback.text}</span>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[52px] px-5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[15px] font-bold cursor-pointer"
                  >
                    {busy ? "Menyimpan..." : "Simpan Password Baru"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
