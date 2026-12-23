import React, { useState, useMemo } from "react";
import { Personnel } from "../mockData";
import {
  KOSEK_METADATA_LIST,
  getKosekNumber,
  filterKosekPersonnel,
  parseMakosekOfficials,
  parsePosekOfficials,
  MakosekOfficials,
  PosekOfficials,
} from "../utils/kosekOrgParser";
import {
  Building2,
  Shield,
  Printer,
  X,
  UserCheck,
  ChevronRight,
  Layers,
  Award,
  Users,
  Radio,
  Network,
  Activity,
  Cpu,
} from "lucide-react";

interface BaganKosekUnitProps {
  unitName: string; // e.g. "Makosek I", "Posek I", "Makosek & Posek Kosek I"
  allPersonnel: Personnel[];
  onSelectPerson?: (person: Personnel) => void;
  onClose: () => void;
}

export default function BaganKosekUnit({
  unitName,
  allPersonnel,
  onSelectPerson,
  onClose,
}: BaganKosekUnitProps) {
  const [themeMode, setThemeMode] = useState<"resmi" | "taktis">("resmi");
  const [selectedOfficial, setSelectedOfficial] = useState<{
    roleTitle: string;
    person: Personnel | null;
  } | null>(null);

  const isResmi = themeMode === "resmi";
  const kosekNum = useMemo(() => getKosekNumber(unitName), [unitName]);

  const metadata = useMemo(() => {
    return (
      KOSEK_METADATA_LIST.find((m) => m.number === kosekNum) || {
        id: `Kosek ${kosekNum}`,
        number: kosekNum,
        code: `K-${kosekNum}`,
        name: `Komando Sektor ${kosekNum}`,
        lokasi: "Pangkalan TNI AU",
        kota: "Wilayah Sektor",
        pangkalan: "Lanud",
        kotama: "Koopsud",
      }
    );
  }, [kosekNum]);

  const isMako = unitName.toLowerCase().includes("makosek") && !unitName.toLowerCase().includes("posek");
  const isPosek = unitName.toLowerCase().includes("posek") && !unitName.toLowerCase().includes("makosek");
  const isCombined = !isMako && !isPosek;

  const personnelType: "makosek" | "posek" | "all" = isMako ? "makosek" : isPosek ? "posek" : "all";
  const unitPersonnel = useMemo(() => {
    return filterKosekPersonnel(kosekNum, personnelType, allPersonnel);
  }, [kosekNum, personnelType, allPersonnel]);

  // Officials parsed with exact military titles
  const makoOfficials: MakosekOfficials = useMemo(() => {
    return parseMakosekOfficials(kosekNum, allPersonnel);
  }, [kosekNum, allPersonnel]);

  const posekOfficials: PosekOfficials = useMemo(() => {
    return parsePosekOfficials(kosekNum, allPersonnel);
  }, [kosekNum, allPersonnel]);

  // Breakdown metrics
  const perwiraCount = useMemo(() => {
    return unitPersonnel.filter((p) =>
      ["marsekal", "kolonel", "letkol", "mayor", "kapten", "lettu", "letda"].some((r) =>
        (p.PANGKAT || "").toLowerCase().includes(r)
      )
    ).length;
  }, [unitPersonnel]);

  const bintaraCount = useMemo(() => {
    return unitPersonnel.filter((p) =>
      ["peltu", "pelda", "serma", "serka", "sertu", "serda", "pembantu letnan", "sersan"].some((r) =>
        (p.PANGKAT || "").toLowerCase().includes(r)
      )
    ).length;
  }, [unitPersonnel]);

  const tamtamaCount = unitPersonnel.length - perwiraCount - bintaraCount;

  const handlePrint = () => {
    window.print();
  };

  const renderOfficialCard = (
    title: string,
    person: Personnel | null,
    branchType: "askomlek" | "satkomlek" | "siops" | "sihar" = "askomlek",
    widthClass = "w-[172px]"
  ) => {
    const hasPerson = person !== null;

    let borderHeaderClass = "bg-blue-50 text-blue-900 border-blue-200";
    let activeBorderClass = "border-blue-600";
    let darkHeaderClass = "bg-blue-950/70 text-blue-300 border-blue-900/60";
    let accentDot = "bg-blue-500";

    if (branchType === "askomlek") {
      borderHeaderClass = "bg-amber-50 text-amber-950 border-amber-300";
      activeBorderClass = "border-amber-600";
      darkHeaderClass = "bg-amber-950/80 text-amber-300 border-amber-800/70";
      accentDot = "bg-amber-500";
    } else if (branchType === "satkomlek") {
      borderHeaderClass = "bg-indigo-50 text-indigo-950 border-indigo-300";
      activeBorderClass = "border-indigo-600";
      darkHeaderClass = "bg-indigo-950/80 text-indigo-300 border-indigo-800/70";
      accentDot = "bg-indigo-500";
    } else if (branchType === "siops") {
      borderHeaderClass = "bg-emerald-50 text-emerald-950 border-emerald-300";
      activeBorderClass = "border-emerald-600";
      darkHeaderClass = "bg-emerald-950/80 text-emerald-300 border-emerald-800/70";
      accentDot = "bg-emerald-500";
    } else if (branchType === "sihar") {
      borderHeaderClass = "bg-cyan-50 text-cyan-950 border-cyan-300";
      activeBorderClass = "border-cyan-600";
      darkHeaderClass = "bg-cyan-950/80 text-cyan-300 border-cyan-800/70";
      accentDot = "bg-cyan-500";
    }

    return (
      <div
        onClick={() => setSelectedOfficial({ roleTitle: title, person })}
        className={`group relative flex flex-col justify-between transition-all duration-150 cursor-pointer text-center select-none rounded-lg border h-[78px] ${widthClass} ${
          isResmi
            ? hasPerson
              ? `bg-white ${activeBorderClass} shadow-xs hover:shadow-md hover:scale-[1.02]`
              : "bg-slate-50 border-dashed border-slate-300 hover:border-slate-500"
            : hasPerson
            ? `bg-zinc-900 ${activeBorderClass} text-zinc-100 shadow-xs hover:scale-[1.02]`
            : "bg-zinc-950/80 border-dashed border-zinc-700 text-zinc-400 hover:border-zinc-500"
        }`}
        title={
          hasPerson
            ? `${title}: ${person.PANGKAT} ${person.NAMA} (${person.JABATAN})`
            : `${title}: Belum Terisi`
        }
      >
        <div
          className={`py-0.5 px-1 font-extrabold tracking-wider uppercase text-[8.5px] leading-tight flex items-center justify-center h-[23px] border-b truncate ${
            isResmi
              ? hasPerson
                ? borderHeaderClass
                : "bg-slate-100 text-slate-600 border-slate-200"
              : hasPerson
              ? darkHeaderClass
              : "bg-zinc-900 text-zinc-500 border-zinc-800"
          }`}
        >
          <span className="truncate w-full px-0.5">{title}</span>
        </div>

        <div className="p-1 flex flex-col justify-center flex-1 overflow-hidden">
          {hasPerson ? (
            <div className="space-y-0.5">
              <div
                className={`text-[9.5px] font-bold leading-tight truncate px-0.5 ${
                  isResmi ? "text-slate-900" : "text-white"
                }`}
              >
                {person.PANGKAT} {person.NAMA}
              </div>
              <div className="text-[8px] text-zinc-500 font-mono tracking-tighter truncate">
                NRP: {person.NRP}
              </div>
            </div>
          ) : (
            <div className="space-y-0.5 text-zinc-400">
              <div className="text-[8px] font-mono tracking-tighter text-zinc-400">
                .....................
              </div>
              <div className="text-[7.5px] text-zinc-500 italic font-medium">(Kosong)</div>
            </div>
          )}
        </div>

        <div
          className={`h-[3px] w-full rounded-b ${
            hasPerson ? accentDot : "bg-zinc-400/40"
          }`}
        />
      </div>
    );
  };

  return (
    <div
      className={`rounded-xl border shadow-lg overflow-hidden transition-all duration-300 ${
        isResmi
          ? "bg-slate-100/95 border-slate-300 text-slate-800"
          : "bg-zinc-950/95 border-blue-900/60 text-white"
      }`}
    >
      {/* 1. Header Toolbar */}
      <div className="bg-zinc-900/95 border-b border-zinc-800 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-20 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 shadow-inner">
            {isPosek ? (
              <Shield className="w-4 h-4 animate-pulse text-emerald-400" />
            ) : isCombined ? (
              <Layers className="w-4 h-4 animate-pulse text-cyan-400" />
            ) : (
              <Building2 className="w-4 h-4 animate-pulse text-amber-400" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <span>
                  {isCombined
                    ? `Bagan Struktur Komando Makosek & Posek ${kosekNum}`
                    : isPosek
                    ? `Bagan Struktur Organisasi Posek ${kosekNum}`
                    : `Bagan Struktur Komando Jajaran Askomlek Kosek ${kosekNum} (Makosek ${kosekNum})`}
                </span>
              </h3>
              <span className="bg-blue-500/20 text-blue-300 text-[10px] font-bold px-2 py-0.5 rounded-md border border-blue-500/30">
                {metadata.id}
              </span>
              <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded-md border border-emerald-500/30">
                {unitPersonnel.length} Personel Terdata
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{metadata.pangkalan}, {metadata.lokasi}</span>
              <span>•</span>
              <span className="text-zinc-300 font-semibold">Kotama: {metadata.kotama}</span>
              <span>•</span>
              <span className="text-amber-400 font-medium">Perwira: {perwiraCount}</span>
              <span>•</span>
              <span className="text-blue-400 font-medium">Bintara: {bintaraCount}</span>
              {tamtamaCount > 0 && (
                <>
                  <span>•</span>
                  <span className="text-purple-400 font-medium">Tamtama: {tamtamaCount}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center flex-wrap gap-1.5">
          {/* Theme Mode Toggle */}
          <div className="flex items-center bg-[#0b1f3d]/60 p-0.5 rounded-lg border border-blue-900/50 text-xs">
            <button
              onClick={() => setThemeMode("resmi")}
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                isResmi
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-blue-200 hover:text-white"
              }`}
              title="Format Cetak Resmi (Dokumen Standar TNI AU)"
            >
              Resmi
            </button>
            <button
              onClick={() => setThemeMode("taktis")}
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                !isResmi
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-blue-200 hover:text-white"
              }`}
              title="Format Taktis (Layar Monitor Komando)"
            >
              Taktis
            </button>
          </div>

          {/* Cetak Bagan */}
          <button
            onClick={handlePrint}
            className="p-1.5 rounded-lg bg-zinc-800 text-zinc-200 hover:text-white hover:bg-zinc-700 border border-zinc-700 transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            title="Cetak Bagan Struktur Organisasi"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Cetak</span>
          </button>

          {/* Tutup Bagan */}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 text-red-300 border border-red-800/60 transition-colors flex items-center gap-1 text-xs font-bold cursor-pointer ml-1"
            title="Tutup Bagan"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tutup</span>
          </button>
        </div>
      </div>

      {/* 2. Organigram Content Stage */}
      <div className="p-4 sm:p-6 overflow-x-auto min-h-[380px] flex flex-col justify-start items-center">
        {/* Document Header in Print / Resmi Mode */}
        {isResmi && (
          <div className="text-center mb-5 pb-3 border-b-2 border-slate-300 w-full max-w-4xl">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              TENTARA NASIONAL INDONESIA ANGKATAN UDARA
            </div>
            <div className="text-[12px] font-black text-slate-800 uppercase tracking-wide">
              {metadata.kotama.toUpperCase()} — {metadata.name.toUpperCase()}
            </div>
            <div className="text-[14px] font-black text-blue-900 uppercase tracking-widest mt-1">
              {isCombined
                ? `BAGAN STRUKTUR KOMANDO MAKOSESK & POSEK ${kosekNum}`
                : isPosek
                ? `BAGAN STRUKTUR ORGANISASI POSEK ${kosekNum}`
                : `BAGAN STRUKTUR KOMANDO JAJARAN ASKOMLEK KOSEK ${kosekNum}`}
            </div>
            <div className="text-[9.5px] text-slate-600 font-medium">
              Markas Komando: {metadata.pangkalan}, {metadata.lokasi}
            </div>
          </div>
        )}

        <div className="w-full max-w-5xl space-y-6">
          {/* ======================================================== */}
          {/* SECTION 1: JAJARAN ASKOMLEK KOSEK & SATKOMLEK (MAKOSEK) */}
          {/* ======================================================== */}
          {(isMako || isCombined) && (
            <div
              className={`p-4 sm:p-5 rounded-xl border ${
                isResmi
                  ? "bg-white/90 border-amber-300 shadow-sm"
                  : "bg-zinc-900/90 border-amber-500/30 shadow-md"
              }`}
            >
              {/* Section Header */}
              <div className="flex items-center justify-between border-b pb-2 mb-4 border-amber-500/30">
                <div className="flex items-center gap-2">
                  <div className="p-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-amber-400 block">
                      Jajaran Askomlek Kosek {kosekNum} &amp; Satkomlek Kosek {kosekNum}
                    </span>
                    <span className="text-[9.5px] text-zinc-500">
                      Staf Komunikasi dan Elektronika (Skomlek) &amp; Satuan Komunikasi dan Elektronika (Satkomlek)
                    </span>
                  </div>
                </div>
                <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold">
                  Eselon Pembantu Pimpinan &amp; Pelaksana
                </span>
              </div>

              {/* Hierarchy Tree */}
              <div className="flex flex-col items-center">
                {/* 1. TOP LEVEL: ASKOMLEK KOSEK */}
                <div className="flex flex-col items-center">
                  <div className="text-[8.5px] font-black text-amber-400 uppercase tracking-widest mb-1">
                    ASISTEN KOMUNIKASI DAN ELEKTRONIKA
                  </div>
                  {renderOfficialCard("ASKOMLEK KOSEK", makoOfficials.askomlek, "askomlek", "w-[240px]")}
                </div>

                {/* Vertical Trunk Line */}
                <div className="w-0.5 h-5 bg-amber-500/70 my-1" />

                {/* Horizontal T-Bar connecting Skomlek & Satkomlek */}
                <div className="w-[85%] border-t-2 border-amber-500/60 relative mb-4">
                  <div className="absolute -top-1 left-1/4 w-2 h-2 rounded-full bg-amber-500" />
                  <div className="absolute -top-1 right-1/4 w-2 h-2 rounded-full bg-indigo-500" />
                </div>

                {/* TWO WINGS: SKOMLEK STAF (Kiri) & SATKOMLEK SATUAN PELAKSANA (Kanan) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                  {/* WING A: STAF SKOMLEK KOSEK */}
                  <div className={`p-3 rounded-lg border ${isResmi ? "bg-amber-50/50 border-amber-200" : "bg-zinc-950/70 border-amber-900/40"}`}>
                    <div className="text-[9px] font-extrabold text-amber-400 uppercase tracking-wider mb-2.5 pb-1 border-b border-amber-500/20 flex items-center justify-between">
                      <span>Staf Pembantu (Skomlek Kosek)</span>
                      <span className="text-[8px] font-mono text-zinc-500">Pabandya &amp; Pabanda</span>
                    </div>

                    <div className="space-y-3">
                      {/* Pabandya Row */}
                      <div className="grid grid-cols-2 gap-2">
                        {renderOfficialCard("PABANDYA OPSKOMLEK", makoOfficials.pabandyaOps, "askomlek", "w-full")}
                        {renderOfficialCard("PABANDYA HARKOMLEK", makoOfficials.pabandyaHar, "askomlek", "w-full")}
                      </div>

                      {/* Pabanda Row */}
                      <div className="grid grid-cols-2 gap-2">
                        {renderOfficialCard("PABANDA OPSKOMLEKSISTA", makoOfficials.pabandaOps, "askomlek", "w-full")}
                        {renderOfficialCard("PABANDA HARKOMLEKSISTA", makoOfficials.pabandaHar, "askomlek", "w-full")}
                      </div>

                      {/* Tata Usaha Skomlek */}
                      <div className="flex justify-center pt-1">
                        {renderOfficialCard("KAURTU SKOMLEK KOSEK", makoOfficials.kaurtu, "askomlek", "w-[200px]")}
                      </div>
                    </div>
                  </div>

                  {/* WING B: SATUAN KOMUNIKASI & ELEKTRONIKA (SATKOMLEK KOSEK) */}
                  <div className={`p-3 rounded-lg border ${isResmi ? "bg-indigo-50/50 border-indigo-200" : "bg-zinc-950/70 border-indigo-900/40"}`}>
                    <div className="text-[9px] font-extrabold text-indigo-400 uppercase tracking-wider mb-2.5 pb-1 border-b border-indigo-500/20 flex items-center justify-between">
                      <span>Satuan Pelaksana (Satkomlek Kosek)</span>
                      <span className="text-[8px] font-mono text-zinc-500">Komandan &amp; Kepala Seksi</span>
                    </div>

                    <div className="space-y-3 flex flex-col items-center">
                      {/* Dansatkomlek */}
                      {renderOfficialCard("DANSATKOMLEK KOSEK", makoOfficials.dansatkomlek, "satkomlek", "w-[220px]")}

                      {/* Vertical line to Kasi */}
                      <div className="w-0.5 h-2.5 bg-indigo-500/60" />

                      {/* Kasiops & Kasihar Satkomlek */}
                      <div className="grid grid-cols-2 gap-2 w-full">
                        {renderOfficialCard("KASIOPS SATKOMLEK", makoOfficials.kasiopsSatkomlek, "satkomlek", "w-full")}
                        {renderOfficialCard("KASIHAR SATKOMLEK", makoOfficials.kasiharSatkomlek, "satkomlek", "w-full")}
                      </div>

                      {/* Bintara & Tamtama summary */}
                      <div className="mt-1 text-[8.5px] text-zinc-400 text-center bg-zinc-900/60 p-1.5 rounded border border-zinc-800 w-full">
                        Didukung oleh Bintara/Tamtama Teknisi Komlek &amp; Operator Komunikasi Radio / Komputer Satkomlek Kosek {kosekNum}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* SECTION 2: JAJARAN PUSAT OPERASI SEKTOR (POSEK) */}
          {/* ======================================================== */}
          {(isPosek || isCombined) && (
            <div
              className={`p-4 sm:p-5 rounded-xl border ${
                isResmi
                  ? "bg-white/90 border-emerald-300 shadow-sm"
                  : "bg-zinc-900/90 border-emerald-500/30 shadow-md"
              }`}
            >
              {/* Section Header */}
              <div className="flex items-center justify-between border-b pb-2 mb-4 border-emerald-500/30">
                <div className="flex items-center gap-2">
                  <div className="p-1 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-400 block">
                      Pusat Operasi Sektor {kosekNum} (Posek {kosekNum})
                    </span>
                    <span className="text-[9.5px] text-zinc-500">
                      Seksi Operasi (Siops) &amp; Seksi Pemeliharaan (Sihar) Pertahanan Udara Sektor
                    </span>
                  </div>
                </div>
                <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                  Satuan Operasional Radar Hanud
                </span>
              </div>

              {/* Hierarchy Tree */}
              <div className="flex flex-col items-center">
                {/* 1. TOP LEVEL: KAPOSEK */}
                <div className="flex flex-col items-center">
                  <div className="text-[8.5px] font-black text-emerald-400 uppercase tracking-widest mb-1">
                    KEPALA PUSAT OPERASI SEKTOR
                  </div>
                  {renderOfficialCard("KAPOSEK", posekOfficials.kaposek, "siops", "w-[240px]")}
                </div>

                {/* Vertical Trunk Line */}
                <div className="w-0.5 h-5 bg-emerald-500/70 my-1" />

                {/* Horizontal T-Bar connecting Siops & Sihar */}
                <div className="w-[85%] border-t-2 border-emerald-500/60 relative mb-4">
                  <div className="absolute -top-1 left-1/4 w-2 h-2 rounded-full bg-emerald-500" />
                  <div className="absolute -top-1 right-1/4 w-2 h-2 rounded-full bg-cyan-500" />
                </div>

                {/* TWO WINGS: SIOPS POSEK (Kiri) & SIHAR POSEK (Kanan) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                  {/* WING A: SEKSI OPERASI (SIOPS POSEK) */}
                  <div className={`p-3 rounded-lg border ${isResmi ? "bg-emerald-50/50 border-emerald-200" : "bg-zinc-950/70 border-emerald-900/40"}`}>
                    <div className="text-[9px] font-extrabold text-emerald-400 uppercase tracking-wider mb-2.5 pb-1 border-b border-emerald-500/20 flex items-center justify-between">
                      <span>Seksi Operasi (Siops Posek)</span>
                      <span className="text-[8px] font-mono text-zinc-500">Operasi &amp; Plotting Radar</span>
                    </div>

                    <div className="space-y-3 flex flex-col items-center">
                      {/* Kasiops Posek */}
                      {renderOfficialCard("KASIOPS POSEK", posekOfficials.kasiops, "siops", "w-[220px]")}

                      {/* Vertical line */}
                      <div className="w-0.5 h-2 bg-emerald-500/60" />

                      {/* 5 Subseksi Operasi Grid */}
                      <div className="grid grid-cols-2 gap-2 w-full">
                        {renderOfficialCard("KASUBSI GCI", posekOfficials.kasubsiGci, "siops", "w-full")}
                        {renderOfficialCard("KASUBSI IDENT", posekOfficials.kasubsiIdent, "siops", "w-full")}
                        {renderOfficialCard("KASUBSI JIANTA", posekOfficials.kasubsiJianta, "siops", "w-full")}
                        {renderOfficialCard("KASUBSI FILTER", posekOfficials.kasubsiFilter, "siops", "w-full")}
                      </div>
                      <div className="w-full flex justify-center">
                        {renderOfficialCard("KASUBSI OPSKOMP / OPSKOM", posekOfficials.kasubsiOpskomp, "siops", "w-[220px]")}
                      </div>
                    </div>
                  </div>

                  {/* WING B: SEKSI PEMELIHARAAN (SIHAR POSEK) */}
                  <div className={`p-3 rounded-lg border ${isResmi ? "bg-cyan-50/50 border-cyan-200" : "bg-zinc-950/70 border-cyan-900/40"}`}>
                    <div className="text-[9px] font-extrabold text-cyan-400 uppercase tracking-wider mb-2.5 pb-1 border-b border-cyan-500/20 flex items-center justify-between">
                      <span>Seksi Pemeliharaan (Sihar Posek)</span>
                      <span className="text-[8px] font-mono text-zinc-500">Harkomlek &amp; Display Radar</span>
                    </div>

                    <div className="space-y-3 flex flex-col items-center">
                      {/* Kasihar Posek */}
                      {renderOfficialCard("KASIHAR POSEK", posekOfficials.kasihar, "sihar", "w-[220px]")}

                      {/* Vertical line */}
                      <div className="w-0.5 h-2 bg-cyan-500/60" />

                      {/* 2 Subseksi Pemeliharaan Grid */}
                      <div className="grid grid-cols-2 gap-2 w-full">
                        {renderOfficialCard("KASUBSI HARKOMLEK", posekOfficials.kasubsiHarKom, "sihar", "w-full")}
                        {renderOfficialCard("KASUBSI HARKOMP", posekOfficials.kasubsiHarKomp, "sihar", "w-full")}
                      </div>

                      {/* Bintara/Tamtama summary */}
                      <div className="mt-2 text-[8.5px] text-zinc-400 text-center bg-zinc-900/60 p-2 rounded border border-zinc-800 w-full">
                        Didukung oleh Bintara/Tamtama Operator Radar Display, Bintara LLU, dan Teknisi Radar Posek {kosekNum}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Official Detail Modal */}
      {selectedOfficial && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
              <div>
                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-widest">
                  Detail Jabatan &amp; Personel
                </span>
                <h4 className="text-sm font-black text-white">{selectedOfficial.roleTitle}</h4>
              </div>
              <button
                onClick={() => setSelectedOfficial(null)}
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedOfficial.person ? (
              <div className="space-y-3 text-xs">
                <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 space-y-1">
                  <div className="text-[10px] font-bold text-zinc-500 uppercase">Nama Lengkap &amp; Pangkat</div>
                  <div className="text-sm font-black text-white flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-400" />
                    <span>
                      {selectedOfficial.person.PANGKAT} {selectedOfficial.person.NAMA}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400 font-mono">
                    NRP: {selectedOfficial.person.NRP}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-zinc-300">
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                    <div className="text-[9px] text-zinc-500 uppercase font-bold">Jabatan Riil</div>
                    <div className="font-semibold text-white mt-0.5">
                      {selectedOfficial.person.JABATAN || "-"}
                    </div>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                    <div className="text-[9px] text-zinc-500 uppercase font-bold">Satuan / Kotas</div>
                    <div className="font-semibold text-white mt-0.5">
                      {selectedOfficial.person.SATUAN || selectedOfficial.person.KOTAS || "-"}
                    </div>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                    <div className="text-[9px] text-zinc-500 uppercase font-bold">Sub Korps / Profesi</div>
                    <div className="font-semibold text-white mt-0.5">
                      {selectedOfficial.person.SUB_KORPS || selectedOfficial.person.PROFESI || "-"}
                    </div>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                    <div className="text-[9px] text-zinc-500 uppercase font-bold">Pendidikan Umum</div>
                    <div className="font-semibold text-white mt-0.5">
                      {selectedOfficial.person.PENDIDIKAN || "-"}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                  {onSelectPerson && (
                    <button
                      onClick={() => {
                        if (selectedOfficial.person) {
                          onSelectPerson(selectedOfficial.person);
                          setSelectedOfficial(null);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <span>Lihat Profil di Tabel</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedOfficial(null)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-zinc-500 space-y-1">
                <p className="font-semibold text-sm">Posisi Jabatan Belum Terisi</p>
                <p className="text-xs">
                  Tidak ditemukan personel aktif yang memegang jabatan {selectedOfficial.roleTitle} pada database {unitName}.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
