import React, { useState } from "react";
import { Download, Share2, PlusSquare, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // If already running as an installed standalone PWA, hide
  if (isInstalled) {
    return null;
  }

  // Chromium / Android / Desktop flow
  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-level-1 text-white text-xs font-bold transition-all cursor-pointer"
        title="Instal aplikasi ke Desktop/HP untuk akses offline lebih cepat"
      >
        <Download className="w-3.5 h-3.5 text-blue-300" />
        <span>Instal Aplikasi</span>
      </button>
    );
  }

  // iOS Safari flow
  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg btn-level-1 text-white text-xs font-bold transition cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-blue-300" />
          <span className="hidden sm:inline">Instal di iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-xl bg-zinc-900 border border-zinc-700 p-6 shadow-2xl text-zinc-100">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <h3 className="text-sm font-black uppercase text-white flex items-center gap-2">
                  <Download className="w-4 h-4 text-blue-400" />
                  Instal di iPhone / iPad
                </h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-xs text-zinc-300 leading-relaxed">
                Untuk menggunakan aplikasi ini secara offline tanpa internet:
              </p>
              <ol className="mt-3 space-y-2 text-xs text-zinc-300 list-decimal list-inside">
                <li className="flex items-start gap-2">
                  <Share2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>Tekan tombol <strong>Bagikan (Share)</strong> pada bilah Safari.</span>
                </li>
                <li className="flex items-start gap-2">
                  <PlusSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>Gulir dan pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</span>
                </li>
              </ol>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg btn-level-2-active py-2 text-xs font-bold text-white transition cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
