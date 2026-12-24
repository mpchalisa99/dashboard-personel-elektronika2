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
  LogOut,
  Mail,
  UserCheck,
  FolderOpen,
  Link2,
  Trash2,
  RotateCcw,
  Copy,
  Code2,
} from "lucide-react";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import {
  LocalAuditEntry,
  formatIndonesianTimestamp,
  purgePwaCachesAndServiceWorker,
} from "../utils/localHubDb";
import {
  APPS_SCRIPT_DOPOST_SNIPPET,
  DEFAULT_APPS_SCRIPT_BRIDGE_URL,
  DEFAULT_DRIVE_FOLDER_ID,
  getStoredAppsScriptUrl,
  getStoredDriveFolderId,
  resetDriveConnectionDefaults,
  setStoredAppsScriptUrl,
  setStoredDriveFolderId,
} from "../utils/googleDriveVault";
import type { FirebaseAdminVerification } from "../firebase";

interface KasubdisAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  isUnlocked: boolean;
  isLocalFallback?: boolean;
  firebaseAuthConfigured?: boolean;
  firebaseAuthLoading?: boolean;
  firebaseAdmin?: FirebaseAdminVerification;
  actor: string;
  expiresAt: string | null;
  auditLog: LocalAuditEntry[];
  redirectLabel?: string | null;
  onUnlockSuccess?: () => void;
  onSignInGoogle?: () => Promise<{ ok: boolean; error?: string }>;
  onSignInEmail?: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSignOutFirebase?: () => Promise<void>;
  onUnlock: (password: string) => Promise<{ ok: boolean; error?: string; isLocalFallback?: boolean }>;
  onLock: (alsoSignOutFirebase?: boolean) => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onSyncDriveNow?: () => Promise<void> | void;
  onPurgeLocalCache?: () => Promise<void> | void;
  isDriveSyncing?: boolean;
}

export default function KasubdisAuthModal({
  isOpen,
  onClose,
  isUnlocked,
  isLocalFallback = false,
  firebaseAuthConfigured = false,
  firebaseAuthLoading = false,
  firebaseAdmin,
  actor,
  expiresAt,
  auditLog,
  redirectLabel,
  onUnlockSuccess,
  onSignInGoogle,
  onSignInEmail,
  onSignOutFirebase,
  onUnlock,
  onLock,
  onChangePassword,
  onSyncDriveNow,
  onPurgeLocalCache,
  isDriveSyncing = false,
}: KasubdisAuthModalProps) {
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fbBusy, setFbBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fbError, setFbError] = useState<string | null>(null);
  const [showEmailLogin, setShowEmailLogin] = useState(false);
  const [fbEmail, setFbEmail] = useState("");
  const [fbPassword, setFbPassword] = useState("");
  const [activeView, setActiveView] = useState<"status" | "drive" | "audit" | "password">("status");

  const [driveFolderInput, setDriveFolderInput] = useState<string>(() => getStoredDriveFolderId());
  const [appsScriptUrlInput, setAppsScriptUrlInput] = useState<string>(() => getStoredAppsScriptUrl());
  const [driveSavedNotice, setDriveSavedNotice] = useState<string | null>(null);
  const [confirmPurgeLocal, setConfirmPurgeLocal] = useState(false);

  const [currPass, setCurrPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [passFeedback, setPassFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [swFeedback, setSwFeedback] = useState<string | null>(null);
  const [purgingSw, setPurgingSw] = useState(false);

  if (!isOpen) return null;

  const isFirebaseAdminVerified = !firebaseAuthConfigured || Boolean(firebaseAdmin?.isVerifiedAdmin);

  const handleGoogleSignIn = async () => {
    if (!onSignInGoogle) return;
    setFbBusy(true);
    setFbError(null);
    setErrorMsg(null);
    const res = await onSignInGoogle();
    setFbBusy(false);
    if (!res.ok) {
      setFbError(res.error || "Gagal memverifikasi akun Google Administrator.");
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSignInEmail) return;
    setFbBusy(true);
    setFbError(null);
    setErrorMsg(null);
    const res = await onSignInEmail(fbEmail, fbPassword);
    setFbBusy(false);
    if (!res.ok) {
      setFbError(res.error || "Gagal masuk dengan email & password Firebase.");
      return;
    }
    setFbPassword("");
    setShowEmailLogin(false);
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (firebaseAuthConfigured && !isFirebaseAdminVerified) {
      setErrorMsg("Selesaikan Langkah 1: Masuk dengan akun Firebase Administrator yang sah terlebih dahulu.");
      return;
    }
    const cleaned = password.trim();
    if (!cleaned) {
      setErrorMsg("Masukkan kode konfirmasi Administrator.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await onUnlock(cleaned);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Kode konfirmasi tidak sesuai.");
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
                Otorisasi Mode Administrator
              </h2>
              <p className="text-[14px] text-zinc-300">
                {isUnlocked
                  ? "Administrator Aktif · Akses Tulis & Sinkronisasi Terverifikasi"
                  : "Saat ini Mode Baca · Verifikasi akun Admin untuk mengaktifkan akses tulis."}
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
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 text-[14.5px] text-zinc-200 leading-relaxed space-y-2">
                <p>
                  Pengguna umum berada pada <strong className="text-sky-300">Mode Baca (View-Only)</strong> untuk menjaga keutuhan data. Hanya akun{" "}
                  <strong className="text-emerald-300">Administrator</strong> terverifikasi yang dapat mengubah data personel, Kaporlap, regulasi, atau menjalankan Smart Auto-Upload.
                </p>
                {redirectLabel && (
                  <p className="text-[14px] text-amber-300 font-semibold">
                    Setelah terverifikasi, Anda akan langsung diarahkan ke: {redirectLabel}.
                  </p>
                )}
              </div>

              {/* Langkah 1: Verifikasi Firebase Authentication (Saat VITE_FIREBASE_API_KEY aktif) */}
              {firebaseAuthConfigured ? (
                <div className="rounded-xl border border-sky-500/35 bg-zinc-950 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-5 h-5 text-sky-400 shrink-0" />
                      <span className="text-[15px] font-extrabold text-white">
                        Langkah 1: Verifikasi Akun Firebase Auth
                      </span>
                    </div>
                    {firebaseAuthLoading ? (
                      <span className="text-[12px] font-mono text-sky-300">Memeriksa sesi...</span>
                    ) : isFirebaseAdminVerified ? (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[12px] font-bold">
                        Terverifikasi Admin
                      </span>
                    ) : firebaseAdmin?.isSignedIn ? (
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[12px] font-bold">
                        Akun Mode Baca
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 text-[12px] font-bold">
                        Belum Masuk
                      </span>
                    )}
                  </div>

                  {firebaseAdmin?.isSignedIn ? (
                    <div className="space-y-2.5">
                      <div
                        className={`rounded-xl border p-3 text-[13.5px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          isFirebaseAdminVerified
                            ? "border-emerald-500/40 bg-emerald-950/25 text-emerald-200"
                            : "border-amber-500/40 bg-amber-950/25 text-amber-100"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">
                            {firebaseAdmin.email || firebaseAdmin.displayName || firebaseAdmin.uid}
                          </div>
                          <div className="text-[12.5px] opacity-90">
                            {isFirebaseAdminVerified
                              ? `Hak Admin sah (${firebaseAdmin.source === "claims" ? "Custom Claims" : firebaseAdmin.source === "allowlist" ? "Daftar Admin Resmi" : "Firestore Admin"}). Lanjutkan ke Langkah 2.`
                              : firebaseAdmin.reason ||
                                "Akun ini hanya memiliki akses Mode Baca."}
                          </div>
                        </div>
                        {onSignOutFirebase && (
                          <button
                            type="button"
                            onClick={() => void onSignOutFirebase()}
                            className="min-h-[40px] px-3 rounded-lg border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[13px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>Ganti Akun</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          id="btn-firebase-google-signin"
                          type="button"
                          disabled={fbBusy}
                          onClick={() => void handleGoogleSignIn()}
                          className="min-h-[48px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[14px] font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>{fbBusy ? "Memproses..." : "Masuk Admin (Google)"}</span>
                        </button>
                        <button
                          id="btn-toggle-firebase-email"
                          type="button"
                          onClick={() => setShowEmailLogin((v) => !v)}
                          className="min-h-[48px] px-4 rounded-xl border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 text-[14px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Mail className="w-4 h-4 shrink-0" />
                          <span>{showEmailLogin ? "Tutup Form Email" : "Masuk Email & Password"}</span>
                        </button>
                      </div>

                      {showEmailLogin && (
                        <form onSubmit={handleEmailSignIn} className="space-y-2.5 pt-2 border-t border-zinc-800">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              id="firebase-admin-email"
                              type="email"
                              required
                              value={fbEmail}
                              onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                              onChange={(e) => setFbEmail(e.target.value)}
                              placeholder="Email Administrator..."
                              className="min-h-[48px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-[15px] text-white"
                            />
                            <input
                              id="firebase-admin-password"
                              type="password"
                              required
                              value={fbPassword}
                              onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                              onChange={(e) => setFbPassword(e.target.value)}
                              placeholder="Password Firebase..."
                              className="min-h-[48px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-[15px] text-white"
                            />
                          </div>
                          <button
                            id="btn-submit-firebase-email"
                            type="submit"
                            disabled={fbBusy}
                            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[14px] font-bold cursor-pointer"
                          >
                            {fbBusy ? "Memverifikasi Firebase..." : "Verifikasi Akun Email Firebase"}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {fbError && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-500/45 bg-amber-950/30 px-3.5 py-2.5 text-[13.5px] text-amber-100">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <span>{fbError}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 px-4 py-2.5 text-[13px] text-sky-200">
                  Mode Lokal Preview: kunci Firebase Web belum terkonfigurasi di lingkungan ini, sehingga verifikasi sesi tulis menggunakan penjaga konfirmasi lokal.
                </div>
              )}

              {/* Langkah 2: Guard Konfirmasi Sesi Lokal Anti-Salah Klik */}
              <form onSubmit={handleUnlockSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="kasubdis-password-input" className="block text-[15px] font-bold text-zinc-100">
                    {firebaseAuthConfigured
                      ? "Langkah 2: Konfirmasi Sesi Tulis (Anti-Salah Klik)"
                      : "Konfirmasi Sesi Administrator"}
                  </label>
                  <div className="relative flex min-w-0 items-center rounded-xl border-2 border-sky-500/70 bg-zinc-950 px-3 focus-within:border-sky-400">
                    <input
                      id="kasubdis-password-input"
                      type={showPass ? "text" : "password"}
                      value={password}
                      disabled={firebaseAuthConfigured && !isFirebaseAdminVerified}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder={
                        firebaseAuthConfigured && !isFirebaseAdminVerified
                          ? "Selesaikan Langkah 1 terlebih dahulu..."
                          : "Masukkan kode konfirmasi sesi..."
                      }
                      autoComplete="current-password"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="min-h-[54px] w-full min-w-0 bg-transparent text-[18px] font-semibold text-white placeholder-zinc-400 focus:outline-none disabled:opacity-50"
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
                    disabled={busy || (firebaseAuthConfigured && !isFirebaseAdminVerified)}
                    className="min-h-[52px] flex-1 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-[16px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Unlock className="w-5 h-5" />
                    <span>{busy ? "Memverifikasi..." : "Aktifkan Mode Administrator"}</span>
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
            </div>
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
                  id="tab-admin-drive-settings"
                  type="button"
                  onClick={() => {
                    setDriveFolderInput(getStoredDriveFolderId());
                    setAppsScriptUrlInput(getStoredAppsScriptUrl());
                    setDriveSavedNotice(null);
                    setActiveView("drive");
                  }}
                  className={`min-h-[48px] px-4 rounded-xl text-[15px] font-bold flex items-center gap-2 cursor-pointer ${
                    activeView === "drive"
                      ? "bg-sky-600 text-white"
                      : "bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Pengaturan Drive</span>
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

              {activeView === "drive" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-sky-500/35 bg-zinc-950 p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Link2 className="w-4 h-4 text-sky-400 shrink-0" />
                        <h3 className="text-[15px] font-extrabold text-white">
                          Koneksi Auto-Sync Google Drive (Apps Script Web App)
                        </h3>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="admin-drive-folder-id" className="block text-[13.5px] font-bold text-zinc-200">
                        Folder ID Google Drive
                      </label>
                      <input
                        id="admin-drive-folder-id"
                        type="text"
                        value={driveFolderInput}
                        onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                        onChange={(e) => {
                          setDriveFolderInput(e.target.value);
                          setDriveSavedNotice(null);
                        }}
                        placeholder={DEFAULT_DRIVE_FOLDER_ID}
                        className="w-full min-h-[48px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-[14px] font-mono text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="admin-apps-script-url" className="block text-[13.5px] font-bold text-zinc-200">
                        URL Jembatan Apps Script (/exec)
                      </label>
                      <input
                        id="admin-apps-script-url"
                        type="url"
                        value={appsScriptUrlInput}
                        onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                        onChange={(e) => {
                          setAppsScriptUrlInput(e.target.value);
                          setDriveSavedNotice(null);
                        }}
                        placeholder={DEFAULT_APPS_SCRIPT_BRIDGE_URL}
                        className="w-full min-h-[48px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-[13.5px] font-mono text-white"
                      />
                      <p className="text-[12px] text-zinc-400 leading-relaxed">
                        Aplikasi mengunduh hanya file baru atau yang waktu modifikasinya berubah dibanding cache IndexedDB. Passphrase file <code className="text-sky-300">.lekenc</code> tidak pernah disimpan.
                      </p>
                    </div>

                    {driveSavedNotice && (
                      <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2 text-[13px] font-semibold text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                        <span>{driveSavedNotice}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2.5 pt-1">
                      <button
                        id="btn-save-drive-bridge-config"
                        type="button"
                        onClick={() => {
                          setStoredDriveFolderId(driveFolderInput);
                          setStoredAppsScriptUrl(appsScriptUrlInput);
                          setDriveSavedNotice("Pengaturan Folder ID & URL Jembatan Apps Script tersimpan.");
                        }}
                        className="min-h-[46px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[14px] font-extrabold cursor-pointer"
                      >
                        Simpan Pengaturan
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          resetDriveConnectionDefaults();
                          setDriveFolderInput(DEFAULT_DRIVE_FOLDER_ID);
                          setAppsScriptUrlInput(DEFAULT_APPS_SCRIPT_BRIDGE_URL);
                          setDriveSavedNotice("Dikembalikan ke URL & Folder ID default resmi.");
                        }}
                        className="min-h-[46px] px-4 rounded-xl border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[14px] font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Reset Default</span>
                      </button>

                      {onSyncDriveNow && (
                        <button
                          id="btn-admin-sync-drive-now"
                          type="button"
                          disabled={isDriveSyncing}
                          onClick={() => {
                            setStoredDriveFolderId(driveFolderInput);
                            setStoredAppsScriptUrl(appsScriptUrlInput);
                            void onSyncDriveNow();
                            onClose();
                          }}
                          className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[14px] font-extrabold flex items-center gap-2 cursor-pointer"
                        >
                          <RefreshCw className={`w-4 h-4 ${isDriveSyncing ? "animate-spin" : ""}`} />
                          <span>{isDriveSyncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Kode Referensi doPost(e) Apps Script */}
                  <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Code2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-[13.5px] font-extrabold text-white">
                          Kode Backend Google Apps Script (doPost)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(APPS_SCRIPT_DOPOST_SNIPPET);
                            setDriveSavedNotice("Kode doPost(e) disalin ke clipboard.");
                          } catch {
                            setDriveSavedNotice("Salin manual kode doPost(e) dari kotak di bawah.");
                          }
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sky-300 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin doPost(e)</span>
                      </button>
                    </div>
                    <pre className="max-h-44 overflow-auto rounded-lg border border-zinc-800 bg-black/60 p-3 text-[11.5px] font-mono text-emerald-200 leading-relaxed select-all">
                      {APPS_SCRIPT_DOPOST_SNIPPET}
                    </pre>
                    <p className="text-[12px] text-amber-200/90 leading-relaxed">
                      <strong>Penting:</strong> Setelah memperbarui kode di Apps Script, wajib pilih{" "}
                      <span className="font-mono text-white">Deploy &rarr; Manage deployments &rarr; Edit &rarr; Version: New version &rarr; Deploy</span>.
                    </p>
                  </div>

                  {onPurgeLocalCache && (
                    <div className="rounded-xl border border-rose-500/35 bg-rose-950/15 p-4 space-y-3">
                      <div className="space-y-1">
                        <div className="text-[14.5px] font-extrabold text-rose-200">
                          Kosongkan Cache Lokal (1-Klik Reset HP)
                        </div>
                        <p className="text-[13px] text-zinc-300 leading-relaxed">
                          Menghapus seluruh data personel, regulasi, Kaporlap, dan catatan sinkronisasi di IndexedDB agar memori perangkat kembali bersih (0 data).
                        </p>
                      </div>

                      {!confirmPurgeLocal ? (
                        <button
                          id="btn-admin-purge-local-cache"
                          type="button"
                          onClick={() => setConfirmPurgeLocal(true)}
                          className="min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[14px] font-extrabold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Kosongkan Cache Lokal</span>
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            id="btn-admin-confirm-purge-local"
                            type="button"
                            onClick={async () => {
                              setConfirmPurgeLocal(false);
                              await onPurgeLocalCache();
                              onClose();
                            }}
                            className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[13.5px] font-extrabold cursor-pointer"
                          >
                            Ya, Kosongkan Sekarang
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmPurgeLocal(false)}
                            className="min-h-[44px] px-4 rounded-xl border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[13.5px] font-bold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeView === "status" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-2 text-[15px]">
                    <div className="font-extrabold text-emerald-300 text-[16px]">
                      Administrator Aktif: {actor}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {firebaseAdmin?.isVerifiedAdmin && (
                        <span className="inline-flex items-center rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 text-[12.5px] font-semibold text-emerald-200">
                          Firebase Auth: {firebaseAdmin.email || firebaseAdmin.uid}
                        </span>
                      )}
                      {isLocalFallback && (
                        <span className="inline-flex items-center rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[12.5px] font-semibold text-amber-200">
                          Guard Lokal Aktif
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-200 leading-relaxed">
                      Anda dapat memperbarui Master Perwira/Bintara/Tamtama, mengedit personel, mengelola Kaporlap &amp; Regulasi, menjalankan Smart Auto-Upload, serta mengecek anomali data.
                    </p>
                    <p className="text-[14px] text-zinc-300 font-mono tabular-nums">
                      Otomatis terkunci saat tab ditutup atau idle 30 menit (diperpanjang saat aktif)
                      {expiresAt ? ` · Batas sesi: ${formatIndonesianTimestamp(expiresAt)}` : ""}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      id="btn-lock-kasubdis-now"
                      type="button"
                      onClick={async () => {
                        await onLock(true);
                        onClose();
                      }}
                      className="min-h-[54px] rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[15px] font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-5 h-5" />
                      <span>Keluar / Kunci</span>
                    </button>

                    <button
                      id="btn-lock-session-only"
                      type="button"
                      onClick={async () => {
                        await onLock(false);
                        onClose();
                      }}
                      className="min-h-[54px] rounded-xl border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Kunci Sesi ke Mode Baca</span>
                    </button>
                  </div>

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
