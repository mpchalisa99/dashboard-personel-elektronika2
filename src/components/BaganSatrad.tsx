import React, { useState, useMemo, useRef, useEffect } from "react";
import { Personnel } from "../mockData";
import {
  SATRAD_LIST,
  SatradMetadata,
  ALL_KOSEK_UNITS,
  KOSEK_HIERARCHY,
  filterPersonnelForUnit,
  parseSatradOfficials,
  SatradOrgOfficials,
} from "../utils/satradOrgParser";
import {
  Shield,
  Printer,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  UserCheck,
  Building2,
  Radio,
  X,
  ChevronDown,
  AlertCircle,
  Scan,
} from "lucide-react";

interface BaganSatradProps {
  satradName: string;
  allPersonnel: Personnel[];
  onSelectSatrad: (satrad: string) => void;
  onSelectPerson?: (person: Personnel) => void;
  onClose?: () => void;
}

// Fixed dimensions of the standard organigram canvas stage (ultra-tight bounding box, zero wasted space)
const STAGE_WIDTH = 1140;
const STAGE_HEIGHT = 572;

export default function BaganSatrad({
  satradName,
  allPersonnel,
  onSelectSatrad,
  onSelectPerson,
  onClose,
}: BaganSatradProps) {
  // Theme mode: "resmi" (white formal military document) or "taktis" (command dark)
  const [themeMode, setThemeMode] = useState<"resmi" | "taktis">("resmi");
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isAutoFit, setIsAutoFit] = useState<boolean>(true);
  const [fitMode, setFitMode] = useState<"screen" | "width">("screen");
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [selectedOfficial, setSelectedOfficial] = useState<{
    roleTitle: string;
    person: Personnel | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartWrapperRef = useRef<HTMLDivElement>(null);

  // Metadata for current Satrad / Makosek / Posek
  const currentMetadata = useMemo<SatradMetadata>(() => {
    const found = ALL_KOSEK_UNITS.find(
      (s) =>
        s.id.toLowerCase() === satradName.toLowerCase() ||
        s.name.toLowerCase() === satradName.toLowerCase()
    );
    if (found) return found;
    return {
      id: satradName,
      name: satradName,
      code: satradName.replace(/[^0-9]/g, ""),
      lokasi: "Satuan Radar TNI AU",
      kosek: "Koopsudnas",
      kotama: "Koopsudnas",
      type: "satrad",
    };
  }, [satradName]);

  const isMakosek = currentMetadata.type === "makosek" || currentMetadata.id.toLowerCase().startsWith("makosek");
  const isPosek = currentMetadata.type === "posek" || currentMetadata.id.toLowerCase().startsWith("posek");

  const titles = useMemo(() => {
    if (isMakosek) {
      return {
        unitLabel: "Makosek",
        pageTitle: "BAGAN STRUKTUR ORGANISASI MAKOSEK (KOMLEK)",
        zone1Title: "Unsur Pimpinan",
        zone1Desc: "Askomlek Kosek Pembantu Utama Pimpinan Sektor",
        zone2Title: "Staf Skomlek",
        zone2Desc: "Pabandya Ops & Pemeliharaan Komlek Sektor",
        zone3Title: "Satuan Pelaksana",
        zone3Desc: "Satkomlek & Urusan Pendukung Markas",
        leader1: "ASKOMLEK KOSEK",
        leader2: "PABANDYA OPSKOMLEK",
        leader3: "PABANDYA HARKOMLEK",
        box4: "DANSATKOMLEK",
        box5: "KASIHARKOMLEK",
        box6: "KASIOPSKOMLEK",
        box7: "PABANDA OPS",
        box8: "PABANDA HAR",
        box9: "PABANDA SISTA",
        box10: "BANTEK KOMLEK",
        box11: "KAURDAL",
        box12: "KAURTU",
        box13: "KASUBUR BMN",
        box14: "KA TB",
        box15: "LAMBANGJA",
        box16: "KES KOSEK",
      };
    } else if (isPosek) {
      return {
        unitLabel: "Posek",
        pageTitle: "BAGAN STRUKTUR ORGANISASI POSEK (POS OPERASI SEKTOR)",
        zone1Title: "Unsur Pimpinan",
        zone1Desc: "Kepala Pos Operasi Sektor (Kaposek)",
        zone2Title: "Unsur Operasi & Har",
        zone2Desc: "Seksi Operasi Hanud & Seksi Pemeliharaan",
        zone3Title: "Subsi & Operator",
        zone3Desc: "GCI, Filter, Identifikasi, Jianta & Komlek",
        leader1: "KAPOSEK",
        leader2: "KASIOPS POSEK",
        leader3: "KASIHAR POSEK",
        box4: "KASUBSI GCI",
        box5: "KASUBSI IDENT",
        box6: "KASUBSI FILTER",
        box7: "KASUBSI JIANTA",
        box8: "KASUBSI HARKOMP",
        box9: "KASUBSI HARKOMLEK",
        box10: "BAMIN / TEKNISI",
        box11: "KAURDAL",
        box12: "KAURTU",
        box13: "KASUBUR BMN",
        box14: "KA TB",
        box15: "LAMBANGJA",
        box16: "KES POSEK",
      };
    } else {
      return {
        unitLabel: "Satuan Radar",
        pageTitle: "BAGAN STRUKTUR ORGANISASI SATUAN RADAR",
        zone1Title: "Unsur Pimpinan",
        zone1Desc: "Komando kendali operasional Satuan Radar",
        zone2Title: "Unsur Staf",
        zone2Desc: "Dinas Operasi, Pemeliharaan, & Seksi Teknis",
        zone3Title: "Unsur Pelayanan",
        zone3Desc: "Tata Usaha, Urusan Dalam, BMN, Lambangja & Kes",
        leader1: "DANSATRAD",
        leader2: "KADISOPS",
        leader3: "KADISHAR",
        box4: "KASI MATUD",
        box5: "KASIKOM PERNIKA",
        box6: "KASI ANT/TX",
        box7: "KASI R/P",
        box8: "KASI KOM",
        box9: "KASI BANTEK",
        box10: "KASIKOMP DISPLAY",
        box11: "KAURDAL",
        box12: "KAURTU",
        box13: "KASUBUR BMN",
        box14: "KA TB",
        box15: "KALAMJA",
        box16: "KAKES",
      };
    }
  }, [isMakosek, isPosek]);

  // Officials parsed from dataset
  const officials: SatradOrgOfficials = useMemo(() => {
    return parseSatradOfficials(satradName, allPersonnel);
  }, [satradName, allPersonnel]);

  // Personnel belonging to this Satrad
  const satradPersonnel = useMemo(() => {
    return filterPersonnelForUnit(satradName, allPersonnel);
  }, [satradName, allPersonnel]);

  // Count filled positions
  const filledCount = useMemo(() => {
    return Object.values(officials).filter((p) => p !== null).length;
  }, [officials]);

  // Dynamic Auto-Fit calculation: seamlessly fits container and viewport with zero dead space
  const calculateFitScale = (mode: "screen" | "width" = fitMode) => {
    if (!chartWrapperRef.current) return 1;
    const availableWidth = chartWrapperRef.current.clientWidth;
    if (availableWidth <= 0) return 1;

    const scaleX = availableWidth / STAGE_WIDTH;

    if (isFullscreen) {
      const availableHeight = window.innerHeight - 70;
      const scaleY = availableHeight / STAGE_HEIGHT;
      return Math.max(0.35, Math.min(1.8, parseFloat(Math.min(scaleX, scaleY).toFixed(3))));
    }

    if (mode === "screen") {
      // Fit completely within both monitor width and comfortable viewport height (one full screen)
      const availableHeight = Math.max(380, window.innerHeight - 210);
      const scaleY = availableHeight / STAGE_HEIGHT;
      // In screen fit mode, fit both width and height so all 4 sides are flush and 100% visible
      const target = Math.min(scaleX, scaleY);
      return Math.max(0.4, Math.min(1.6, parseFloat(target.toFixed(3))));
    }

    // "width" mode: fill 100% container width with zero margin on left/right
    return Math.max(0.4, Math.min(1.8, parseFloat(scaleX.toFixed(3))));
  };

  useEffect(() => {
    const updateScale = () => {
      if (isAutoFit) {
        const fitScale = calculateFitScale(fitMode);
        setZoomLevel(fitScale);
      }
    };

    updateScale();

    const resizeObserver = new ResizeObserver(() => {
      if (isAutoFit) {
        updateScale();
      }
    });

    if (chartWrapperRef.current) {
      resizeObserver.observe(chartWrapperRef.current);
    }

    window.addEventListener("resize", updateScale);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [isAutoFit, fitMode, isFullscreen]);

  const handlePrint = () => {
    window.print();
  };

  const handleManualZoom = (delta: number) => {
    setIsAutoFit(false);
    setZoomLevel((prev) => Math.min(Math.max(0.35, parseFloat((prev + delta).toFixed(2))), 1.8));
  };

  const handleResetZoom = () => {
    setIsAutoFit(false);
    setZoomLevel(1);
  };

  const handleTriggerFitScreen = () => {
    setFitMode("screen");
    setIsAutoFit(true);
    const fitScale = calculateFitScale("screen");
    setZoomLevel(fitScale);
  };

  const handleTriggerFitWidth = () => {
    setFitMode("width");
    setIsAutoFit(true);
    const fitScale = calculateFitScale("width");
    setZoomLevel(fitScale);
  };

  const isResmi = themeMode === "resmi";
  const lineColor = isResmi ? "#1d4ed8" : "#38bdf8"; // Solid primary command line
  const dashColor = isResmi ? "#94a3b8" : "#475569"; // Subtle boundary divider

  // Structured Node Card Renderer
  const renderBox = (
    title: string,
    person: Personnel | null,
    subRoleKey: keyof SatradOrgOfficials,
    widthClass = "w-[136px]"
  ) => {
    const hasPerson = person !== null;

    return (
      <div
        id={`org-box-${subRoleKey}`}
        onClick={() => setSelectedOfficial({ roleTitle: title, person })}
        className={`group relative flex flex-col justify-between transition-all duration-150 cursor-pointer text-center select-none rounded-md border h-[72px] ${widthClass} ${
          isResmi
            ? hasPerson
              ? "bg-white border-blue-600 shadow-xs hover:shadow-md hover:border-blue-800"
              : "bg-slate-50 border-dashed border-slate-300 hover:border-slate-500"
            : hasPerson
            ? "bg-zinc-900 border-sky-500/80 text-zinc-100 shadow-xs hover:border-sky-400"
            : "bg-zinc-950/80 border-dashed border-zinc-700 text-zinc-400 hover:border-zinc-500"
        }`}
        title={
          hasPerson
            ? `${title}: ${person.PANGKAT} ${person.NAMA} - ${person.JABATAN}`
            : `${title}: Belum Terisi`
        }
      >
        {/* Top Header Label */}
        <div
          className={`py-0.5 px-1 font-extrabold tracking-wider uppercase text-[9.5px] leading-tight flex items-center justify-center h-[23px] border-b truncate ${
            isResmi
              ? hasPerson
                ? "bg-blue-50 text-blue-900 border-blue-200"
                : "bg-slate-100 text-slate-600 border-slate-200"
              : hasPerson
              ? "bg-sky-950/70 text-sky-300 border-sky-900/60"
              : "bg-zinc-900 text-zinc-500 border-zinc-800"
          }`}
        >
          <span className="truncate w-full px-0.5">{title}</span>
        </div>

        {/* Content Details */}
        <div className="p-1 flex flex-col justify-center flex-1 overflow-hidden">
          {hasPerson ? (
            <div className="space-y-0.5">
              <div
                className={`text-[10px] font-bold leading-tight truncate px-0.5 ${
                  isResmi ? "text-blue-950" : "text-emerald-400"
                }`}
              >
                {person.PANGKAT} {person.NAMA}
              </div>
              <div className="text-[8.5px] text-zinc-500 font-mono tracking-tighter truncate">
                NRP: {person.NRP}
              </div>
            </div>
          ) : (
            <div className="space-y-0.5 text-zinc-400">
              <div className="text-[8.5px] font-mono tracking-tighter text-zinc-400">
                .....................
              </div>
              <div className="text-[8px] text-zinc-500 italic font-medium">(Kosong)</div>
            </div>
          )}
        </div>

        {/* Status dot indicator */}
        <div className="absolute top-1 right-1 pointer-events-none">
          <span
            className={`block w-1.5 h-1.5 rounded-full ${
              hasPerson ? "bg-emerald-500 shadow-xs" : "bg-zinc-300 dark:bg-zinc-600"
            }`}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      id="bagan-satrad-container"
      className={`rounded-xl border transition-all duration-300 overflow-hidden shadow-xl ${
        isFullscreen
          ? "fixed inset-0 z-50 rounded-none bg-zinc-950 flex flex-col p-2 overflow-auto"
          : "relative bg-zinc-900 border-zinc-800 my-3"
      }`}
    >
      {/* 1. Header Toolbar */}
      <div className="bg-zinc-900/95 border-b border-zinc-800 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-20 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 shadow-inner ${
            isMakosek
              ? "bg-amber-500/10 border-amber-500/30 text-amber-400"
              : isPosek
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : "bg-blue-500/10 border-blue-500/30 text-blue-400"
          }`}>
            {isMakosek ? (
              <Building2 className="w-4 h-4 text-amber-400" />
            ) : isPosek ? (
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            ) : (
              <Radio className="w-4 h-4 text-blue-400 animate-pulse" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <span>Bagan Struktur Organisasi {currentMetadata.name}</span>
              </h3>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                isMakosek
                  ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                  : isPosek
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                  : "bg-blue-500/20 text-blue-300 border-blue-500/30"
              }`}>
                {isMakosek ? "Markas Kosek (Makosek)" : isPosek ? "Pos Operasi (Posek)" : "Satuan Radar (Satrad)"}
              </span>
              <span className="bg-blue-500/20 text-blue-300 text-[10px] font-bold px-2 py-0.5 rounded-md border border-blue-500/30">
                {currentMetadata.kosek}
              </span>
              <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded-md border border-emerald-500/30">
                {filledCount}/16 Pejabat Terisi
              </span>
            </div>
            <p className="text-[10.5px] text-zinc-400 mt-0.5 flex items-center gap-2 flex-wrap">
              <span className="text-zinc-500 font-mono text-[9.5px]">
                {currentMetadata.kotama} → {currentMetadata.kosek} → {currentMetadata.name}
              </span>
              <span>•</span>
              <span>{currentMetadata.lokasi}</span>
              <span>•</span>
              <span className="text-zinc-300 font-semibold">
                {satradPersonnel.length} Personel Terdata
              </span>
            </p>
          </div>
        </div>

        {/* Action Controls & Responsive Zoom */}
        <div className="flex items-center flex-wrap gap-1.5">
          {/* Dropdown switch Unit (Makosek, Posek, Satrad) */}
          <div className="relative">
            <select
              id="satrad-picker-dropdown"
              value={currentMetadata.id}
              onChange={(e) => onSelectSatrad(e.target.value)}
              aria-label="Pilih Struktur Organisasi"
              className="bg-zinc-800 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-600 focus:ring-1 focus:ring-blue-500 outline-hidden cursor-pointer pr-6"
            >
              {KOSEK_HIERARCHY.map((kh) => (
                <optgroup key={kh.kosekName} label={`${kh.kosekName} (${kh.lokasi})`}>
                  <option value={kh.makosek.id}>
                    🏢 {kh.makosek.name} ({kh.makosek.lokasi})
                  </option>
                  <option value={kh.posek.id}>
                    📡 {kh.posek.name} ({kh.posek.lokasi})
                  </option>
                  {kh.satrads.map((s) => (
                    <option key={s.id} value={s.id}>
                      🛰️ {s.name} ({s.code}) - {s.lokasi}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-zinc-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Theme Mode Toggle */}
          <div className="flex items-center bg-[#0b1f3d]/60 p-0.5 rounded-lg border border-blue-900/50 text-xs">
            <button
              id="btn-format-resmi"
              onClick={() => setThemeMode("resmi")}
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                isResmi
                  ? "btn-level-3-active"
                  : "text-blue-200 hover:text-white"
              }`}
              title="Format Cetak Resmi (Dokumen Standar TNI AU)"
            >
              Resmi
            </button>
            <button
              id="btn-format-taktis"
              onClick={() => setThemeMode("taktis")}
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                !isResmi
                  ? "btn-level-3-active"
                  : "text-blue-200 hover:text-white"
              }`}
              title="Format Taktis (Tampilan Gelap Komando)"
            >
              Taktis
            </button>
          </div>

          {/* Auto-Fit Mode Toggles: Pas 1 Layar & Pas Lebar */}
          <div className="flex items-center bg-[#0b1f3d]/60 p-0.5 rounded-lg border border-blue-900/50 text-xs">
            <button
              onClick={handleTriggerFitScreen}
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                isAutoFit && fitMode === "screen"
                  ? "btn-level-3-active"
                  : "text-blue-200 hover:text-white"
              }`}
              title="Paskan seluruh bagan agar fit utuh di 1 layar tanpa kosong atas/bawah/kiri/kanan"
            >
              <Scan className="w-3 h-3" />
              <span>Pas 1 Layar</span>
            </button>
            <button
              onClick={handleTriggerFitWidth}
              className={`px-2 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1 ${
                isAutoFit && fitMode === "width"
                  ? "btn-level-3-active"
                  : "text-blue-200 hover:text-white"
              }`}
              title="Paskan melebar 100% mengisi seluruh sisi tanpa ruang kosong di kiri & kanan"
            >
              <span>Pas Lebar</span>
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center bg-[#0b1f3d]/60 p-0.5 rounded-lg border border-blue-900/50">
            <button
              onClick={() => handleManualZoom(-0.08)}
              className="p-1 text-blue-200 hover:text-white rounded-lg hover:bg-blue-900/40 transition-colors cursor-pointer"
              title="Perkecil (-)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10.5px] font-mono text-zinc-300 px-1 min-w-[36px] text-center font-bold">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              onClick={() => handleManualZoom(0.08)}
              className="p-1 text-blue-200 hover:text-white rounded-lg hover:bg-blue-900/40 transition-colors cursor-pointer"
              title="Perbesar (+)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleResetZoom}
              className="p-1 text-blue-200 hover:text-white rounded-lg hover:bg-blue-900/40 transition-colors cursor-pointer"
              title="Skala Asli (100%)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Print button - Level 1 */}
          <button
            id="btn-print-satrad"
            onClick={handlePrint}
            className="p-1.5 btn-level-1 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5"
            title="Cetak Bagan / Simpan PDF"
          >
            <Printer className="w-3.5 h-3.5 text-blue-300" />
            <span className="hidden md:inline">Cetak</span>
          </button>

          {/* Fullscreen toggle */}
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 btn-level-icon transition-all cursor-pointer"
            title={isFullscreen ? "Keluar Layar Penuh" : "Tampilan Layar Penuh"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Close button if onClose provided */}
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 btn-level-icon hover:bg-red-950/40 hover:text-red-400 hover:border-red-800 transition-all cursor-pointer"
              title="Tutup Bagan"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Main Visual Canvas Stage (Seamless Fit - Zero Blank Margins) */}
      <div
        ref={chartWrapperRef}
        className={`relative w-full overflow-hidden flex justify-center items-start transition-colors duration-200 select-none ${
          isResmi ? "bg-white text-zinc-900" : "bg-zinc-950 text-zinc-100"
        }`}
        style={{
          height: `${Math.round(STAGE_HEIGHT * zoomLevel)}px`,
        }}
      >
        <div
          id="printable-chart-area"
          style={{
            width: `${STAGE_WIDTH}px`,
            height: `${STAGE_HEIGHT}px`,
            transform: `scale(${zoomLevel})`,
            transformOrigin: "top center",
            transition: isAutoFit ? "transform 0.15s ease-out" : "none",
          }}
          className="relative shrink-0"
        >
          {/* Header Title on Paper (Compact Integrated Banner) */}
          <div className="absolute left-0 right-0 top-[8px] text-center pointer-events-none">
            <h2
              className={`text-xs sm:text-sm font-black tracking-wider uppercase ${
                isResmi ? "text-zinc-900 font-sans" : "text-zinc-100 font-mono"
              }`}
            >
              {titles.pageTitle}
            </h2>
            <p
              className={`text-[10px] sm:text-[11px] font-extrabold tracking-widest uppercase mt-0.5 ${
                isResmi ? "text-blue-700" : "text-sky-400"
              }`}
            >
              {currentMetadata.name} ({currentMetadata.lokasi.toUpperCase()})
            </p>
          </div>

          {/* Mathematical Canvas with SVG connecting lines and HTML node positions */}
          <div className="relative w-[1140px] h-[572px] mx-auto">
            {/* SVG Connecting Lines & Category Guideline Overlays */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              width={STAGE_WIDTH}
              height={STAGE_HEIGHT}
              viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`}
            >
              {/* === Horizontal Boundary Divider between Staf and Pelayanan (Y = 360) === */}
              <line
                x1="14"
                y1="360"
                x2="1126"
                y2="360"
                stroke={dashColor}
                strokeWidth="1.2"
                strokeDasharray="6,4"
              />

              {/* === CONNECTIONS FROM DANSATRAD (Center X=510, Top Y=52, Bottom Y=124) === */}
              {/* Central vertical trunk from Dansatrad bottom to Crossbar 1 (Y=143) */}
              <line x1="510" y1="124" x2="510" y2="143" stroke={lineColor} strokeWidth="2" />
              {/* Crossbar 1 for KADISOPS (X=300) & KADISHAR (X=830) at Y=143 */}
              <line x1="300" y1="143" x2="830" y2="143" stroke={lineColor} strokeWidth="2" />
              {/* Drop into KADISOPS from Y=143 to Y=160 */}
              <line x1="300" y1="143" x2="300" y2="160" stroke={lineColor} strokeWidth="2" />
              {/* Drop into KADISHAR from Y=143 to Y=160 */}
              <line x1="830" y1="143" x2="830" y2="160" stroke={lineColor} strokeWidth="2" />

              {/* === CONNECTIONS UNDER KADISOPS (Center X=300, Top Y=160, Bottom Y=232) === */}
              {/* Line out of Kadisops bottom to Y=249 */}
              <line x1="300" y1="232" x2="300" y2="249" stroke={lineColor} strokeWidth="2" />
              {/* Horizontal bar branching to KASI MATUD (X=220) and KASIKOM PERNIKA (X=380) */}
              <line x1="220" y1="249" x2="380" y2="249" stroke={lineColor} strokeWidth="2" />
              {/* Drops into Kasi Matud and Kasikom Pernika at Y=266 */}
              <line x1="220" y1="249" x2="220" y2="266" stroke={lineColor} strokeWidth="2" />
              <line x1="380" y1="249" x2="380" y2="266" stroke={lineColor} strokeWidth="2" />

              {/* === CENTRAL CORRIDOR (X=510 runs straight through open space from Y=143 to Y=370) === */}
              <line x1="510" y1="143" x2="510" y2="370" stroke={lineColor} strokeWidth="2" />

              {/* === CONNECTIONS UNDER KADISHAR (Center X=830, Top Y=160, Bottom Y=232) === */}
              {/* Line out of Kadishar bottom to Y=249 */}
              <line x1="830" y1="232" x2="830" y2="249" stroke={lineColor} strokeWidth="2" />
              {/* Horizontal bus line across the 5 Kasi boxes (X=600 to X=1060 at Y=249) */}
              <line x1="600" y1="249" x2="1060" y2="249" stroke={lineColor} strokeWidth="2" />
              {/* Drops into the 5 Kasi boxes at Y=266 */}
              <line x1="600" y1="249" x2="600" y2="266" stroke={lineColor} strokeWidth="2" />
              <line x1="715" y1="249" x2="715" y2="266" stroke={lineColor} strokeWidth="2" />
              <line x1="830" y1="249" x2="830" y2="266" stroke={lineColor} strokeWidth="2" />
              <line x1="945" y1="249" x2="945" y2="266" stroke={lineColor} strokeWidth="2" />
              <line x1="1060" y1="249" x2="1060" y2="266" stroke={lineColor} strokeWidth="2" />

              {/* === CONNECTIONS IN UNSUR PELAYANAN (Y > 360) === */}
              {/* Horizontal crossbar 2 from central trunk (X=510) at Y=370:
                  Spans to KAURDAL (X=330), KAURTU (X=670), and KAKES (X=780) */}
              <line x1="330" y1="370" x2="780" y2="370" stroke={lineColor} strokeWidth="2" />
              {/* Drop into KAURDAL at (330, 380) */}
              <line x1="330" y1="370" x2="330" y2="380" stroke={lineColor} strokeWidth="2" />
              {/* Drop into KAURTU at (670, 380) */}
              <line x1="670" y1="370" x2="670" y2="380" stroke={lineColor} strokeWidth="2" />

              {/* Central trunk continues straight down to KALAMJA top edge at (510, 484) */}
              <line x1="510" y1="370" x2="510" y2="484" stroke={lineColor} strokeWidth="2" />

              {/* Drop into KAKES from Y=370 at X=780 straight down to Y=484 */}
              <line x1="780" y1="370" x2="780" y2="484" stroke={lineColor} strokeWidth="2" />

              {/* Under KAURDAL (Center X=330, Bottom Y=452):
                  Line straight down to Y=468, then branches to KA TB (X=245) and KASUBUR BMN (X=415) */}
              <line x1="330" y1="452" x2="330" y2="468" stroke={lineColor} strokeWidth="2" />
              <line x1="245" y1="468" x2="415" y2="468" stroke={lineColor} strokeWidth="2" />
              {/* Drops into KA TB and KASUBUR BMN at Y=484 */}
              <line x1="245" y1="468" x2="245" y2="484" stroke={lineColor} strokeWidth="2" />
              <line x1="415" y1="468" x2="415" y2="484" stroke={lineColor} strokeWidth="2" />
            </svg>

            {/* === LEFT-HAND CATEGORY BADGES === */}
            {/* Zone 1 Badge */}
            <div className="absolute left-[14px] top-[52px] w-[124px] p-2 rounded-lg border border-blue-500/30 bg-blue-500/10 text-left">
              <div className="text-[9.5px] font-black text-blue-400 uppercase tracking-wider flex items-center gap-1">
                <Shield className="w-3 h-3 text-blue-400" />
                <span>{titles.zone1Title}</span>
              </div>
              <p className="text-[8.5px] text-zinc-400 mt-0.5 leading-tight">
                {titles.zone1Desc}
              </p>
            </div>

            {/* Zone 2 Badge */}
            <div className="absolute left-[14px] top-[160px] w-[124px] p-2 rounded-lg border border-purple-500/30 bg-purple-500/10 text-left">
              <div className="text-[9.5px] font-black text-purple-400 uppercase tracking-wider flex items-center gap-1">
                <Building2 className="w-3 h-3 text-purple-400" />
                <span>{titles.zone2Title}</span>
              </div>
              <p className="text-[8.5px] text-zinc-400 mt-0.5 leading-tight">
                {titles.zone2Desc}
              </p>
            </div>

            {/* Zone 3 Badge */}
            <div className="absolute left-[14px] top-[380px] w-[124px] p-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-left">
              <div className="text-[9.5px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                <Radio className="w-3 h-3 text-emerald-400" />
                <span>{titles.zone3Title}</span>
              </div>
              <p className="text-[8.5px] text-zinc-400 mt-0.5 leading-tight">
                {titles.zone3Desc}
              </p>
            </div>

            {/* === TIER 1: UNSUR PIMPINAN === */}
            {/* 1. TOP LEADER */}
            <div className="absolute left-[420px] top-[52px]">
              {renderBox(titles.leader1, officials.dansatrad, "dansatrad", "w-[180px]")}
            </div>

            {/* === TIER 2: UNSUR PEMBANTU PIMPINAN === */}
            {/* 2. SUB-LEADER LEFT */}
            <div className="absolute left-[220px] top-[160px]">
              {renderBox(titles.leader2, officials.kadisops, "kadisops", "w-[160px]")}
            </div>

            {/* 3. SUB-LEADER RIGHT */}
            <div className="absolute left-[750px] top-[160px]">
              {renderBox(titles.leader3, officials.kadishar, "kadishar", "w-[160px]")}
            </div>

            {/* === TIER 3: SEKSI-SEKSI TEKNIS & OPERASI === */}
            {/* 4. BOX 4 */}
            <div className="absolute left-[152px] top-[266px]">
              {renderBox(titles.box4, officials.kasiMatud, "kasiMatud", "w-[136px]")}
            </div>

            {/* 5. BOX 5 */}
            <div className="absolute left-[312px] top-[266px]">
              {renderBox(titles.box5, officials.kasikomPernika, "kasikomPernika", "w-[136px]")}
            </div>

            {/* 6. BOX 6 */}
            <div className="absolute left-[548px] top-[266px]">
              {renderBox(titles.box6, officials.kasiAntTx, "kasiAntTx", "w-[104px]")}
            </div>

            {/* 7. BOX 7 */}
            <div className="absolute left-[663px] top-[266px]">
              {renderBox(titles.box7, officials.kasiRp, "kasiRp", "w-[104px]")}
            </div>

            {/* 8. BOX 8 */}
            <div className="absolute left-[778px] top-[266px]">
              {renderBox(titles.box8, officials.kasiKom, "kasiKom", "w-[104px]")}
            </div>

            {/* 9. BOX 9 */}
            <div className="absolute left-[893px] top-[266px]">
              {renderBox(titles.box9, officials.kasiBantek, "kasiBantek", "w-[104px]")}
            </div>

            {/* 10. BOX 10 */}
            <div className="absolute left-[1008px] top-[266px]">
              {renderBox(titles.box10, officials.kasikompDisplay, "kasikompDisplay", "w-[104px]")}
            </div>

            {/* === TIER 4: UNSUR PELAYANAN & TATA USAHA === */}
            {/* 11. BOX 11 */}
            <div className="absolute left-[257px] top-[380px]">
              {renderBox(titles.box11, officials.kaurdal, "kaurdal", "w-[146px]")}
            </div>

            {/* 12. BOX 12 */}
            <div className="absolute left-[597px] top-[380px]">
              {renderBox(titles.box12, officials.kaurtu, "kaurtu", "w-[146px]")}
            </div>

            {/* === TIER 5: PELAKSANA SUB-URUSAN, LAMBANGJA, KES === */}
            {/* 13. BOX 14 (KA TB) */}
            <div className="absolute left-[182px] top-[484px]">
              {renderBox(titles.box14, officials.kaTb, "kaTb", "w-[126px]")}
            </div>

            {/* 14. BOX 13 (KASUBUR BMN) */}
            <div className="absolute left-[352px] top-[484px]">
              {renderBox(titles.box13, officials.kasuburBmn, "kasuburBmn", "w-[126px]")}
            </div>

            {/* 15. BOX 15 (LAMBANGJA) */}
            <div className="absolute left-[447px] top-[484px]">
              {renderBox(titles.box15, officials.kalamja, "kalamja", "w-[126px]")}
            </div>

            {/* 16. BOX 16 (KAKES) */}
            <div className="absolute left-[717px] top-[484px]">
              {renderBox(titles.box16, officials.kakes, "kakes", "w-[126px]")}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Official Detail Modal when any card is clicked */}
      {selectedOfficial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-700 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-scale-up">
            <div className="bg-zinc-850 p-4 border-b border-zinc-700 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-xs">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase tracking-widest text-zinc-400">
                    Posisi Struktural
                  </h4>
                  <p className="text-sm font-bold text-white">{selectedOfficial.roleTitle}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedOfficial(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {selectedOfficial.person ? (
                <>
                  <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-zinc-950 border border-zinc-800">
                    <div className="w-11 h-11 rounded-full bg-blue-600/20 border-2 border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0 font-black text-xs shadow-inner">
                      {selectedOfficial.person.PANGKAT.slice(0, 3)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-bold text-emerald-400 font-mono">
                        {selectedOfficial.person.PANGKAT}
                      </span>
                      <h5 className="text-sm font-black text-white leading-snug truncate">
                        {selectedOfficial.person.NAMA}
                      </h5>
                      <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                        NRP: {selectedOfficial.person.NRP}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-zinc-800/60 border border-zinc-700/60">
                      <span className="text-[10px] text-zinc-500 uppercase font-bold block">
                        Jabatan Lengkap:
                      </span>
                      <span className="font-semibold text-zinc-200 block mt-0.5 line-clamp-2">
                        {selectedOfficial.person.JABATAN}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-zinc-800/60 border border-zinc-700/60">
                      <span className="text-[10px] text-zinc-500 uppercase font-bold block">
                        Spesialisasi / Korps:
                      </span>
                      <span className="font-semibold text-zinc-200 block mt-0.5">
                        {selectedOfficial.person.SUB_KORPS}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-zinc-800/60 border border-zinc-700/60">
                      <span className="text-[10px] text-zinc-500 uppercase font-bold block">
                        Pendidikan Umum:
                      </span>
                      <span className="font-semibold text-zinc-200 block mt-0.5 truncate">
                        {selectedOfficial.person.PENDIDIKAN || "-"}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-zinc-800/60 border border-zinc-700/60">
                      <span className="text-[10px] text-zinc-500 uppercase font-bold block">
                        Dikbang Militer:
                      </span>
                      <span
                        className="font-semibold text-zinc-200 block mt-0.5 truncate"
                        title={selectedOfficial.person.DIKBANG}
                      >
                        {selectedOfficial.person.DIKBANG || "-"}
                      </span>
                    </div>
                  </div>

                  {onSelectPerson && (
                    <button
                      onClick={() => {
                        onSelectPerson(selectedOfficial.person!);
                        setSelectedOfficial(null);
                      }}
                      className="w-full py-2.5 px-4 rounded-lg btn-level-1 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-blue-300" />
                      Sorot &amp; Temukan di Tabel Personel
                    </button>
                  )}
                </>
              ) : (
                <div className="text-center py-5 space-y-2.5">
                  <AlertCircle className="w-9 h-9 text-amber-400 mx-auto opacity-70" />
                  <div>
                    <h5 className="text-sm font-bold text-zinc-200">Jabatan Belum Terisi</h5>
                    <p className="text-xs text-zinc-400 max-w-xs mx-auto mt-1">
                      Belum terdata pejabat definitif atau pejabat sementara (Ps.) untuk posisi{" "}
                      <span className="text-amber-400 font-bold">
                        {selectedOfficial.roleTitle}
                      </span>{" "}
                      di {currentMetadata.name}.
                    </p>
                  </div>
                  <div className="text-[10.5px] text-zinc-500 bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 font-mono">
                    Format cetak dinas militer menampilkan garis titik-titik (belum terisi).
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
