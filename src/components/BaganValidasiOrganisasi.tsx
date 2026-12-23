import React, { useState, useMemo } from "react";
import { Personnel } from "../mockData";
import {
  Shield,
  Layers,
  Award,
  ChevronRight,
  X,
  Printer,
  Users,
  Building2,
  Radio,
  Plane,
  Crosshair,
  BookOpen,
  Wrench,
  CheckCircle2,
  ExternalLink,
  Info,
  Maximize2
} from "lucide-react";

interface BaganValidasiOrganisasiProps {
  allPersonnel: Personnel[];
  onFilterByUnit?: (kotama?: string, kotas?: string, satuan?: string) => void;
  onClose: () => void;
}

export default function BaganValidasiOrganisasi({
  allPersonnel,
  onFilterByUnit,
  onClose,
}: BaganValidasiOrganisasiProps) {
  const [activeTab, setActiveTab] = useState<"mabes_kotama" | "koopudnas" | "korpasgat" | "kodiklatau_koharmatau">("koopudnas");
  const [selectedNode, setSelectedNode] = useState<{
    title: string;
    level: string;
    keterangan: string;
    badgeType?: "peningkatan" | "alih_kodal" | "pembentukan_baru" | "perubahan_nomenklatur";
    badgeText?: string;
    kotama?: string;
    kotas?: string;
    satuan?: string;
  } | null>(null);

  // Helper to count personnel for a given Kotama, Kotas, or Satuan
  const getCount = (kotama?: string, kotas?: string, satuan?: string): number => {
    return allPersonnel.filter((p) => {
      if (kotama && p.KOTAMA !== kotama) return false;
      if (kotas && p.KOTAS !== kotas) return false;
      if (satuan && p.SATUAN !== satuan) return false;
      return true;
    }).length;
  };

  const handleApplyFilter = (kotama?: string, kotas?: string, satuan?: string) => {
    if (onFilterByUnit) {
      onFilterByUnit(kotama, kotas, satuan);
    }
    onClose();
  };

  const renderBadge = (type?: "peningkatan" | "alih_kodal" | "pembentukan_baru" | "perubahan_nomenklatur", text?: string) => {
    if (!type || !text) return null;
    const styles = {
      peningkatan: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
      alih_kodal: "bg-blue-500/20 text-blue-300 border-blue-500/40",
      pembentukan_baru: "bg-amber-500/20 text-amber-300 border-amber-500/40",
      perubahan_nomenklatur: "bg-purple-500/20 text-purple-300 border-purple-500/40",
    }[type];

    return (
      <span className={`text-[8px] font-bold px-1.5 py-0.2 rounded border ${styles} whitespace-nowrap`}>
        {text}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col justify-between overflow-hidden animate-fade-in text-zinc-100">
      {/* Top Header Ribbon */}
      <div className="bg-zinc-900 border-b border-zinc-800 px-4 py-2.5 flex items-center justify-between shrink-0 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center text-yellow-400">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black tracking-wide text-white uppercase">
                Bagan Validasi Organisasi TNI Angkatan Udara
              </h2>
              <span className="bg-yellow-500/20 text-yellow-300 border border-yellow-500/40 text-[9px] font-black px-1.5 py-0.2 rounded">
                PERPRES NO 84 TAHUN 2025
              </span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Perpres No 84 Thn 2025 • Perpang TNI No 46 Thn 2025 • Perpang TNI No 50 Thn 2025 (Validasi 08 September 2025)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded transition-all cursor-pointer"
            title="Cetak Bagan Organisasi"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak</span>
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
            title="Tutup Bagan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Legend Ribbon Bar */}
      <div className="bg-zinc-950 border-b border-zinc-850 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] shrink-0">
        <div className="flex items-center gap-1 font-semibold text-zinc-400">
          <Info className="w-3 h-3 text-zinc-500" />
          <span>Keterangan Validasi:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span className="text-zinc-300 text-[9px]">Peningkatan Kepangkatan</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-400"></span>
            <span className="text-zinc-300 text-[9px]">Alih Kodal</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span className="text-zinc-300 text-[9px]">Pembentukan Baru</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-400"></span>
            <span className="text-zinc-300 text-[9px]">Perubahan Nomenklatur</span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="bg-zinc-900/60 border-b border-zinc-800 px-4 py-1.5 flex flex-wrap gap-1.5 shrink-0">
        <button
          onClick={() => setActiveTab("koopudnas")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all cursor-pointer ${
            activeTab === "koopudnas"
              ? "bg-blue-600 text-white shadow-sm"
              : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Plane className="w-3.5 h-3.5" />
          <span>Koopudnas (Koopsau, Kodau, Mako)</span>
          <span className="ml-1 bg-black/30 px-1.5 py-0.2 rounded font-mono text-[10px]">
            {getCount("Koopudnas")}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("korpasgat")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all cursor-pointer ${
            activeTab === "korpasgat"
              ? "bg-red-700 text-white shadow-sm"
              : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>Korpasgat (Kotama Ops/Bin Mandiri)</span>
          <span className="ml-1 bg-black/30 px-1.5 py-0.2 rounded font-mono text-[10px]">
            {getCount("Korpasgat")}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("kodiklatau_koharmatau")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all cursor-pointer ${
            activeTab === "kodiklatau_koharmatau"
              ? "bg-amber-600 text-white shadow-sm"
              : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>Kodiklatau &amp; Koharmatau</span>
          <span className="ml-1 bg-black/30 px-1.5 py-0.2 rounded font-mono text-[10px]">
            {getCount("Kodiklatau") + getCount("Koharmatau")}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("mabes_kotama")}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all cursor-pointer ${
            activeTab === "mabes_kotama"
              ? "bg-emerald-600 text-white shadow-sm"
              : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Struktur Besar TNI AU (Slide 3)</span>
          <span className="ml-1 bg-black/30 px-1.5 py-0.2 rounded font-mono text-[10px]">
            {allPersonnel.length}
          </span>
        </button>
      </div>

      {/* Main Interactive Diagram Canvas */}
      <div className="flex-1 overflow-auto p-4 sm:p-6 space-y-6">
        {/* TAB 1: KOOPUDNAS (SLIDE 5, 7, 8, 10) */}
        {activeTab === "koopudnas" && (
          <div className="max-w-6xl mx-auto space-y-6">
            {/* Top Node: PANGKOOPSUDNAS */}
            <div className="flex flex-col items-center">
              <div
                onClick={() =>
                  setSelectedNode({
                    title: "PANGKOOPSUDNAS",
                    level: "Pati Bintang 3 (Marsdya TNI)",
                    keterangan: "Komando Operasi Udara Nasional membawahi Pangkoopsau, Pangkodau I, II, III, dan Mako Koopudnas.",
                    kotama: "Koopudnas",
                  })
                }
                className="w-80 bg-blue-950/80 border-2 border-blue-500 rounded-lg p-3 text-center shadow-lg hover:border-blue-400 transition-all cursor-pointer group"
              >
                <div className="text-[10px] font-bold text-blue-300 uppercase tracking-widest">
                  KOTAMA OPS TNI / KOTAMA BIN TNI AU
                </div>
                <div className="text-base font-black text-white mt-0.5">PANGKOOPSUDNAS</div>
                <div className="text-[10px] text-blue-300 font-semibold">⭐⭐⭐ (Marsdya TNI)</div>
                <div className="mt-1 pt-1 border-t border-blue-900/60 flex items-center justify-between text-[9px] text-zinc-300">
                  <span>Kekuatan Personel:</span>
                  <span className="font-mono font-bold text-white">{getCount("Koopudnas")} Personel</span>
                </div>
              </div>
              <div className="w-0.5 h-6 bg-blue-500"></div>
              <div className="w-3/4 h-0.5 bg-blue-500"></div>
            </div>

            {/* Sub-Branches: KOOPSAU, KODAU, MAKO KOOPUDNAS */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
              {/* Branch A: KOOPSAU */}
              <div className="bg-zinc-900/90 border border-blue-500/40 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-black text-white text-sm">PANGKOOPSAU</h3>
                      {renderBadge("pembentukan_baru", "Baru ⭐⭐")}
                    </div>
                    <p className="text-[10px] text-zinc-400">Komando Operasi Udara (Marsda TNI)</p>
                  </div>
                  <button
                    onClick={() => handleApplyFilter("Koopudnas", "Koopsau")}
                    className="text-[9px] px-2 py-0.5 bg-blue-600/30 hover:bg-blue-600 text-blue-200 border border-blue-500/50 rounded font-bold cursor-pointer"
                  >
                    {getCount("Koopudnas", "Koopsau")} Personel
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
                    <span>Jajaran Kosek (Alih Kodal)</span>
                    {renderBadge("alih_kodal", "Dari Kodau ke Koopsau")}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {[
                      { name: "Kosek I", kota: "Medan", satrad: "Satrad 101 - 107" },
                      { name: "Kosek II", kota: "Makassar", satrad: "Satrad 201 - 209" },
                      { name: "Kosek III", kota: "Biak", satrad: "Satrad 301 - 310" },
                      { name: "Kosek IV", kota: "Jakarta", satrad: "Satrad 401 - 407, Satrudal 421" },
                    ].map((k) => (
                      <div
                        key={k.name}
                        onClick={() => handleApplyFilter("Koopudnas", "Koopsau", k.name)}
                        className="bg-zinc-850 hover:bg-zinc-800 border border-zinc-700/80 hover:border-blue-500 p-2 rounded transition-all cursor-pointer"
                      >
                        <div className="flex items-center justify-between font-bold text-white text-[11px]">
                          <span>{k.name}</span>
                          <span className="text-[9px] font-mono text-emerald-400">
                            {getCount("Koopudnas", "Koopsau", k.name)}
                          </span>
                        </div>
                        <div className="text-[9px] text-zinc-400 mt-0.5">{k.kota}</div>
                        <div className="text-[8px] text-zinc-500 font-mono mt-0.5 truncate">{k.satrad}</div>
                      </div>
                    ))}
                  </div>

                  <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between pt-2 border-t border-zinc-800">
                    <span>Jajaran Grup Udara (Baru)</span>
                    {renderBadge("pembentukan_baru", "Dangrup ⭐")}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    {[
                      { name: "Grup 1 Angkut", desc: "Wingud 11, 12, 13 (Skadud 2, 4, 17, 27, 31, 32, 33)" },
                      { name: "Grup 2 Heli", desc: "Wingud 21, 22, 23 (Skadud 6, 7, 8, 9, 45, Satud PP)" },
                      { name: "Grup 3 Tempur", desc: "Wingud 31, 32, 33 (Skadud 1, 3, 11, 12, 14, 15, 16, 21)" },
                      { name: "Grup 4 Khusus", desc: "Wingud 41 UCAV & 42 C4 ISR (Skadud 5, 51-56)" },
                    ].map((g) => (
                      <div
                        key={g.name}
                        onClick={() => handleApplyFilter("Koopudnas", "Koopsau", g.name)}
                        className="bg-zinc-850 hover:bg-zinc-800 border border-zinc-700/80 hover:border-amber-500 p-1.5 rounded transition-all cursor-pointer"
                      >
                        <div className="font-bold text-amber-300 text-[10px]">{g.name}</div>
                        <div className="text-[8px] text-zinc-400 mt-0.5 leading-tight">{g.desc}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Branch B: KODAU (LANUD-LANUD) */}
              <div className="bg-zinc-900/90 border border-purple-500/40 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-black text-white text-sm">PANGKODAU</h3>
                      {renderBadge("perubahan_nomenklatur", "Koopsud -> Kodau ⭐⭐")}
                    </div>
                    <p className="text-[10px] text-zinc-400">Komando Daerah Angkatan Udara</p>
                  </div>
                  <button
                    onClick={() => handleApplyFilter("Koopudnas", "Kodau")}
                    className="text-[9px] px-2 py-0.5 bg-purple-600/30 hover:bg-purple-600 text-purple-200 border border-purple-500/50 rounded font-bold cursor-pointer"
                  >
                    {getCount("Koopudnas", "Kodau")} Personel
                  </button>
                </div>

                <div className="space-y-2.5">
                  {/* Kodau I */}
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/70">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-purple-300 text-[11px]">KODAU I (Wilayah Barat)</span>
                      <span className="text-[8px] text-zinc-400 font-mono">22 Lanud</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-1 leading-relaxed">
                      Lanud Halim Perdanakusuma, Atang Sendjaja, Roesmin Nurjadin, Supadio, Suryadarma, Soewondo, H. AS Hanandjoeddin, Raden Sadjad, <strong className="text-blue-300">Lanud Sulaiman (Alih Kodal dari Kodiklatau)</strong>, Sutan Sjahrir, Sri Mulyono Herlambang, Sultan Iskandar Muda, Maimun Saleh, Raja Haji Fisabilillah, Pangeran M. Bun Yamin, Astra Ksetra, Wiriadinata, Sugiri Sukani, Harry Hadisoemantri, Hang Nadim, Gorda, Rumpin.
                    </p>
                  </div>

                  {/* Kodau II */}
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/70">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-purple-300 text-[11px]">KODAU II (Wilayah Tengah)</span>
                      <span className="text-[8px] text-zinc-400 font-mono">15 Lanud</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-1 leading-relaxed">
                      Lanud Sultan Hasanuddin, Iswahjudi, Abdulrachman Saleh, <strong className="text-blue-300">Lanud Adisutjipto (Alih Kodal dari Kodiklatau)</strong>, <strong className="text-blue-300">Lanud Adi Soemarmo (Alih Kodal dari Kodiklatau)</strong>, Sam Ratulangi, El Tari, Anang Busra, Muljono, Dhomber, Haluoleo, Syamsudin Noor, Zainuddin Abdul Madjid, I Gusti Ngurah Rai, J.B. Soedirman.
                    </p>
                  </div>

                  {/* Kodau III */}
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/70">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-purple-300 text-[11px]">KODAU III (Wilayah Timur)</span>
                      <span className="text-[8px] text-zinc-400 font-mono">9 Lanud</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-1 leading-relaxed">
                      Lanud Manuhua (Biak), Silas Papare (Jayapura), Johannes Abraham Dimara (Merauke), Pattimura (Ambon), Leo Wattimena (Morotai), Dominicus Dumatubun (Tual), Yohanis Kapiyau (Timika), Ignatius Dewanto (Saumlaki), Morotai.
                    </p>
                  </div>
                </div>
              </div>

              {/* Branch C: MAKO KOOPUDNAS */}
              <div className="bg-zinc-900/90 border border-zinc-700 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div>
                    <h3 className="font-black text-white text-sm">MAKO KOOPUDNAS</h3>
                    <p className="text-[10px] text-zinc-400">Markas Komando Koopudnas</p>
                  </div>
                  <button
                    onClick={() => handleApplyFilter("Koopudnas", "Mako Koopudnas")}
                    className="text-[9px] px-2 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded font-bold cursor-pointer"
                  >
                    {getCount("Koopudnas", "Mako Koopudnas")} Personel
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/70">
                    <div className="font-bold text-zinc-200 text-[10px]">Unsur Pimpinan &amp; Pembantu Pimpinan</div>
                    <p className="text-[9px] text-zinc-400 mt-0.5">
                      Pangkoopudnas, Kaskoopudnas, Ir Koopudnas, Kapoksahli, Asren, Asintel, Asops, Aspers, Aslog, Askomlek, Asoptika Koopudnas.
                    </p>
                  </div>

                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/70">
                    <div className="font-bold text-zinc-200 text-[10px]">Unsur Pelayanan &amp; Pelaksana</div>
                    <p className="text-[9px] text-zinc-400 mt-0.5">
                      Denma Koopudnas, Puskodal Koopudnas, Satkomlek Koopudnas, Satintel Koopudnas.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: KORPASGAT (SLIDE 13 - 19) */}
        {activeTab === "korpasgat" && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-col items-center">
              <div
                onClick={() => handleApplyFilter("Korpasgat")}
                className="w-96 bg-red-950/80 border-2 border-red-500 rounded-lg p-3 text-center shadow-lg hover:border-red-400 transition-all cursor-pointer"
              >
                <div className="flex items-center justify-center gap-1.5 mb-1">
                  {renderBadge("alih_kodal", "Kotama Ops TNI & Bin TNI AU Mandiri")}
                  {renderBadge("peningkatan", "Pati Bintang 3 ⭐⭐⭐")}
                </div>
                <div className="text-base font-black text-white">PANGKORPASGAT</div>
                <div className="text-[10px] text-red-300 font-semibold">
                  Marsekal Muda -&gt; Marsekal Madya TNI (Marsdya)
                </div>
                <div className="mt-1 pt-1 border-t border-red-900/60 flex items-center justify-between text-[9px] text-zinc-300">
                  <span>Kekuatan Personel:</span>
                  <span className="font-mono font-bold text-white">{getCount("Korpasgat")} Personel</span>
                </div>
              </div>
              <div className="w-0.5 h-6 bg-red-500"></div>
              <div className="w-3/4 h-0.5 bg-red-500"></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Divisi Parako Pasgat */}
              <div className="bg-zinc-900 border border-red-500/40 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="font-black text-white text-sm">DIVISI PARAKO PASGAT</h4>
                      {renderBadge("pembentukan_baru", "Dandivisi ⭐")}
                    </div>
                    <p className="text-[9px] text-zinc-400">Pembentukan Satuan Baru (Marsma TNI)</p>
                  </div>
                  <button
                    onClick={() => handleApplyFilter("Korpasgat", "Divisi Parako Pasgat")}
                    className="text-[9px] px-2 py-0.5 bg-red-600/30 hover:bg-red-600 text-red-200 border border-red-500/50 rounded font-bold cursor-pointer"
                  >
                    {getCount("Korpasgat", "Divisi Parako Pasgat")} Personel
                  </button>
                </div>

                <div className="space-y-1.5 text-[9px] text-zinc-300">
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/60">
                    <strong className="text-white block font-semibold mb-0.5">Brigade Parako 1, 2, 3 Pasgat</strong>
                    <span>Membawahi Batalyon Komando Parako &amp; Detasemen Matra:</span>
                    <p className="text-zinc-400 mt-0.5">
                      Yonparako 461, 462, 463, 464, 465, 466, 467, 468, 469, 481, 482 &amp; Denmatra 1, 2, 3.
                    </p>
                  </div>
                </div>
              </div>

              {/* Divisi Arhanud Pasgat */}
              <div className="bg-zinc-900 border border-red-500/40 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="font-black text-white text-sm">DIVISI ARHANUD PASGAT</h4>
                      {renderBadge("pembentukan_baru", "Dandivisi ⭐")}
                    </div>
                    <p className="text-[9px] text-zinc-400">Pembentukan Satuan Baru (Marsma TNI)</p>
                  </div>
                  <button
                    onClick={() => handleApplyFilter("Korpasgat", "Divisi Arhanud Pasgat")}
                    className="text-[9px] px-2 py-0.5 bg-red-600/30 hover:bg-red-600 text-red-200 border border-red-500/50 rounded font-bold cursor-pointer"
                  >
                    {getCount("Korpasgat", "Divisi Arhanud Pasgat")} Personel
                  </button>
                </div>

                <div className="space-y-1.5 text-[9px] text-zinc-300">
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/60">
                    <strong className="text-white block font-semibold mb-0.5">Resimen Arhanud 1, 2, 3 Pasgat</strong>
                    <span>Membawahi Batalyon Pertahanan Udara:</span>
                    <p className="text-zinc-400 mt-0.5">
                      Yonarhanud 471, 472, 473, 474, 475, 476, 477, 478, 479.
                    </p>
                  </div>
                </div>
              </div>

              {/* Satbravo 90 & Satuan Terpusat */}
              <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <div>
                    <h4 className="font-black text-white text-sm">SATBRAVO 90 &amp; PUSAT</h4>
                    <p className="text-[9px] text-zinc-400">Satuan Khusus &amp; Pembina</p>
                  </div>
                  <button
                    onClick={() => handleApplyFilter("Korpasgat", "Satbravo 90 Pasgat")}
                    className="text-[9px] px-2 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded font-bold cursor-pointer"
                  >
                    {getCount("Korpasgat", "Satbravo 90 Pasgat")} Personel
                  </button>
                </div>

                <div className="space-y-1.5 text-[9px] text-zinc-300">
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/60">
                    <strong className="text-white block font-semibold mb-0.5">Satbravo 90 Pasgat (Rumpin)</strong>
                    <p className="text-zinc-400">Den 901/Intel, Den 902/Aksus, Den 903/Bansus.</p>
                  </div>
                  <div className="bg-zinc-850 p-2 rounded border border-zinc-700/60">
                    <strong className="text-white block font-semibold mb-0.5">Satuan Mandiri / Terpusat</strong>
                    <p className="text-zinc-400">
                      Sat Ambara Yudha, Menbanpur Pasgat, Kolat Pasgat, Denintel, Satkomlek Korpasgat.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: KODIKLATAU & KOHARMATAU (SLIDE 11, 12, 20, 21) */}
        {activeTab === "kodiklatau_koharmatau" && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Kodiklatau */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3 shadow-md">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                <div>
                  <h3 className="font-black text-white text-base">DANKODIKLATAU</h3>
                  <p className="text-[10px] text-zinc-400">Komando Doktrin, Pendidikan &amp; Latihan AU (⭐⭐⭐)</p>
                </div>
                <button
                  onClick={() => handleApplyFilter("Kodiklatau")}
                  className="text-xs px-2.5 py-1 bg-amber-600/30 hover:bg-amber-600 text-amber-200 border border-amber-500/50 rounded font-bold cursor-pointer"
                >
                  {getCount("Kodiklatau")} Personel
                </button>
              </div>

              <div className="bg-amber-950/20 border border-amber-900/30 p-2 rounded text-[10px] text-amber-300/90">
                <strong>Catatan Alih Kodal Validasi Perpres 84/2025:</strong>
                <p className="mt-0.5 text-zinc-300">
                  Lanud Sulaiman telah alih kodal ke <strong>Kodau I</strong>. Lanud Adisutjipto &amp; Lanud Adi Soemarmo telah alih kodal ke <strong>Kodau II</strong>.
                </p>
              </div>

              <div className="space-y-2">
                <div className="bg-zinc-850 p-2.5 rounded border border-zinc-700/60">
                  <div className="flex items-center justify-between font-bold text-white text-xs mb-1">
                    <span>PUSDIK KODIKLATAU (DANPUSDIK ⭐)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[9px] text-zinc-300">
                    <div>• Wingdik 100/Terbang (Adi)</div>
                    <div>• Wingdik 200/Lek (Slm)</div>
                    <div>• Wingdik 300/Tek (Hsn/Sdm)</div>
                    <div>• Wingdik 400/Matukjur (Smo)</div>
                    <div>• Wingdik 500/Umum (Ats/Sdm)</div>
                    <div>• Wingdik 600/Pembekalan (Wir)</div>
                    <div>• Wingdik 700/Hanud (Sby)</div>
                    <div>• Wingdik 800/Pasgat (Slm)</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div
                    onClick={() => handleApplyFilter("Kodiklatau", "Sekkau")}
                    className="bg-zinc-850 p-2 rounded border border-zinc-700 hover:border-amber-500 cursor-pointer"
                  >
                    <strong className="text-white text-[11px] block">SEKKAU (DANSEKKAU ⭐)</strong>
                    <span className="text-[9px] text-zinc-400">Sekolah Komando Kesatuan TNI AU</span>
                  </div>
                  <div
                    onClick={() => handleApplyFilter("Kodiklatau", "Puslat")}
                    className="bg-zinc-850 p-2 rounded border border-zinc-700 hover:border-amber-500 cursor-pointer"
                  >
                    <strong className="text-white text-[11px] block">PUSLAT (DANPUSLAT ⭐)</strong>
                    <span className="text-[9px] text-zinc-400">Pusat Latihan Kodiklatau</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Koharmatau */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3 shadow-md">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                <div>
                  <h3 className="font-black text-white text-base">DANKOHARMATAU</h3>
                  <p className="text-[10px] text-zinc-400">Komando Pemeliharaan Materiel AU (⭐⭐)</p>
                </div>
                <button
                  onClick={() => handleApplyFilter("Koharmatau")}
                  className="text-xs px-2.5 py-1 bg-blue-600/30 hover:bg-blue-600 text-blue-200 border border-blue-500/50 rounded font-bold cursor-pointer"
                >
                  {getCount("Koharmatau")} Personel
                </button>
              </div>

              <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                Jajaran Depo Pemeliharaan (Depohar 10 s.d 90):
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {[
                  { name: "Depohar 10", loc: "HSN", s: "Sathar 11-15, Skatek 021, 043" },
                  { name: "Depohar 20", loc: "IWY", s: "Sathar 21-24" },
                  { name: "Depohar 30", loc: "ABD", s: "Sathar 31-33, Skatek 022, 044" },
                  { name: "Depohar 40", loc: "SLM", s: "Sathar 41-43" },
                  { name: "Depohar 50", loc: "SMO", s: "Sathar 51-55 (Radar/Avionik)" },
                  { name: "Depohar 60", loc: "IWY", s: "Sathar 61-65" },
                  { name: "Depohar 70", loc: "SLM", s: "Sathar 71-73" },
                  { name: "Depohar 80", loc: "IWY", s: "Sathar 81-83, Skatek 042, 045" },
                  { name: "Depohar 90", loc: "SDM", s: "Sathar 91-93, Skatek 024" },
                ].map((d) => (
                  <div
                    key={d.name}
                    onClick={() => handleApplyFilter("Koharmatau", d.name)}
                    className="bg-zinc-850 hover:bg-zinc-800 border border-zinc-700/80 hover:border-blue-500 p-2 rounded transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-bold text-white text-[10px]">
                      <span>{d.name}</span>
                      <span className="text-[8px] font-mono text-zinc-400">{d.loc}</span>
                    </div>
                    <div className="text-[7.5px] text-zinc-400 mt-0.5 truncate leading-tight">{d.s}</div>
                    <div className="text-[8px] font-mono text-emerald-400 mt-1">
                      {getCount("Koharmatau", d.name)} Pers
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: MABES & KOTAMA KESELURUHAN (SLIDE 3) */}
        {activeTab === "mabes_kotama" && (
          <div className="max-w-6xl mx-auto space-y-6">
            {/* Unsur Pimpinan Kasau & Wakasau */}
            <div className="flex flex-col items-center">
              <div className="w-80 bg-zinc-900 border-2 border-yellow-500 rounded-lg p-3 text-center shadow-xl">
                <div className="text-[10px] font-bold text-yellow-400 uppercase tracking-widest">
                  UNSUR PIMPINAN TNI AU
                </div>
                <div className="text-lg font-black text-white mt-0.5">KASAU &amp; WAKASAU</div>
                <div className="text-[10px] text-zinc-400">
                  Kasau ⭐⭐⭐⭐ (Marsekal TNI) • Wakasau ⭐⭐⭐ (Marsdya TNI)
                </div>
              </div>
              <div className="w-0.5 h-6 bg-zinc-700"></div>
              <div className="w-4/5 h-0.5 bg-zinc-700"></div>
            </div>

            {/* Unsur Pembantu Pimpinan & Balakpus & Kotama Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Unsur Pembantu Pimpinan */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                <div className="font-bold text-zinc-300 text-xs border-b border-zinc-800 pb-1 flex items-center justify-between">
                  <span>UNSUR PEMBANTU PIMPINAN</span>
                </div>
                <div className="space-y-1 text-[9px] text-zinc-300">
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>IRJENAU</span>
                    {renderBadge("peningkatan", "Pati ⭐⭐⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>KORSAHLI KASAU</span>
                    <span className="text-zinc-400">⭐⭐</span>
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>ASRENA, ASINTEL, ASOPS</span>
                    <span className="text-zinc-400">⭐⭐</span>
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>ASPERS, ASLOG</span>
                    <span className="text-zinc-400">⭐⭐</span>
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>ASTER KASAU</span>
                    {renderBadge("perubahan_nomenklatur", "Spotdirga -> Sterau ⭐⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>ASKOMLEK KASAU</span>
                    <span className="text-zinc-400">⭐⭐</span>
                  </div>
                </div>
              </div>

              {/* Unsur Pelayanan & Balakpus Baru */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                <div className="font-bold text-zinc-300 text-xs border-b border-zinc-800 pb-1 flex items-center justify-between">
                  <span>BALAKPUS &amp; PELAYANAN</span>
                </div>
                <div className="space-y-1 text-[9px] text-zinc-300">
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>DANDENMA MABESAU</span>
                    {renderBadge("peningkatan", "Kolonel -> ⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>DANPUSPOMAU</span>
                    {renderBadge("peningkatan", "⭐ -> ⭐⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>KAPUSGEOSAU</span>
                    {renderBadge("peningkatan", "Disurpotrudau -> ⭐⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>KAPUSKESAU</span>
                    {renderBadge("peningkatan", "Diskesau -> ⭐⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>DANSATSIBERAU</span>
                    {renderBadge("pembentukan_baru", "Baru ⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>KADISJARAH / KADISBINJAS</span>
                    {renderBadge("pembentukan_baru", "Baru ⭐")}
                  </div>
                  <div className="flex items-center justify-between bg-zinc-850 p-1.5 rounded">
                    <span>PUSBMNAU</span>
                    {renderBadge("pembentukan_baru", "Baru ⭐")}
                  </div>
                </div>
              </div>

              {/* Balakpus Operasional & Teknis */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                <div className="font-bold text-zinc-300 text-xs border-b border-zinc-800 pb-1">
                  BALAKPUS TEKNIS &amp; DIK
                </div>
                <div className="space-y-1 text-[9px] text-zinc-300">
                  <div className="bg-zinc-850 p-1.5 rounded flex items-center justify-between">
                    <span>GUB AAU &amp; DANSESKOAU</span>
                    <span className="text-zinc-400">⭐⭐</span>
                  </div>
                  <div className="bg-zinc-850 p-1.5 rounded flex items-center justify-between">
                    <span className="font-bold text-emerald-400">DISKOMLEKAU</span>
                    <span className="text-emerald-400 font-bold">{getCount("Mabesau", "Diskomlekau")} Pers</span>
                  </div>
                  <div className="bg-zinc-850 p-1.5 rounded">
                    <span>DISLITBANGAU, DISAEROAU, DISMATAU</span>
                  </div>
                  <div className="bg-zinc-850 p-1.5 rounded">
                    <span>DISPAMSANAU, DISINFOLAHTAAU, DISKUAU</span>
                  </div>
                  <div className="bg-zinc-850 p-1.5 rounded">
                    <span>DISPENAU, DISKUMAU, DISMINPERSAU</span>
                  </div>
                  <div className="bg-zinc-850 p-1.5 rounded flex items-center justify-between">
                    <span>PUSTERAU &amp; DISBINTALAU</span>
                    {renderBadge("perubahan_nomenklatur", "Validasi")}
                  </div>
                </div>
              </div>

              {/* 4 Kotama Ops & Bin */}
              <div className="bg-zinc-900 border-2 border-blue-500/50 rounded-xl p-3 space-y-2">
                <div className="font-bold text-blue-300 text-xs border-b border-zinc-800 pb-1">
                  KOTAMA OPS &amp; BIN TNI AU
                </div>
                <div className="space-y-1.5 text-[9px]">
                  <div
                    onClick={() => setActiveTab("koopudnas")}
                    className="p-2 rounded bg-blue-950/60 border border-blue-600/40 hover:border-blue-400 cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-bold text-white text-[10px]">
                      <span>1. KOOPSUDNAS</span>
                      <span className="text-blue-300">⭐⭐⭐</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-0.5">
                      Membawahi Koopsau (Kosek I-IV &amp; Grup 1-4) serta Kodau I, II, III.
                    </p>
                  </div>

                  <div
                    onClick={() => setActiveTab("korpasgat")}
                    className="p-2 rounded bg-red-950/60 border border-red-600/40 hover:border-red-400 cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-bold text-white text-[10px]">
                      <span>2. KORPASGAT</span>
                      <span className="text-red-300">⭐⭐⭐</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-0.5">
                      Kotama Ops &amp; Bin Mandiri (Divisi Parako &amp; Divisi Arhanud).
                    </p>
                  </div>

                  <div
                    onClick={() => setActiveTab("kodiklatau_koharmatau")}
                    className="p-2 rounded bg-amber-950/60 border border-amber-600/40 hover:border-amber-400 cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-bold text-white text-[10px]">
                      <span>3. KODIKLATAU</span>
                      <span className="text-amber-300">⭐⭐⭐</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-0.5">
                      Pusdik, Puslat, Sekkau, Stukpa, Pusbahasa.
                    </p>
                  </div>

                  <div
                    onClick={() => setActiveTab("kodiklatau_koharmatau")}
                    className="p-2 rounded bg-blue-950/60 border border-blue-600/40 hover:border-blue-400 cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-bold text-white text-[10px]">
                      <span>4. KOHARMATAU</span>
                      <span className="text-blue-300">⭐⭐</span>
                    </div>
                    <p className="text-[8px] text-zinc-400 mt-0.5">
                      Depohar 10 s.d 90 dan Sathar jajaran.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sticky Action Footer */}
      <div className="bg-zinc-900 border-t border-zinc-800 px-4 py-2.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span>Total Database:</span>
          <strong className="text-white font-mono">{allPersonnel.length} Personel</strong>
          <span className="text-zinc-600">•</span>
          <span className="text-[11px] text-emerald-400">Semua hirarki tervalidasi Perpres 84/2025</span>
        </div>

        <button
          onClick={onClose}
          className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-xs transition-colors cursor-pointer"
        >
          Kembali ke Tabel Personel
        </button>
      </div>
    </div>
  );
}
