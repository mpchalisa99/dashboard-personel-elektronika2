import React, { useState } from "react";
import { MILITARY_USERS, UserProfile, authenticateUser } from "../data/users";
import { LogoElektronika } from "./LogoElektronika";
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
  ShieldCheck,
  Radio,
  Cpu,
  Server,
  Zap,
} from "lucide-react";

interface LoginScreenProps {
  onLoginSuccess: (user: UserProfile) => void;
}

export default function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (!username.trim() || !password.trim()) {
      setError("Mohon masukkan Akun Jabatan dan Password (NRP).");
      return;
    }

    setIsLoading(true);

    try {
      // 1. Try server verification first
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password: password.trim() }),
      });

      const json = await res.json();
      if (res.ok && json.success && json.user) {
        localStorage.setItem("diskomlekau_auth_user", JSON.stringify(json.user));
        onLoginSuccess(json.user);
        return;
      }

      // 2. Client-side fallback authentication
      const localUser = authenticateUser(username, password);
      if (localUser) {
        localStorage.setItem("diskomlekau_auth_user", JSON.stringify(localUser));
        onLoginSuccess(localUser);
        return;
      }

      setError(json.error || "Akun Jabatan atau Password (NRP) tidak cocok. Pastikan NRP 6-digit sesuai.");
    } catch {
      // Offline / fallback verification
      const localUser = authenticateUser(username, password);
      if (localUser) {
        localStorage.setItem("diskomlekau_auth_user", JSON.stringify(localUser));
        onLoginSuccess(localUser);
      } else {
        setError("Kombinasi Akun Jabatan dan Sandi (NRP) tidak cocok.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectUser = (u: UserProfile, autoSubmit = false) => {
    setUsername(u.username);
    setError(null);

    if (autoSubmit) {
      setPassword(u.nrp);
      setIsLoading(true);
      setTimeout(() => {
        localStorage.setItem("diskomlekau_auth_user", JSON.stringify(u));
        onLoginSuccess(u);
      }, 250);
    } else {
      setPassword("");
      const passEl = document.getElementById("input-login-password");
      if (passEl) passEl.focus();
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
                  Dinas Komunikasi dan Elektronika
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

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 text-[14px] text-[var(--theme-text-secondary)]">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Akses Dinas</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex flex-col justify-center">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-start">
          {/* Left Column: Login Card */}
          <div className="md:col-span-5 flex flex-col justify-center">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl p-5 sm:p-7">
              <div className="pb-4 border-b border-zinc-800">
                <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2.5">
                  <Lock className="w-6 h-6 text-sky-400" />
                  <span>Masuk Sistem Personel</span>
                </h2>
                <p className="text-[15px] text-zinc-300 mt-1.5 leading-snug">
                  Gunakan Akun Jabatan &amp; Kata Sandi NRP yang terdaftar.
                </p>
              </div>

              {error && (
                <div className="mt-4 p-4 bg-red-950/60 border border-red-700/70 rounded-xl text-red-100 text-[15px] flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-red-300 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <strong>Akses Ditolak:</strong> {error}
                  </div>
                </div>
              )}

              <form onSubmit={handleLogin} className="mt-5 space-y-5">
                <div>
                  <label htmlFor="input-login-username" className="block text-[16px] font-bold text-white mb-2">
                    Akun Jabatan / Username
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-zinc-400">
                      <User className="w-5 h-5" />
                    </div>
                    <input
                      id="input-login-username"
                      type="text"
                      enterKeyHint="next"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={username}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Contoh: kadiskomlekau"
                      className="w-full min-h-[56px] pl-12 pr-4 bg-zinc-950 border-2 border-zinc-700 focus:border-sky-400 rounded-xl text-[18px] text-white placeholder-zinc-400 font-medium"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="input-login-password" className="block text-[16px] font-bold text-white mb-2">
                    Kata Sandi (NRP 6 Digit)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-zinc-400">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <input
                      id="input-login-password"
                      type={showPassword ? "text" : "password"}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      value={password}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan 6 digit NRP"
                      className="w-full min-h-[56px] pl-12 pr-14 bg-zinc-950 border-2 border-zinc-700 focus:border-sky-400 rounded-xl text-[18px] text-white placeholder-zinc-400 font-mono tabular-nums"
                      required
                    />
                    <button
                      type="button"
                      id="btn-toggle-password-visibility"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                      className="absolute inset-y-0 right-0 min-w-[52px] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  id="btn-submit-login"
                  disabled={isLoading}
                  className="w-full min-h-[56px] px-5 btn-level-1 text-[17px] font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2 text-white">
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Memverifikasi...</span>
                    </div>
                  ) : (
                    <>
                      <span>Masuk ke Dashboard</span>
                      <ArrowRight className="w-5 h-5 text-blue-200" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-5 pt-4 border-t border-zinc-800 text-[14px] text-zinc-300 flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-sky-400 shrink-0" />
                <span>Otorisasi internal Diskomlekau TNI AU.</span>
              </div>
            </div>
          </div>

          {/* Right Column: 6 Registered Military Accounts Roster */}
          <div className="md:col-span-7 flex flex-col justify-center space-y-4">
            <div>
              <h3 className="text-xl sm:text-2xl font-extrabold text-white">
                6 Akun Pejabat Resmi
              </h3>
              <p className="text-[15px] text-zinc-300 mt-1">
                Ketuk pejabat untuk mengisi akun otomatis pada formulir masuk.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {MILITARY_USERS.map((user) => {
                const isAvionik = user.spesialisasi === "Avionik";
                const isRadar = user.spesialisasi === "Radar";

                const textColor = isAvionik
                  ? "text-sky-300"
                  : isRadar
                  ? "text-amber-300"
                  : "text-emerald-300";

                const IconComponent = isAvionik ? Cpu : isRadar ? Radio : Server;

                return (
                  <div
                    key={user.id}
                    className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-lg"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[14px] font-semibold">
                        <span className="text-zinc-300 font-mono tabular-nums">
                          {user.no}. {user.jabatan}
                        </span>
                        <span className={`flex items-center gap-1 shrink-0 ${textColor}`}>
                          <IconComponent className="w-4 h-4" />
                          {user.spesialisasi}
                        </span>
                      </div>

                      <div className="text-[17px] font-extrabold text-white leading-snug">
                        {user.pangkatNama}
                      </div>

                      <div className="text-[14px] font-mono text-zinc-300 tabular-nums">
                        Akun: <span className="text-sky-300 font-semibold">{user.username}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-zinc-800">
                      <button
                        type="button"
                        id={`btn-select-user-${user.id}`}
                        onClick={() => handleSelectUser(user, false)}
                        className="min-h-[52px] px-3 btn-level-3-inactive text-[15px] font-bold cursor-pointer"
                      >
                        Pilih Akun
                      </button>
                      <button
                        type="button"
                        id={`btn-login-instant-${user.id}`}
                        onClick={() => handleSelectUser(user, true)}
                        className="min-h-[52px] px-3 btn-level-2-active text-[15px] font-bold cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>Masuk</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl text-[15px] text-zinc-200 flex items-start gap-2.5">
              <Zap className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Panduan:</strong> Masukkan Akun Jabatan (contoh: <code className="text-sky-300 font-mono">kadiskomlekau</code>) dan Kata Sandi berupa 6 digit NRP pejabat.
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-zinc-800 bg-zinc-950 py-5 text-center text-[14px] text-zinc-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>&copy; {new Date().getFullYear()} Diskomlekau · Korps Elektronika TNI AU</span>
          <span className="text-zinc-400">Dokumen Internal Terbatas</span>
        </div>
      </footer>
    </div>
  );
}
