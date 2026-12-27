import React, { useState } from "react";
import { UserProfile, authenticateUser } from "../data/users";
import { setActiveSessionCryptoPassphrase } from "../utils/localCrypto";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import {
  Shield,
  Lock,
  User,
  KeyRound,
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Clock,
} from "lucide-react";

interface LoginScreenProps {
  onLoginSuccess: (user: UserProfile, passphrase: string) => void;
  onBackToPublic?: () => void;
  lockNotice?: string | null;
}

export default function LoginScreen({
  onLoginSuccess,
  onBackToPublic,
  lockNotice,
}: LoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const finalizeLogin = (user: UserProfile, enteredPassword: string) => {
    const keyPass = enteredPassword.trim() || user.nrp;
    // Simpan passphrase kunci AES-GCM HANYA di RAM (tidak pernah ke localStorage)
    setActiveSessionCryptoPassphrase(keyPass);
    try {
      localStorage.setItem("diskomlekau_auth_user", JSON.stringify(user));
    } catch {
      // ignore
    }
    onLoginSuccess(user, keyPass);
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    const cleanUser = username.trim();
    const cleanPass = password.trim();

    if (!cleanUser || !cleanPass) {
      setError("Mohon masukkan Username dan Kata Sandi.");
      return;
    }

    setIsLoading(true);

    try {
      // 1. Verifikasi server terlebih dahulu
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: cleanUser, password: cleanPass }),
      });

      const json = await res.json();
      if (res.ok && json.success && json.user) {
        finalizeLogin(json.user, cleanPass);
        return;
      }

      // 2. Fallback autentikasi offline lokal
      const localUser = authenticateUser(cleanUser, cleanPass);
      if (localUser) {
        finalizeLogin(localUser, cleanPass);
        return;
      }

      setError(json.error || "Username atau Kata Sandi tidak cocok.");
    } catch {
      // Offline / tanpa server backend
      const localUser = authenticateUser(cleanUser, cleanPass);
      if (localUser) {
        finalizeLogin(localUser, cleanPass);
      } else {
        setError("Username atau Kata Sandi tidak cocok.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen theme-shell flex flex-col justify-between relative overflow-x-hidden font-sans pb-keyboard-safe">
      {/* Top Military Banner */}
      <header className="relative z-10 border-b theme-header px-4 sm:px-8 py-3.5 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/tni_au.svg?v=12"
              alt="Logo Swa Bhuwana Paksa TNI AU"
              className="w-11 h-12 sm:w-12 sm:h-14 object-contain shrink-0 drop-shadow-[0_2px_10px_rgba(250,204,21,0.35)]"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center gap-3 min-w-0">
              <div className="min-w-0">
                <div className="text-[13px] font-bold tracking-wide text-[var(--theme-brand-title)]">
                  TNI ANGKATAN UDARA · SWA BHUWANA PAKSA
                </div>
                <h1 className="text-[15px] sm:text-lg font-extrabold text-[var(--theme-text-primary)] leading-tight truncate">
                  SIP Korps Elektronika (Lek) TNI AU
                </h1>
              </div>

              <div
                className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-full overflow-hidden bg-[#030712] border flex items-center justify-center shadow-[0_2px_10px_rgba(250,204,21,0.28)]"
                style={{ borderColor: "var(--theme-logo-border)" }}
              >
                <img
                  src="/assets/aistudio/1794622160588_bf320b0e-picsay__1__166e4b0f.png"
                  alt="Logo Petir Korps Elektronika"
                  className="w-full h-full object-cover scale-[1.08]"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--theme-text-secondary)]">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Akses Terenkripsi AES-256</span>
            </div>
            {onBackToPublic && (
              <button
                id="btn-back-to-public"
                type="button"
                onClick={onBackToPublic}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[13px] font-bold text-[var(--theme-text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Mode Publik</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Centered Single-Account Login Card */}
      <main className="relative z-10 flex-1 max-w-lg w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col justify-center">
        <div className="bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5">
          <div className="pb-4 border-b border-[var(--theme-card-border)] text-center space-y-2">
            <div className="w-14 h-14 mx-auto rounded-2xl border border-[var(--theme-accent-border)]/60 bg-[var(--theme-accent-soft)] flex items-center justify-center">
              <Lock className="w-7 h-7 text-[var(--theme-accent-soft-text)]" />
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--theme-text-primary)]">
              Masuk Sistem Personel
            </h2>
            <p className="text-[14px] text-[var(--theme-text-muted)] leading-snug">
              Gunakan akun resmi untuk membuka data terenkripsi lokal (AES-GCM).
            </p>
          </div>

          {lockNotice && (
            <div
              role="status"
              className="p-3.5 bg-amber-950/45 border border-amber-500/45 rounded-xl text-amber-100 text-[13.5px] flex items-start gap-2.5"
            >
              <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>{lockNotice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-red-950/60 border border-red-700/70 rounded-xl text-red-100 text-[14px] flex items-start gap-2.5"
            >
              <AlertTriangle className="w-5 h-5 text-red-300 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong>Akses Ditolak:</strong> {error}
              </div>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="input-login-username"
                className="block text-[14.5px] font-bold text-[var(--theme-text-primary)] mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-[var(--theme-text-muted)]">
                  <User className="w-5 h-5" />
                </div>
                <input
                  id="input-login-username"
                  type="text"
                  autoComplete="username"
                  enterKeyHint="next"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={username}
                  onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  className="w-full min-h-[54px] pl-12 pr-4 bg-[var(--theme-inset-bg)] border-2 border-[var(--theme-card-border)] focus:border-[var(--theme-accent-border)] rounded-xl text-[17px] text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] font-medium focus:outline-none"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="input-login-password"
                className="block text-[14.5px] font-bold text-[var(--theme-text-primary)] mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-[var(--theme-text-muted)]">
                  <KeyRound className="w-5 h-5" />
                </div>
                <input
                  id="input-login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={password}
                  onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[54px] pl-12 pr-14 bg-[var(--theme-inset-bg)] border-2 border-[var(--theme-card-border)] focus:border-[var(--theme-accent-border)] rounded-xl text-[17px] text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] font-mono tabular-nums focus:outline-none"
                  required
                />
                <button
                  type="button"
                  id="btn-toggle-password-visibility"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                  className="absolute inset-y-0 right-0 min-w-[52px] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              id="btn-submit-login"
              disabled={isLoading}
              className="w-full min-h-[54px] px-5 btn-level-1 text-[16px] font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>Memverifikasi...</span>
                </div>
              ) : (
                <>
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-[var(--theme-card-border)] text-[12.5px] text-[var(--theme-text-muted)] flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-[var(--theme-accent-soft-text)] shrink-0 mt-0.5" />
            <span>
              Kunci dekripsi lokal hanya disimpan sementara di memori (RAM) dan otomatis terkunci setelah 10 menit tanpa aktivitas.
            </span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-[var(--theme-card-border)] theme-header py-4 text-center text-[13px] text-[var(--theme-text-secondary)]">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>&copy; {new Date().getFullYear()} Diskomlekau · Korps Elektronika TNI AU</span>
          <span className="opacity-80">Dokumen Internal Terbatas</span>
        </div>
      </footer>
    </div>
  );
}
