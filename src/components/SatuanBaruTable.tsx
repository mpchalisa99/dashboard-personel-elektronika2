import React, { useState, useMemo } from "react";
import {
  SATUAN_BARU_DATA,
  SATUAN_BARU_GRAND_TOTAL,
  SatuanBaruRequirement
} from "../data/satuanBaruData";
import {
  ShieldAlert,
  Search,
  Download,
  Filter,
  Radio,
  Cpu,
  Server,
  Users,
  ChevronDown,
  Layers,
  Sparkles,
  Info
} from "lucide-react";
import * as XLSX from "xlsx";
import { scrollInputIntoView } from "../utils/scrollIntoView";

export default function SatuanBaruTable() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Semua");
  const [viewMode, setViewMode] = useState<"lengkap" | "ringkas">("lengkap");

  const categories = useMemo(() => {
    const set = new Set<string>();
    SATUAN_BARU_DATA.forEach((item) => set.add(item.kategori));
    return ["Semua", ...Array.from(set)];
  }, []);

  const filteredData = useMemo(() => {
    return SATUAN_BARU_DATA.filter((item) => {
      const matchSearch =
        item.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.kategori.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCat =
        selectedCategory === "Semua" || item.kategori === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [searchTerm, selectedCategory]);

  // Dynamic sum for filtered data
  const filteredTotals = useMemo(() => {
    let jmlUnit = 0;
    let rencPa = 0, rencBa = 0, rencTa = 0;
    let totPa = 0, totBa = 0, totTa = 0;
    let radPa = 0, radBa = 0, radTa = 0;
    let aviPa = 0, aviBa = 0, aviTa = 0;
    let komPa = 0, komBa = 0, komTa = 0;

    filteredData.forEach((row) => {
      jmlUnit += row.jmlUnit;
      rencPa += row.rencDspLek.pa;
      rencBa += row.rencDspLek.ba;
      rencTa += row.rencDspLek.ta;

      totPa += row.totalKebutuhan.pa;
      totBa += row.totalKebutuhan.ba;
      totTa += row.totalKebutuhan.ta;

      radPa += row.spesialisasi.radar.pa;
      radBa += row.spesialisasi.radar.ba;
      radTa += row.spesialisasi.radar.ta;

      aviPa += row.spesialisasi.avionik.pa;
      aviBa += row.spesialisasi.avionik.ba;
      aviTa += row.spesialisasi.avionik.ta;

      komPa += row.spesialisasi.komunikasi.pa;
      komBa += row.spesialisasi.komunikasi.ba;
      komTa += row.spesialisasi.komunikasi.ta;
    });

    return {
      jmlUnit,
      rencDsp: { pa: rencPa, ba: rencBa, ta: rencTa, total: rencPa + rencBa + rencTa },
      totalKebutuhan: { pa: totPa, ba: totBa, ta: totTa, total: totPa + totBa + totTa },
      radar: { pa: radPa, ba: radBa, ta: radTa, total: radPa + radBa + radTa },
      avionik: { pa: aviPa, ba: aviBa, ta: aviTa, total: aviPa + aviBa + aviTa },
      komunikasi: { pa: komPa, ba: komBa, ta: komTa, total: komPa + komBa + komTa }
    };
  }, [filteredData]);

  const exportToExcel = () => {
    const exportRows = filteredData.map((item) => ({
      "No": item.no,
      "Satuan Baru": item.nama,
      "Kategori": item.kategori,
      "Jumlah Unit": item.jmlUnit,
      "Renc DSP PA": item.rencDspLek.pa,
      "Renc DSP BA": item.rencDspLek.ba,
      "Renc DSP TA": item.rencDspLek.ta,
      "Total DSP": item.rencDspLek.pa + item.rencDspLek.ba + item.rencDspLek.ta,
      "Kebutuhan PA": item.totalKebutuhan.pa,
      "Kebutuhan BA": item.totalKebutuhan.ba,
      "Kebutuhan TA": item.totalKebutuhan.ta,
      "Grand Total Kebutuhan": item.totalKebutuhan.pa + item.totalKebutuhan.ba + item.totalKebutuhan.ta,
      "Radar PA": item.spesialisasi.radar.pa,
      "Radar BA": item.spesialisasi.radar.ba,
      "Radar TA": item.spesialisasi.radar.ta,
      "Radar Total": item.spesialisasi.radar.pa + item.spesialisasi.radar.ba + item.spesialisasi.radar.ta,
      "Avionik PA": item.spesialisasi.avionik.pa,
      "Avionik BA": item.spesialisasi.avionik.ba,
      "Avionik TA": item.spesialisasi.avionik.ta,
      "Avionik Total": item.spesialisasi.avionik.pa + item.spesialisasi.avionik.ba + item.spesialisasi.avionik.ta,
      "Komunikasi PA": item.spesialisasi.komunikasi.pa,
      "Komunikasi BA": item.spesialisasi.komunikasi.ba,
      "Komunikasi TA": item.spesialisasi.komunikasi.ta,
      "Komunikasi Total": item.spesialisasi.komunikasi.pa + item.spesialisasi.komunikasi.ba + item.spesialisasi.komunikasi.ta
    }));

    // Add total row
    exportRows.push({
      "No": "" as any,
      "Satuan Baru": "TOTAL KESELURUHAN",
      "Kategori": "",
      "Jumlah Unit": filteredTotals.jmlUnit,
      "Renc DSP PA": filteredTotals.rencDsp.pa,
      "Renc DSP BA": filteredTotals.rencDsp.ba,
      "Renc DSP TA": filteredTotals.rencDsp.ta,
      "Total DSP": filteredTotals.rencDsp.total,
      "Kebutuhan PA": filteredTotals.totalKebutuhan.pa,
      "Kebutuhan BA": filteredTotals.totalKebutuhan.ba,
      "Kebutuhan TA": filteredTotals.totalKebutuhan.ta,
      "Grand Total Kebutuhan": filteredTotals.totalKebutuhan.total,
      "Radar PA": filteredTotals.radar.pa,
      "Radar BA": filteredTotals.radar.ba,
      "Radar TA": filteredTotals.radar.ta,
      "Radar Total": filteredTotals.radar.total,
      "Avionik PA": filteredTotals.avionik.pa,
      "Avionik BA": filteredTotals.avionik.ba,
      "Avionik TA": filteredTotals.avionik.ta,
      "Avionik Total": filteredTotals.avionik.total,
      "Komunikasi PA": filteredTotals.komunikasi.pa,
      "Komunikasi BA": filteredTotals.komunikasi.ba,
      "Komunikasi TA": filteredTotals.komunikasi.ta,
      "Komunikasi Total": filteredTotals.komunikasi.total
    });

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Kebutuhan Satuan Baru");
    XLSX.writeFile(workbook, "Kebutuhan_Personel_Satuan_Baru_TNI_AU.xlsx");
  };

  const renderVal = (val: number, highlightColor?: string) => {
    if (val === 0) {
      return <span className="text-zinc-600 font-mono">-</span>;
    }
    return (
      <span className={`font-mono font-bold ${highlightColor || "text-zinc-200"}`}>
        {val}
      </span>
    );
  };

  return (
    <div className="space-y-3 animate-fade-in" id="satuan-baru-section">
      {/* Header Info Banner */}
      <div className="bg-gradient-to-r from-zinc-900 via-zinc-850 to-zinc-900 border border-zinc-800 p-3 sm:p-4 rounded-xl shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none"></div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 relative z-10">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full text-[10px] font-bold uppercase tracking-wider mb-1">
              <ShieldAlert className="w-3 h-3" />
              Perencanaan Kekuatan Militer &amp; Alutsista Baru
            </div>
            <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
              Kebutuhan Personel Korps Elektronika Untuk Pengawakan Satuan Baru
            </h2>
            <p className="text-[11px] sm:text-xs text-zinc-400 mt-0.5 max-w-3xl">
              Distribusi proyeksi DSP dan total kebutuhan personel Korps Elektronika (Perwira, Bintara, Tamtama)
              beserta pemetaan spesialisasi <span className="text-orange-400 font-semibold">Radar</span>,{" "}
              <span className="text-purple-400 font-semibold">Avionik</span>, dan{" "}
              <span className="text-blue-400 font-semibold">Komunikasi</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={exportToExcel}
              className="px-3 py-1.5 btn-level-1 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer"
              title="Unduh Tabel Format Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5 text-blue-300" />
              <span>Ekspor Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        {/* Card 1: Total Unit */}
        <div className="bg-zinc-900 border border-zinc-800 p-2.5 px-3 rounded-lg shadow-md hover:border-zinc-700 transition-all flex flex-col justify-between">
          <div className="flex justify-between items-start">
            <span className="text-[9.5px] font-bold text-zinc-500 uppercase tracking-wider">Satuan &amp; Unit</span>
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="my-1">
            <div className="text-xl sm:text-2xl font-black text-white leading-none">
              60 <span className="text-[11px] text-zinc-400 font-bold">Unit</span>
            </div>
            <p className="text-[9.5px] text-zinc-400 font-semibold mt-0.5">23 Satuan Baru TNI AU</p>
          </div>
          <div className="text-[8.5px] text-emerald-400 font-bold">Rencana DSP: 807 Personel</div>
        </div>

        {/* Card 2: Total Kebutuhan */}
        <div className="bg-zinc-900 border border-emerald-500/30 p-2.5 px-3 rounded-lg shadow-md hover:border-emerald-500/50 transition-all flex flex-col justify-between">
          <div className="flex justify-between items-start">
            <span className="text-[9.5px] font-bold text-emerald-400 uppercase tracking-wider">Total Kebutuhan</span>
            <Users className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="my-1">
            <div className="text-xl sm:text-2xl font-black text-emerald-400 leading-none">
              2.725
            </div>
            <p className="text-[9.5px] text-zinc-300 font-semibold mt-0.5">Personel Korps Elektronika</p>
          </div>
          <div className="flex items-center gap-1.5 text-[8.5px] text-zinc-400 font-mono">
            <span>PA: <b className="text-white">838</b></span> • 
            <span>BA: <b className="text-white">1.148</b></span> • 
            <span>TA: <b className="text-white">739</b></span>
          </div>
        </div>

        {/* Card 3: Spesialisasi Radar */}
        <div className="bg-zinc-900 border border-orange-500/30 p-2.5 px-3 rounded-lg shadow-md hover:border-orange-500/50 transition-all flex flex-col justify-between">
          <div className="flex justify-between items-start">
            <span className="text-[9.5px] font-bold text-orange-400 uppercase tracking-wider">Spesialisasi Radar</span>
            <Radio className="w-3.5 h-3.5 text-orange-400" />
          </div>
          <div className="my-1">
            <div className="text-xl sm:text-2xl font-black text-orange-400 leading-none">
              1.513
            </div>
            <div className="w-full bg-zinc-800 h-1 rounded-full mt-1.5 overflow-hidden">
              <div className="bg-orange-500 h-full rounded-full" style={{ width: "55.5%" }}></div>
            </div>
            <p className="text-[9.5px] text-zinc-400 font-semibold mt-0.5">55.5% dari Total Kebutuhan</p>
          </div>
          <div className="flex items-center gap-1.5 text-[8.5px] text-zinc-400 font-mono">
            <span>PA: <b className="text-orange-300">492</b></span> • 
            <span>BA: <b className="text-orange-300">515</b></span> • 
            <span>TA: <b className="text-orange-300">506</b></span>
          </div>
        </div>

        {/* Card 4: Spesialisasi Avionik */}
        <div className="bg-zinc-900 border border-purple-500/30 p-2.5 px-3 rounded-lg shadow-md hover:border-purple-500/50 transition-all flex flex-col justify-between">
          <div className="flex justify-between items-start">
            <span className="text-[9.5px] font-bold text-purple-400 uppercase tracking-wider">Spesialisasi Avionik</span>
            <Cpu className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="my-1">
            <div className="text-xl sm:text-2xl font-black text-purple-400 leading-none">
              459
            </div>
            <div className="w-full bg-zinc-800 h-1 rounded-full mt-1.5 overflow-hidden">
              <div className="bg-purple-500 h-full rounded-full" style={{ width: "16.8%" }}></div>
            </div>
            <p className="text-[9.5px] text-zinc-400 font-semibold mt-0.5">16.8% dari Total Kebutuhan</p>
          </div>
          <div className="flex items-center gap-1.5 text-[8.5px] text-zinc-400 font-mono">
            <span>PA: <b className="text-purple-300">144</b></span> • 
            <span>BA: <b className="text-purple-300">221</b></span> • 
            <span>TA: <b className="text-purple-300">94</b></span>
          </div>
        </div>

        {/* Card 5: Spesialisasi Komunikasi */}
        <div className="col-span-2 lg:col-span-1 bg-zinc-900 border border-blue-500/30 p-2.5 px-3 rounded-lg shadow-md hover:border-blue-500/50 transition-all flex flex-col justify-between">
          <div className="flex justify-between items-start">
            <span className="text-[9.5px] font-bold text-blue-400 uppercase tracking-wider">Spesialisasi Komunikasi</span>
            <Server className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <div className="my-1">
            <div className="text-xl sm:text-2xl font-black text-blue-400 leading-none">
              753
            </div>
            <div className="w-full bg-zinc-800 h-1 rounded-full mt-1.5 overflow-hidden">
              <div className="bg-blue-500 h-full rounded-full" style={{ width: "27.6%" }}></div>
            </div>
            <p className="text-[9.5px] text-zinc-400 font-semibold mt-0.5">27.6% dari Total Kebutuhan</p>
          </div>
          <div className="flex items-center gap-1.5 text-[8.5px] text-zinc-400 font-mono">
            <span>PA: <b className="text-blue-300">202</b></span> • 
            <span>BA: <b className="text-blue-300">412</b></span> • 
            <span>TA: <b className="text-blue-300">139</b></span>
          </div>
        </div>
      </div>

      {/* Controls: Search, Category Filter, View Mode Toggle */}
      <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-md">
        {/* Search */}
        <div className="relative flex-1 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              placeholder="Cari satuan baru (GM-403, CH-4, ADS-400)..."
              value={searchTerm}
              onFocus={(e) => scrollInputIntoView(e.currentTarget)}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[54px] bg-zinc-950 border-2 border-zinc-700 focus:border-sky-400 rounded-xl pl-11 pr-4 text-[18px] text-white placeholder-zinc-400"
            />
          </div>
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              aria-label="Hapus pencarian"
              className="min-h-[54px] min-w-[54px] flex items-center justify-center bg-zinc-800 border border-zinc-600 text-white text-[18px] font-bold cursor-pointer"
            >
              ×
            </button>
          )}
        </div>

        {/* Category Filter & View Mode */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 md:pb-0 max-w-full">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[52px] px-4 text-[15px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                  selectedCategory === cat
                    ? "btn-level-2-active"
                    : "btn-level-2-inactive"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="h-5 w-px bg-zinc-800 hidden md:block"></div>

          {/* Toggle View Mode */}
          <div className="inline-flex bg-[#0b1f3d]/60 p-0.5 rounded border border-blue-900/50 shrink-0">
            <button
              onClick={() => setViewMode("lengkap")}
              className={`px-2 py-0.5 text-[10px] font-bold rounded transition-all cursor-pointer ${
                viewMode === "lengkap"
                  ? "btn-level-3-active"
                  : "text-blue-300 hover:text-white"
              }`}
            >
              Lengkap
            </button>
            <button
              onClick={() => setViewMode("ringkas")}
              className={`px-2 py-0.5 text-[10px] font-bold rounded transition-all cursor-pointer ${
                viewMode === "ringkas"
                  ? "btn-level-3-active"
                  : "text-blue-300 hover:text-white"
              }`}
            >
              Ringkas
            </button>
          </div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden shadow-lg">
        <div className="overflow-x-auto max-h-[750px] scrollbar-thin scrollbar-thumb-zinc-700 scrollbar-track-zinc-900">
          <table className="w-full text-left text-xs border-collapse min-w-[1050px]">
            {/* Multi-tier Table Header */}
            <thead className="sticky top-0 z-20 bg-zinc-950 shadow-md text-zinc-300">
              <tr className="border-b border-zinc-800">
                <th
                  rowSpan={2}
                  className="py-1.5 px-2 text-center font-black uppercase text-[9.5px] tracking-wider text-zinc-400 bg-zinc-950 border-r border-zinc-800 w-10"
                >
                  NO
                </th>
                <th
                  rowSpan={2}
                  className="py-1.5 px-3 font-black uppercase text-[9.5px] tracking-wider text-zinc-300 bg-zinc-950 border-r border-zinc-800 min-w-[180px]"
                >
                  NAMA SATUAN BARU
                </th>
                <th
                  rowSpan={2}
                  className="py-1.5 px-2 text-center font-black uppercase text-[9.5px] tracking-wider text-emerald-400 bg-zinc-950 border-r border-zinc-800 w-14"
                >
                  JML UNIT
                </th>

                {/* Group 1: Rencana DSP Lek */}
                <th
                  colSpan={viewMode === "lengkap" ? 4 : 1}
                  className="py-1 px-1.5 text-center font-black uppercase text-[9.5px] tracking-wider text-zinc-200 bg-zinc-900/90 border-r border-zinc-800"
                >
                  RENC DSP LEK
                </th>

                {/* Group 2: Total Kebutuhan */}
                <th
                  colSpan={viewMode === "lengkap" ? 4 : 1}
                  className="py-1 px-1.5 text-center font-black uppercase text-[9.5px] tracking-wider text-emerald-400 bg-emerald-950/40 border-r border-zinc-800"
                >
                  TOTAL KEBUTUHAN LEK
                </th>

                {/* Group 3: Spesialisasi Radar */}
                <th
                  colSpan={viewMode === "lengkap" ? 4 : 1}
                  className="py-1 px-1.5 text-center font-black uppercase text-[9.5px] tracking-wider text-orange-400 bg-orange-950/40 border-r border-zinc-800"
                >
                  SPESIALISASI RADAR
                </th>

                {/* Group 4: Spesialisasi Avionik */}
                <th
                  colSpan={viewMode === "lengkap" ? 4 : 1}
                  className="py-1 px-1.5 text-center font-black uppercase text-[9.5px] tracking-wider text-purple-400 bg-purple-950/40 border-r border-zinc-800"
                >
                  SPESIALISASI AVIONIK
                </th>

                {/* Group 5: Spesialisasi Komunikasi */}
                <th
                  colSpan={viewMode === "lengkap" ? 4 : 1}
                  className="py-1 px-1.5 text-center font-black uppercase text-[9.5px] tracking-wider text-blue-400 bg-blue-950/40"
                >
                  SPESIALISASI KOMUNIKASI
                </th>
              </tr>

              {/* Sub-header row for Strata breakdown */}
              <tr className="border-b border-zinc-800 text-[9px] font-bold text-center">
                {/* Renc DSP Subheaders */}
                {viewMode === "lengkap" ? (
                  <>
                    <th className="py-1 px-1.5 bg-zinc-900 text-zinc-400 border-r border-zinc-800">PA</th>
                    <th className="py-1 px-1.5 bg-zinc-900 text-zinc-400 border-r border-zinc-800">BA</th>
                    <th className="py-1 px-1.5 bg-zinc-900 text-zinc-400 border-r border-zinc-800">TA</th>
                    <th className="py-1 px-1.5 bg-zinc-850 text-white border-r border-zinc-800">TOTAL</th>
                  </>
                ) : (
                  <th className="py-1 px-1.5 bg-zinc-850 text-white border-r border-zinc-800">TOTAL</th>
                )}

                {/* Total Kebutuhan Subheaders */}
                {viewMode === "lengkap" ? (
                  <>
                    <th className="py-1 px-1.5 bg-emerald-950/60 text-emerald-300 border-r border-zinc-800">PA</th>
                    <th className="py-1 px-1.5 bg-emerald-950/60 text-emerald-300 border-r border-zinc-800">BA</th>
                    <th className="py-1 px-1.5 bg-emerald-950/60 text-emerald-300 border-r border-zinc-800">TA</th>
                    <th className="py-1 px-1.5 bg-emerald-900/60 text-emerald-200 border-r border-zinc-800">TOTAL</th>
                  </>
                ) : (
                  <th className="py-1 px-1.5 bg-emerald-900/60 text-emerald-200 border-r border-zinc-800">TOTAL</th>
                )}

                {/* Radar Subheaders */}
                {viewMode === "lengkap" ? (
                  <>
                    <th className="py-1 px-1.5 bg-orange-950/60 text-orange-300 border-r border-zinc-800">PA</th>
                    <th className="py-1 px-1.5 bg-orange-950/60 text-orange-300 border-r border-zinc-800">BA</th>
                    <th className="py-1 px-1.5 bg-orange-950/60 text-orange-300 border-r border-zinc-800">TA</th>
                    <th className="py-1 px-1.5 bg-orange-900/60 text-orange-200 border-r border-zinc-800">TOTAL</th>
                  </>
                ) : (
                  <th className="py-1 px-1.5 bg-orange-900/60 text-orange-200 border-r border-zinc-800">TOTAL</th>
                )}

                {/* Avionik Subheaders */}
                {viewMode === "lengkap" ? (
                  <>
                    <th className="py-1 px-1.5 bg-purple-950/60 text-purple-300 border-r border-zinc-800">PA</th>
                    <th className="py-1 px-1.5 bg-purple-950/60 text-purple-300 border-r border-zinc-800">BA</th>
                    <th className="py-1 px-1.5 bg-purple-950/60 text-purple-300 border-r border-zinc-800">TA</th>
                    <th className="py-1 px-1.5 bg-purple-900/60 text-purple-200 border-r border-zinc-800">TOTAL</th>
                  </>
                ) : (
                  <th className="py-1 px-1.5 bg-purple-900/60 text-purple-200 border-r border-zinc-800">TOTAL</th>
                )}

                {/* Komunikasi Subheaders */}
                {viewMode === "lengkap" ? (
                  <>
                    <th className="py-1 px-1.5 bg-blue-950/60 text-blue-300 border-r border-zinc-800">PA</th>
                    <th className="py-1 px-1.5 bg-blue-950/60 text-blue-300 border-r border-zinc-800">BA</th>
                    <th className="py-1 px-1.5 bg-blue-950/60 text-blue-300 border-r border-zinc-800">TA</th>
                    <th className="py-1 px-1.5 bg-blue-900/60 text-blue-200">TOTAL</th>
                  </>
                ) : (
                  <th className="py-1 px-1.5 bg-blue-900/60 text-blue-200">TOTAL</th>
                )}
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="divide-y divide-zinc-800/60">
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan={24} className="py-8 text-center text-zinc-500 text-xs">
                    Tidak ditemukan satuan baru dengan kriteria pencarian "{searchTerm}".
                  </td>
                </tr>
              ) : (
                filteredData.map((row, idx) => {
                  const rencTot = row.rencDspLek.pa + row.rencDspLek.ba + row.rencDspLek.ta;
                  const reqTot = row.totalKebutuhan.pa + row.totalKebutuhan.ba + row.totalKebutuhan.ta;
                  const radTot = row.spesialisasi.radar.pa + row.spesialisasi.radar.ba + row.spesialisasi.radar.ta;
                  const aviTot = row.spesialisasi.avionik.pa + row.spesialisasi.avionik.ba + row.spesialisasi.avionik.ta;
                  const komTot = row.spesialisasi.komunikasi.pa + row.spesialisasi.komunikasi.ba + row.spesialisasi.komunikasi.ta;

                  return (
                    <tr
                      key={row.no}
                      className={`hover:bg-zinc-800/40 transition-colors ${
                        idx % 2 === 0 ? "bg-zinc-900/40" : "bg-zinc-900/90"
                      }`}
                    >
                      {/* No */}
                      <td className="py-1.5 px-2 text-center font-mono font-bold text-zinc-400 border-r border-zinc-800/80 text-[11px]">
                        {row.no}
                      </td>

                      {/* Nama Satuan */}
                      <td className="py-1.5 px-3 font-bold text-white border-r border-zinc-800/80 text-[11px]">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="tracking-wide text-zinc-100">{row.nama}</span>
                          <span className="text-[8.5px] px-1 py-0.2 rounded bg-zinc-800 text-zinc-400 font-semibold uppercase tracking-wider shrink-0">
                            {row.kategori}
                          </span>
                        </div>
                      </td>

                      {/* Jml Unit */}
                      <td className="py-1.5 px-2 text-center font-mono font-black text-emerald-400 border-r border-zinc-800/80 bg-zinc-950/20 text-[11px]">
                        {row.jmlUnit}
                      </td>

                      {/* Renc DSP Lek */}
                      {viewMode === "lengkap" ? (
                        <>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 text-[11px]">
                            {renderVal(row.rencDspLek.pa)}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 text-[11px]">
                            {renderVal(row.rencDspLek.ba)}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 text-[11px]">
                            {renderVal(row.rencDspLek.ta)}
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-bold text-zinc-100 border-r border-zinc-800/80 bg-zinc-850/40 text-[11px]">
                            {renderVal(rencTot, "text-white")}
                          </td>
                        </>
                      ) : (
                        <td className="py-1.5 px-1.5 text-center font-bold text-zinc-100 border-r border-zinc-800/80 bg-zinc-850/40 text-[11px]">
                          {renderVal(rencTot, "text-white")}
                        </td>
                      )}

                      {/* Total Kebutuhan */}
                      {viewMode === "lengkap" ? (
                        <>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-emerald-950/10 text-[11px]">
                            {renderVal(row.totalKebutuhan.pa, "text-emerald-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-emerald-950/10 text-[11px]">
                            {renderVal(row.totalKebutuhan.ba, "text-emerald-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-emerald-950/10 text-[11px]">
                            {renderVal(row.totalKebutuhan.ta, "text-emerald-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-black border-r border-zinc-800/80 bg-emerald-900/20 text-[11px]">
                            {renderVal(reqTot, "text-emerald-300 font-black")}
                          </td>
                        </>
                      ) : (
                        <td className="py-1.5 px-1.5 text-center font-black border-r border-zinc-800/80 bg-emerald-900/20 text-[11px]">
                          {renderVal(reqTot, "text-emerald-300 font-black")}
                        </td>
                      )}

                      {/* Spesialisasi Radar */}
                      {viewMode === "lengkap" ? (
                        <>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-orange-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.radar.pa, "text-orange-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-orange-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.radar.ba, "text-orange-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-orange-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.radar.ta, "text-orange-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-bold border-r border-zinc-800/80 bg-orange-900/20 text-[11px]">
                            {renderVal(radTot, "text-orange-300")}
                          </td>
                        </>
                      ) : (
                        <td className="py-1.5 px-1.5 text-center font-bold border-r border-zinc-800/80 bg-orange-900/20 text-[11px]">
                          {renderVal(radTot, "text-orange-300")}
                        </td>
                      )}

                      {/* Spesialisasi Avionik */}
                      {viewMode === "lengkap" ? (
                        <>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-purple-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.avionik.pa, "text-purple-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-purple-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.avionik.ba, "text-purple-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-purple-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.avionik.ta, "text-purple-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-bold border-r border-zinc-800/80 bg-purple-900/20 text-[11px]">
                            {renderVal(aviTot, "text-purple-300")}
                          </td>
                        </>
                      ) : (
                        <td className="py-1.5 px-1.5 text-center font-bold border-r border-zinc-800/80 bg-purple-900/20 text-[11px]">
                          {renderVal(aviTot, "text-purple-300")}
                        </td>
                      )}

                      {/* Spesialisasi Komunikasi */}
                      {viewMode === "lengkap" ? (
                        <>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-blue-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.komunikasi.pa, "text-blue-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-blue-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.komunikasi.ba, "text-blue-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center border-r border-zinc-800/40 bg-blue-950/10 text-[11px]">
                            {renderVal(row.spesialisasi.komunikasi.ta, "text-blue-400")}
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-bold bg-blue-900/20 text-[11px]">
                            {renderVal(komTot, "text-blue-300")}
                          </td>
                        </>
                      ) : (
                        <td className="py-1.5 px-1.5 text-center font-bold bg-blue-900/20 text-[11px]">
                          {renderVal(komTot, "text-blue-300")}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Grand Total Footer */}
            <tfoot className="sticky bottom-0 z-20 bg-zinc-950 border-t-2 border-emerald-500 shadow-2xl text-[11px]">
              <tr className="font-black text-white">
                <td colSpan={2} className="py-2 px-3 text-right uppercase tracking-wider text-zinc-300 border-r border-zinc-800 bg-zinc-950">
                  TOTAL KESELURUHAN
                </td>

                {/* Total Jml Unit */}
                <td className="py-2 px-2 text-center font-mono font-black text-emerald-400 text-xs border-r border-zinc-800 bg-zinc-900">
                  {filteredTotals.jmlUnit}
                </td>

                {/* Renc DSP Grand Total */}
                {viewMode === "lengkap" ? (
                  <>
                    <td className="py-2 px-1.5 text-center font-mono border-r border-zinc-800/80 bg-zinc-900">
                      {filteredTotals.rencDsp.pa}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono border-r border-zinc-800/80 bg-zinc-900">
                      {filteredTotals.rencDsp.ba}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono border-r border-zinc-800/80 bg-zinc-900">
                      {filteredTotals.rencDsp.ta}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono font-black text-white border-r border-zinc-800 bg-zinc-850">
                      {filteredTotals.rencDsp.total}
                    </td>
                  </>
                ) : (
                  <td className="py-2 px-1.5 text-center font-mono font-black text-white border-r border-zinc-800 bg-zinc-850">
                    {filteredTotals.rencDsp.total}
                  </td>
                )}

                {/* Total Kebutuhan Grand Total */}
                {viewMode === "lengkap" ? (
                  <>
                    <td className="py-2 px-1.5 text-center font-mono text-emerald-400 border-r border-zinc-800/80 bg-emerald-950/60">
                      {filteredTotals.totalKebutuhan.pa}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono text-emerald-400 border-r border-zinc-800/80 bg-emerald-950/60">
                      {filteredTotals.totalKebutuhan.ba}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono text-emerald-400 border-r border-zinc-800/80 bg-emerald-950/60">
                      {filteredTotals.totalKebutuhan.ta}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono font-black text-emerald-300 text-xs border-r border-zinc-800 bg-emerald-900/60">
                      {filteredTotals.totalKebutuhan.total.toLocaleString()}
                    </td>
                  </>
                ) : (
                  <td className="py-2 px-1.5 text-center font-mono font-black text-emerald-300 text-xs border-r border-zinc-800 bg-emerald-900/60">
                    {filteredTotals.totalKebutuhan.total.toLocaleString()}
                  </td>
                )}

                {/* Radar Grand Total */}
                {viewMode === "lengkap" ? (
                  <>
                    <td className="py-2 px-1.5 text-center font-mono text-orange-400 border-r border-zinc-800/80 bg-orange-950/60">
                      {filteredTotals.radar.pa}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono text-orange-400 border-r border-zinc-800/80 bg-orange-950/60">
                      {filteredTotals.radar.ba}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono text-orange-400 border-r border-zinc-800/80 bg-orange-950/60">
                      {filteredTotals.radar.ta}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono font-black text-orange-300 border-r border-zinc-800 bg-orange-900/60">
                      {filteredTotals.radar.total.toLocaleString()}
                    </td>
                  </>
                ) : (
                  <td className="py-2 px-1.5 text-center font-mono font-black text-orange-300 border-r border-zinc-800 bg-orange-900/60">
                    {filteredTotals.radar.total.toLocaleString()}
                  </td>
                )}

                {/* Avionik Grand Total */}
                {viewMode === "lengkap" ? (
                  <>
                    <td className="py-2 px-1.5 text-center font-mono text-purple-400 border-r border-zinc-800/80 bg-purple-950/60">
                      {filteredTotals.avionik.pa}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono text-purple-400 border-r border-zinc-800/80 bg-purple-950/60">
                      {filteredTotals.avionik.ba}
                    </td>
                    <td className="py-3.5 px-2 text-center font-mono text-purple-400 border-r border-zinc-800/80 bg-purple-950/60">
                      {filteredTotals.avionik.ta}
                    </td>
                    <td className="py-3.5 px-2 text-center font-mono font-black text-purple-300 border-r border-zinc-800 bg-purple-900/60">
                      {filteredTotals.avionik.total.toLocaleString()}
                    </td>
                  </>
                ) : (
                  <td className="py-3.5 px-2 text-center font-mono font-black text-purple-300 border-r border-zinc-800 bg-purple-900/60">
                    {filteredTotals.avionik.total.toLocaleString()}
                  </td>
                )}

                {/* Komunikasi Grand Total */}
                {viewMode === "lengkap" ? (
                  <>
                    <td className="py-3.5 px-2 text-center font-mono text-blue-400 border-r border-zinc-800/80 bg-blue-950/60">
                      {filteredTotals.komunikasi.pa}
                    </td>
                    <td className="py-3.5 px-2 text-center font-mono text-blue-400 border-r border-zinc-800/80 bg-blue-950/60">
                      {filteredTotals.komunikasi.ba}
                    </td>
                    <td className="py-3.5 px-2 text-center font-mono text-blue-400 border-r border-zinc-800/80 bg-blue-950/60">
                      {filteredTotals.komunikasi.ta}
                    </td>
                    <td className="py-3.5 px-2 text-center font-mono font-black text-blue-300 bg-blue-900/60">
                      {filteredTotals.komunikasi.total.toLocaleString()}
                    </td>
                  </>
                ) : (
                  <td className="py-3.5 px-2 text-center font-mono font-black text-blue-300 bg-blue-900/60">
                    {filteredTotals.komunikasi.total.toLocaleString()}
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Bottom Note & Legend */}
        <div className="bg-zinc-950 p-4 border-t border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] text-zinc-400">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Perhitungan Kebutuhan Personel = <strong className="text-zinc-200">Jumlah Unit × Rencana DSP Lek</strong> per strata (Perwira, Bintara, Tamtama).
            </span>
          </div>
          <div className="flex items-center gap-4 text-[10px] font-bold">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block"></span>
              Radar ({((filteredTotals.radar.total / (filteredTotals.totalKebutuhan.total || 1)) * 100).toFixed(1)}%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block"></span>
              Avionik ({((filteredTotals.avionik.total / (filteredTotals.totalKebutuhan.total || 1)) * 100).toFixed(1)}%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span>
              Komunikasi ({((filteredTotals.komunikasi.total / (filteredTotals.totalKebutuhan.total || 1)) * 100).toFixed(1)}%)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
