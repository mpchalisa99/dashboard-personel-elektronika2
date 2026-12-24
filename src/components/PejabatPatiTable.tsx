import React, { useState, useMemo, useEffect } from "react";
import {
  PejabatPati,
  loadPejabatPatiData,
  savePejabatPatiData,
  resetPejabatPatiData,
  fetchPatiFromServer,
  triggerInternetPatiSync,
  saveAllPatiToServer,
  ClientPatiSyncMetadata
} from "../data/patiData";
import { Personnel } from "../mockData";
import { comparePersonnelByRankAndNrp } from "../utils/rankHierarchy";
import {
  Award,
  Shield,
  Star,
  Search,
  Download,
  Filter,
  Printer,
  Edit3,
  Trash2,
  Building2,
  Sparkles,
  X,
  ChevronRight,
  Eye,
  RotateCcw,
  Info,
  Calendar,
  GraduationCap,
  Briefcase,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Table as TableIcon,
  CheckCircle2,
  UserCheck,
  ExternalLink
} from "lucide-react";
import * as XLSX from "xlsx";

interface PejabatPatiTableProps {
  allPersonnel?: Personnel[];
  onOpenBaganValidasi?: () => void;
}

export default function PejabatPatiTable({
  allPersonnel = [],
  onOpenBaganValidasi
}: PejabatPatiTableProps) {
  // State for data
  const [patiList, setPatiList] = useState<PejabatPati[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [starFilter, setStarFilter] = useState<number | "all">("all");
  const [lingkupFilter, setLingkupFilter] = useState<string>("all");
  const [korpsFilter, setKorpsFilter] = useState<string>("all");
  const [quickPreset, setQuickPreset] = useState<"all" | "pimpinan" | "lek" | "luar">("all");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | "all">(24);

  // Modal states
  const [selectedPati, setSelectedPati] = useState<PejabatPati | null>(null);
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingPati, setEditingPati] = useState<PejabatPati | null>(null);
  const [formSuccessMessage, setFormSuccessMessage] = useState<string | null>(null);

  // Synchronization Metadata state
  const [syncMeta, setSyncMeta] = useState<ClientPatiSyncMetadata | null>(null);

  // Form input states
  const [formData, setFormData] = useState<Partial<PejabatPati>>({
    nama: "",
    pangkat: "Marsma TNI",
    bintang: 1,
    korps: "Lek",
    subKorps: "Avionik",
    nrp: "",
    jabatan: "",
    satuan: "",
    kotama: "Mabesau",
    lingkup: "Mabesau",
    almamater: "AAU 1994",
    tahunLulus: 1994,
    tmtPangkat: "",
    tmtJabatan: "",
    tglLahir: "",
    tempatLahir: "",
    usia: "",
    dikmilti: "Sesko TNI",
    dikumti: "S-1",
    kursus: "",
    keterangan: ""
  });

  // Load initial data from server (with local storage fallback) & sync automatically in background without buttons
  useEffect(() => {
    let isMounted = true;
    async function initData() {
      try {
        const serverRes = await fetchPatiFromServer();
        if (!isMounted) return;
        if (serverRes.metadata) {
          setSyncMeta(serverRes.metadata);

          // OTOMATIS TANPA TOMBOL:
          // Sinkronisasi data PATI TNI AU secara otomatis seminggu sekali di latar belakang
          const now = Date.now();
          const lastSync = serverRes.metadata.lastSyncTime || 0;
          const nextSync = serverRes.metadata.nextSyncTime || 0;
          const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

          if (now >= nextSync || (now - lastSync) >= SEVEN_DAYS_MS) {
            triggerInternetPatiSync("automated_weekly")
              .then((syncRes) => {
                if (syncRes.success && Array.isArray(syncRes.data) && syncRes.data.length > 0 && isMounted) {
                  setPatiList(syncRes.data);
                  savePejabatPatiData(syncRes.data);
                }
              })
              .catch((err) => {
                console.warn("[PATI Auto Sync] Silent sync notice:", err);
              });
          }
        }
        const baseData = serverRes.data && serverRes.data.length > 0 ? serverRes.data : loadPejabatPatiData();

        // Merge if allPersonnel contains any PATI not in baseData
        const existingNrp = new Set(baseData.map((p) => p.nrp));
        const newlyFound: PejabatPati[] = [];

        allPersonnel.forEach((p) => {
          const pktLower = (p.PANGKAT || "").toLowerCase();
          if (
            (pktLower.includes("mars") || pktLower.includes("marsekal")) &&
            !existingNrp.has(p.NRP)
          ) {
            let btg: 1 | 2 | 3 | 4 = 1;
            if (pktLower.includes("dya")) btg = 3;
            else if (pktLower.includes("da")) btg = 2;
            else if (pktLower.includes("marsekal tni") && !pktLower.includes("mars")) btg = 4;

            newlyFound.push({
              id: `PATI-SYNC-${p.NRP}`,
              nrp: p.NRP,
              nama: p.NAMA,
              pangkat: p.PANGKAT.includes("TNI") ? p.PANGKAT : `${p.PANGKAT} TNI`,
              bintang: btg,
              korps: (p as any).KORPS || "Lek",
              subKorps: p.SUB_KORPS || "Elektronika",
              jabatan: p.JABATAN,
              satuan: p.SATUAN || "",
              kotama: p.KOTAMA || "",
              lingkup: (p.KOTAMA || "").includes("Mabesau")
                ? "Mabesau"
                : (p.KOTAMA || "").includes("Koop")
                ? "Koopsudnas"
                : (p.KOTAMA || "").includes("Kodiklat")
                ? "Kodiklatau"
                : (p.KOTAMA || "").includes("Kohar")
                ? "Koharmatau"
                : (p.KOTAMA || "").includes("Pasgat")
                ? "Korpasgat"
                : "Luar Formasi TNI AU",
              almamater: `${p.SUMBER_PA || "AAU"} ${p.TAHUN_LULUS || ""}`.trim(),
              tahunLulus: p.TAHUN_LULUS ? Number(p.TAHUN_LULUS) : undefined,
              tmtPangkat: p.TMT_PANGKAT,
              tmtJabatan: p.TMT_JABATAN,
              tglLahir: p.TGL_LAHIR,
              tempatLahir: (p as any).TMP_LAHIR,
              usia: (p as any).USIA,
              dikmilti: p.DIKBANG || "Seskoau",
              dikumti: p.PENDIDIKAN,
              keterangan: "Tersinkronisasi otomatis dari Bank Data Personel"
            });
          }
        });

        if (newlyFound.length > 0) {
          const merged = [...baseData, ...newlyFound];
          setPatiList(merged);
          savePejabatPatiData(merged);
        } else {
          setPatiList(baseData);
        }
      } catch (e) {
        console.warn("[PATI] Inisialisasi data:", e);
        if (isMounted) setPatiList(loadPejabatPatiData());
      }
    }
    initData();

    // Pembaruan berkala di latar belakang setiap 1 jam secara otomatis tanpa tombol
    const backgroundRefreshInterval = setInterval(async () => {
      try {
        const refreshed = await fetchPatiFromServer();
        if (!isMounted) return;
        if (refreshed.data && refreshed.data.length > 0) {
          setPatiList(refreshed.data);
          savePejabatPatiData(refreshed.data);
        }
        if (refreshed.metadata) {
          setSyncMeta(refreshed.metadata);
        }
      } catch {
        // silent check
      }
    }, 60 * 60 * 1000);

    return () => {
      isMounted = false;
      clearInterval(backgroundRefreshInterval);
    };
  }, [allPersonnel]);

  // Quick preset filter handler
  const handlePresetChange = (preset: "all" | "pimpinan" | "lek" | "luar") => {
    setQuickPreset(preset);
    setCurrentPage(1);
    if (preset === "all") {
      setStarFilter("all");
      setLingkupFilter("all");
      setKorpsFilter("all");
    } else if (preset === "pimpinan") {
      setStarFilter("all");
      setLingkupFilter("Mabesau");
      setKorpsFilter("all");
    } else if (preset === "lek") {
      setStarFilter("all");
      setLingkupFilter("all");
      setKorpsFilter("Lek");
    } else if (preset === "luar") {
      setStarFilter("all");
      setLingkupFilter("Luar Formasi TNI AU");
      setKorpsFilter("all");
    }
  };

  // Filtered PATI dataset (urut pangkat tertinggi -> NRP terkecil)
  const filteredData = useMemo(() => {
    return patiList
      .filter((item) => {
        // Search check
        const query = searchTerm.toLowerCase();
        const matchSearch =
          !searchTerm ||
          item.nama.toLowerCase().includes(query) ||
          item.nrp.toLowerCase().includes(query) ||
          item.jabatan.toLowerCase().includes(query) ||
          item.satuan.toLowerCase().includes(query) ||
          item.kotama.toLowerCase().includes(query) ||
          item.almamater.toLowerCase().includes(query) ||
          (item.dikmilti && item.dikmilti.toLowerCase().includes(query));

        // Star filter
        const matchStar = starFilter === "all" || item.bintang === starFilter;

        // Lingkup filter
        const matchLingkup =
          lingkupFilter === "all" ||
          item.lingkup === lingkupFilter ||
          (lingkupFilter === "Luar Formasi TNI AU" &&
            (item.lingkup.includes("Luar") ||
              item.lingkup.includes("Kementerian") ||
              item.kotama.includes("Kemhan") ||
              item.kotama.includes("Mabes TNI") ||
              item.kotama.includes("Lemhannas") ||
              item.kotama.includes("BSSN")));

        // Korps filter
        const matchKorps =
          korpsFilter === "all" ||
          item.korps.toLowerCase() === korpsFilter.toLowerCase() ||
          (korpsFilter.toLowerCase() === "pasgat" && (item.korps.toLowerCase() === "pas" || item.korps.toLowerCase() === "pasgat")) ||
          ((korpsFilter.toLowerCase() === "log" || korpsFilter.toLowerCase() === "kal") && (item.korps.toLowerCase() === "kal" || item.korps.toLowerCase() === "log"));

        return matchSearch && matchStar && matchLingkup && matchKorps;
      })
      .sort((a, b) => comparePersonnelByRankAndNrp(a, b, "asc"));
  }, [patiList, searchTerm, starFilter, lingkupFilter, korpsFilter]);

  // Pagination logic
  const totalPages = pageSize === "all" ? 1 : Math.ceil(filteredData.length / pageSize);
  const paginatedData = useMemo(() => {
    if (pageSize === "all") return filteredData;
    const start = (currentPage - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, currentPage, pageSize]);

  // Statistics counters
  const stats = useMemo(() => {
    const total = patiList.length;
    const b4 = patiList.filter((p) => p.bintang === 4).length;
    const b3 = patiList.filter((p) => p.bintang === 3).length;
    const b2 = patiList.filter((p) => p.bintang === 2).length;
    const b1 = patiList.filter((p) => p.bintang === 1).length;
    const lek = patiList.filter((p) => p.korps.toLowerCase() === "lek").length;
    const luar = patiList.filter(
      (p) =>
        p.lingkup.includes("Luar") ||
        p.lingkup.includes("Kementerian") ||
        p.kotama.includes("Kemhan") ||
        p.kotama.includes("Mabes TNI") ||
        p.kotama.includes("Lemhannas") ||
        p.kotama.includes("BSSN")
    ).length;

    return { total, b4, b3, b2, b1, lek, luar };
  }, [patiList]);

  // Export to Excel (XLSX)
  const handleExportXLSX = () => {
    const exportRows = filteredData.map((item, idx) => ({
      No: idx + 1,
      Pangkat: item.pangkat,
      Bintang: `${item.bintang} Bintang`,
      Nama: item.nama,
      NRP: item.nrp,
      Jabatan: item.jabatan,
      Satuan: item.satuan,
      Kotama: item.kotama,
      Lingkup: item.lingkup,
      Korps: item.korps,
      "Sub Korps / Profesi": item.subKorps || "-",
      Almamater: item.almamater,
      "Pendidikan Militer": item.dikmilti || "-",
      "Pendidikan Umum": item.dikumti || "-",
      "TMT Jabatan": item.tmtJabatan || "-",
      "TMT Pangkat": item.tmtPangkat || "-",
      "Tempat Lahir": item.tempatLahir || "-",
      "Tanggal Lahir": item.tglLahir || "-",
      Usia: item.usia || "-",
      Kursus: item.kursus || "-"
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Pejabat TNI AU (PATI)");
    XLSX.writeFile(workbook, `Direktori_Pejabat_PATI_TNI_AU_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Export to CSV
  const handleExportCSV = () => {
    const headers = [
      "No",
      "Pangkat",
      "Bintang",
      "Nama",
      "NRP",
      "Jabatan",
      "Satuan",
      "Kotama",
      "Lingkup",
      "Korps",
      "Almamater",
      "Dikmilti"
    ];
    const rows = filteredData.map((p, i) => [
      i + 1,
      `"${p.pangkat}"`,
      p.bintang,
      `"${p.nama}"`,
      `"${p.nrp}"`,
      `"${p.jabatan}"`,
      `"${p.satuan}"`,
      `"${p.kotama}"`,
      `"${p.lingkup}"`,
      `"${p.korps}"`,
      `"${p.almamater}"`,
      `"${p.dikmilti || ""}"`
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Daftar_Pejabat_PATI_TNI_AU_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Print function
  const handlePrint = () => {
    window.print();
  };


  // Open modal to edit
  const handleOpenEdit = (pati: PejabatPati) => {
    setEditingPati(pati);
    setFormData({ ...pati });
    setFormSuccessMessage(null);
    setShowAddEditModal(true);
  };

  // Handle save form
  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama || !formData.jabatan) {
      alert("Mohon lengkapi Nama dan Jabatan Pejabat PATI!");
      return;
    }

    let updated: PejabatPati[];
    if (editingPati) {
      updated = patiList.map((p) =>
        p.id === editingPati.id
          ? ({ ...p, ...formData, isCustom: true } as PejabatPati)
          : p
      );
    } else {
      const newPati: PejabatPati = {
        ...(formData as PejabatPati),
        id: `PATI-CUSTOM-${Date.now()}`,
        isCustom: true
      };
      updated = [newPati, ...patiList];
    }

    setPatiList(updated);
    savePejabatPatiData(updated);
    setFormSuccessMessage(
      editingPati
        ? "Data Pejabat PATI berhasil diperbarui!"
        : "Pejabat PATI baru berhasil ditambahkan!"
    );
    setTimeout(() => {
      setShowAddEditModal(false);
      setFormSuccessMessage(null);
    }, 900);
  };

  // Delete handler
  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Apakah Anda yakin ingin menghapus data pejabat ini?")) {
      const updated = patiList.filter((p) => p.id !== id);
      setPatiList(updated);
      savePejabatPatiData(updated);
      if (selectedPati?.id === id) setSelectedPati(null);
    }
  };

  // Reset data to defaults
  const handleResetData = () => {
    if (confirm("Kembalikan seluruh daftar Pejabat PATI ke data standar awal?")) {
      const res = resetPejabatPatiData();
      setPatiList(res);
    }
  };

  // Render Stars Component
  const renderStars = (bintang: number, size: "sm" | "md" | "lg" = "md") => {
    const starSize = size === "sm" ? "w-2.5 h-2.5" : size === "md" ? "w-3.5 h-3.5" : "w-5 h-5";
    return (
      <div className="flex items-center gap-0.5" title={`Perwira Tinggi Bintang ${bintang}`}>
        {Array.from({ length: bintang }).map((_, i) => (
          <Star
            key={i}
            className={`${starSize} fill-amber-400 text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]`}
          />
        ))}
      </div>
    );
  };

  // Render Korps Badge with distinctive colors
  const renderKorpsBadge = (korps: string) => {
    const k = (korps || "").toUpperCase();
    let colorCls = "bg-zinc-800 text-zinc-300 border-zinc-700";
    if (k.includes("LEK")) {
      colorCls = "bg-emerald-950/80 text-emerald-300 border-emerald-700/60 shadow-[0_0_10px_rgba(16,185,129,0.2)]";
    } else if (k.includes("PNB")) {
      colorCls = "bg-sky-950/80 text-sky-300 border-sky-700/60";
    } else if (k.includes("TEK")) {
      colorCls = "bg-amber-950/80 text-amber-300 border-amber-700/60";
    } else if (k.includes("PASGAT") || k === "PAS") {
      colorCls = "bg-rose-950/80 text-rose-300 border-rose-700/60";
    } else if (k.includes("POM")) {
      colorCls = "bg-indigo-950/80 text-indigo-300 border-indigo-700/60";
    } else if (k.includes("LOG") || k.includes("KAL")) {
      colorCls = "bg-slate-800 text-slate-300 border-slate-600";
    } else if (k.includes("ADM")) {
      colorCls = "bg-purple-950/80 text-purple-300 border-purple-700/60";
    } else if (k.includes("KES")) {
      colorCls = "bg-teal-950/80 text-teal-300 border-teal-700/60";
    } else if (k.includes("NAV")) {
      colorCls = "bg-cyan-950/80 text-cyan-300 border-cyan-700/60";
    } else if (k.includes("KUM")) {
      colorCls = "bg-red-950/80 text-red-300 border-red-700/60";
    } else if (k.includes("SUS")) {
      colorCls = "bg-orange-950/80 text-orange-300 border-orange-700/60";
    }

    return (
      <span className={`text-[10px] font-black tracking-wider px-2 py-0.5 rounded border uppercase font-mono ${colorCls}`}>
        {korps}
      </span>
    );
  };

  // Rank badge styling
  const renderRankBadge = (pangkat: string, bintang: number) => {
    let bg = "bg-zinc-800 border-zinc-700 text-zinc-300";
    if (bintang === 4) bg = "bg-amber-500/20 border-amber-500/60 text-amber-300 font-black";
    else if (bintang === 3) bg = "bg-yellow-500/20 border-yellow-500/50 text-yellow-300 font-bold";
    else if (bintang === 2) bg = "bg-blue-500/20 border-blue-500/50 text-blue-300 font-bold";
    else if (bintang === 1) bg = "bg-indigo-500/20 border-indigo-500/50 text-indigo-300 font-semibold";

    return (
      <span className={`text-[10px] px-2 py-0.5 rounded border ${bg} flex items-center gap-1`}>
        <span>{pangkat}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4 animate-fade-in text-zinc-100">
      {/* HEADER SECTION */}
      <div className="bg-linear-to-r from-zinc-950 via-zinc-900 to-slate-900 p-4 sm:p-5 rounded-xl border border-zinc-800 shadow-xl relative overflow-hidden">
        {/* Decorative Golden Ambient Flare */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 left-1/3 w-64 h-64 bg-blue-500/5 rounded-full blur-2xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500/20 via-yellow-600/10 to-amber-900/30 border border-amber-500/40 flex items-center justify-center text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] shrink-0">
              <Shield className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black tracking-wide text-white uppercase font-sans">
                  PEJABAT TNI AU (PATI)
                </h1>
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/50 text-[10px] font-black px-2 py-0.5 rounded flex items-center gap-1 shadow-xs">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  PERWIRA TINGGI
                </span>
                <span className="bg-blue-500/20 text-blue-300 border border-blue-500/40 text-[9px] font-bold px-1.5 py-0.2 rounded hidden sm:inline-block">
                  PERPRES 84/2025
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>Direktori &amp; Profil Lengkap Kepemimpinan Perwira Tinggi TNI Angkatan Udara</span>
                <span className="text-zinc-600">•</span>
                <span className="text-zinc-500">Mabesau, Kotamaops, Kotamabin, Balakpus, &amp; Penugasan Luar Formasi</span>
              </p>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={handleExportXLSX}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-emerald-400 border border-zinc-700 hover:border-emerald-500/50 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
              title="Unduh seluruh data pejabat terfilter ke format Microsoft Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export Excel</span>
            </button>

            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 rounded-lg text-xs font-bold transition-all cursor-pointer"
              title="Unduh format CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">CSV</span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-zinc-700 hover:border-amber-500/50 rounded-lg text-xs font-bold transition-all cursor-pointer"
              title="Cetak direktori pejabat PATI"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cetak</span>
            </button>

            {onOpenBaganValidasi && (
              <button
                onClick={onOpenBaganValidasi}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-linear-to-r from-blue-900/80 to-purple-900/80 hover:from-blue-800 hover:to-purple-800 text-yellow-300 border border-yellow-500/40 rounded-lg text-xs font-black transition-all cursor-pointer"
                title="Buka Bagan Validasi Organisasi TNI AU"
              >
                <Building2 className="w-3.5 h-3.5 text-yellow-400" />
                <span className="hidden sm:inline">Bagan Validasi</span>
              </button>
            )}
          </div>
        </div>

        {/* TOP EXECUTIVE METRIC COUNTERS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mt-4 pt-3 border-t border-zinc-800/80">
          {/* Total PATI */}
          <div
            onClick={() => handlePresetChange("all")}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              quickPreset === "all" && starFilter === "all"
                ? "bg-zinc-800 border-amber-500/50 shadow-sm"
                : "bg-zinc-900/80 border-zinc-800 hover:border-zinc-700"
            }`}
          >
            <div className="flex items-center justify-between text-zinc-400 text-[10px] font-bold uppercase tracking-wider">
              <span>Total PATI</span>
              <Award className="w-3 h-3 text-amber-400" />
            </div>
            <div className="text-xl font-black text-white mt-0.5">{stats.total}</div>
            <div className="text-[9px] text-zinc-500 font-medium">Perwira Tinggi</div>
          </div>

          {/* Bintang 4 */}
          <div
            onClick={() => {
              setStarFilter(4);
              setQuickPreset("all");
            }}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              starFilter === 4
                ? "bg-amber-950/40 border-amber-500 text-amber-200 shadow-md"
                : "bg-zinc-900/80 border-zinc-800 hover:border-amber-700/50"
            }`}
          >
            <div className="flex items-center justify-between text-amber-400 text-[10px] font-black uppercase tracking-wider">
              <span>Bintang 4</span>
              <div className="flex">{renderStars(4, "sm")}</div>
            </div>
            <div className="text-xl font-black text-amber-300 mt-0.5">{stats.b4}</div>
            <div className="text-[9px] text-amber-500/80 font-bold truncate">Marsekal TNI (Kasau &amp; Wamenhan)</div>
          </div>

          {/* Bintang 3 */}
          <div
            onClick={() => {
              setStarFilter(3);
              setQuickPreset("all");
            }}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              starFilter === 3
                ? "bg-yellow-950/40 border-yellow-500 text-yellow-200 shadow-md"
                : "bg-zinc-900/80 border-zinc-800 hover:border-yellow-700/50"
            }`}
          >
            <div className="flex items-center justify-between text-yellow-400 text-[10px] font-black uppercase tracking-wider">
              <span>Bintang 3</span>
              <div className="flex">{renderStars(3, "sm")}</div>
            </div>
            <div className="text-xl font-black text-yellow-300 mt-0.5">{stats.b3}</div>
            <div className="text-[9px] text-yellow-500/80 font-bold truncate">Marsdya TNI</div>
          </div>

          {/* Bintang 2 */}
          <div
            onClick={() => {
              setStarFilter(2);
              setQuickPreset("all");
            }}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              starFilter === 2
                ? "bg-blue-950/40 border-blue-500 text-blue-200 shadow-md"
                : "bg-zinc-900/80 border-zinc-800 hover:border-blue-700/50"
            }`}
          >
            <div className="flex items-center justify-between text-blue-400 text-[10px] font-bold uppercase tracking-wider">
              <span>Bintang 2</span>
              <div className="flex">{renderStars(2, "sm")}</div>
            </div>
            <div className="text-xl font-black text-blue-300 mt-0.5">{stats.b2}</div>
            <div className="text-[9px] text-blue-500/80 font-bold truncate">Marsda TNI</div>
          </div>

          {/* Bintang 1 */}
          <div
            onClick={() => {
              setStarFilter(1);
              setQuickPreset("all");
            }}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              starFilter === 1
                ? "bg-indigo-950/40 border-indigo-500 text-indigo-200 shadow-md"
                : "bg-zinc-900/80 border-zinc-800 hover:border-indigo-700/50"
            }`}
          >
            <div className="flex items-center justify-between text-indigo-400 text-[10px] font-bold uppercase tracking-wider">
              <span>Bintang 1</span>
              <div className="flex">{renderStars(1, "sm")}</div>
            </div>
            <div className="text-xl font-black text-indigo-300 mt-0.5">{stats.b1}</div>
            <div className="text-[9px] text-indigo-500/80 font-bold truncate">Marsma TNI</div>
          </div>

          {/* Korps Elektronika (Lek) */}
          <div
            onClick={() => handlePresetChange("lek")}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              quickPreset === "lek"
                ? "bg-emerald-950/40 border-emerald-500 text-emerald-200 shadow-md"
                : "bg-zinc-900/80 border-zinc-800 hover:border-emerald-700/50"
            }`}
          >
            <div className="flex items-center justify-between text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
              <span>Korps Lek</span>
              <Sparkles className="w-3 h-3 text-emerald-400" />
            </div>
            <div className="text-xl font-black text-emerald-300 mt-0.5">{stats.lek}</div>
            <div className="text-[9px] text-emerald-500/80 font-bold truncate">Elektronika / Radar</div>
          </div>

          {/* Luar Formasi TNI AU */}
          <div
            onClick={() => handlePresetChange("luar")}
            className={`p-2.5 rounded-lg border transition-all cursor-pointer ${
              quickPreset === "luar"
                ? "bg-purple-950/40 border-purple-500 text-purple-200 shadow-md"
                : "bg-zinc-900/80 border-zinc-800 hover:border-purple-700/50"
            }`}
          >
            <div className="flex items-center justify-between text-purple-400 text-[10px] font-bold uppercase tracking-wider">
              <span>Luar Formasi</span>
              <Building2 className="w-3 h-3 text-purple-400" />
            </div>
            <div className="text-xl font-black text-purple-300 mt-0.5">{stats.luar}</div>
            <div className="text-[9px] text-purple-500/80 font-bold truncate">Kemhan/Lemhannas/BSSN</div>
          </div>
        </div>
      </div>

      {/* FILTER & TOOLBAR BAR */}
      <div className="bg-zinc-900 p-3.5 rounded-xl border border-zinc-800 shadow-md space-y-3">
        {/* Preset Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[10px] font-black uppercase text-zinc-400 mr-1 flex items-center gap-1">
              <Filter className="w-3 h-3 text-amber-400" />
              Preset:
            </span>
            <button
              onClick={() => handlePresetChange("all")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                quickPreset === "all" && starFilter === "all" && lingkupFilter === "all" && korpsFilter === "all"
                  ? "bg-amber-500 text-black shadow-xs"
                  : "bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
              }`}
            >
              Semua PATI ({stats.total})
            </button>
            <button
              onClick={() => handlePresetChange("pimpinan")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                quickPreset === "pimpinan"
                  ? "bg-amber-500 text-black shadow-xs"
                  : "bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
              }`}
            >
              Pimpinan Mabesau
            </button>
            <button
              onClick={() => handlePresetChange("lek")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                quickPreset === "lek"
                  ? "bg-emerald-500 text-black shadow-xs"
                  : "bg-zinc-800 hover:bg-zinc-700 text-emerald-400"
              }`}
            >
              Korps Elektronika ({stats.lek})
            </button>
            <button
              onClick={() => handlePresetChange("luar")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                quickPreset === "luar"
                  ? "bg-purple-500 text-white shadow-xs"
                  : "bg-zinc-800 hover:bg-zinc-700 text-purple-300"
              }`}
            >
              Penugasan Luar Formasi ({stats.luar})
            </button>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
            <button
              onClick={() => setViewMode("grid")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                viewMode === "grid"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-zinc-400 hover:text-white"
              }`}
              title="Tampilan Kartu Eksekutif"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kartu</span>
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                viewMode === "table"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-zinc-400 hover:text-white"
              }`}
              title="Tampilan Tabel Matriks"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tabel</span>
            </button>
          </div>
        </div>

        {/* Inputs & Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari Nama, NRP, Jabatan, Satuan..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-8 pr-8 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white placeholder-zinc-500 focus:outline-hidden focus:border-amber-500 transition-colors"
            />
            {searchTerm && (
              <button
                onClick={() => {
                  setSearchTerm("");
                  setCurrentPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Tingkat Pangkat / Bintang */}
          <select
            value={starFilter === "all" ? "all" : String(starFilter)}
            onChange={(e) => {
              const val = e.target.value;
              setStarFilter(val === "all" ? "all" : (Number(val) as 1 | 2 | 3 | 4));
              setCurrentPage(1);
            }}
            className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-hidden focus:border-amber-500 cursor-pointer"
          >
            <option value="all">Semua Strata Pangkat / Bintang</option>
            <option value="4">⭐⭐⭐⭐ Bintang 4 (Marsekal TNI)</option>
            <option value="3">⭐⭐⭐ Bintang 3 (Marsdya TNI)</option>
            <option value="2">⭐⭐ Bintang 2 (Marsda TNI)</option>
            <option value="1">⭐ Bintang 1 (Marsma TNI)</option>
          </select>

          {/* Lingkup / Kotama */}
          <select
            value={lingkupFilter}
            onChange={(e) => {
              setLingkupFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-hidden focus:border-amber-500 cursor-pointer"
          >
            <option value="all">Semua Lingkup Penugasan</option>
            <option value="Mabesau">Mabesau &amp; Balakpus</option>
            <option value="Koopsudnas">Koopsudnas &amp; Jajaran (Kosek/Lanud)</option>
            <option value="Kodiklatau">Kodiklatau, AAU &amp; Seskoau</option>
            <option value="Koharmatau">Koharmatau &amp; Depohar</option>
            <option value="Korpasgat">Korpasgat</option>
            <option value="Luar Formasi TNI AU">Luar Formasi (Kemhan, Lemhannas, BSSN, dll.)</option>
          </select>

          {/* Korps Filter */}
          <select
            value={korpsFilter}
            onChange={(e) => {
              setKorpsFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-hidden focus:border-amber-500 cursor-pointer"
          >
            <option value="all">Semua Korps (Lek, Pnb, Tek, dll.)</option>
            <option value="Lek">Lek (Elektronika / Radar / Kom / Avi)</option>
            <option value="Pnb">Pnb (Penerbang)</option>
            <option value="Tek">Tek (Teknik)</option>
            <option value="Pasgat">Pasgat / Pas (Pasukan Gerak Cepat)</option>
            <option value="Nav">Nav (Navigator)</option>
            <option value="Kal">Kal / Log (Pembekalan &amp; Logistik)</option>
            <option value="Adm">Adm (Administrasi)</option>
            <option value="Kes">Kes (Kesehatan / Dokter)</option>
            <option value="Pom">Pom (Polisi Militer)</option>
            <option value="Sus">Sus (Khusus / Intelijen)</option>
            <option value="Kum">Kum (Hukum)</option>
          </select>
        </div>

        {/* Results summary bar */}
        <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
          <div>
            Menampilkan <span className="font-bold text-amber-400">{filteredData.length}</span> dari {patiList.length} Perwira Tinggi
            {(searchTerm || starFilter !== "all" || lingkupFilter !== "all" || korpsFilter !== "all") && (
              <span className="text-zinc-500 italic ml-1">(Tersaring)</span>
            )}
          </div>

          {(searchTerm || starFilter !== "all" || lingkupFilter !== "all" || korpsFilter !== "all") && (
            <button
              onClick={() => {
                setSearchTerm("");
                setStarFilter("all");
                setLingkupFilter("all");
                setKorpsFilter("all");
                setQuickPreset("all");
              }}
              className="text-[10px] text-amber-400 hover:text-amber-300 flex items-center gap-1 font-bold underline cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* CONTENT AREA: GRID VIEW OR TABLE VIEW */}
      {filteredData.length === 0 ? (
        <div className="p-12 text-center bg-zinc-900 rounded-xl border border-zinc-800">
          <Shield className="w-10 h-10 text-zinc-600 mx-auto mb-2 opacity-50" />
          <h3 className="text-sm font-bold text-zinc-300">Tidak ada data pejabat PATI yang sesuai</h3>
          <p className="text-xs text-zinc-500 mt-1">Coba sesuaikan kata kunci pencarian atau bersihkan filter yang aktif.</p>
          <button
            onClick={() => {
              setSearchTerm("");
              setStarFilter("all");
              setLingkupFilter("all");
              setKorpsFilter("all");
              setQuickPreset("all");
            }}
            className="mt-3 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-xs text-amber-400 font-bold rounded-lg border border-zinc-700 cursor-pointer"
          >
            Reset Semua Filter
          </button>
        </div>
      ) : viewMode === "grid" ? (
        /* CARD GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {paginatedData.map((pati) => {
            const isLek = pati.korps.toLowerCase() === "lek";
            const isFourStar = pati.bintang === 4;
            const isThreeStar = pati.bintang === 3;

            return (
              <div
                key={pati.id}
                onClick={() => setSelectedPati(pati)}
                className={`p-4 rounded-xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between group hover:-translate-y-0.5 shadow-md ${
                  isFourStar
                    ? "bg-gradient-to-br from-amber-950/30 via-zinc-900 to-zinc-900 border-amber-500/60 shadow-[0_4px_20px_rgba(245,158,11,0.15)]"
                    : isThreeStar
                    ? "bg-gradient-to-br from-yellow-950/20 via-zinc-900 to-zinc-900 border-yellow-500/40"
                    : isLek
                    ? "bg-gradient-to-br from-emerald-950/20 via-zinc-900 to-zinc-900 border-emerald-600/40 hover:border-emerald-500/70"
                    : "bg-zinc-900 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                {/* Top Row: Stars + Rank + Korps */}
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                    <div className="flex items-center gap-1.5">
                      {renderStars(pati.bintang, "sm")}
                      {renderRankBadge(pati.pangkat, pati.bintang)}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {renderKorpsBadge(pati.korps)}
                      {pati.subKorps && (
                        <span className="text-[9px] font-mono text-zinc-400 bg-zinc-800/80 px-1.5 py-0.5 rounded border border-zinc-700">
                          {pati.subKorps}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Officer Name & Position */}
                  <div className="mt-2.5">
                    <h3 className="text-sm font-black text-white group-hover:text-amber-300 transition-colors line-clamp-1">
                      {pati.nama}
                    </h3>
                    <div className="text-[11px] font-bold text-amber-400/90 mt-1 line-clamp-2 leading-tight">
                      {pati.jabatan}
                    </div>
                  </div>

                  {/* Unit & Kotama Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    <span className="text-[10px] font-medium bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded border border-zinc-700/60 flex items-center gap-1">
                      <Building2 className="w-2.5 h-2.5 text-zinc-400" />
                      {pati.satuan}
                    </span>
                    <span className="text-[10px] font-bold bg-blue-950/40 text-blue-300 px-1.5 py-0.5 rounded border border-blue-800/40">
                      {pati.kotama}
                    </span>
                  </div>

                  {/* Metadata: NRP, Almamater, Dikmilti */}
                  <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-zinc-800/60 text-[10px] text-zinc-400">
                    <div>
                      <span className="text-zinc-500 block">NRP:</span>
                      <span className="font-mono font-bold text-zinc-300">{pati.nrp}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block">Almamater:</span>
                      <span className="font-bold text-zinc-300 truncate block">{pati.almamater}</span>
                    </div>
                    {pati.dikmilti && (
                      <div className="col-span-2">
                        <span className="text-zinc-500 block">Dikmilti:</span>
                        <span className="font-medium text-amber-300/80 truncate block">{pati.dikmilti}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Row Buttons */}
                <div className="mt-3 pt-2.5 border-t border-zinc-800/60 flex items-center justify-between text-xs">
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {pati.usia ? `Usia: ${pati.usia}` : pati.tmtJabatan ? `TMT: ${pati.tmtJabatan}` : ""}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEdit(pati);
                      }}
                      className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-amber-400 rounded transition-colors"
                      title="Edit Data Pejabat"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {pati.isCustom && (
                      <button
                        onClick={(e) => handleDelete(pati.id, e)}
                        className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-red-400 rounded transition-colors"
                        title="Hapus Data Custom"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <span className="text-amber-400 flex items-center gap-0.5 text-[10px] font-bold group-hover:translate-x-0.5 transition-transform ml-1">
                      Detail <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* TABLE VIEW */
        <div className="bg-zinc-900 rounded-xl border border-zinc-800 overflow-hidden shadow-xl">
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-zinc-950 text-zinc-400 uppercase text-[10px] font-black tracking-wider sticky top-0 z-10 border-b border-zinc-800">
                <tr>
                  <th className="py-2.5 px-3 text-center w-10">No</th>
                  <th className="py-2.5 px-3">Bintang / Pangkat</th>
                  <th className="py-2.5 px-3">Nama Lengkap &amp; Gelar</th>
                  <th className="py-2.5 px-3 font-mono">NRP</th>
                  <th className="py-2.5 px-3">Jabatan Sekarang</th>
                  <th className="py-2.5 px-3">Satuan / Kotama</th>
                  <th className="py-2.5 px-3">Korps</th>
                  <th className="py-2.5 px-3">Almamater</th>
                  <th className="py-2.5 px-3">Dikmilti</th>
                  <th className="py-2.5 px-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80 font-normal">
                {paginatedData.map((pati, idx) => (
                  <tr
                    key={pati.id}
                    onClick={() => setSelectedPati(pati)}
                    className="hover:bg-zinc-800/60 transition-colors cursor-pointer group"
                  >
                    <td className="py-2.5 px-3 text-center font-mono text-zinc-500 text-[11px]">
                      {(pageSize === "all" ? 0 : (currentPage - 1) * pageSize) + idx + 1}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        {renderStars(pati.bintang, "sm")}
                        {renderRankBadge(pati.pangkat, pati.bintang)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-white group-hover:text-amber-300 transition-colors">
                        {pati.nama}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {pati.tempatLahir ? `${pati.tempatLahir}, ${pati.tglLahir || ""}` : ""}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-zinc-300 whitespace-nowrap">
                      {pati.nrp}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-amber-300/90 leading-tight">
                        {pati.jabatan}
                      </div>
                      {pati.tmtJabatan && (
                        <div className="text-[9px] text-zinc-500 font-mono mt-0.5">
                          TMT: {pati.tmtJabatan}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-semibold text-zinc-200">{pati.satuan}</div>
                      <div className="text-[10px] text-zinc-400">{pati.kotama}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        {renderKorpsBadge(pati.korps)}
                        {pati.subKorps && (
                          <span className="text-[9px] text-zinc-400 font-mono">
                            {pati.subKorps}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-zinc-300 font-medium">
                      {pati.almamater}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-amber-400/80 font-medium text-[11px]">
                      {pati.dikmilti || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPati(pati);
                          }}
                          className="p-1 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded cursor-pointer"
                          title="Lihat Profil Lengkap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEdit(pati);
                          }}
                          className="p-1 hover:bg-zinc-700 text-zinc-400 hover:text-amber-400 rounded cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PAGINATION CONTROLS */}
      {filteredData.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-zinc-900/90 border border-zinc-800 p-3 rounded-xl text-xs text-zinc-300">
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">Tampilkan:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                const val = e.target.value === "all" ? "all" : Number(e.target.value);
                setPageSize(val);
                setCurrentPage(1);
              }}
              className="px-2 py-1 bg-zinc-950 border border-zinc-700 rounded text-amber-400 font-bold focus:outline-hidden cursor-pointer"
            >
              <option value={24}>24 baris</option>
              <option value={48}>48 baris</option>
              <option value={96}>96 baris</option>
              <option value="all">Semua ({filteredData.length})</option>
            </select>
            <span className="text-zinc-500">|</span>
            <span className="text-zinc-400">
              Menampilkan{" "}
              <strong className="text-amber-400">
                {pageSize === "all" ? 1 : Math.min((currentPage - 1) * pageSize + 1, filteredData.length)}-
                {pageSize === "all" ? filteredData.length : Math.min(currentPage * pageSize, filteredData.length)}
              </strong>{" "}
              dari <strong className="text-white">{filteredData.length}</strong> Perwira Tinggi
            </span>
          </div>

          {pageSize !== "all" && totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:hover:bg-zinc-800 rounded text-xs font-bold text-zinc-200 transition-colors cursor-pointer"
              >
                Prev
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
                .map((p, idx, arr) => {
                  const prev = arr[idx - 1];
                  const showEllipsis = prev && p - prev > 1;
                  return (
                    <React.Fragment key={p}>
                      {showEllipsis && <span className="px-1 text-zinc-600">...</span>}
                      <button
                        onClick={() => setCurrentPage(p)}
                        className={`w-7 h-7 rounded text-xs font-bold transition-all cursor-pointer ${
                          currentPage === p
                            ? "bg-amber-500 text-black shadow-xs font-black"
                            : "bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        }`}
                      >
                        {p}
                      </button>
                    </React.Fragment>
                  );
                })}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:hover:bg-zinc-800 rounded text-xs font-bold text-zinc-200 transition-colors cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* MODAL DETAIL PROFIL PEJABAT PATI */}
      {selectedPati && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl relative">
            {/* Modal Header */}
            <div className="bg-linear-to-r from-zinc-950 via-zinc-900 to-amber-950/40 p-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black text-white uppercase">
                      PROFIL PERWIRA TINGGI (PATI)
                    </h2>
                    {renderStars(selectedPati.bintang, "sm")}
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    Direktori Kepemimpinan TNI AU • Validasi Perpres 84/2025
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => window.print()}
                  className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-amber-400 rounded-lg transition-colors cursor-pointer"
                  title="Cetak Dossier Profil Ini"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedPati(null)}
                  className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Header Box with Rank & Name */}
              <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    {renderStars(selectedPati.bintang, "md")}
                    <span className="text-xs font-black text-amber-400 uppercase tracking-wider">
                      {selectedPati.pangkat}
                    </span>
                    {renderKorpsBadge(selectedPati.korps)}
                  </div>
                  <h3 className="text-lg font-black text-white">{selectedPati.nama}</h3>
                  <div className="text-xs font-bold text-amber-300/90 mt-1">
                    {selectedPati.jabatan}
                  </div>
                </div>

                <div className="sm:text-right shrink-0">
                  <span className="text-[10px] text-zinc-500 uppercase block">NRP</span>
                  <span className="text-base font-mono font-black text-white tracking-wider">
                    {selectedPati.nrp}
                  </span>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {selectedPati.satuan} ({selectedPati.kotama})
                  </div>
                </div>
              </div>

              {/* Data Grid: 2 Columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Riwayat Jabatan & Satuan */}
                <div className="bg-zinc-950/60 p-3.5 rounded-xl border border-zinc-800/80 space-y-2">
                  <h4 className="text-[11px] font-black uppercase text-amber-400 flex items-center gap-1.5 border-b border-zinc-800 pb-1.5">
                    <Briefcase className="w-3.5 h-3.5" />
                    Penugasan &amp; Kedinasan
                  </h4>
                  <div className="space-y-1.5 text-zinc-300">
                    <div>
                      <span className="text-zinc-500 text-[10px] block">Jabatan Struktural:</span>
                      <span className="font-bold text-white">{selectedPati.jabatan}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 text-[10px] block">Satuan / Markas:</span>
                      <span className="font-medium">{selectedPati.satuan}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 text-[10px] block">Kotama / Kementerian:</span>
                      <span className="font-semibold text-blue-300">{selectedPati.kotama}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 text-[10px] block">Lingkup Penugasan:</span>
                      <span className="font-medium text-zinc-200">{selectedPati.lingkup}</span>
                    </div>
                    {selectedPati.tmtJabatan && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">TMT Jabatan:</span>
                        <span className="font-mono text-zinc-200">{selectedPati.tmtJabatan}</span>
                      </div>
                    )}
                    {selectedPati.tmtPangkat && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">TMT Pangkat:</span>
                        <span className="font-mono text-zinc-200">{selectedPati.tmtPangkat}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Pendidikan & Almamater */}
                <div className="bg-zinc-950/60 p-3.5 rounded-xl border border-zinc-800/80 space-y-2">
                  <h4 className="text-[11px] font-black uppercase text-amber-400 flex items-center gap-1.5 border-b border-zinc-800 pb-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Pendidikan &amp; Pelatihan
                  </h4>
                  <div className="space-y-1.5 text-zinc-300">
                    <div>
                      <span className="text-zinc-500 text-[10px] block">Almamater / Dikma:</span>
                      <span className="font-bold text-white">{selectedPati.almamater}</span>
                    </div>
                    {selectedPati.dikmilti && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">Pendidikan Militer Tertinggi:</span>
                        <span className="font-bold text-amber-300">{selectedPati.dikmilti}</span>
                      </div>
                    )}
                    {selectedPati.dikumti && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">Pendidikan Umum:</span>
                        <span className="font-medium text-zinc-200">{selectedPati.dikumti}</span>
                      </div>
                    )}
                    {selectedPati.kursus && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">Kursus / Spesialisasi:</span>
                        <span className="text-zinc-300 text-[11px]">{selectedPati.kursus}</span>
                      </div>
                    )}
                    {selectedPati.tempatLahir && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">Tempat / Tgl Lahir:</span>
                        <span className="text-zinc-300">
                          {selectedPati.tempatLahir}, {selectedPati.tglLahir || "-"}
                        </span>
                      </div>
                    )}
                    {selectedPati.usia && (
                      <div>
                        <span className="text-zinc-500 text-[10px] block">Usia Saat Ini:</span>
                        <span className="font-mono font-bold text-zinc-200">{selectedPati.usia}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Ketentuan Pensiun Sesuai UU No 3 Tahun 2025 / SE/23/VIII/2025 */}
              <div className="bg-amber-950/20 border border-amber-500/30 p-3.5 rounded-xl">
                <div className="flex items-center gap-1.5 text-amber-400 font-bold text-xs mb-1">
                  <Info className="w-3.5 h-3.5" />
                  <span>Ketentuan Masa Dinas &amp; Batas Usia Pensiun (BUP)</span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  Berdasarkan UU No 3 Tahun 2025 &amp; SE/23/VIII/2025: BUP Perwira Tinggi Bintang 4 (Marsekal) adalah <strong>63 tahun</strong>, Bintang 3 (Marsdya) adalah <strong>62 tahun</strong>, Bintang 2 (Marsda) adalah <strong>61 tahun</strong>, dan Bintang 1 (Marsma) maksimal <strong>60 tahun</strong> (masa transisi 58 s.d. 60 tahun).
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-zinc-950 p-3.5 border-t border-zinc-800 flex items-center justify-between shrink-0">
              <button
                onClick={() => {
                  const p = selectedPati;
                  setSelectedPati(null);
                  handleOpenEdit(p);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-zinc-700 rounded-lg text-xs font-bold transition-all cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Data</span>
              </button>

              <button
                onClick={() => setSelectedPati(null)}
                className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL FORM TAMBAH / EDIT PEJABAT */}
      {showAddEditModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Header */}
            <div className="bg-zinc-950 p-4 border-b border-zinc-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white uppercase">
                    {editingPati ? "EDIT DATA PEJABAT PATI" : "TAMBAH PEJABAT PATI BARU"}
                  </h3>
                  <p className="text-[10px] text-zinc-400">
                    Form pembaruan data struktural Perwira Tinggi TNI Angkatan Udara
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddEditModal(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveForm} className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs">
              {formSuccessMessage && (
                <div className="p-3 bg-emerald-950/60 border border-emerald-500 text-emerald-300 rounded-lg flex items-center gap-2 font-bold animate-pulse">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{formSuccessMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Nama Lengkap */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    Nama Lengkap &amp; Gelar <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Ir. Teguh Darmawan, M.T."
                    value={formData.nama || ""}
                    onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Pangkat */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    Pangkat &amp; Strata <span className="text-red-400">*</span>
                  </label>
                  <select
                    value={formData.pangkat || "Marsma TNI"}
                    onChange={(e) => {
                      const pkt = e.target.value;
                      let btg: 1 | 2 | 3 | 4 = 1;
                      if (pkt.includes("Marsekal TNI")) btg = 4;
                      else if (pkt.includes("Marsdya")) btg = 3;
                      else if (pkt.includes("Marsda")) btg = 2;
                      else btg = 1;
                      setFormData({ ...formData, pangkat: pkt, bintang: btg });
                    }}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  >
                    <option value="Marsma TNI">Marsma TNI (Bintang 1)</option>
                    <option value="Marsda TNI">Marsda TNI (Bintang 2)</option>
                    <option value="Marsdya TNI">Marsdya TNI (Bintang 3)</option>
                    <option value="Marsekal TNI">Marsekal TNI (Bintang 4)</option>
                  </select>
                </div>

                {/* Korps */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    Korps <span className="text-red-400">*</span>
                  </label>
                  <select
                    value={formData.korps || "Lek"}
                    onChange={(e) => setFormData({ ...formData, korps: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  >
                    <option value="Lek">Lek (Elektronika)</option>
                    <option value="Pnb">Pnb (Penerbang)</option>
                    <option value="Tek">Tek (Teknik)</option>
                    <option value="Pasgat">Pasgat (Pasukan Gerak Cepat)</option>
                    <option value="Pom">Pom (Polisi Militer)</option>
                    <option value="Log">Log (Logistik)</option>
                    <option value="Adm">Adm (Administrasi)</option>
                    <option value="Kes">Kes (Kesehatan)</option>
                    <option value="Sus">Sus (Khusus)</option>
                  </select>
                </div>

                {/* NRP */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    NRP <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: 517461"
                    value={formData.nrp || ""}
                    onChange={(e) => setFormData({ ...formData, nrp: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white font-mono focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Sub Korps / Profesi */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    Sub Korps / Profesi
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Radar, Avionik, Komunikasi, Tempur"
                    value={formData.subKorps || ""}
                    onChange={(e) => setFormData({ ...formData, subKorps: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Jabatan */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    Jabatan Struktural <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Kadiskomlekau / Kapoksahli Koopsudnas"
                    value={formData.jabatan || ""}
                    onChange={(e) => setFormData({ ...formData, jabatan: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Satuan */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">Satuan</label>
                  <input
                    type="text"
                    placeholder="Contoh: Diskomlekau / Makoopsudnas"
                    value={formData.satuan || ""}
                    onChange={(e) => setFormData({ ...formData, satuan: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Kotama / Lingkup */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">Kotama</label>
                  <input
                    type="text"
                    placeholder="Contoh: Mabesau / Koopsudnas / Kemhan RI"
                    value={formData.kotama || ""}
                    onChange={(e) => setFormData({ ...formData, kotama: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Lingkup Penugasan */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">Lingkup</label>
                  <select
                    value={formData.lingkup || "Mabesau"}
                    onChange={(e) => setFormData({ ...formData, lingkup: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  >
                    <option value="Mabesau">Mabesau</option>
                    <option value="Koopsudnas">Koopsudnas</option>
                    <option value="Kodiklatau">Kodiklatau</option>
                    <option value="Koharmatau">Koharmatau</option>
                    <option value="Korpasgat">Korpasgat</option>
                    <option value="Luar Formasi TNI AU">Luar Formasi TNI AU</option>
                  </select>
                </div>

                {/* Almamater */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">Almamater / Tahun</label>
                  <input
                    type="text"
                    placeholder="Contoh: AAU 1993"
                    value={formData.almamater || ""}
                    onChange={(e) => setFormData({ ...formData, almamater: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Dikmilti */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">Dikmilti</label>
                  <input
                    type="text"
                    placeholder="Contoh: Lemhannas / Sesko TNI / Seskoau"
                    value={formData.dikmilti || ""}
                    onChange={(e) => setFormData({ ...formData, dikmilti: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                {/* Dikumti */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">Dikumti</label>
                  <input
                    type="text"
                    placeholder="Contoh: S-1, S-2, S-3"
                    value={formData.dikumti || ""}
                    onChange={(e) => setFormData({ ...formData, dikumti: e.target.value })}
                    className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-3 border-t border-zinc-800 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowAddEditModal(false)}
                  className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs font-bold transition-all cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-black transition-all shadow-md cursor-pointer"
                >
                  {editingPati ? "Simpan Perubahan" : "Tambahkan Pejabat"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Background auto-sync runs silently without buttons or modal */}
    </div>
  );
}

