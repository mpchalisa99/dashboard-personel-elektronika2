import React, { useState, useMemo, useEffect, useRef } from "react";
import { Personnel } from "../mockData";
import { calculateBUPAndPensionDate } from "../utils/pensionRules";
import {
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  AlertTriangle,
  Award,
  BookOpen,
  Globe,
  Settings2,
  Calendar,
  GraduationCap,
  CheckCircle2,
  XCircle,
  HelpCircle,
  MapPin,
  UserCheck,
  Shield,
  Zap,
  Radio,
  X,
  Medal,
  Clock,
  Layers,
  Building2,
  Shirt,
  SlidersHorizontal,
  ChevronDown,
  Printer,
  RotateCcw,
} from "lucide-react";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import BaganSatrad from "./BaganSatrad";
import BaganKosekUnit from "./BaganKosekUnit";
import BaganValidasiOrganisasi from "./BaganValidasiOrganisasi";
import { SATRAD_LIST, isPersonnelInUnit } from "../utils/satradOrgParser";
import { filterKosekPersonnel } from "../utils/kosekOrgParser";
import {
  RANK_HIERARCHY,
  STANDARD_RANK_CODES,
  PERWIRA_RANKS,
  BINTARA_RANKS,
  TAMTAMA_RANKS,
  findRankDefinition,
  getGolonganKepangkatan,
  getRankOrder,
  getStandardRankCode,
  getGolonganBadge,
  compareNrpAscending,
  comparePersonnelByRankAndNrp,
} from "../utils/rankHierarchy";
import {
  checkSetukpaEligibility,
  checkUKPBataEligibility,
  checkSusbamenjurlekEligibility,
  checkSusjurlataEligibility,
  checkSetukbaEligibility,
  checkDikbangumEligibility,
  calculateAge,
  calculateMDDP,
  calculateMasaJabatan,
  checkGeneralUKPEligibility,
  isLulusanSeskoTNI,
  isLulusanLemhannas
} from "../utils/criteriaChecker";
import {
  calculateMDPInfo,
  classifyAcademicQualification,
  classifySubKorps,
  formatIndonesianDateDisplay,
  getSafeBirthAge,
  normalizeNrp,
  type NormalizedPersonnel,
} from "../utils/personnelNormalizer";
import type { LocalKaporlapRecord } from "../utils/localHubDb";
import {
  ANOMALY_CATEGORY_META,
  detectPersonnelAnomalies,
  type AnomalyCategory,
  type AnomalyFilterMode,
  type PersonnelAnomalySummary,
} from "../utils/anomalyDetector";

export interface PersonnelViewSnapshot {
  filterAktif: Record<string, string | string[] | boolean>;
  jumlahBarisTampil: number;
  sampelBarisTampil: Array<{
    nrp: string;
    nama: string;
    pangkat: string;
    subKorps: string;
    jabatan: string;
    kotama: string;
    satuan: string;
    lamaJabatanTahun: number;
    tglPensiun?: string;
  }>;
}

interface PersonnelTableProps {
  data: Personnel[];
  kaporlapList?: LocalKaporlapRecord[];
  selectedSatrad?: string | null;
  onSelectSatrad?: (satrad: string | null) => void;
  externalKotamaFilter?: string | null;
  onClearExternalKotama?: () => void;
  externalKosekUnitFilter?: string | null;
  onClearExternalKosekUnit?: () => void;
  onOpenKaporlap?: (nrp: string) => void;
  onQuickEditPersonnel?: (nrp: string) => void;
  onPrintRekap?: () => void;
  onOpenBaganOrganisasi?: () => void;
  externalSearchQuery?: string;
  externalSearchMode?: "name" | "nrp";
  hideSearchBar?: boolean;
  resultsScrollNonce?: number;
  isAdminUnlocked?: boolean;
  onViewSnapshotChange?: (snapshot: PersonnelViewSnapshot) => void;
}

type FilterType = 
  | "Semua" 
  | "Pensiun" 
  | "UKP" 
  | "Luar_TNI_AU" 
  | "Pendidikan" 
  | "Masa_Jabatan_2"
  | "Masa_Jabatan_3"
  | "Masa_Jabatan_4"
  | "Lemhannas" 
  | "Sesko_TNI" 
  | "Seskoau" 
  | "Sekkau"
  | "SETUKPA"
  | "SETUKBA"
  | "SUSBAMENJURLEK"
  | "SUSJURLATA";


const getRankColorClass = (pangkatStr: string) => {
  const def = findRankDefinition(pangkatStr);
  if (!def) return "text-zinc-300";
  if (def.golongan === "Perwira") {
    return "text-yellow-400 !important";
  } else if (def.golongan === "Tamtama") {
    return "text-red-500 !important";
  } else {
    // Default to white for Bintara
    return "text-white !important";
  }
};

export default function PersonnelTable({
  data,
  kaporlapList = [],
  selectedSatrad,
  onSelectSatrad,
  externalKotamaFilter,
  onClearExternalKotama,
  externalKosekUnitFilter,
  onClearExternalKosekUnit,
  onOpenKaporlap,
  onQuickEditPersonnel,
  onPrintRekap,
  onOpenBaganOrganisasi,
  externalSearchQuery,
  externalSearchMode,
  hideSearchBar = false,
  resultsScrollNonce = 0,
  isAdminUnlocked = false,
  onViewSnapshotChange,
}: PersonnelTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchInputMode, setSearchInputMode] = useState<"nama" | "nrp">("nama");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [openFilterAccordion, setOpenFilterAccordion] = useState<Record<string, boolean>>({
    kepangkatan: true,
    pendidikan: false,
    sumber: false,
    satuan: false,
  });
  const [showTableActionsMenu, setShowTableActionsMenu] = useState<boolean>(false);
  const [showCalculatorDrawer, setShowCalculatorDrawer] = useState<boolean>(false);
  const tableActionsRef = useRef<HTMLDivElement | null>(null);
  const effectiveSearchQuery =
    externalSearchQuery !== undefined ? externalSearchQuery : searchQuery;
  const effectiveSearchMode: "name" | "nrp" =
    externalSearchMode || (searchInputMode === "nrp" ? "nrp" : "name");
  const [activeFilter, setActiveFilter] = useState<FilterType>("Semua");
  const [golonganFilter, setGolonganFilter] = useState<"Semua" | "Perwira" | "Bintara" | "Tamtama">("Semua");
  const [profesiFilter, setProfesiFilter] = useState<"Semua" | "Radar" | "Komunikasi" | "Avionik" | "Belum Terpetakan">("Semua");
  const [pangkatFilter, setPangkatFilter] = useState<string[]>([]);
  const [pendidikanFilter, setPendidikanFilter] = useState<string[]>([]);
  const [satuanFilter, setSatuanFilter] = useState<string[]>([]);
  const [kotamaFilter, setKotamaFilter] = useState<string[]>([]);
  const [kotasFilter, setKotasFilter] = useState<string[]>([]);
  
  // Filter Sumber Masuk & Tahun Kelulusan (Abituren)
  const [sumberMasukFilter, setSumberMasukFilter] = useState<string>("Semua");
  const [tahunLulusFilter, setTahunLulusFilter] = useState<string>("Semua");
  const [isGroupByAbituren, setIsGroupByAbituren] = useState<boolean>(false);
  
  // Quick Filters Pendidikan Strategis (Lulusan Sesko TNI & Lemhannas)
  const [filterLulusanSeskoTNI, setFilterLulusanSeskoTNI] = useState<boolean>(false);
  const [filterLulusanLemhannas, setFilterLulusanLemhannas] = useState<boolean>(false);
  
  // Satrad Organigram state
  const [internalSatrad, setInternalSatrad] = useState<string | null>(selectedSatrad || null);
  const effectiveSatrad = selectedSatrad !== undefined ? selectedSatrad : internalSatrad;
  
  // Makosek & Posek Unit Organigram state
  const [selectedKosekUnit, setSelectedKosekUnit] = useState<string | null>(null);

  // Bagan Validasi Organisasi TNI AU Perpres No 84 Thn 2025 state
  const [showBaganValidasi, setShowBaganValidasi] = useState<boolean>(false);

  const handleSelectSatrad = (satrad: string | null) => {
    if (onSelectSatrad) {
      onSelectSatrad(satrad);
    }
    setInternalSatrad(satrad);
    if (satrad) {
      setSelectedKosekUnit(null);
      setSatuanFilter([satrad]);
      setActiveFilter("Semua");
      setCurrentPage(1);
    }
  };

  const handleSelectKosekUnit = (unit: string | null) => {
    setSelectedKosekUnit(unit);
    if (unit) {
      if (onSelectSatrad) {
        onSelectSatrad(null);
      }
      setInternalSatrad(null);
      setSatuanFilter([]);
      setActiveFilter("Semua");
      setCurrentPage(1);
    }
  };

  useEffect(() => {
    if (selectedSatrad !== undefined) {
      setInternalSatrad(selectedSatrad);
      if (selectedSatrad) {
        setSatuanFilter([selectedSatrad]);
      }
    }
  }, [selectedSatrad]);

  useEffect(() => {
    if (externalKotamaFilter) {
      setKotamaFilter([externalKotamaFilter]);
      setKotasFilter([]);
      setSatuanFilter([]);
      setSelectedKosekUnit(null);
      if (onSelectSatrad) onSelectSatrad(null);
      setInternalSatrad(null);
      setCurrentPage(1);
    }
  }, [externalKotamaFilter, onSelectSatrad]);

  useEffect(() => {
    if (externalKosekUnitFilter) {
      setSelectedKosekUnit(externalKosekUnitFilter);
      if (onSelectSatrad) onSelectSatrad(null);
      setInternalSatrad(null);
      setSatuanFilter([]);
      setCurrentPage(1);
    }
  }, [externalKosekUnitFilter, onSelectSatrad]);

  useEffect(() => {
    if (!showTableActionsMenu) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (tableActionsRef.current && !tableActionsRef.current.contains(e.target as Node)) {
        setShowTableActionsMenu(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [showTableActionsMenu]);

  useEffect(() => {
    if (!showCalculatorDrawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowCalculatorDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showCalculatorDrawer]);
  
  // Criteria Checker state
  const [selectedPersonNrp, setSelectedPersonNrp] = useState<string>("");
  const [selectedCheckerTab, setSelectedCheckerTab] = useState<"SETUKPA" | "UKPBATA" | "SUSBAMEN" | "SUSJUR" | "SETUKBA" | "SEKKAU" | "SESKO" | "SESKOTNI" | "LEMHANNAS" | "UKP" | "SESAU" | "SUSPAJEMEN">("UKP");
  const [checkerSearchQuery, setCheckerSearchQuery] = useState<string>("");
  const [showCheckerSearchResults, setShowCheckerSearchResults] = useState<boolean>(false);

  // Synchronize checkerSearchQuery with selected person
  useEffect(() => {
    if (selectedPersonNrp) {
      const p = data.find((item) => item.NRP === selectedPersonNrp);
      if (p) {
        setCheckerSearchQuery(`${p.PANGKAT} ${p.NAMA}`);
      }
    } else {
      setCheckerSearchQuery("");
    }
  }, [selectedPersonNrp, data]);

  // Synchronize selectedCheckerTab with eligibility
  useEffect(() => {
    if (selectedPersonNrp) {
      const p = data.find((item) => item.NRP === selectedPersonNrp);
      if (p) {
        const dikbangum = checkDikbangumEligibility(p);
        const eligibleOptions = {
          UKP: true, // Always visible
          SUSPAJEMEN: dikbangum.SUSPAJEMEN.isEligible,
          SEKKAU: dikbangum.SEKKAU.isEligible,
          SESAU: dikbangum.SESAU.isEligible,
          SESKO: dikbangum.SESKOAU.isEligible,
          SESKOTNI: dikbangum.SESKOTNI.isEligible,
          LEMHANNAS: dikbangum.LEMHANNAS.isEligible,
          SUSBAMEN: checkSusbamenjurlekEligibility(p).isEligible,
          SETUKPA: checkSetukpaEligibility(p).isEligible,
          SUSJUR: checkSusjurlataEligibility(p).isEligible,
          SETUKBA: checkSetukbaEligibility(p).isEligible,
          UKPBATA: checkUKPBataEligibility(p).isEligible,
        };

        // If current tab is not eligible, switch to the first eligible tab
        if (!eligibleOptions[selectedCheckerTab]) {
          const tabsOrder: ("SETUKPA" | "UKPBATA" | "SUSBAMEN" | "SUSJUR" | "SETUKBA" | "SEKKAU" | "SESKO" | "SESKOTNI" | "LEMHANNAS" | "UKP" | "SESAU" | "SUSPAJEMEN")[] = [
            "UKP",
            "SUSPAJEMEN",
            "SEKKAU",
            "SESAU",
            "SESKO",
            "SESKOTNI",
            "LEMHANNAS",
            "SETUKPA",
            "SUSBAMEN",
            "SETUKBA",
            "SUSJUR",
            "UKPBATA",
          ];
          const firstEligible = tabsOrder.find((t) => eligibleOptions[t]);
          if (firstEligible) {
            setSelectedCheckerTab(firstEligible);
          }
        }
      }
    }
  }, [selectedPersonNrp, data, selectedCheckerTab]);

  const [showAdminDebug, setShowAdminDebug] = useState(false);
  const [showAnomalyPanel, setShowAnomalyPanel] = useState(false);
  const [anomalyFilter, setAnomalyFilter] = useState<AnomalyFilterMode>("none");

  const anomalyReport = useMemo(
    () => detectPersonnelAnomalies(data, kaporlapList),
    [data, kaporlapList]
  );

  useEffect(() => {
    if (!isAdminUnlocked) {
      setShowAnomalyPanel(false);
      setAnomalyFilter("none");
    }
  }, [isAdminUnlocked]);

  // Admin debug trace pada console saat memilih personel terverifikasi
  useEffect(() => {
    if (!isAdminUnlocked || !selectedPersonNrp) return;
    const p = data.find((item) => item.NRP === selectedPersonNrp) as NormalizedPersonnel | undefined;
    if (p) {
      console.debug(`[Admin Debug][NRP ${p.NRP}]`, {
        nama: p.NAMA,
        tmpLahir: p.TEMPAT_LAHIR || p.TMP_LAHIR || "(kosong)",
        tglLahir: p.TGL_LAHIR || "(kosong)",
        tmtPangkat: p.TMT_PANGKAT || "(kosong)",
        tmtJabatan: p.TMT_JABATAN || p.TGL_SKEP || "(kosong)",
        pendidikan: p.PENDIDIKAN || "(kosong)",
        sourceMeta: p._SOURCE_META || null,
      });
    }
  }, [isAdminUnlocked, selectedPersonNrp, data]);

  // Function to format date cleanly (mendukung ISO, DD/MM/YYYY, DD-MM-YYYY, & serial Excel)
  const formatDate = (dateStr?: string | null) => {
    return formatIndonesianDateDisplay(dateStr);
  };

  // Pagination & Sorting state (Default 25 baris/halaman agar HP super ringan)
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [sortColumn, setSortColumn] = useState<keyof Personnel | "TGL_PENSIUN" | "UKP_ELIGIBLE_DATE">("PANGKAT");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    setCurrentPage(1);
    setSortColumn("PANGKAT");
    setSortDirection("asc");
  }, [effectiveSearchQuery, effectiveSearchMode, resultsScrollNonce]);

  const resultsCardRef = useRef<HTMLDivElement | null>(null);
  const mobileListRef = useRef<HTMLDivElement | null>(null);
  const tableBodyRef = useRef<HTMLTableSectionElement | null>(null);
  const lastScrollNonceRef = useRef<number>(0);
  const highlightTimerRef = useRef<number | null>(null);
  const [isResultsHighlighted, setIsResultsHighlighted] = useState(false);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!resultsScrollNonce || resultsScrollNonce === lastScrollNonceRef.current) return;
    lastScrollNonceRef.current = resultsScrollNonce;

    let raf1 = 0;
    let raf2 = 0;
    const timer = window.setTimeout(() => {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          const isMobile = window.innerWidth < 768;
          const targetEl = isMobile
            ? mobileListRef.current || resultsCardRef.current
            : tableBodyRef.current || resultsCardRef.current;

          if (targetEl) {
            const header = document.querySelector("header");
            const headerStyle = header ? window.getComputedStyle(header) : null;
            const stickyHeight =
              header && (headerStyle?.position === "sticky" || headerStyle?.position === "fixed")
                ? header.getBoundingClientRect().height
                : 0;
            const top = targetEl.getBoundingClientRect().top + window.scrollY - stickyHeight - 24;
            window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
          }

          setIsResultsHighlighted(true);
          if (highlightTimerRef.current !== null) {
            window.clearTimeout(highlightTimerRef.current);
          }
          highlightTimerRef.current = window.setTimeout(() => {
            setIsResultsHighlighted(false);
            highlightTimerRef.current = null;
          }, 1800);
        });
      });
    }, 60);

    return () => {
      window.clearTimeout(timer);
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [resultsScrollNonce, externalSearchQuery]);

  // Column visibility state
  const [visibleColumns, setVisibleColumns] = useState({
    NRP: true,
    NAMA: true,
    PANGKAT: true,
    SUB_KORPS: true,
    JABATAN: true,
    KOTAMA: false,
    KOTAS: true,
    SATUAN: true,
    STATUS_DINAS: true,
    TGL_LAHIR: false,
    TGL_PENSIUN: true,
    TMT_PANGKAT: false,
    UKP_ELIGIBLE_DATE: true,
    SUMBER_PA: true,
    TAHUN_LULUS: true,
    DIKBANG: true,
    PENDIDIKAN: true,
  });
  const [showColumnConfig, setShowColumnConfig] = useState(false);

  // Constants & Hierarchy
  const availablePangkat = STANDARD_RANK_CODES;
  const availablePendidikan = ["S3", "S2", "S1", "D3", "SMA"];

  // Golongan Kepangkatan counts (Perwira, Bintara, Tamtama)
  const golonganCounts = useMemo(() => {
    let pa = 0, ba = 0, ta = 0;
    data.forEach((p) => {
      const g = getGolonganKepangkatan(p.PANGKAT);
      if (g === "Perwira") pa++;
      else if (g === "Bintara") ba++;
      else if (g === "Tamtama") ta++;
    });
    return { Semua: data.length, Perwira: pa, Bintara: ba, Tamtama: ta };
  }, [data]);

  // Sub Korp / Profesi counts (Radar, Komunikasi, Avionik, Belum Terpetakan — total selalu 100%)
  const profesiCounts = useMemo(() => {
    let rad = 0, kom = 0, avi = 0, unmapped = 0;
    data.forEach((p) => {
      const sub = classifySubKorps(p);
      if (sub === "Radar") rad++;
      else if (sub === "Komunikasi") kom++;
      else if (sub === "Avionik") avi++;
      else unmapped++;
    });
    return {
      Semua: data.length,
      Radar: rad,
      Komunikasi: kom,
      Avionik: avi,
      BelumTerpetakan: unmapped,
    };
  }, [data]);

  // Masa Jabatan / Durasi SKEP counts (> 2 thn, > 3 thn, > 4 thn)
  const masaJabatanStats = useMemo(() => {
    let over2 = 0;
    let over3 = 0;
    let over4 = 0;
    data.forEach((p) => {
      const dur = calculateMasaJabatan(p.TMT_JABATAN || p.TGL_SKEP, p.TMT_PANGKAT);
      if (dur > 4.0) {
        over4++;
        over3++;
        over2++;
      } else if (dur > 3.0) {
        over3++;
        over2++;
      } else if (dur > 2.0) {
        over2++;
      }
    });
    return { over2, over3, over4 };
  }, [data]);
  
  const availableKotama = useMemo(() => {
    const counts = new Map<string, number>();
    data.forEach(p => {
      if (p.KOTAMA) {
        counts.set(p.KOTAMA, (counts.get(p.KOTAMA) || 0) + 1);
      }
    });

    const kotamaPriority: Record<string, number> = {
      "Koopudnas": 1,
      "Korpasgat": 2,
      "Kodiklatau": 3,
      "Koharmatau": 4,
      "Mabesau": 5,
      "Luar Formasi": 6,
    };

    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => {
        const pA = kotamaPriority[a.name] || 99;
        const pB = kotamaPriority[b.name] || 99;
        if (pA !== pB) return pA - pB;
        return a.name.localeCompare(b.name);
      });
  }, [data]);

  const availableKotas = useMemo(() => {
    const counts = new Map<string, number>();
    data.forEach(p => {
      if (kotamaFilter.length > 0) {
        if (!p.KOTAMA || !kotamaFilter.includes(p.KOTAMA)) return;
      }
      if (p.KOTAS) {
        counts.set(p.KOTAS, (counts.get(p.KOTAS) || 0) + 1);
      }
    });

    const kotasPriority: Record<string, number> = {
      "Kodau": 1,
      "Koopsau": 2,
      "Mako Koopudnas": 3,
      "Divisi Parako Pasgat": 4,
      "Divisi Arhanud Pasgat": 5,
      "Satbravo 90 Pasgat": 6,
      "Mako Korpasgat": 7,
      "Diskomlekau": 8,
      "Depohar 10": 9,
      "Depohar 20": 10,
      "Depohar 30": 11,
      "Depohar 40": 12,
      "Depohar 50": 13,
      "Depohar 60": 14,
      "Depohar 70": 15,
      "Depohar 80": 16,
      "Depohar 90": 17,
      "Wingdik 100": 18,
      "Wingdik 200": 19,
      "Wingdik 300": 20,
      "Wingdik 400": 21,
      "Wingdik 500": 22,
      "Wingdik 600": 23,
      "Wingdik 700": 24,
      "Wingdik 800": 25,
      "Sekkau": 26,
      "AAU": 27,
      "Seskoau": 28,
    };

    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => {
        const pA = kotasPriority[a.name] || 99;
        const pB = kotasPriority[b.name] || 99;
        if (pA !== pB) return pA - pB;
        return a.name.localeCompare(b.name);
      });
  }, [data, kotamaFilter]);

  const availableSatuan = useMemo(() => {
    const counts = new Map<string, number>();
    data.forEach(p => {
      // If kotasFilter is active, only count satuan within the selected kotas
      if (kotamaFilter.length > 0) {
        if (!p.KOTAMA || !kotamaFilter.includes(p.KOTAMA)) return;
      }
      if (kotasFilter.length > 0) {
        if (!p.KOTAS || !kotasFilter.includes(p.KOTAS)) return;
      }
      
      if (p.SATUAN) {
        counts.set(p.SATUAN, (counts.get(p.SATUAN) || 0) + 1);
      }
    });

    const satuanPriority: Record<string, number> = {
      "Kodau I": 1,
      "Kodau II": 2,
      "Kodau III": 3,
      "Kosek I": 4,
      "Kosek II": 5,
      "Kosek III": 6,
      "Kosek IV": 7,
      "Grup 1 Angkut": 8,
      "Grup 2 Heli": 9,
      "Grup 3 Tempur": 10,
      "Grup 4 Khusus": 11,
      "Mako Koopsau": 12,
      "Mako Koopudnas": 13,
      "Brigade Parako 1": 14,
      "Brigade Parako 2": 15,
      "Brigade Parako 3": 16,
      "Resimen Arhanud Pasgat": 17,
      "Satbravo 90 Pasgat": 18,
      "Satkomlek Korpasgat": 19,
    };

    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => {
        const pA = satuanPriority[a.name] || 99;
        const pB = satuanPriority[b.name] || 99;
        if (pA !== pB) return pA - pB;
        return a.name.localeCompare(b.name);
      });
  }, [data, kotamaFilter, kotasFilter]);

  // Distinct graduation years based on selected source (or all sources)
  const availableTahunLulus = useMemo(() => {
    const years = new Set<number>();
    data.forEach((p) => {
      const src = String(p.sumber_masuk || p.SUMBER_PA || "").toUpperCase();
      const yr = Number(p.tahun_lulus || p.TAHUN_LULUS || 0);
      if (yr > 1950 && yr < 2050) {
        if (sumberMasukFilter === "Semua") {
          years.add(yr);
        } else {
          const target = sumberMasukFilter.toUpperCase();
          const matches =
            src === target ||
            (target === "AAU" && src.includes("AAU")) ||
            (target === "SEMAPA PK" && (src.includes("PK") || src.includes("SEMAPA"))) ||
            (target === "SETUKPA" && (src.includes("SETUKPA") || src.includes("TUKPA") || src.includes("SECAPA"))) ||
            (target === "SEMABA PK" && (src.includes("SEMABA") || src.includes("BA PK"))) ||
            (target === "SETUKBA" && (src.includes("SETUKBA") || src.includes("TUKBA") || src.includes("SECABA"))) ||
            (target === "SEMATA PK" && (src.includes("SEMATA") || src.includes("TA PK")));
          if (matches) {
            years.add(yr);
          }
        }
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [data, sumberMasukFilter]);

  // Handle Sort
  const handleSort = (colName: keyof typeof visibleColumns) => {
    if (sortColumn === colName) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(colName as any);
      setSortDirection("asc");
    }
    setCurrentPage(1);
  };

  // 1. Get UKP target information text (matching Streamlit's target calculation)
  const ukpPeriodText = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth() + 1; // 1-indexed
    let targetBulan = 4;
    let targetTahun = now.getFullYear();

    if (currentMonth < 4) {
      targetBulan = 4;
      targetTahun = now.getFullYear();
    } else if (currentMonth < 10) {
      targetBulan = 10;
      targetTahun = now.getFullYear();
    } else {
      targetBulan = 4;
      targetTahun = now.getFullYear() + 1;
    }
    return `Kandidat UKP (SE/9/IV/2025) Periode Depan: 1 ${
      targetBulan === 4 ? "April" : "Oktober"
    } ${targetTahun}`;
  }, []);

  // 2. Perform all filtering
  const filteredData = useMemo(() => {
    const now = new Date();

    return data.filter((row: any) => {
      // Filter Deteksi Anomali Data (Khusus Administrator)
      if (isAdminUnlocked && anomalyFilter !== "none") {
        const anomaly = anomalyReport.byNrp.get(normalizeNrp(row.NRP));
        if (!anomaly) return false;
        if (anomalyFilter !== "all" && !anomaly.categories.includes(anomalyFilter)) {
          return false;
        }
      }

      // Fast search (supports strict NRP mode and pangkat/name/jabatan/profesi matching)
      if (effectiveSearchQuery) {
        const query = effectiveSearchQuery.toLowerCase();
        const matchesNrp = String(row.NRP || "").toLowerCase().includes(query);
        if (effectiveSearchMode === "nrp") {
          if (!matchesNrp) return false;
        } else {
          const matchesName = String(row.NAMA || "").toLowerCase().includes(query);
          const matchesPangkat = String(row.PANGKAT || "").toLowerCase().includes(query);
          const matchesProfesi = String(row.PROFESI || row.SUB_KORPS || "").toLowerCase().includes(query);
          const matchesJabatan = String(row.JABATAN || "").toLowerCase().includes(query);
          if (!matchesName && !matchesNrp && !matchesPangkat && !matchesProfesi && !matchesJabatan) return false;
        }
      }

      // Fast Administrative Buttons
      if (activeFilter === "Pensiun") {
        const effectivePension = row.TGL_PENSIUN || calculateBUPAndPensionDate(row.TGL_LAHIR, row.PANGKAT).tglPensiun;
        if (!effectivePension) return false;
        const pensionDate = new Date(effectivePension);
        const oneYearFromNow = new Date();
        oneYearFromNow.setFullYear(now.getFullYear() + 1);

        // Check if pension date is within the next 1 year
        const isRetiringSoon = pensionDate >= now && pensionDate <= oneYearFromNow;
        if (!isRetiringSoon) return false;
      } else if (activeFilter === "UKP") {
        const isPati = ["marsma", "marsda", "marsdya", "marsekal"].some(r => (row.PANGKAT || "").toLowerCase().includes(r));
        if (isPati) return true; // Perwira Tinggi (Pati): UKP 0 tahun berdasarkan pengangkatan jabatan
        if (!row.UKP_ELIGIBLE_DATE) return false;
        const eligibleDate = new Date(row.UKP_ELIGIBLE_DATE);

        // Target Date based on Streamlit logic
        const currentMonth = now.getMonth() + 1;
        let targetBulan = 4;
        let targetTahun = now.getFullYear();
        if (currentMonth < 4) {
          targetBulan = 4;
        } else if (currentMonth < 10) {
          targetBulan = 10;
        } else {
          targetBulan = 4;
          targetTahun = now.getFullYear() + 1;
        }
        const targetUKPDate = new Date(targetTahun, targetBulan - 1, 1);

        // Eligible if UKP eligible date is <= target UKP date
        if (eligibleDate > targetUKPDate) return false;
      } else if (activeFilter === "Luar_TNI_AU") {
        const status = String(row.STATUS_DINAS || "").toLowerCase();
        if (!status.includes("luar struktural") && !status.includes("luar tni au")) return false;
      } else if (activeFilter === "Pendidikan") {
        const status = String(row.STATUS_DINAS || "").toLowerCase();
        if (!status.includes("pendidikan") && !status.includes("dik")) return false;
      } else if (activeFilter === "Masa_Jabatan_2") {
        const duration = calculateMasaJabatan(row.TMT_JABATAN || row.TGL_SKEP, row.TMT_PANGKAT);
        if (duration <= 2.0) return false;
      } else if (activeFilter === "Masa_Jabatan_3") {
        const duration = calculateMasaJabatan(row.TMT_JABATAN || row.TGL_SKEP, row.TMT_PANGKAT);
        if (duration <= 3.0) return false;
      } else if (activeFilter === "Masa_Jabatan_4") {
        const duration = calculateMasaJabatan(row.TMT_JABATAN || row.TGL_SKEP, row.TMT_PANGKAT);
        if (duration <= 4.0) return false;
      } else if (activeFilter === "Lemhannas") {
        if (!checkDikbangumEligibility(row).LEMHANNAS.isEligible) return false;
      } else if (activeFilter === "Sesko_TNI") {
        if (!checkDikbangumEligibility(row).SESKOTNI.isEligible) return false;
      } else if (activeFilter === "Seskoau") {
        if (!checkDikbangumEligibility(row).SESKOAU.isEligible) return false;
      } else if (activeFilter === "Sekkau") {
        if (!checkDikbangumEligibility(row).SEKKAU.isEligible) return false;
      } else if (activeFilter === "SETUKPA") {
        if (!checkSetukpaEligibility(row).isEligible) return false;
      } else if (activeFilter === "SETUKBA") {
        if (!checkSetukbaEligibility(row).isEligible) return false;
      } else if (activeFilter === "SUSBAMENJURLEK") {
        if (!checkSusbamenjurlekEligibility(row).isEligible) return false;
      } else if (activeFilter === "SUSJURLATA") {
        if (!checkSusjurlataEligibility(row).isEligible) return false;
      }

      // Hilangkan semua personel dengan Sub Korp / Profesi : Informatika secara mutlak
      const checkProf = String(row.PROFESI || row.SUB_KORPS || "").toLowerCase();
      if (checkProf.includes("informatika") || checkProf === "it") return false;

      // Filter Kategori Sub Korp / Profesi (Radar, Komunikasi, Avionik, Belum Terpetakan)
      if (profesiFilter !== "Semua") {
        if (classifySubKorps(row) !== profesiFilter) return false;
      }

      // Multi-select Golongan Kepangkatan (Perwira, Bintara, Tamtama)
      if (golonganFilter !== "Semua") {
        if (getGolonganKepangkatan(row.PANGKAT) !== golonganFilter) return false;
      }

      // Multi-select Pangkat (supports both code and full rank name)
      if (pangkatFilter.length > 0) {
        const stdRank = getStandardRankCode(row.PANGKAT);
        if (!pangkatFilter.includes(stdRank) && !pangkatFilter.includes(row.PANGKAT)) return false;
      }

      // Multi-select Pendidikan (seragam S3/S2/S1/D3/SMA termasuk gelar di NAMA & tanda hubung/spasi)
      if (pendidikanFilter.length > 0) {
        const rowEdu = classifyAcademicQualification({
          PENDIDIKAN: row.PENDIDIKAN,
          DIKUMTI: row.DIKUMTI || row.dikumti,
          NAMA: row.NAMA,
        });
        if (!pendidikanFilter.includes(rowEdu)) return false;
      }
      
      // Filter Satrad jika tombol Akses Cepat Satrad sedang aktif
      if (effectiveSatrad) {
        if (!isPersonnelInUnit(effectiveSatrad, row)) return false;
      }

      // Multi-select Satuan (direct filter or nested under Kotas)
      if (satuanFilter.length > 0) {
        const matchesSatuan = satuanFilter.some((sat) => {
          if (sat.toLowerCase().includes("satrad")) {
            return isPersonnelInUnit(sat, row);
          }
          return row.SATUAN === sat;
        });
        if (!matchesSatuan) return false;
      }
      
      // Multi-select Kotama
      if (kotamaFilter.length > 0) {
        if (!row.KOTAMA || !kotamaFilter.includes(row.KOTAMA)) return false;
      }

      // Multi-select Kotas (Dapat diterapkan langsung maupun di bawah Kotama)
      if (kotasFilter.length > 0) {
        if (!row.KOTAS || !kotasFilter.includes(row.KOTAS)) return false;
      }

      // Filter Sumber Masuk (Abituren)
      if (sumberMasukFilter !== "Semua") {
        const rowSrc = String(row.sumber_masuk || row.SUMBER_PA || "").trim().toUpperCase();
        const targetSrc = sumberMasukFilter.toUpperCase();
        const matches = 
          rowSrc === targetSrc ||
          (targetSrc === "AAU" && rowSrc.includes("AAU")) ||
          (targetSrc === "SEMAPA PK" && (rowSrc.includes("SEMAPA") || rowSrc.includes("PK"))) ||
          (targetSrc === "SETUKPA" && (rowSrc.includes("SETUKPA") || rowSrc.includes("TUKPA") || rowSrc.includes("SECAPA"))) ||
          (targetSrc === "SEMABA PK" && (rowSrc.includes("SEMABA") || rowSrc.includes("BA PK"))) ||
          (targetSrc === "SETUKBA" && (rowSrc.includes("SETUKBA") || rowSrc.includes("TUKBA") || rowSrc.includes("SECABA"))) ||
          (targetSrc === "SEMATA PK" && (rowSrc.includes("SEMATA") || rowSrc.includes("TA PK")));
        if (!matches) return false;
      }

      // Filter Tahun Kelulusan (Leting/Angkatan)
      if (tahunLulusFilter !== "Semua") {
        const rowYr = Number(row.tahun_lulus || row.TAHUN_LULUS || 0);
        if (rowYr !== Number(tahunLulusFilter)) return false;
      }

      // Quick Filter 1: Lulusan Sesko TNI
      if (filterLulusanSeskoTNI) {
        if (!isLulusanSeskoTNI(row)) return false;
      }

      // Quick Filter 2: Lulusan Lemhannas
      if (filterLulusanLemhannas) {
        if (!isLulusanLemhannas(row)) return false;
      }

      // Filter Selected Kosek Unit (Makosek / Posek / Mako & Posek)
      if (selectedKosekUnit) {
        const u = selectedKosekUnit.toLowerCase();
        const s = (row.SATUAN || "").trim().toLowerCase();
        const j = (row.JABATAN || "").trim().toLowerCase();
        const k = (row.KOTAS || "").trim().toLowerCase();
        const combined = `${s} ${j} ${k}`;

        if (combined.includes("satrad") || combined.includes("satrudal")) {
          return false;
        }

        const numMatch = u.match(/(iv|iii|ii|i|4|3|2|1)/i)?.[1]?.toUpperCase();
        const targetRoman =
          numMatch === "4" || numMatch === "IV"
            ? "IV"
            : numMatch === "3" || numMatch === "III"
            ? "III"
            : numMatch === "2" || numMatch === "II"
            ? "II"
            : "I";

        // Exclude personnel that explicitly belong to a different Kosek
        const otherRomans = ["IV", "III", "II", "I"].filter((n) => n !== targetRoman);
        for (const otherRoman of otherRomans) {
          if (k === `kosek ${otherRoman.toLowerCase()}`) return false;
          if (s === `kosek ${otherRoman.toLowerCase()}`) return false;
          if (s === `makosek ${otherRoman.toLowerCase()}` || s === `posek ${otherRoman.toLowerCase()}`) {
            return false;
          }
        }

        const targetKotas = `kosek ${targetRoman.toLowerCase()}`;
        const targetMako = `makosek ${targetRoman.toLowerCase()}`;
        const targetPosek = `posek ${targetRoman.toLowerCase()}`;

        const kRegex =
          targetRoman === "IV"
            ? /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:iv\b|4\b|ikn\b)/i
            : targetRoman === "III"
            ? /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:iii\b|3\b)/i
            : targetRoman === "II"
            ? /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:ii\b|2\b)/i
            : /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:i\b|1\b)/i;

        const matches =
          k === targetKotas ||
          s === targetKotas ||
          s === targetMako ||
          s === targetPosek ||
          kRegex.test(combined);

        if (!matches) return false;

        // Double check JABATAN does not belong to another Kosek
        for (const otherRoman of otherRomans) {
          const otherRegex =
            otherRoman === "IV"
              ? /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:iv\b|4\b|ikn\b)/i
              : otherRoman === "III"
              ? /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:iii\b|3\b)/i
              : otherRoman === "II"
              ? /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:ii\b|2\b)/i
              : /\b(?:kosek|makosek|posek|satkomlek|skomlek)\s*(?:hanudnas\s*)?(?:i\b|1\b)/i;
          if (otherRegex.test(j) && !kRegex.test(j)) {
            return false;
          }
        }

        const isPosek = s.includes("posek") || j.includes("posek");
        const wantsPosekOnly = u.includes("posek") && !u.includes("makosek") && !u.includes("mako &");
        const wantsMakoOnly = u.includes("makosek") && !u.includes("posek") && !u.includes("& posek");

        if (wantsPosekOnly && !isPosek) return false;
        if (wantsMakoOnly && isPosek) return false;
      }

      return true;
    });
  }, [data, isAdminUnlocked, anomalyFilter, anomalyReport, effectiveSearchQuery, effectiveSearchMode, activeFilter, golonganFilter, profesiFilter, pangkatFilter, pendidikanFilter, kotamaFilter, kotasFilter, satuanFilter, sumberMasukFilter, tahunLulusFilter, filterLulusanSeskoTNI, filterLulusanLemhannas, selectedKosekUnit]);

  // Hitung jumlah Perwira yang telah lulus pendidikan strategis
  const countSeskoTNI = useMemo(() => {
    return data.filter((r) => isLulusanSeskoTNI(r)).length;
  }, [data]);

  const countLemhannas = useMemo(() => {
    return data.filter((r) => isLulusanLemhannas(r)).length;
  }, [data]);

  // Determine if the current view is for Bintara / Tamtama
  const isBintaraTamtamaView = useMemo(() => {
    if (filterLulusanSeskoTNI || filterLulusanLemhannas) return false;
    if (golonganFilter === "Bintara" || golonganFilter === "Tamtama") return true;
    if (golonganFilter === "Perwira") return false;

    // If the active filter is Bintara/Tamtama specific
    if (["SETUKPA", "SETUKBA", "SUSBAMENJURLEK", "SUSJURLATA"].includes(activeFilter)) {
      return true;
    }
    // If the pangkatFilter is specified and only contains Bintara/Tamtama ranks
    if (pangkatFilter.length > 0) {
      const hasPerwira = pangkatFilter.some(r => PERWIRA_RANKS.includes(r));
      const hasBata = pangkatFilter.some(r => BINTARA_RANKS.includes(r) || TAMTAMA_RANKS.includes(r));
      if (hasBata && !hasPerwira) return true;
      if (hasPerwira && !hasBata) return false;
    }
    // Otherwise, check the filtered data: if mostly Bintara/Tamtama
    if (filteredData.length > 0) {
      const perwiraCount = filteredData.filter(row => getGolonganKepangkatan(row.PANGKAT) === "Perwira").length;
      return perwiraCount < (filteredData.length / 2);
    }
    return false;
  }, [golonganFilter, activeFilter, pangkatFilter, filteredData]);

  // Dynamic header labels based on whether it is Bintara/Tamtama view or Perwira view
  const columnLabels = useMemo(() => {
    if (isBintaraTamtamaView) {
      return {
        NRP: "NRP",
        NAMA: "Nama",
        PANGKAT: "Pangkat",
        JABATAN: "Jabatan",
        KOTAMA: "Kotama",
        KOTAS: "Kotas",
        SATUAN: "Satuan",
        SUB_KORPS: "Sub Korp / Profesi",
        STATUS_DINAS: "Status Dinas",
        TGL_LAHIR: "Tempat, Tgl Lahir (TTL)",
        TGL_PENSIUN: "Tgl Pensiun",
        TMT_PANGKAT: "TMT Pkt",
        UKP_ELIGIBLE_DATE: "TMT UKP",
        SUMBER_PA: "Asal Masuk",
        TAHUN_LULUS: "Thn Masuk / Lls",
        DIKBANG: "Pendidikan Militer",
        PENDIDIKAN: "Pendidikan Umum"
      };
    } else {
      return {
        NRP: "NRP",
        NAMA: "Nama Lengkap",
        PANGKAT: "Pangkat",
        JABATAN: "Jabatan",
        KOTAMA: "Kotama",
        KOTAS: "Kotas",
        SATUAN: "Satuan",
        SUB_KORPS: "Sub Korp / Profesi",
        STATUS_DINAS: "Status Dinas",
        TGL_LAHIR: "Tempat, Tgl Lahir (TTL)",
        TGL_PENSIUN: "Tgl Pensiun",
        TMT_PANGKAT: "TMT Pangkat",
        UKP_ELIGIBLE_DATE: "TMT UKP",
        SUMBER_PA: "Sumber PA",
        TAHUN_LULUS: "Thn Lulus",
        DIKBANG: "Dikbangum",
        PENDIDIKAN: "Pendidikan"
      };
    }
  }, [isBintaraTamtamaView]);

  // 3. Perform sorting (prioritas pencarian & default: pangkat tertinggi -> NRP terkecil)
  const sortedData = useMemo(() => {
    const sorted = [...filteredData];
    sorted.sort((a: any, b: any) => {
      if (sortColumn === "PANGKAT") {
        return comparePersonnelByRankAndNrp(a, b, sortDirection);
      }

      if (sortColumn === "NRP") {
        const cmp = compareNrpAscending(a.NRP, b.NRP);
        if (cmp !== 0) return sortDirection === "asc" ? cmp : -cmp;
        return comparePersonnelByRankAndNrp(a, b, "asc");
      }

      if (sortColumn === "TAHUN_LULUS") {
        const numA = Number(a.tahun_lulus || a.TAHUN_LULUS || 0);
        const numB = Number(b.tahun_lulus || b.TAHUN_LULUS || 0);
        if (numA < numB) return sortDirection === "asc" ? -1 : 1;
        if (numA > numB) return sortDirection === "asc" ? 1 : -1;
        return comparePersonnelByRankAndNrp(a, b, "asc");
      }

      if (sortColumn === "SUMBER_PA") {
        const strA = String(a.sumber_masuk || a.SUMBER_PA || "").toLowerCase();
        const strB = String(b.sumber_masuk || b.SUMBER_PA || "").toLowerCase();
        if (strA < strB) return sortDirection === "asc" ? -1 : 1;
        if (strA > strB) return sortDirection === "asc" ? 1 : -1;
        return comparePersonnelByRankAndNrp(a, b, "asc");
      }

      let valA = a[sortColumn] ?? "";
      let valB = b[sortColumn] ?? "";
      if (typeof valA === "string") valA = valA.toLowerCase();
      if (typeof valB === "string") valB = valB.toLowerCase();

      if (valA < valB) return sortDirection === "asc" ? -1 : 1;
      if (valA > valB) return sortDirection === "asc" ? 1 : -1;
      return comparePersonnelByRankAndNrp(a, b, "asc");
    });
    return sorted;
  }, [filteredData, sortColumn, sortDirection]);

  // Group By: Sumber & Leting (Tahun Kelulusan)
  const abiturenGroups = useMemo(() => {
    if (!isGroupByAbituren) return [];

    const map = new Map<string, { sumber: string; tahun: number; personnel: any[] }>();

    sortedData.forEach((p: any) => {
      const src = p.sumber_masuk || p.SUMBER_PA || "Lainnya";
      const yr = Number(p.tahun_lulus || p.TAHUN_LULUS || 0);
      const key = `${src} / ${yr > 0 ? yr : "Tdk Diketahui"}`;

      if (!map.has(key)) {
        map.set(key, {
          sumber: src,
          tahun: yr,
          personnel: [],
        });
      }
      map.get(key)!.personnel.push(p);
    });

    const groups = Array.from(map.entries()).map(([key, val]) => ({
      key,
      sumber: val.sumber,
      tahun: val.tahun,
      personnel: val.personnel,
      total: val.personnel.length,
    }));

    // Sort groups logically: AAU first (by year ascending, e.g. 1999, 2000), then Setukpa, Semapa PK, Semaba PK, Setukba, Semata PK
    const priority = ["AAU", "Setukpa", "Semapa PK", "Semaba PK", "Setukba", "Semata PK"];
    groups.sort((a, b) => {
      const pA = priority.indexOf(a.sumber);
      const pB = priority.indexOf(b.sumber);
      const prioA = pA !== -1 ? pA : 99;
      const prioB = pB !== -1 ? pB : 99;
      if (prioA !== prioB) return prioA - prioB;
      return (a.tahun || 0) - (b.tahun || 0);
    });

    return groups;
  }, [sortedData, isGroupByAbituren]);

  // 4. Paginate data
  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedData.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedData, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedData.length / itemsPerPage) || 1;

  // Laporkan snapshot filter & sampel baris aktif ke AI Elektronika Assistant (Context-Aware)
  useEffect(() => {
    if (!onViewSnapshotChange) return;
    const filterAktif: Record<string, string | string[] | boolean> = {};
    if (activeFilter !== "Semua") filterAktif["Filter Cepat"] = activeFilter.replace(/_/g, " ");
    if (golonganFilter !== "Semua") filterAktif["Golongan"] = golonganFilter;
    if (profesiFilter !== "Semua") filterAktif["Sub-Korps"] = profesiFilter;
    if (pangkatFilter.length > 0) filterAktif["Pangkat"] = pangkatFilter;
    if (kotamaFilter.length > 0) filterAktif["Kotama"] = kotamaFilter;
    if (kotasFilter.length > 0) filterAktif["Kotas"] = kotasFilter;
    if (satuanFilter.length > 0) filterAktif["Satuan"] = satuanFilter;
    if (pendidikanFilter.length > 0) filterAktif["Pendidikan"] = pendidikanFilter;
    if (sumberMasukFilter !== "Semua") filterAktif["Sumber Masuk"] = sumberMasukFilter;
    if (tahunLulusFilter !== "Semua") filterAktif["Tahun Lulus"] = tahunLulusFilter;
    if (selectedKosekUnit) filterAktif["Kosek"] = selectedKosekUnit;
    if (filterLulusanSeskoTNI) filterAktif["Lulusan Sesko TNI"] = true;
    if (filterLulusanLemhannas) filterAktif["Lulusan Lemhannas"] = true;
    if (effectiveSearchQuery.trim()) {
      filterAktif[effectiveSearchMode === "nrp" ? "Cari NRP" : "Pencarian"] =
        effectiveSearchQuery.trim();
    }

    const sampleSource = paginatedData.length > 0 ? paginatedData : sortedData;
    const sampelBarisTampil = sampleSource.slice(0, 15).map((p) => ({
      nrp: String(p.NRP || "-"),
      nama: String(p.NAMA || "-"),
      pangkat: String(p.PANGKAT || "-"),
      subKorps: classifySubKorps(p),
      jabatan: String(p.JABATAN || "-"),
      kotama: String(p.KOTAMA || "-"),
      satuan: String(p.SATUAN || "-"),
      lamaJabatanTahun: Number(
        calculateMasaJabatan(p.TMT_JABATAN, p.TMT_PANGKAT).toFixed(1)
      ),
      tglPensiun: p.TGL_PENSIUN || undefined,
    }));

    onViewSnapshotChange({
      filterAktif,
      jumlahBarisTampil: sortedData.length,
      sampelBarisTampil,
    });
  }, [
    onViewSnapshotChange,
    activeFilter,
    golonganFilter,
    profesiFilter,
    pangkatFilter,
    kotamaFilter,
    kotasFilter,
    satuanFilter,
    pendidikanFilter,
    sumberMasukFilter,
    tahunLulusFilter,
    selectedKosekUnit,
    filterLulusanSeskoTNI,
    filterLulusanLemhannas,
    effectiveSearchQuery,
    effectiveSearchMode,
    paginatedData,
    sortedData,
  ]);

  // 5. Handle CSV download
  const handleCSVDownload = () => {
    const keys = Object.keys(visibleColumns) as Array<keyof typeof visibleColumns>;
    const csvRows = [];

    // Add human-readable headers that matches the current Excel format
    const headers = keys.map(k => (columnLabels as any)[k] || String(k).replace(/_/g, " "));
    csvRows.push(headers.join(","));

    // Add rows
    for (const row of sortedData) {
      const values = keys.map((header) => {
        const escaped = String((row as any)[header] ?? "").replace(/"/g, '\\"');
        return `"${escaped}"`;
      });
      csvRows.push(values.join(","));
    }

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Data_Personel_Elektronika_${activeFilter}_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const togglePangkat = (rank: string) => {
    setPangkatFilter((prev) =>
      prev.includes(rank) ? prev.filter((r) => r !== rank) : [...prev, rank]
    );
    setCurrentPage(1);
  };

  const togglePendidikan = (edu: string) => {
    setPendidikanFilter((prev) =>
      prev.includes(edu) ? prev.filter((e) => e !== edu) : [...prev, edu]
    );
    setCurrentPage(1);
  };

  const toggleSatuan = (satuan: string) => {
    setSatuanFilter((prev) => {
      const isAdding = !prev.includes(satuan);
      if (isAdding && satuan.toLowerCase().includes("satrad")) {
        handleSelectSatrad(satuan);
      } else if (!isAdding && effectiveSatrad === satuan) {
        handleSelectSatrad(null);
      }
      return isAdding ? [...prev, satuan] : prev.filter((s) => s !== satuan);
    });
    setCurrentPage(1);
  };

  
  const toggleKotama = (kotama: string) => {
    setKotamaFilter((prev) => {
      const newFilter = prev.includes(kotama) ? prev.filter((k) => k !== kotama) : [...prev, kotama];
      // Reset children
      setKotasFilter([]);
      setSatuanFilter([]);
      return newFilter;
    });
  };

  const toggleKotas = (kotas: string) => {
    setKotasFilter((prev) => {
      const newFilter = prev.includes(kotas) ? prev.filter((k) => k !== kotas) : [...prev, kotas];
      // Reset satuanFilter when kotas changes, to prevent showing orphaned satuan
      setSatuanFilter([]);
      return newFilter;
    });
    setCurrentPage(1);
  };

  // Hitung jumlah riil personel Makosek dan Posek di tiap-tiap Kosek
  const kosekUnitCounts = useMemo(() => {
    const res: Record<string, { makosek: number; posek: number; total: number }> = {};
    ["I", "II", "III", "IV"].forEach((num) => {
      const mako = filterKosekPersonnel(num, "makosek", data).length;
      const posek = filterKosekPersonnel(num, "posek", data).length;
      const total = filterKosekPersonnel(num, "all", data).length;
      res[`Kosek ${num}`] = { makosek: mako, posek, total };
    });
    return res;
  }, [data]);

  const activeFilterCount =
    (activeFilter !== "Semua" ? 1 : 0) +
    (golonganFilter !== "Semua" ? 1 : 0) +
    (profesiFilter !== "Semua" ? 1 : 0) +
    pangkatFilter.length +
    pendidikanFilter.length +
    kotamaFilter.length +
    kotasFilter.length +
    satuanFilter.length +
    (sumberMasukFilter !== "Semua" ? 1 : 0) +
    (tahunLulusFilter !== "Semua" ? 1 : 0) +
    (filterLulusanSeskoTNI ? 1 : 0) +
    (filterLulusanLemhannas ? 1 : 0) +
    (effectiveSatrad ? 1 : 0) +
    (selectedKosekUnit ? 1 : 0) +
    (isAdminUnlocked && anomalyFilter !== "none" ? 1 : 0);

  const handleResetAllFilters = () => {
    setSearchQuery("");
    setActiveFilter("Semua");
    setGolonganFilter("Semua");
    setProfesiFilter("Semua");
    setPangkatFilter([]);
    setPendidikanFilter([]);
    setKotamaFilter([]);
    setKotasFilter([]);
    setSatuanFilter([]);
    setSumberMasukFilter("Semua");
    setTahunLulusFilter("Semua");
    setFilterLulusanSeskoTNI(false);
    setFilterLulusanLemhannas(false);
    setAnomalyFilter("none");
    setShowAnomalyPanel(false);
    setSelectedKosekUnit(null);
    setInternalSatrad(null);
    if (onSelectSatrad) onSelectSatrad(null);
    if (onClearExternalKotama) onClearExternalKotama();
    if (onClearExternalKosekUnit) onClearExternalKosekUnit();
    setCurrentPage(1);
  };

  const toggleAccordion = (key: string) => {
    setOpenFilterAccordion((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openPersonCalculator = (nrp: string) => {
    setSelectedPersonNrp(nrp);
    setShowCalculatorDrawer(true);
  };

  const activeFilterChips: Array<{ id: string; label: string; onRemove: () => void }> = [];
  if (profesiFilter !== "Semua") {
    activeFilterChips.push({
      id: "profesi",
      label: `Sub-Korps: ${profesiFilter}`,
      onRemove: () => {
        setProfesiFilter("Semua");
        setCurrentPage(1);
      },
    });
  }
  if (golonganFilter !== "Semua") {
    activeFilterChips.push({
      id: "golongan",
      label: `Gol: ${golonganFilter}`,
      onRemove: () => {
        setGolonganFilter("Semua");
        setCurrentPage(1);
      },
    });
  }
  if (activeFilter !== "Semua") {
    activeFilterChips.push({
      id: "quick",
      label: `Filter: ${activeFilter.replace(/_/g, " ")}`,
      onRemove: () => {
        setActiveFilter("Semua");
        setCurrentPage(1);
      },
    });
  }
  if (filterLulusanSeskoTNI) {
    activeFilterChips.push({
      id: "seskotni-grad",
      label: "Lulusan Sesko TNI",
      onRemove: () => {
        setFilterLulusanSeskoTNI(false);
        setCurrentPage(1);
      },
    });
  }
  if (filterLulusanLemhannas) {
    activeFilterChips.push({
      id: "lemhannas-grad",
      label: "Lulusan Lemhannas",
      onRemove: () => {
        setFilterLulusanLemhannas(false);
        setCurrentPage(1);
      },
    });
  }
  pangkatFilter.forEach((p) => {
    activeFilterChips.push({
      id: `pkt-${p}`,
      label: `Pkt: ${p}`,
      onRemove: () => {
        setPangkatFilter((prev) => prev.filter((x) => x !== p));
        setCurrentPage(1);
      },
    });
  });
  pendidikanFilter.forEach((ed) => {
    activeFilterChips.push({
      id: `edu-${ed}`,
      label: `Pend: ${ed}`,
      onRemove: () => {
        setPendidikanFilter((prev) => prev.filter((x) => x !== ed));
        setCurrentPage(1);
      },
    });
  });
  if (sumberMasukFilter !== "Semua") {
    activeFilterChips.push({
      id: "sumber",
      label: `Sumber: ${sumberMasukFilter}`,
      onRemove: () => {
        setSumberMasukFilter("Semua");
        setCurrentPage(1);
      },
    });
  }
  if (tahunLulusFilter !== "Semua") {
    activeFilterChips.push({
      id: "tahun",
      label: `Leting: ${tahunLulusFilter}`,
      onRemove: () => {
        setTahunLulusFilter("Semua");
        setCurrentPage(1);
      },
    });
  }
  kotamaFilter.forEach((k) => {
    activeFilterChips.push({
      id: `ktm-${k}`,
      label: `Kotama: ${k}`,
      onRemove: () => {
        setKotamaFilter((prev) => prev.filter((x) => x !== k));
        if (onClearExternalKotama) onClearExternalKotama();
        setCurrentPage(1);
      },
    });
  });
  kotasFilter.forEach((k) => {
    activeFilterChips.push({
      id: `kts-${k}`,
      label: `Kotas: ${k}`,
      onRemove: () => {
        setKotasFilter((prev) => prev.filter((x) => x !== k));
        setCurrentPage(1);
      },
    });
  });
  satuanFilter.forEach((s) => {
    activeFilterChips.push({
      id: `sat-${s}`,
      label: `Sat: ${s}`,
      onRemove: () => {
        setSatuanFilter((prev) => prev.filter((x) => x !== s));
        if (effectiveSatrad === s) handleSelectSatrad(null);
        setCurrentPage(1);
      },
    });
  });
  if (selectedKosekUnit) {
    activeFilterChips.push({
      id: "kosek-unit",
      label: selectedKosekUnit,
      onRemove: () => {
        handleSelectKosekUnit(null);
        if (onClearExternalKosekUnit) onClearExternalKosekUnit();
      },
    });
  }
  if (isAdminUnlocked && anomalyFilter !== "none") {
    activeFilterChips.push({
      id: "anomaly",
      label: "Perlu Verifikasi Data",
      onRemove: () => {
        setAnomalyFilter("none");
        setShowAnomalyPanel(false);
        setCurrentPage(1);
      },
    });
  }

  const totalBaseCount = profesiCounts.Semua || 0;
  const pctOf = (val: number) =>
    totalBaseCount > 0 ? ((val / totalBaseCount) * 100).toFixed(1).replace(".", ",") : "0,0";

  return (
    <div className="bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] p-3 sm:p-4 rounded-xl space-y-3 shadow-sm pb-keyboard-safe">
      {/* Filters Head: Search-First Compact Top Bar */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          {!hideSearchBar && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setCurrentPage(1);
              }}
              className="flex flex-1 items-center gap-2 min-w-0"
            >
              <div className="relative flex min-w-0 flex-1 items-center rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3 focus-within:border-[var(--theme-accent-border)] focus-within:ring-2 focus-within:ring-[var(--theme-focus-ring)]/25">
                <Search className="w-4 h-4 text-[var(--theme-text-muted)] shrink-0 mr-2 pointer-events-none" />
                <input
                  id="search-input"
                  type={searchInputMode === "nrp" ? "tel" : "search"}
                  inputMode={searchInputMode === "nrp" ? "numeric" : "search"}
                  pattern={searchInputMode === "nrp" ? "[0-9]*" : undefined}
                  enterKeyHint="search"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={
                    searchInputMode === "nrp"
                      ? "Cari nomor NRP (Enter)..."
                      : "Cari nama, pangkat, jabatan, atau NRP..."
                  }
                  className="w-full min-w-0 min-h-[42px] bg-transparent pr-1 text-[14.5px] font-medium focus:outline-hidden text-[var(--theme-text-primary)] placeholder-[var(--theme-text-muted)] tabular-nums"
                  style={{ fontSize: "15px" }}
                  value={searchQuery}
                  onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                  onChange={(e) => {
                    const val =
                      searchInputMode === "nrp"
                        ? e.target.value.replace(/[^0-9]/g, "")
                        : e.target.value;
                    setSearchQuery(val);
                    setCurrentPage(1);
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setCurrentPage(1);
                    }}
                    aria-label="Hapus pencarian"
                    className="p-1.5 rounded-md text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Compact Nama / NRP Mode Toggle */}
              <div
                className="inline-flex rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-0.5 shrink-0"
                role="group"
                aria-label="Mode pencarian"
              >
                <button
                  type="button"
                  id="search-mode-nama-btn"
                  onClick={() => setSearchInputMode("nama")}
                  className={`min-h-[38px] px-2.5 rounded-md text-[12px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    searchInputMode === "nama"
                      ? "btn-level-2-active"
                      : "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                  }`}
                >
                  Nama
                </button>
                <button
                  type="button"
                  id="search-mode-nrp-btn"
                  onClick={() => setSearchInputMode("nrp")}
                  className={`min-h-[38px] px-2.5 rounded-md text-[12px] font-bold font-mono transition-colors cursor-pointer whitespace-nowrap ${
                    searchInputMode === "nrp"
                      ? "btn-level-2-active"
                      : "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                  }`}
                >
                  NRP
                </button>
              </div>

              <button
                type="submit"
                id="btn-search-submit"
                className="hidden sm:inline-flex min-h-[42px] px-4 btn-level-1 text-[13.5px] font-bold items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Cari</span>
              </button>
            </form>
          )}

          {/* Control Buttons: Filter Lanjutan + Reset + Aksi Tabel dropdown */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            <button
              id="btn-toggle-advanced-filters"
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              aria-expanded={showAdvancedFilters}
              className={`min-h-[42px] px-3.5 text-[13px] font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                showAdvancedFilters || activeFilterCount > 0
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Filter Lanjutan</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-black/25 text-[11px] font-black tabular-nums leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              id="btn-reset-all-filters"
              type="button"
              onClick={handleResetAllFilters}
              disabled={activeFilterCount === 0 && !searchQuery}
              className="min-h-[42px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] disabled:opacity-45 disabled:cursor-not-allowed text-[13px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Reset seluruh filter dan pencarian"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Reset Filter</span>
              <span className="sm:hidden">Reset</span>
            </button>

            {/* Dropdown Aksi Tabel */}
            <div ref={tableActionsRef} className="relative">
              <button
                id="btn-table-actions-menu"
                type="button"
                onClick={() => setShowTableActionsMenu((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={showTableActionsMenu}
                className="min-h-[42px] px-3.5 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] text-[13px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Aksi Tabel</span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform ${showTableActionsMenu ? "rotate-180" : ""}`}
                />
              </button>

              {showTableActionsMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-64 z-40 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-1.5 shadow-2xl space-y-0.5 animate-fade-in"
                >
                  <button
                    id="top-group-by-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsGroupByAbituren((v) => !v);
                      setShowTableActionsMenu(false);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left text-[13px] font-semibold flex items-center justify-between gap-2 hover:bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                      <span>Group By Sumber &amp; Leting</span>
                    </span>
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                        isGroupByAbituren
                          ? "bg-emerald-500/20 text-emerald-400"
                          : "bg-zinc-700/40 text-[var(--theme-text-muted)]"
                      }`}
                    >
                      {isGroupByAbituren ? "ON" : "OFF"}
                    </span>
                  </button>

                  <button
                    id="col-config-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowColumnConfig((v) => !v);
                      setShowTableActionsMenu(false);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left text-[13px] font-semibold flex items-center gap-2 hover:bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] cursor-pointer"
                  >
                    <Settings2 className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                    <span>Atur Kolom Tabel</span>
                  </button>

                  <button
                    id="export-csv-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleCSVDownload();
                      setShowTableActionsMenu(false);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left text-[13px] font-semibold flex items-center gap-2 hover:bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>Ekspor CSV ({sortedData.length.toLocaleString("id-ID")})</span>
                  </button>

                  <button
                    id="menu-print-rekap-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowTableActionsMenu(false);
                      if (onPrintRekap) onPrintRekap();
                      else window.print();
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left text-[13px] font-semibold flex items-center gap-2 hover:bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-amber-400" />
                    <span>Cetak Rekap Bulanan</span>
                  </button>

                  <div className="my-1 border-t border-[var(--theme-card-border)]" />

                  <button
                    id="btn-bagan-validasi-organisasi"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowTableActionsMenu(false);
                      if (onOpenBaganOrganisasi) onOpenBaganOrganisasi();
                      else setShowBaganValidasi(true);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left text-[13px] font-semibold flex items-center gap-2 hover:bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] cursor-pointer"
                  >
                    <Building2 className="w-4 h-4 text-amber-400" />
                    <span>Bagan Organisasi (Perpres 84/2025)</span>
                  </button>

                  {isAdminUnlocked && anomalyReport.totalSourceVerificationIssues > 0 && (
                    <button
                      id="btn-check-data-anomalies"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const nextOpen = !showAnomalyPanel;
                        setShowAnomalyPanel(nextOpen);
                        setAnomalyFilter(nextOpen ? "source_verification" : "none");
                        setCurrentPage(1);
                        setShowTableActionsMenu(false);
                      }}
                      className="w-full min-h-[40px] px-3 rounded-lg text-left text-[13px] font-bold flex items-center justify-between gap-2 hover:bg-amber-950/35 text-amber-300 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" />
                        <span>Perlu Verifikasi Data</span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 font-mono text-[11px] tabular-nums">
                        {anomalyReport.totalSourceVerificationIssues}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Filter Row: 1 baris horizontal scrollable */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
          aria-label="Filter cepat"
        >
          <button
            type="button"
            onClick={() => {
              setProfesiFilter("Semua");
              setGolonganFilter("Semua");
              setActiveFilter("Semua");
              setFilterLulusanSeskoTNI(false);
              setFilterLulusanLemhannas(false);
              setCurrentPage(1);
            }}
            className={`min-h-[34px] px-3 rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              profesiFilter === "Semua" &&
              golonganFilter === "Semua" &&
              activeFilter === "Semua" &&
              !filterLulusanSeskoTNI &&
              !filterLulusanLemhannas
                ? "btn-level-2-active"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
            }`}
          >
            Semua
          </button>

          {(
            [
              { key: "Radar", label: "Radar", count: profesiCounts.Radar, dot: "bg-orange-400" },
              { key: "Komunikasi", label: "Komunikasi", count: profesiCounts.Komunikasi, dot: "bg-sky-400" },
              { key: "Avionik", label: "Avionik", count: profesiCounts.Avionik, dot: "bg-purple-400" },
            ] as const
          ).map((item) => {
            const active = profesiFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setProfesiFilter(active ? "Semua" : item.key);
                  setCurrentPage(1);
                }}
                className={`min-h-[34px] px-3 rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  active
                    ? "btn-level-2-active"
                    : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                <span>{item.label}</span>
                <span className="tabular-nums opacity-75 text-[11px]">
                  {item.count.toLocaleString("id-ID")}
                </span>
              </button>
            );
          })}

          <span className="w-px h-5 bg-[var(--theme-card-border)] shrink-0 mx-0.5" aria-hidden="true" />

          {(["Perwira", "Bintara", "Tamtama"] as const).map((gol) => {
            const active = golonganFilter === gol;
            return (
              <button
                key={gol}
                type="button"
                onClick={() => {
                  setGolonganFilter(active ? "Semua" : gol);
                  setCurrentPage(1);
                }}
                className={`min-h-[34px] px-3 rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  active
                    ? "btn-level-2-active"
                    : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                <span>{gol}</span>
                <span className="tabular-nums opacity-75 text-[11px]">
                  {golonganCounts[gol].toLocaleString("id-ID")}
                </span>
              </button>
            );
          })}

          <span className="w-px h-5 bg-[var(--theme-card-border)] shrink-0 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={() => {
              setFilterLulusanSeskoTNI((v) => !v);
              setCurrentPage(1);
            }}
            className={`min-h-[34px] px-3 rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              filterLulusanSeskoTNI
                ? "btn-level-2-active"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
            }`}
          >
            <span>Sesko TNI</span>
            <span className="tabular-nums opacity-75 text-[11px]">{countSeskoTNI}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterLulusanLemhannas((v) => !v);
              setCurrentPage(1);
            }}
            className={`min-h-[34px] px-3 rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
              filterLulusanLemhannas
                ? "btn-level-2-active"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
            }`}
          >
            <span>Lemhannas</span>
            <span className="tabular-nums opacity-75 text-[11px]">{countLemhannas}</span>
          </button>

          {(
            [
              { id: "UKP", label: "Kandidat UKP" },
              { id: "Pensiun", label: "Pensiun 1 Thn" },
              { id: "Masa_Jabatan_2", label: "Jabatan > 2 Thn" },
              { id: "Masa_Jabatan_3", label: "Jabatan > 3 Thn" },
              { id: "Masa_Jabatan_4", label: "Jabatan > 4 Thn" },
            ] as Array<{ id: FilterType; label: string }>
          ).map((flt) => {
            const active = activeFilter === flt.id;
            return (
              <button
                key={flt.id}
                type="button"
                onClick={() => {
                  setActiveFilter(active ? "Semua" : flt.id);
                  setCurrentPage(1);
                }}
                className={`min-h-[34px] px-3 rounded-full! border text-[12px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "btn-level-2-active"
                    : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                {flt.label}
              </button>
            );
          })}
        </div>

        {/* Active Filter Chips (hanya muncul saat ada filter aktif) */}
        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)] mr-1">
              Aktif:
            </span>
            {activeFilterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full! border border-[var(--theme-accent-border)]/50 bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] text-[11.5px] font-bold cursor-pointer hover:opacity-85"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}

        {/* Compact 4-Metric KPI Strip (Single Source of Truth dari classifySubKorps) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setProfesiFilter("Semua");
              setCurrentPage(1);
            }}
            className="text-left rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3.5 py-2.5 hover:border-[var(--theme-accent-border)] transition-colors cursor-pointer border-b-2 border-b-[var(--theme-accent-border)]"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Total Personel
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-black tabular-nums text-[var(--theme-text-primary)]">
                {profesiCounts.Semua.toLocaleString("id-ID")}
              </span>
              {profesiCounts.BelumTerpetakan > 0 && (
                <span className="text-[10.5px] font-semibold text-[var(--theme-text-muted)] tabular-nums truncate">
                  {profesiCounts.BelumTerpetakan} blm petakan
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfesiFilter(profesiFilter === "Radar" ? "Semua" : "Radar");
              setCurrentPage(1);
            }}
            className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer border-b-2 border-b-orange-400 ${
              profesiFilter === "Radar"
                ? "border-orange-400 bg-orange-950/20"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-orange-400/60"
            }`}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Sub-Korps Radar
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-black tabular-nums text-orange-400">
                {profesiCounts.Radar.toLocaleString("id-ID")}
              </span>
              <span className="text-[11px] font-semibold text-[var(--theme-text-muted)] tabular-nums">
                {pctOf(profesiCounts.Radar)}%
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfesiFilter(profesiFilter === "Komunikasi" ? "Semua" : "Komunikasi");
              setCurrentPage(1);
            }}
            className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer border-b-2 border-b-sky-400 ${
              profesiFilter === "Komunikasi"
                ? "border-sky-400 bg-sky-950/20"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-sky-400/60"
            }`}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Sub-Korps Komunikasi
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-black tabular-nums text-sky-400">
                {profesiCounts.Komunikasi.toLocaleString("id-ID")}
              </span>
              <span className="text-[11px] font-semibold text-[var(--theme-text-muted)] tabular-nums">
                {pctOf(profesiCounts.Komunikasi)}%
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfesiFilter(profesiFilter === "Avionik" ? "Semua" : "Avionik");
              setCurrentPage(1);
            }}
            className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer border-b-2 border-b-purple-400 ${
              profesiFilter === "Avionik"
                ? "border-purple-400 bg-purple-950/20"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-purple-400/60"
            }`}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Sub-Korps Avionik
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-black tabular-nums text-purple-400">
                {profesiCounts.Avionik.toLocaleString("id-ID")}
              </span>
              <span className="text-[11px] font-semibold text-[var(--theme-text-muted)] tabular-nums">
                {pctOf(profesiCounts.Avionik)}%
              </span>
            </div>
          </button>
        </div>

        {/* Panel Khusus Admin: Log Perlu Verifikasi Data Sumber */}
        {isAdminUnlocked && (showAnomalyPanel || anomalyFilter !== "none") && (
          <div
            id="admin-anomaly-detector-panel"
            className="rounded-xl border border-amber-500/50 bg-amber-950/20 p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-[14px] font-extrabold text-white leading-tight">
                    Perlu Verifikasi Data Sumber (Khusus Admin)
                  </h3>
                  <p className="text-[12px] text-amber-100/80">
                    Menampilkan anomali data sumber asli (#N/A, TMTPKT non-tanggal, Sub-Korps di luar kamus) tanpa false-positive.
                  </p>
                </div>
              </div>

              <button
                id="btn-close-anomaly-filter"
                type="button"
                onClick={() => {
                  setAnomalyFilter("none");
                  setShowAnomalyPanel(false);
                  setCurrentPage(1);
                }}
                className="min-h-[36px] px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[12px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Tutup</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                id="anomaly-badge-all"
                type="button"
                onClick={() => {
                  setAnomalyFilter("all");
                  setCurrentPage(1);
                }}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-[12.5px] font-extrabold flex items-center gap-2 cursor-pointer transition-colors ${
                  anomalyFilter === "all"
                    ? "bg-amber-600 text-white border-amber-300"
                    : "bg-zinc-950 text-zinc-200 border-zinc-700 hover:border-amber-400"
                }`}
              >
                <span>Semua</span>
                <span className="px-1.5 py-0.5 rounded bg-black/35 font-mono text-[11px] tabular-nums">
                  {anomalyReport.totalAnomalousPersonnel}
                </span>
              </button>

              {(
                [
                  "source_verification",
                  "ttl_incomplete",
                  "tmt_missing",
                  "pendidikan_missing",
                  "kaporlap_incomplete",
                ] as AnomalyCategory[]
              ).map((cat) => {
                const meta = ANOMALY_CATEGORY_META[cat];
                const cnt = anomalyReport.counts[cat];
                const active = anomalyFilter === cat;
                return (
                  <button
                    key={cat}
                    id={`anomaly-badge-${cat}`}
                    type="button"
                    title={meta.description}
                    onClick={() => {
                      setAnomalyFilter(active ? "all" : cat);
                      setCurrentPage(1);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-[12.5px] font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                      active
                        ? "bg-sky-600 text-white border-sky-300"
                        : "bg-zinc-950 text-zinc-200 border-zinc-700 hover:border-sky-400"
                    }`}
                  >
                    <span>{meta.shortLabel}</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/35 font-mono text-[11px] tabular-nums">
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 border-t border-amber-500/30 text-[13px] text-amber-100">
              <span>
                Ringkasan: Total <strong className="text-white">{anomalyReport.totalAnomalousPersonnel}</strong> personel memiliki anomali dari <strong className="text-white">{anomalyReport.totalScanned.toLocaleString("id-ID")}</strong> personel yang dipindai.
              </span>
              <button
                id="btn-copy-anomaly-sample-3"
                type="button"
                onClick={() => {
                  const samples = Array.from(anomalyReport.byNrp.values()).slice(0, 3) as PersonnelAnomalySummary[];
                  const sampleText = samples
                    .map((s) => `NRP ${s.nrp}: [${s.labels.join(", ")}]`)
                    .join("\n");
                  const summary = `Sampel 3 NRP Kosong/Anomali:\n${sampleText || "Tidak ada anomali."}`;
                  void navigator.clipboard.writeText(summary).then(() => {
                    alert("Sampel 3 NRP anomali berhasil disalin ke clipboard!");
                  }).catch(() => {
                    alert(summary);
                  });
                }}
                className="min-h-[38px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-extrabold cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              >
                <span>Salin Sampel 3 NRP Kosong</span>
              </button>
            </div>
          </div>
        )}

        {/* Column Visibility Config Panel */}
        {showColumnConfig && (
          <div id="col-config-panel" className="bg-zinc-950 p-2 rounded-md border border-zinc-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-1.5">
            {Object.keys(visibleColumns).map((col) => (
              <label key={col} className="flex items-center gap-1.5 text-[10px] font-bold text-zinc-400 hover:text-white cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={(visibleColumns as any)[col]}
                  onChange={() =>
                    setVisibleColumns((prev: any) => ({
                      ...prev,
                      [col]: !prev[col],
                    }))
                  }
                  className="rounded-xs accent-emerald-500 text-emerald-500 focus:ring-emerald-500 w-2.5 h-2.5 border-zinc-800 bg-zinc-900"
                />
                {(columnLabels as any)[col] || col.replace(/_/g, " ")}
              </label>
            ))}
          </div>
        )}

        {/* Collapsible Filter Lanjutan Panel (Tertutup by default agar tabel langsung terlihat) */}
        {showAdvancedFilters && (
          <div
            id="advanced-filters-panel"
            className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3 space-y-2 animate-fade-in"
          >
            <div className="flex items-center justify-between pb-1.5 border-b border-[var(--theme-card-border)]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                <span className="text-[13px] font-extrabold text-[var(--theme-text-primary)]">
                  Filter Lanjutan (4 Kelompok)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvancedFilters(false)}
                className="text-[12px] font-bold text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] flex items-center gap-1 cursor-pointer"
              >
                <span>Tutup</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

        {/* Accordion 1: Pendidikan Strategis & Kepangkatan/Profesi */}
        <button
          type="button"
          onClick={() => toggleAccordion("kepangkatan")}
          className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] flex items-center justify-between text-[13px] font-bold text-[var(--theme-text-primary)] cursor-pointer"
        >
          <span>1. Kepangkatan, Sub-Korps &amp; Profesi</span>
          <ChevronDown className={`w-4 h-4 transition-transform ${openFilterAccordion.kepangkatan ? "rotate-180" : ""}`} />
        </button>
        <div className={openFilterAccordion.kepangkatan ? "space-y-2.5 pt-1" : "hidden"}>
        {/* Filter Cepat Pendidikan Strategis (Lulusan Sesko TNI & Lemhannas) */}
        <div className="p-1.5 px-2 bg-[#0b1f3d]/60 rounded-md border border-blue-800/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 shadow-inner">
          <div className="flex items-center gap-1.5">
            <div className="p-0.5 rounded bg-sky-500/10 border border-sky-500/20 text-sky-400">
              <Award className="w-3 h-3" />
            </div>
            <div>
              <div className="flex items-center gap-1">
                <span className="text-[9px] font-extrabold text-white uppercase tracking-wider">
                  Filter Cepat Pendidikan Strategis
                </span>
                <span className="text-[7.5px] px-1 py-0.2 rounded font-mono font-bold bg-blue-950 text-blue-300 border border-blue-800/60">
                  Perwira
                </span>
              </div>
              <p className="text-[8px] text-zinc-400 leading-none">
                Sorot perwira yang telah lulus pendidikan strategis Sesko TNI dan Lemhannas
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 flex-wrap">
            {/* Tombol 1: 'Lulusan Sesko TNI' */}
            <button
              id="btn-filter-sesko-tni"
              onClick={() => {
                setFilterLulusanSeskoTNI((prev) => !prev);
                setCurrentPage(1);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all border flex items-center gap-1 cursor-pointer ${
                filterLulusanSeskoTNI ? "btn-level-2-active" : "btn-level-2-inactive"
              }`}
              title="Hanya tampilkan personel yang memiliki status kelulusan Sesko TNI"
            >
              <div className="flex items-center gap-1">
                <GraduationCap className={`w-2.5 h-2.5 ${filterLulusanSeskoTNI ? "text-white" : "text-sky-300"}`} />
                <span>Lulusan Sesko TNI</span>
              </div>
              <span className={`px-1 py-0.2 rounded text-[8px] font-mono font-bold ${
                filterLulusanSeskoTNI ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"
              }`}>
                {countSeskoTNI}
              </span>
              {filterLulusanSeskoTNI && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              )}
            </button>

            {/* Tombol 2: 'Lulusan Lemhannas' */}
            <button
              id="btn-filter-lemhannas"
              onClick={() => {
                setFilterLulusanLemhannas((prev) => !prev);
                setCurrentPage(1);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all border flex items-center gap-1 cursor-pointer ${
                filterLulusanLemhannas ? "btn-level-2-active" : "btn-level-2-inactive"
              }`}
              title="Hanya tampilkan personel yang memiliki status kelulusan Lemhannas"
            >
              <div className="flex items-center gap-1">
                <Award className={`w-2.5 h-2.5 ${filterLulusanLemhannas ? "text-white" : "text-sky-300"}`} />
                <span>Lulusan Lemhannas</span>
              </div>
              <span className={`px-1 py-0.2 rounded text-[8px] font-mono font-bold ${
                filterLulusanLemhannas ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"
              }`}>
                {countLemhannas}
              </span>
              {filterLulusanLemhannas && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              )}
            </button>

            {(filterLulusanSeskoTNI || filterLulusanLemhannas) && (
              <button
                onClick={() => {
                  setFilterLulusanSeskoTNI(false);
                  setFilterLulusanLemhannas(false);
                  setCurrentPage(1);
                }}
                className="px-1 py-0.5 text-[8.5px] font-bold text-sky-400 hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                title="Reset filter pendidikan strategis"
              >
                <X className="w-2.5 h-2.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Kategori Sub Korp / Profesi Filter Bar (Radar, Komunikasi, Avionik) */}
        <div className="flex flex-col gap-1.5 p-2 bg-zinc-950/60 rounded-md border border-zinc-850">
          <div className="flex items-center justify-between flex-wrap gap-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="p-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400">
                <Shield className="w-2.5 h-2.5" />
              </div>
              <span className="text-[9px] font-black text-white uppercase tracking-wider">
                Sub Korp / Profesi Personel
              </span>
              <span className="text-[8px] text-zinc-500 font-medium">
                (Radar, Komunikasi, Avionik)
              </span>
              {profesiCounts.BelumTerpetakan > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setProfesiFilter(profesiFilter === "Belum Terpetakan" ? "Semua" : "Belum Terpetakan");
                    setCurrentPage(1);
                  }}
                  title="Tampilkan personel yang Sub-Korps / Profesinya belum terpetakan"
                  className={`text-[8px] px-1.5 py-0.5 rounded font-bold border transition-all cursor-pointer tabular-nums ${
                    profesiFilter === "Belum Terpetakan"
                      ? "bg-amber-600 text-white border-amber-400"
                      : "bg-amber-950/50 text-amber-300 border-amber-500/40 hover:bg-amber-900/60"
                  }`}
                >
                  Belum Terpetakan: {profesiCounts.BelumTerpetakan}
                </button>
              )}
            </div>
            {profesiFilter !== "Semua" && (
              <button
                onClick={() => {
                  setProfesiFilter("Semua");
                  setCurrentPage(1);
                }}
                className="text-[8px] font-bold btn-level-3-inactive px-1.5 py-0.2 rounded flex items-center gap-1 cursor-pointer transition-all"
              >
                <X className="w-2 h-2" />
                Reset ({profesiFilter})
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
            {/* Semua Profesi - Level 2 */}
            <button
              onClick={() => {
                setProfesiFilter("Semua");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                profesiFilter === "Semua"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold uppercase tracking-wider">Semua Profesi</span>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${profesiFilter === "Semua" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {profesiCounts.Semua}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 ${profesiFilter === "Semua" ? "text-blue-100" : "text-blue-300/70"}`}>Radar • Komunikasi • Avionik</span>
            </button>

            {/* Radar - Level 2 */}
            <button
              onClick={() => {
                setProfesiFilter(profesiFilter === "Radar" ? "Semua" : "Radar");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                profesiFilter === "Radar"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <span className={`w-1 h-1 rounded-full ${profesiFilter === "Radar" ? "bg-white" : "bg-sky-400"}`}></span>
                  <span className="text-[9px] font-black uppercase tracking-wider">Radar</span>
                </div>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${profesiFilter === "Radar" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {profesiCounts.Radar}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 font-mono ${profesiFilter === "Radar" ? "text-blue-100" : "text-blue-300/70"}`}>Radar Pertahanan &amp; Navigasi</span>
            </button>

            {/* Komunikasi - Level 2 */}
            <button
              onClick={() => {
                setProfesiFilter(profesiFilter === "Komunikasi" ? "Semua" : "Komunikasi");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                profesiFilter === "Komunikasi"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <span className={`w-1 h-1 rounded-full ${profesiFilter === "Komunikasi" ? "bg-white" : "bg-sky-400"}`}></span>
                  <span className="text-[9px] font-black uppercase tracking-wider">Komunikasi</span>
                </div>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${profesiFilter === "Komunikasi" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {profesiCounts.Komunikasi}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 font-mono ${profesiFilter === "Komunikasi" ? "text-blue-100" : "text-blue-300/70"}`}>Telekomunikasi &amp; Navigasi</span>
            </button>

            {/* Avionik - Level 2 */}
            <button
              onClick={() => {
                setProfesiFilter(profesiFilter === "Avionik" ? "Semua" : "Avionik");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                profesiFilter === "Avionik"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <span className={`w-1 h-1 rounded-full ${profesiFilter === "Avionik" ? "bg-white" : "bg-sky-400"}`}></span>
                  <span className="text-[9px] font-black uppercase tracking-wider">Avionik</span>
                </div>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${profesiFilter === "Avionik" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {profesiCounts.Avionik}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 font-mono ${profesiFilter === "Avionik" ? "text-blue-100" : "text-blue-300/70"}`}>Elektronika Pesawat Udara</span>
            </button>
          </div>
        </div>

        {/* Kategori Golongan Kepangkatan Filter Bar */}
        <div className="flex flex-col gap-1.5 p-2 bg-zinc-950/60 rounded-md border border-zinc-850">
          <div className="flex items-center justify-between flex-wrap gap-1">
            <div className="flex items-center gap-1">
              <div className="p-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <Medal className="w-2.5 h-2.5" />
              </div>
              <span className="text-[9px] font-black text-white uppercase tracking-wider">
                Kategori Golongan Kepangkatan
              </span>
            </div>
            {pangkatFilter.length > 0 && (
              <button
                onClick={() => setPangkatFilter([])}
                className="text-[8px] font-bold btn-level-3-inactive px-1.5 py-0.2 rounded flex items-center gap-1 cursor-pointer transition-all"
              >
                <X className="w-2 h-2" />
                Reset ({pangkatFilter.length})
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
            {/* Semua Golongan - Level 2 */}
            <button
              onClick={() => {
                setGolonganFilter("Semua");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                golonganFilter === "Semua"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold uppercase tracking-wider">Semua Golongan</span>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${golonganFilter === "Semua" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {golonganCounts.Semua}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 ${golonganFilter === "Semua" ? "text-blue-100" : "text-blue-300/70"}`}>22 Strata Pangkat</span>
            </button>

            {/* Perwira - Level 2 */}
            <button
              onClick={() => {
                setGolonganFilter(golonganFilter === "Perwira" ? "Semua" : "Perwira");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                golonganFilter === "Perwira"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-wider">Perwira</span>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${golonganFilter === "Perwira" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {golonganCounts.Perwira}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 font-mono ${golonganFilter === "Perwira" ? "text-blue-100" : "text-blue-300/70"}`}>Pati • Pamen • Pama</span>
            </button>

            {/* Bintara - Level 2 */}
            <button
              onClick={() => {
                setGolonganFilter(golonganFilter === "Bintara" ? "Semua" : "Bintara");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                golonganFilter === "Bintara"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-wider">Bintara</span>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${golonganFilter === "Bintara" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {golonganCounts.Bintara}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 font-mono ${golonganFilter === "Bintara" ? "text-blue-100" : "text-blue-300/70"}`}>Peltu — Serda</span>
            </button>

            {/* Tamtama - Level 2 */}
            <button
              onClick={() => {
                setGolonganFilter(golonganFilter === "Tamtama" ? "Semua" : "Tamtama");
                setCurrentPage(1);
              }}
              className={`p-1.5 px-2 rounded border text-left transition-all cursor-pointer flex flex-col justify-between ${
                golonganFilter === "Tamtama"
                  ? "btn-level-2-active"
                  : "btn-level-2-inactive"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase tracking-wider">Tamtama</span>
                <span className={`text-[7.5px] px-1 py-0.2 rounded font-mono font-bold ${golonganFilter === "Tamtama" ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                  {golonganCounts.Tamtama}
                </span>
              </div>
              <span className={`text-[7.5px] mt-0.5 font-mono ${golonganFilter === "Tamtama" ? "text-blue-100" : "text-blue-300/70"}`}>Kopka — Prada</span>
            </button>
          </div>
        </div>

        {/* Strata Pangkat, Kualifikasi Akademik & Sumber Masuk / Abituren - Sejajar (Level 2 & Level 3) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 pb-2.5 border-b border-zinc-800/80">
          {/* Kolom 1: Strata Pangkat - Level 3 Chip */}
          <div className="lg:col-span-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[9.5px] font-bold text-blue-300 uppercase tracking-widest block">
                  Strata Pangkat ({golonganFilter === "Semua" ? "Semua 22 Strata" : `Golongan ${golonganFilter}`}):
                </span>
                {pangkatFilter.length > 0 && (
                  <button
                    onClick={() => setPangkatFilter([])}
                    className="text-[8px] font-bold text-sky-400 hover:text-white"
                  >
                    Reset ({pangkatFilter.length})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {(golonganFilter === "Perwira" 
                  ? PERWIRA_RANKS 
                  : golonganFilter === "Bintara" 
                  ? BINTARA_RANKS 
                  : golonganFilter === "Tamtama" 
                  ? TAMTAMA_RANKS 
                  : availablePangkat
                ).map((rank) => {
                  const isSelected = pangkatFilter.includes(rank);
                  const rankDef = findRankDefinition(rank);

                  return (
                    <button
                      key={rank}
                      onClick={() => togglePangkat(rank)}
                      className={`px-2 py-0.5 rounded text-[9.5px] font-bold border transition-all cursor-pointer flex items-center justify-center ${
                        isSelected
                          ? "btn-level-3-active"
                          : "btn-level-3-inactive"
                      }`}
                      title={`${rankDef?.fullName || rank} (${rankDef?.golongan || ""})`}
                    >
                      <span>{rank}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Kolom 2: Kualifikasi Akademik - Level 3 Chip */}
          <div className="lg:col-span-3 flex flex-col">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[9.5px] font-bold text-blue-300 uppercase tracking-widest block">
                Kualifikasi Akademik:
              </span>
              {pendidikanFilter.length > 0 && (
                <button
                  onClick={() => setPendidikanFilter([])}
                  className="text-[8px] font-bold text-sky-400 hover:text-white"
                >
                  Reset ({pendidikanFilter.length})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1 mb-1.5">
              {availablePendidikan.map((edu) => {
                const isSelected = pendidikanFilter.includes(edu);
                return (
                  <button
                    key={edu}
                    onClick={() => togglePendidikan(edu)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-all cursor-pointer ${
                      isSelected
                        ? "btn-level-3-active"
                        : "btn-level-3-inactive"
                    }`}
                  >
                    {edu}
                  </button>
                );
              })}
            </div>
            <p className="text-[9px] text-zinc-400/80 mt-auto leading-tight">
              Filter berdasarkan jenjang ijazah umum formal personel TNI AU.
            </p>
          </div>

          {/* Kolom 3: Sumber Masuk & Tahun Kelulusan (Abituren) - Level 2 / Level 3 */}
          <div className="lg:col-span-5 bg-[#0b1f3d]/60 border border-blue-800/70 p-2.5 rounded-lg flex flex-col justify-between shadow-inner">
            <div>
              {/* Header Panel Abituren */}
              <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                <div className="flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-sky-300" />
                  <span className="text-[10px] font-extrabold text-white uppercase tracking-wider">
                    Sumber Masuk / Angkatan (Abituren)
                  </span>
                </div>
                {(sumberMasukFilter !== "Semua" || tahunLulusFilter !== "Semua") && (
                  <button
                    onClick={() => {
                      setSumberMasukFilter("Semua");
                      setTahunLulusFilter("Semua");
                      setCurrentPage(1);
                    }}
                    className="text-[9px] font-bold btn-level-3-inactive px-1.5 py-0.2 rounded flex items-center gap-1 cursor-pointer transition-all"
                    title="Reset Filter Sumber Masuk & Leting"
                  >
                    <X className="w-2.5 h-2.5 text-red-400" />
                    Reset
                  </button>
                )}
              </div>

              {/* 1. Drop-down Sumber Masuk (Abituren) */}
              <div className="space-y-0.5 mb-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="sumber-masuk-select" className="text-[9px] font-bold text-sky-300 uppercase tracking-widest block">
                    Sumber Masuk / Angkatan:
                  </label>
                  {sumberMasukFilter !== "Semua" && (
                    <span className="text-[8px] font-bold text-sky-200 bg-sky-900/60 px-1 py-0.2 rounded border border-sky-600/40">
                      {sumberMasukFilter}
                    </span>
                  )}
                </div>
                <select
                  id="sumber-masuk-select"
                  value={sumberMasukFilter}
                  onChange={(e) => {
                    setSumberMasukFilter(e.target.value);
                    setTahunLulusFilter("Semua");
                    setCurrentPage(1);
                  }}
                  className="w-full bg-[#0b1f3d] border border-blue-600 text-white text-[11px] font-bold rounded px-2 py-1 focus:ring-1 focus:ring-sky-400 focus:outline-hidden cursor-pointer"
                >
                  <option value="Semua">-- Semua Sumber Masuk (Perwira, Bintara, Tamtama) --</option>
                  <optgroup label="Sumber Perwira">
                    <option value="AAU">AAU (Akademi Angkatan Udara)</option>
                    <option value="Setukpa">Setukpa (Secapa)</option>
                    <option value="Semapa PK">Semapa PK (Perwira Karier)</option>
                  </optgroup>
                  <optgroup label="Sumber Bintara">
                    <option value="Semaba PK">Semaba PK (Bintara Karier)</option>
                    <option value="Setukba">Setukba (Sekolah Pembentukan Bintara)</option>
                  </optgroup>
                  <optgroup label="Sumber Tamtama">
                    <option value="Semata PK">Semata PK (Tamtama Karier)</option>
                  </optgroup>
                </select>
              </div>

              {/* Tombol Cepat Kategori Sumber Masuk - Level 2 Kategori */}
              <div className="flex flex-wrap gap-1 mb-1.5">
                {[
                  { id: "AAU", label: "AAU" },
                  { id: "Setukpa", label: "Setukpa" },
                  { id: "Semapa PK", label: "Semapa PK" },
                  { id: "Semaba PK", label: "Semaba PK" },
                  { id: "Setukba", label: "Setukba" },
                  { id: "Semata PK", label: "Semata PK" },
                ].map((item) => {
                  const isSelected = sumberMasukFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setSumberMasukFilter(isSelected ? "Semua" : item.id);
                        setTahunLulusFilter("Semua");
                        setCurrentPage(1);
                      }}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition-all cursor-pointer ${
                        isSelected ? "btn-level-2-active text-white" : "btn-level-2-inactive"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* 2. Filter Tahun Kelulusan (Leting / Angkatan) */}
              <div className="space-y-0.5 mb-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="tahun-lulus-select" className="text-[9px] font-bold text-sky-300 uppercase tracking-widest block">
                    Tahun Kelulusan (Leting/Angkatan):
                  </label>
                  {tahunLulusFilter !== "Semua" && (
                    <span className="text-[8px] font-bold text-amber-200 bg-amber-950/70 px-1 py-0.2 rounded border border-amber-500/50 font-mono">
                      Leting {tahunLulusFilter}
                    </span>
                  )}
                </div>
                <select
                  id="tahun-lulus-select"
                  value={tahunLulusFilter}
                  onChange={(e) => {
                    setTahunLulusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full bg-[#0b1f3d] border border-blue-600 text-white text-[11px] font-bold rounded px-2 py-1 focus:ring-1 focus:ring-sky-400 focus:outline-hidden cursor-pointer font-mono"
                >
                  <option value="Semua">-- Semua Tahun Kelulusan --</option>
                  {availableTahunLulus.map((yr) => (
                    <option key={yr} value={String(yr)}>
                      Lulusan Tahun {yr} {sumberMasukFilter !== "Semua" ? `(${sumberMasukFilter})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Leting Chips - Level 3 Chip */}
              <div className="flex items-center gap-1 flex-wrap mb-1.5 max-h-20 overflow-y-auto pr-1">
                <span className="text-[8.5px] font-bold text-zinc-400 mr-1 shrink-0">Leting:</span>
                {(availableTahunLulus.length > 0 
                  ? (sumberMasukFilter !== "Semua" ? availableTahunLulus : [1995, 1998, 1999, 2000, 2001, 2002, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2015, 2016, 2020, 2024, 2025])
                  : [1999, 2000, 2001, 2002, 2004, 2005, 2006, 2010, 2016, 2020]
                ).map((yr) => {
                  const isSelected = tahunLulusFilter === String(yr);
                  return (
                    <button
                      key={yr}
                      onClick={() => {
                        setTahunLulusFilter(isSelected ? "Semua" : String(yr));
                        setCurrentPage(1);
                      }}
                      className={`px-1.5 py-0.2 rounded text-[8.5px] font-bold font-mono border transition-all cursor-pointer ${
                        isSelected ? "btn-level-3-active" : "btn-level-3-inactive"
                      }`}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Pengelompokan Otomatis (Group By) Toggle Button */}
            <div className="pt-1.5 border-t border-blue-800/60 mt-0.5">
              <button
                id="btn-group-by-abituren"
                onClick={() => setIsGroupByAbituren(!isGroupByAbituren)}
                className={`w-full py-1 px-2.5 rounded text-[11px] font-bold border transition-all flex items-center justify-between cursor-pointer ${
                  isGroupByAbituren ? "btn-level-2-active" : "btn-level-2-inactive"
                }`}
                title="Kelompokkan tabel berdasarkan Sumber Masuk dan Tahun Kelulusan (Blok Sub-Tabel)"
              >
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3 h-3 text-sky-300" />
                  <span>Group By: Sumber &amp; Tahun Lulus</span>
                </div>
                <div className="flex items-center gap-1">
                  <span
                    className={`text-[8px] px-1.5 py-0.2 rounded font-mono font-black ${
                      isGroupByAbituren
                        ? "bg-white text-blue-950 shadow-xs"
                        : "bg-blue-950 text-blue-300 border border-blue-800/60"
                    }`}
                  >
                    {isGroupByAbituren ? "ON (BLOK)" : "OFF"}
                  </span>
                </div>
              </button>
            </div>
          </div>

        </div>

        </div>
        {/* Accordion 2: Pendidikan & Karier */}
        <button
          type="button"
          onClick={() => toggleAccordion("pendidikan")}
          className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] flex items-center justify-between text-[13px] font-bold text-[var(--theme-text-primary)] cursor-pointer"
        >
          <span>2. Pendidikan, Target Sekolah &amp; Karier</span>
          <ChevronDown className={`w-4 h-4 transition-transform ${openFilterAccordion.pendidikan ? "rotate-180" : ""}`} />
        </button>
        <div className={openFilterAccordion.pendidikan ? "space-y-2.5 pt-1" : "hidden"}>
        {/* Filter Cepat Administratif & Pendidikan Strategis (Berada di Bawah Strata Pangkat) */}
        <div className="pb-2.5 border-b border-zinc-800/80">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9.5px] font-bold text-zinc-500 uppercase tracking-widest block">Filter Cepat Personel:</span>
            {(filterLulusanSeskoTNI || filterLulusanLemhannas) && (
              <span className="text-[9px] font-bold text-sky-400">
                {filterLulusanSeskoTNI && filterLulusanLemhannas
                  ? "✓ Filter Lulusan Keduanya (Sesko TNI & Lemhannas) Aktif"
                  : filterLulusanSeskoTNI
                  ? "✓ Filter Lulusan Sesko TNI Aktif"
                  : "✓ Filter Lulusan Lemhannas Aktif"}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              id="filter-all"
              onClick={() => {
                setActiveFilter("Semua");
                setFilterLulusanSeskoTNI(false);
                setFilterLulusanLemhannas(false);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border ${
                activeFilter === "Semua" && !filterLulusanSeskoTNI && !filterLulusanLemhannas ? "btn-level-3-active" : "btn-level-3-inactive"
              }`}
            >
              Semua Personel
            </button>

            {/* Tombol 1: 'Lulusan Sesko TNI' */}
            <button
              id="filter-lulusan-sesko-tni"
              onClick={() => {
                setFilterLulusanSeskoTNI((prev) => !prev);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1 cursor-pointer ${
                filterLulusanSeskoTNI ? "btn-level-2-active" : "btn-level-2-inactive"
              }`}
              title="Hanya tampilkan personel yang memiliki status kelulusan Sesko TNI"
            >
              <GraduationCap className="w-3 h-3" />
              <span>Lulusan Sesko TNI</span>
              <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${
                filterLulusanSeskoTNI ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"
              }`}>
                {countSeskoTNI}
              </span>
            </button>

            {/* Tombol 2: 'Lulusan Lemhannas' */}
            <button
              id="filter-lulusan-lemhannas"
              onClick={() => {
                setFilterLulusanLemhannas((prev) => !prev);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1 cursor-pointer ${
                filterLulusanLemhannas ? "btn-level-2-active" : "btn-level-2-inactive"
              }`}
              title="Hanya tampilkan personel yang memiliki status kelulusan Lemhannas"
            >
              <Award className="w-3 h-3" />
              <span>Lulusan Lemhannas</span>
              <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${
                filterLulusanLemhannas ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"
              }`}>
                {countLemhannas}
              </span>
            </button>

            <button
              id="filter-pensiun"
              onClick={() => {
                setActiveFilter("Pensiun");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1 ${
                activeFilter === "Pensiun" ? "btn-level-3-active" : "btn-level-3-inactive"
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              Pensiun 1 Thn
            </button>

            <button
              id="filter-ukp"
              onClick={() => {
                setActiveFilter("UKP");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1 ${
                activeFilter === "UKP" ? "btn-level-3-active" : "btn-level-3-inactive"
              }`}
            >
              <Award className="w-3 h-3" />
              Kandidat UKP (SE/9/IV/2025)
            </button>

            <button
              id="filter-luar"
              onClick={() => {
                setActiveFilter("Luar_TNI_AU");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1 ${
                activeFilter === "Luar_TNI_AU" ? "btn-level-3-active" : "btn-level-3-inactive"
              }`}
            >
              <Globe className="w-3 h-3" />
              Dinas Luar TNI AU
            </button>

            <button
              id="filter-pendidikan"
              onClick={() => {
                setActiveFilter("Pendidikan");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1 ${
                activeFilter === "Pendidikan" ? "btn-level-3-active" : "btn-level-3-inactive"
              }`}
            >
              <BookOpen className="w-3 h-3" />
              Sedang Pendidikan
            </button>

            {/* 1. Masa Jabatan > 2 Tahun - Level 3 Chip */}
            <button
              id="filter-masa-jabatan-2"
              onClick={() => {
                setActiveFilter(activeFilter === "Masa_Jabatan_2" ? "Semua" : "Masa_Jabatan_2");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
                activeFilter === "Masa_Jabatan_2"
                  ? "btn-level-3-active"
                  : "btn-level-3-inactive"
              }`}
              title="Filter personel dengan masa berdinas di jabatan saat ini lebih dari 2 tahun"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === "Masa_Jabatan_2" ? "bg-blue-950" : "bg-sky-400"}`}></span>
              <span>Jabatan &gt; 2 Thn</span>
              <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${activeFilter === "Masa_Jabatan_2" ? "bg-white/40 text-blue-950" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                {masaJabatanStats.over2}
              </span>
            </button>

            {/* 2. Masa Jabatan > 3 Tahun - Level 3 Chip */}
            <button
              id="filter-masa-jabatan-3"
              onClick={() => {
                setActiveFilter(activeFilter === "Masa_Jabatan_3" ? "Semua" : "Masa_Jabatan_3");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
                activeFilter === "Masa_Jabatan_3"
                  ? "btn-level-3-active"
                  : "btn-level-3-inactive"
              }`}
              title="Filter personel dengan masa berdinas di jabatan saat ini lebih dari 3 tahun"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === "Masa_Jabatan_3" ? "bg-blue-950" : "bg-sky-400"}`}></span>
              <span>Jabatan &gt; 3 Thn</span>
              <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${activeFilter === "Masa_Jabatan_3" ? "bg-white/40 text-blue-950" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                {masaJabatanStats.over3}
              </span>
            </button>

            {/* 3. Masa Jabatan > 4 Tahun - Level 3 Chip */}
            <button
              id="filter-masa-jabatan-4"
              onClick={() => {
                setActiveFilter(activeFilter === "Masa_Jabatan_4" ? "Semua" : "Masa_Jabatan_4");
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
                activeFilter === "Masa_Jabatan_4"
                  ? "btn-level-3-active"
                  : "btn-level-3-inactive"
              }`}
              title="Filter personel dengan masa berdinas di jabatan saat ini lebih dari 4 tahun"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === "Masa_Jabatan_4" ? "bg-blue-950" : "bg-sky-400"}`}></span>
              <span>Jabatan &gt; 4 Thn</span>
              <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-bold ${activeFilter === "Masa_Jabatan_4" ? "bg-white/40 text-blue-950" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                {masaJabatanStats.over4}
              </span>
            </button>
          </div>
        </div>

        {/* Grouped Target School and Personnel Classification Filters */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-2.5 bg-zinc-950/30 rounded-lg border border-zinc-900">
          
          {/* Column 1: Perwira (SEKKAU, SESKO, SESKO TNI, LEMHANNAS) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 border-b border-zinc-900 pb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
              <span className="text-[10px] font-black text-blue-300 uppercase tracking-wider">
                Perwira (Sekolah Target)
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <button
                id="filter-sekkau"
                onClick={() => {
                  setActiveFilter("Sekkau");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "Sekkau"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <GraduationCap className="w-3 h-3" />
                SEKKAU
              </button>

              <button
                id="filter-seskoau"
                onClick={() => {
                  setActiveFilter("Seskoau");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "Seskoau"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <GraduationCap className="w-3 h-3" />
                SESKO (Seskoau)
              </button>

              <button
                id="filter-seskotni"
                onClick={() => {
                  setActiveFilter("Sesko_TNI");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "Sesko_TNI"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <GraduationCap className="w-3 h-3" />
                SESKO TNI
              </button>

              <button
                id="filter-lemhannas"
                onClick={() => {
                  setActiveFilter("Lemhannas");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "Lemhannas"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <GraduationCap className="w-3 h-3" />
                LEMHANNAS
              </button>
            </div>
          </div>

          {/* Column 2: Bintara (D2, SETUKPA) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 border-b border-zinc-900 pb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
              <span className="text-[10px] font-black text-blue-300 uppercase tracking-wider">
                Bintara (Sekolah Target)
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <button
                id="filter-susbamen"
                onClick={() => {
                  setActiveFilter("SUSBAMENJURLEK");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "SUSBAMENJURLEK"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <Shield className="w-3 h-3" />
                D2 SUSBAMENJURLEK
              </button>

              <button
                id="filter-setukpa"
                onClick={() => {
                  setActiveFilter("SETUKPA");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "SETUKPA"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <UserCheck className="w-3 h-3" />
                SETUKPA (Dik 4 Bln)
              </button>
            </div>
          </div>

          {/* Column 3: Tamtama (D1, SETUKBA) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 border-b border-zinc-900 pb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
              <span className="text-[10px] font-black text-blue-300 uppercase tracking-wider">
                Tamtama (Sekolah Target)
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <button
                id="filter-susjurlata"
                onClick={() => {
                  setActiveFilter("SUSJURLATA");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "SUSJURLATA"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <Shield className="w-3 h-3" />
                D1 SUSJURLATA
              </button>

              <button
                id="filter-setukba"
                onClick={() => {
                  setActiveFilter("SETUKBA");
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold transition-all border flex items-center gap-1.5 cursor-pointer w-full ${
                  activeFilter === "SETUKBA"
                    ? "btn-level-3-active"
                    : "btn-level-3-inactive"
                }`}
              >
                <UserCheck className="w-3 h-3" />
                SETUKBA (Dik 2 Bln)
              </button>
            </div>
          </div>

        </div>

        </div>
        {/* Accordion 4: Satuan & Kotama */}
        <button
          type="button"
          onClick={() => toggleAccordion("satuan")}
          className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] flex items-center justify-between text-[13px] font-bold text-[var(--theme-text-primary)] cursor-pointer"
        >
          <span>3. Satuan, Kotama Ops/Bin &amp; Satrad (Kosek I–IV)</span>
          <ChevronDown className={`w-4 h-4 transition-transform ${openFilterAccordion.satuan ? "rotate-180" : ""}`} />
        </button>
        <div className={openFilterAccordion.satuan ? "space-y-2.5 pt-1" : "hidden"}>
        {/* Kotama, Kotas & Satuan Filters (Dipindahkan tepat di atas Akses Cepat Satuan Radar) */}
        <div className="flex flex-col gap-2 p-2.5 bg-zinc-950/40 rounded-lg border border-blue-900/40 shadow-xs">
          
          {/* Kotama - Level 2 Kategori */}
          <div>
            <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
              <span className="text-[9.5px] font-bold text-blue-300 uppercase tracking-widest block">
                Komando Utama (Kotama Ops &amp; Bin TNI AU):
              </span>
              <button
                type="button"
                onClick={() => setShowBaganValidasi(true)}
                className="text-[9px] font-bold text-amber-300 hover:text-white flex items-center gap-1 cursor-pointer bg-amber-500/10 hover:bg-amber-500/20 px-2 py-0.5 rounded border border-amber-500/30 transition-all shadow-xs"
                title="Buka diagram visual struktur organisasi TNI AU sesuai Perpres 84/2025"
              >
                <Building2 className="w-2.5 h-2.5 text-amber-400" />
                <span>Lihat Bagan Lengkap (Perpres 84/2025)</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableKotama.map(({ name, count }) => {
                const isSelected = kotamaFilter.includes(name);
                return (
                  <button
                    key={name}
                    onClick={() => toggleKotama(name)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-[9.5px] font-bold uppercase tracking-wider transition-all border ${
                      isSelected
                        ? "btn-level-2-active"
                        : "btn-level-2-inactive"
                    }`}
                  >
                    <span>{name}</span>
                    <span className={`px-1 py-0.2 rounded text-[8.5px] ${isSelected ? "bg-white/20 text-white" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kotas - Level 3 Chip */}
          {availableKotas.length > 0 && (
            <div className="bg-[#0b1f3d]/50 p-2 rounded-md border border-blue-900/60 mt-1 relative before:absolute before:-top-2 before:left-4 before:w-px before:h-2 before:bg-blue-600">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9px] font-bold text-sky-300 uppercase tracking-widest block">
                  {kotamaFilter.includes("Koopudnas")
                    ? "Komando Atas / Kotas (Kodau, Koopsau, Mako Koopudnas):"
                    : "Komando Atas (Kotas):"}
                </span>
                {kotasFilter.length > 0 && (
                  <button
                    onClick={() => {
                      setKotasFilter([]);
                      setSatuanFilter([]);
                    }}
                    className="text-[8.5px] text-zinc-400 hover:text-white underline cursor-pointer"
                  >
                    Reset Kotas
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {availableKotas.map(({ name, count }) => {
                  const isSelected = kotasFilter.includes(name);
                  return (
                    <button
                      key={name}
                      onClick={() => toggleKotas(name)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                        isSelected
                          ? "btn-level-3-active"
                          : "btn-level-3-inactive"
                      }`}
                    >
                      <span>{name}</span>
                      <span className={`px-1 py-0.2 rounded text-[8.5px] ${isSelected ? "bg-blue-950/30 text-blue-950" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Satuan - Level 3 Chip */}
          {kotasFilter.length > 0 && availableSatuan.length > 0 && (
            <div className="bg-[#0b1f3d]/50 p-2 rounded-md border border-blue-900/60 mt-1 relative before:absolute before:-top-2 before:left-4 before:w-px before:h-2 before:bg-blue-600 ml-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9px] font-bold text-sky-300 uppercase tracking-widest block">
                  {kotasFilter.includes("Kodau")
                    ? "Satuan (Lanud-lanud di Bawah Kodau):"
                    : kotasFilter.includes("Koopsau")
                    ? "Satuan (Kosek-kosek di Bawah Koopsau):"
                    : kotasFilter.includes("Mako Koopudnas")
                    ? "Satuan (Mako Koopudnas):"
                    : "Satuan (Bawah Kotas Terpilih):"}
                </span>
                {satuanFilter.length > 0 && (
                  <button
                    onClick={() => setSatuanFilter([])}
                    className="text-[8.5px] text-zinc-400 hover:text-white underline cursor-pointer"
                  >
                    Reset Satuan
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {availableSatuan.map(({ name, count }) => {
                  const isSelected = satuanFilter.includes(name);
                  return (
                    <button
                      key={name}
                      onClick={() => toggleSatuan(name)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                        isSelected
                          ? "btn-level-3-active"
                          : "btn-level-3-inactive"
                      }`}
                    >
                      <span>{name}</span>
                      <span className={`px-1 py-0.2 rounded text-[8.5px] ${isSelected ? "bg-blue-950/30 text-blue-950" : "bg-blue-950 text-blue-300 border border-blue-800/50"}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quick Satrad, Makosek & Posek Access Bar */}
        <div className="bg-zinc-950/70 border border-blue-900/40 p-2.5 rounded-lg space-y-1.5 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-1.5">
            <div className="flex items-center gap-1.5">
              <div className="p-1 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30">
                <Radio className="w-3 h-3 animate-pulse" />
              </div>
              <span className="text-[10px] font-bold text-blue-300 uppercase tracking-wider">
                Akses Cepat Satuan Radar, Makosek &amp; Posek (Bagan Organisasi &amp; Personel)
              </span>
            </div>
            {(effectiveSatrad || selectedKosekUnit) && (
              <button
                onClick={() => {
                  handleSelectSatrad(null);
                  handleSelectKosekUnit(null);
                }}
                className="text-[9px] font-bold px-2 py-0.5 rounded btn-level-1 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-2.5 h-2.5 text-red-400" />
                <span>Tutup Bagan ({effectiveSatrad || selectedKosekUnit})</span>
              </button>
            )}
          </div>

          {/* Grouped by Kosek */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-1.5">
            {["Kosek I", "Kosek II", "Kosek III", "Kosek IV"].map((kosekName) => {
              const satradsInKosek = SATRAD_LIST.filter((s) => s.kosek === kosekName);
              const romanNum = kosekName.replace(/[^IVX]/gi, "");
              const makoName = `Makosek ${romanNum}`;
              const posekName = `Posek ${romanNum}`;
              const combinedName = `Makosek & Posek ${kosekName}`;
              const counts = kosekUnitCounts[kosekName] || { makosek: 0, posek: 0, total: 0 };
              const isMakosekActive = selectedKosekUnit === makoName;
              const isPosekActive = selectedKosekUnit === posekName;
              const isCombinedActive = selectedKosekUnit === combinedName;

              return (
                <div key={kosekName} className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800/90 space-y-2 flex flex-col justify-between">
                  <div>
                    {/* Header Kosek */}
                    <div className="text-[9px] font-black text-zinc-300 uppercase tracking-wider flex items-center justify-between pb-1 border-b border-zinc-800/70">
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 inline-block"></span>
                        <span>{kosekName}</span>
                      </span>
                      <span className="text-[8px] text-zinc-500 font-mono">{satradsInKosek.length} Satrad</span>
                    </div>

                    {/* Daftar Tombol Satrad */}
                    <div className="flex flex-wrap gap-0.5 mt-1.5">
                      {satradsInKosek.map((s) => {
                        const isSelected = effectiveSatrad?.toLowerCase() === s.id.toLowerCase();
                        return (
                          <button
                            key={s.id}
                            id={`quick-satrad-${s.code.toLowerCase()}`}
                            onClick={() => {
                              setSelectedKosekUnit(null);
                              handleSelectSatrad(isSelected ? null : s.id);
                            }}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition-all border cursor-pointer flex items-center gap-1 ${
                              isSelected
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                            title={`${s.name} (${s.lokasi}) - Klik untuk menampilkan bagan organisasi dan daftar personel`}
                          >
                            <Radio className="w-2 h-2 text-blue-400" />
                            <span>{s.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Tombol Makosek dan Posek dibawah tiap-tiap Kosek */}
                  <div className="pt-1.5 border-t border-zinc-800/90 space-y-1">
                    <div className="text-[8px] font-bold text-zinc-500 uppercase tracking-wider flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Building2 className="w-2.5 h-2.5 text-amber-400" />
                        <span>Makosek &amp; Posek</span>
                      </span>
                      <span className="font-mono text-[7.5px] text-zinc-500">{counts.total} Personel</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {/* Tombol Makosek */}
                      <button
                        id={`btn-makosek-${romanNum.toLowerCase()}`}
                        onClick={() => {
                          if (isMakosekActive) {
                            setSelectedKosekUnit(null);
                          } else {
                            handleSelectKosekUnit(makoName);
                            setTimeout(() => {
                              const el = document.getElementById("kosek-unit-organigram-section");
                              if (el) el.scrollIntoView({ behavior: "smooth" });
                            }, 50);
                          }
                        }}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold transition-all border cursor-pointer flex items-center gap-1 ${
                          isMakosekActive
                            ? "bg-amber-500 text-black border-amber-400 font-extrabold shadow-xs"
                            : "bg-zinc-850 hover:bg-zinc-800 text-amber-300 border-amber-700/50 hover:border-amber-500"
                        }`}
                        title={`Makosek ${romanNum} - Markas Komando & Jajaran Askomlek Kosek ${romanNum} (${counts.makosek} Personel)`}
                      >
                        <Building2 className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                        <span>Makosek {romanNum}</span>
                        <span className={`text-[7.5px] px-1 py-0.1 rounded font-mono ${isMakosekActive ? "bg-black/30 text-amber-950 font-bold" : "bg-zinc-800 text-amber-300 border border-amber-700/40"}`}>
                          {counts.makosek}
                        </span>
                      </button>

                      {/* Tombol Posek */}
                      <button
                        id={`btn-posek-${romanNum.toLowerCase()}`}
                        onClick={() => {
                          if (isPosekActive) {
                            setSelectedKosekUnit(null);
                          } else {
                            handleSelectKosekUnit(posekName);
                            setTimeout(() => {
                              const el = document.getElementById("kosek-unit-organigram-section");
                              if (el) el.scrollIntoView({ behavior: "smooth" });
                            }, 50);
                          }
                        }}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold transition-all border cursor-pointer flex items-center gap-1 ${
                          isPosekActive
                            ? "bg-emerald-500 text-black border-emerald-400 font-extrabold shadow-xs"
                            : "bg-zinc-850 hover:bg-zinc-800 text-emerald-300 border-emerald-700/50 hover:border-emerald-500"
                        }`}
                        title={`Posek ${romanNum} - Pusat Operasi Sektor & Jajaran Siops/Sihar ${romanNum} (${counts.posek} Personel)`}
                      >
                        <Shield className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                        <span>Posek {romanNum}</span>
                        <span className={`text-[7.5px] px-1 py-0.1 rounded font-mono ${isPosekActive ? "bg-black/30 text-emerald-950 font-bold" : "bg-zinc-800 text-emerald-300 border border-emerald-700/40"}`}>
                          {counts.posek}
                        </span>
                      </button>

                      {/* Tombol Satu Paket Makosek & Posek */}
                      <button
                        id={`btn-mako-posek-${romanNum.toLowerCase()}`}
                        onClick={() => {
                          if (isCombinedActive) {
                            setSelectedKosekUnit(null);
                          } else {
                            handleSelectKosekUnit(combinedName);
                            setTimeout(() => {
                              const el = document.getElementById("kosek-unit-organigram-section");
                              if (el) el.scrollIntoView({ behavior: "smooth" });
                            }, 50);
                          }
                        }}
                        className={`px-1.5 py-0.5 rounded text-[8px] font-bold transition-all border cursor-pointer flex items-center gap-0.5 ${
                          isCombinedActive
                            ? "bg-cyan-600 text-white border-cyan-400 font-extrabold shadow-xs"
                            : "bg-zinc-850/60 hover:bg-zinc-800 text-cyan-300/90 border-cyan-800/40 hover:border-cyan-600/60"
                        }`}
                        title={`Makosek & Posek ${romanNum} - Tampilkan Semua Mako & Posek Kosek ${romanNum} (${counts.total} Personel)`}
                      >
                        <span>Mako &amp; Posek</span>
                        <span className={`text-[7px] px-0.8 py-0.1 rounded font-mono ${isCombinedActive ? "bg-cyan-900 text-white" : "bg-zinc-800 text-cyan-400"}`}>
                          {counts.total}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>
          </div>
        )}

        {/* Bagan Struktur Organisasi Satrad (Tepat di Bawah Akses Cepat Satuan Radar) */}
        {effectiveSatrad && (
          <div id="satrad-organigram-section" className="scroll-mt-6 animate-fade-in my-2">
            <BaganSatrad
              satradName={effectiveSatrad}
              allPersonnel={data}
              onSelectSatrad={(s) => {
                setSelectedKosekUnit(null);
                handleSelectSatrad(s);
              }}
              onSelectPerson={(person) => {
                setSelectedPersonNrp(person.NRP);
                setSearchQuery(person.NAMA);
                const el = document.getElementById("personnel-table-main");
                if (el) {
                  el.scrollIntoView({ behavior: "smooth" });
                }
              }}
              onClose={() => handleSelectSatrad(null)}
            />
          </div>
        )}

        {/* Bagan Struktur Organisasi & Pejabat Makosek / Posek */}
        {selectedKosekUnit && (
          <div id="kosek-unit-organigram-section" className="scroll-mt-6 animate-fade-in my-2">
            <BaganKosekUnit
              unitName={selectedKosekUnit}
              allPersonnel={data}
              onSelectPerson={(person) => {
                setSelectedPersonNrp(person.NRP);
                setSearchQuery(person.NAMA);
                const el = document.getElementById("personnel-table-main");
                if (el) {
                  el.scrollIntoView({ behavior: "smooth" });
                }
              }}
              onClose={() => handleSelectKosekUnit(null)}
            />
          </div>
        )}

        {/* Info Banner when filter is selected */}
        {activeFilter === "UKP" && (
          <div className="bg-blue-950/20 text-blue-300 p-2 rounded-lg text-[11px] font-semibold border border-blue-900/50 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-blue-400 shrink-0 animate-pulse" />
            <span>{ukpPeriodText}</span>
          </div>
        )}

        {activeFilter === "Pensiun" && (
          <div className="bg-red-950/20 text-red-300 p-2 rounded-lg text-[11px] font-semibold border border-red-900/50 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 animate-bounce" />
            <span>Mendata personel elektronika yang berusia mendekati Batas Usia Pensiun (BUP) berdasarkan SE/23/VIII/2025 & UU No 3 Tahun 2025 (Pati: 60-63 thn, Pamen/Pama: 58 thn, Ba/Ta: 53-55 thn) dalam periode 1 tahun mendatang.</span>
          </div>
        )}

        {activeFilter === "Lemhannas" && (
          <div className="bg-amber-950/20 text-amber-300 p-2 rounded-lg text-[11px] font-semibold border border-amber-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
              <span className="font-bold">Kandidat Seleksi LEMHANNAS</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Strata Perwira Menengah/Pati (Kolonel ke atas) dan sisa masa dinas sebelum pensiun minimal 5 tahun.
            </p>
          </div>
        )}

        {activeFilter === "Sesko_TNI" && (
          <div className="bg-indigo-950/20 text-indigo-300 p-2 rounded-lg text-[11px] font-semibold border border-indigo-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-indigo-400 shrink-0 animate-pulse" />
              <span className="font-bold">Kandidat Seleksi SESKO TNI</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Pangkat Kolonel, Usia maksimal 49 tahun, dan lulusan Sesko Angkatan (Seskoau/Seskoad/Seskoal) minimal 3 tahun.
            </p>
          </div>
        )}

        {activeFilter === "Seskoau" && (
          <div className="bg-sky-950/20 text-sky-300 p-2 rounded-lg text-[11px] font-semibold border border-sky-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-sky-400 shrink-0 animate-pulse" />
              <span className="font-bold">Kandidat Seleksi SESKOAU</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Pangkat Mayor / Letkol, Usia maksimal 43 tahun, dan lulusan Sekkau / setingkat.
            </p>
          </div>
        )}

        {activeFilter === "Sekkau" && (
          <div className="bg-teal-950/20 text-teal-300 p-2 rounded-lg text-[11px] font-semibold border border-teal-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-teal-400 shrink-0 animate-pulse" />
              <span className="font-bold">Kandidat Seleksi SEKKAU</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Pangkat Kapten, Usia maksimal 40 tahun, dan lulusan Sesarcab / setingkat.
            </p>
          </div>
        )}

        {activeFilter === "SETUKPA" && (
          <div className="bg-emerald-950/20 text-emerald-300 p-2 rounded-lg text-[11px] font-semibold border border-emerald-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 animate-pulse" />
              <span className="font-bold">Kandidat Seleksi SETUKPA (DIK 4 BLN)</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Pangkat min Sertu, Usia maks 47 thn (Semaba) / 49 thn (Setukba). Masa dinas Sertu sesuai kualifikasi (S1/D3/SBITL/ISD).
            </p>
          </div>
        )}

        {activeFilter === "SETUKBA" && (
          <div className="bg-teal-950/20 text-teal-300 p-2 rounded-lg text-[11px] font-semibold border border-teal-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-teal-400 shrink-0 animate-pulse" />
              <span className="font-bold">Kandidat Seleksi SETUKBA (DIK 2 BLN)</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Pangkat Praka atau Kopda, Usia maks 45 tahun 0 bulan.
            </p>
          </div>
        )}

        {activeFilter === "SUSBAMENJURLEK" && (
          <div className="bg-amber-950/20 text-amber-300 p-2 rounded-lg text-[11px] font-semibold border border-amber-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-bold">Kandidat Pendidikan SUSBAMENJURLEK (D2 Bintara)</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Golongan Bintara min Sertu, lulusan Sejurba/SBIT, usia maks 38 tahun (Setara D2 Bintara).
            </p>
          </div>
        )}

        {activeFilter === "SUSJURLATA" && (
          <div className="bg-sky-950/20 text-sky-300 p-2 rounded-lg text-[11px] font-semibold border border-sky-900/50 flex flex-col gap-1 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-bold">Kandidat Pendidikan SUSJURLATA (D1 Tamtama)</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              Syarat Utama: Golongan Tamtama min Pratu (Masa Dinas min 2 Thn), lulusan Sejursarta, usia maks 38 tahun (Setara D1 Tamtama).
            </p>
          </div>
        )}

      </div>

      {/* Active Satrad Table Header Banner */}
      {effectiveSatrad && (
        <div className="bg-blue-950/20 border border-blue-800/40 p-2.5 rounded-lg flex items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
            <div>
              <span className="font-bold text-white">Daftar Personel {effectiveSatrad}</span>
              <span className="text-zinc-400 ml-1.5 text-[11px]">
                ({filteredData.length} personel di database)
              </span>
            </div>
          </div>
          <button
            onClick={() => handleSelectSatrad(null)}
            className="px-2 py-0.5 rounded btn-level-1 text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <X className="w-2.5 h-2.5 text-red-400" />
            <span>Tampilkan Semua Satuan</span>
          </button>
        </div>
      )}

      {/* Active Kosek Unit (Makosek / Posek) Table Header Banner */}
      {selectedKosekUnit && (
        <div className="bg-amber-950/20 border border-amber-800/50 p-2.5 rounded-lg flex items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Building2 className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <div>
              <span className="font-bold text-white">Daftar Personel {selectedKosekUnit}</span>
              <span className="text-amber-300 ml-1.5 text-[11px] font-mono">
                ({filteredData.length} personel terdata)
              </span>
            </div>
          </div>
          <button
            onClick={() => handleSelectKosekUnit(null)}
            className="px-2 py-0.5 rounded btn-level-1 text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <X className="w-2.5 h-2.5 text-red-400" />
            <span>Tampilkan Semua Satuan</span>
          </button>
        </div>
      )}

      {/* Active Filter Lulusan Pendidikan Strategis Banner */}
      {(filterLulusanSeskoTNI || filterLulusanLemhannas) && (
        <div className="bg-[#0b1f3d]/70 border border-blue-700/60 p-2.5 rounded-lg flex items-center justify-between gap-2.5 text-xs text-blue-200 shadow-xs">
          <div className="flex items-center gap-2">
            <Award className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <div>
              <span className="font-extrabold text-white text-xs sm:text-sm">
                {filterLulusanSeskoTNI && filterLulusanLemhannas
                  ? "Menampilkan Personel Lulusan Keduanya (Sesko TNI & Lemhannas)"
                  : filterLulusanSeskoTNI
                  ? "Menampilkan Personel Lulusan Sesko TNI"
                  : "Menampilkan Personel Lulusan Lemhannas"}
              </span>
              <span className="text-sky-300/80 ml-1.5 text-[11px]">
                — {filteredData.length} personel
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              setFilterLulusanSeskoTNI(false);
              setFilterLulusanLemhannas(false);
              setCurrentPage(1);
            }}
            className="px-2 py-0.5 rounded btn-level-1 text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            title="Reset filter kelulusan pendidikan strategis"
          >
            <X className="w-2.5 h-2.5 text-red-400" />
            <span>Hapus Filter</span>
          </button>
        </div>
      )}

      {/* Table Section: Flat List or Group By Blocks */}
      {(() => {
        const renderTableHeader = () => (
          <thead>
            <tr className="bg-zinc-800/60 border-b border-zinc-700 text-zinc-200 text-xs uppercase font-extrabold tracking-wider select-none">
              {visibleColumns.NRP && (
                <th onClick={() => handleSort("NRP")} className="px-2.5 py-2.5 cursor-pointer hover:bg-zinc-800 transition-colors sticky left-0 z-20 bg-[var(--color-zinc-900)] border-r border-zinc-800/60 min-w-[88px]">
                  <div className="flex items-center gap-1">
                    {columnLabels.NRP}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.NAMA && (
                <th onClick={() => handleSort("NAMA")} className="px-2.5 py-2.5 cursor-pointer hover:bg-zinc-800 transition-colors md:sticky md:left-[88px] z-20 bg-[var(--color-zinc-900)] md:border-r md:border-zinc-800/60 min-w-[200px]">
                  <div className="flex items-center gap-1">
                    {columnLabels.NAMA}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.PANGKAT && (
                <th onClick={() => handleSort("PANGKAT")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.PANGKAT}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.JABATAN && (
                <th onClick={() => handleSort("JABATAN" as any)} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors min-w-[170px]">
                  <div className="flex items-center gap-1">
                    {columnLabels.JABATAN}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              
              {visibleColumns.KOTAMA && (
                <th onClick={() => handleSort("KOTAMA" as any)} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.KOTAMA}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}

              {visibleColumns.KOTAS && (
                <th onClick={() => handleSort("KOTAS" as any)} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.KOTAS}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.SATUAN && (
                <th onClick={() => handleSort("SATUAN" as any)} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.SATUAN}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.SUB_KORPS && (
                <th onClick={() => handleSort("SUB_KORPS")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.SUB_KORPS}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.STATUS_DINAS && (
                <th onClick={() => handleSort("STATUS_DINAS")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.STATUS_DINAS}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.TGL_LAHIR && (
                <th onClick={() => handleSort("TGL_LAHIR")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.TGL_LAHIR}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.TGL_PENSIUN && (
                <th onClick={() => handleSort("TGL_PENSIUN" as any)} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.TGL_PENSIUN}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.TMT_PANGKAT && (
                <th onClick={() => handleSort("TMT_PANGKAT")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.TMT_PANGKAT}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.UKP_ELIGIBLE_DATE && (
                <th onClick={() => handleSort("UKP_ELIGIBLE_DATE" as any)} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.UKP_ELIGIBLE_DATE}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.SUMBER_PA && (
                <th onClick={() => handleSort("SUMBER_PA")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.SUMBER_PA}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.TAHUN_LULUS && (
                <th onClick={() => handleSort("TAHUN_LULUS")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.TAHUN_LULUS}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.DIKBANG && (
                <th onClick={() => handleSort("DIKBANG")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.DIKBANG}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
              {visibleColumns.PENDIDIKAN && (
                <th onClick={() => handleSort("PENDIDIKAN")} className="px-2.5 py-1.5 cursor-pointer hover:bg-zinc-800 transition-colors">
                  <div className="flex items-center gap-1">
                    {columnLabels.PENDIDIKAN}
                    <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                  </div>
                </th>
              )}
            </tr>
          </thead>
        );

        const renderPersonnelRow = (row: any, rIdx: number) => {
          // UKP alert or Pension highlight check
          const isPensionSoon = (() => {
            const effectivePension = row.TGL_PENSIUN || calculateBUPAndPensionDate(row.TGL_LAHIR, row.PANGKAT).tglPensiun;
            if (!effectivePension) return false;
            const pensionDate = new Date(effectivePension);
            const oneYearFromNow = new Date();
            oneYearFromNow.setFullYear(new Date().getFullYear() + 1);
            return pensionDate >= new Date() && pensionDate <= oneYearFromNow;
          })();

          const isUkpReady = (() => {
            const isPati = ["marsma", "marsda", "marsdya", "marsekal"].some(r => (row.PANGKAT || "").toLowerCase().includes(r));
            if (isPati) return true; // Perwira Tinggi (Pati): UKP 0 tahun berdasarkan pengangkatan jabatan
            if (!row.UKP_ELIGIBLE_DATE) return false;
            const eligibleDate = new Date(row.UKP_ELIGIBLE_DATE);
            const now = new Date();
            const currentMonth = now.getMonth() + 1;
            let targetBulan = 4;
            let targetTahun = now.getFullYear();
            if (currentMonth < 4) {
              targetBulan = 4;
            } else if (currentMonth < 10) {
              targetBulan = 10;
            } else {
              targetBulan = 4;
              targetTahun = now.getFullYear() + 1;
            }
            const targetUKPDate = new Date(targetTahun, targetBulan - 1, 1);
            return eligibleDate <= targetUKPDate;
          })();

          // Styles depending on state
          const masaJabatanTahun = calculateMasaJabatan(row.TMT_JABATAN || row.TGL_SKEP, row.TMT_PANGKAT);
          const isOver4Years = masaJabatanTahun > 4.0;

          let rowBg = rIdx % 2 === 0 ? "bg-zinc-900" : "bg-zinc-900/50";
          if (isOver4Years) {
            rowBg = "bg-rose-950/20 hover:bg-rose-900/35 border-l-4 border-l-rose-500 shadow-xs";
          } else if (isPensionSoon && activeFilter === "Pensiun") {
            rowBg = "bg-red-950/20 hover:bg-red-950/30";
          } else if (isUkpReady && activeFilter === "UKP") {
            rowBg = "bg-blue-950/20 hover:bg-blue-950/30";
          }

          return (
            <tr
              key={row.NRP || rIdx}
              onClick={() => openPersonCalculator(row.NRP)}
              className={`${rowBg} border-b border-zinc-800/80 active:bg-zinc-800/80 transition-colors text-zinc-100 cursor-pointer`}
              title={isOver4Years ? `Prioritas Rotasi: Telah berdinas ${masaJabatanTahun} tahun di jabatan ini` : "Klik untuk membuka Detail & Kalkulator Kelayakan"}
            >
              {visibleColumns.NRP && (
                <td className="px-2.5 py-2 text-[12.5px] font-bold text-zinc-300 font-mono tabular-nums sticky left-0 z-10 bg-[var(--color-zinc-900)] border-r border-zinc-800/50">
                  {row.NRP}
                </td>
              )}
              {visibleColumns.NAMA && (
                <td className="px-2.5 py-2 text-[13.5px] font-bold text-white md:sticky md:left-[88px] z-10 bg-[var(--color-zinc-900)] md:border-r md:border-zinc-800/50">
                  <div className="flex items-center justify-between gap-2 group/name">
                    <div className="min-w-0 space-y-0.5">
                      <span className={isOver4Years ? "text-rose-100 font-extrabold block" : "block"}>{row.NAMA}</span>
                      {isAdminUnlocked && anomalyFilter !== "none" && (() => {
                        const anom = anomalyReport.byNrp.get(normalizeNrp(row.NRP));
                        if (!anom) return null;
                        return (
                          <div className="flex flex-wrap gap-1">
                            {anom.labels.map((lbl, idx) => (
                              <span
                                key={idx}
                                className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/45 text-[10px] font-bold text-amber-200"
                              >
                                {lbl}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isAdminUnlocked && onQuickEditPersonnel && anomalyFilter !== "none" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickEditPersonnel(row.NRP);
                          }}
                          className="min-h-[30px] px-2 rounded-md bg-amber-600/25 hover:bg-amber-600/45 border border-amber-400/50 text-amber-200 text-[11px] font-bold cursor-pointer"
                          title="Edit cepat profil NRP ini"
                        >
                          Edit
                        </button>
                      )}
                      {onOpenKaporlap && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenKaporlap(row.NRP);
                          }}
                          className="min-h-[30px] min-w-[30px] px-1.5 rounded-md bg-sky-600/15 hover:bg-sky-600/35 border border-sky-500/35 text-sky-300 text-[11px] font-bold cursor-pointer flex items-center justify-center"
                          title="Input ukuran Kaporlap"
                          aria-label={`Kaporlap ${row.NAMA}`}
                        >
                          <Shirt className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPersonCalculator(row.NRP);
                        }}
                        className="min-h-[30px] min-w-[30px] px-1.5 rounded-md btn-level-1 text-[11px] font-bold cursor-pointer flex items-center justify-center"
                        title="Buka Detail & Kalkulator Analisis Kelayakan"
                        aria-label={`Analisis ${row.NAMA}`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </td>
              )}
              {visibleColumns.PANGKAT && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <div className="flex flex-col gap-0.5 items-start">
                    <span style={{ color: getRankColorClass(row.PANGKAT).includes("yellow") ? "#fbbf24" : getRankColorClass(row.PANGKAT).includes("red") ? "#ef4444" : "#ffffff" }} className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-zinc-800/80 border border-zinc-700/50">
                      {row.PANGKAT}
                    </span>
                    <span className="text-[8.5px] text-zinc-500 font-medium leading-none">
                      Gol. {getGolonganKepangkatan(row.PANGKAT)}
                    </span>
                  </div>
                </td>
              )}
              {visibleColumns.JABATAN && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300 font-medium">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1 flex-wrap">
                      <span className={isOver4Years ? "text-rose-200 font-bold" : ""}>
                        {row.JABATAN || "-"}
                      </span>
                      {row.SATUAN && row.SATUAN.toLowerCase().includes("satrad") && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectSatrad(row.SATUAN);
                            const el = document.getElementById("satrad-organigram-section");
                            if (el) el.scrollIntoView({ behavior: "smooth" });
                          }}
                          className="px-1.5 py-0.2 rounded btn-level-3-inactive text-[8.5px] font-bold cursor-pointer inline-flex items-center gap-1 shrink-0"
                          title={`Klik untuk melihat Bagan Organisasi ${row.SATUAN}`}
                        >
                          <Radio className="w-2 h-2 text-blue-400" />
                          <span>Bagan {row.SATUAN}</span>
                        </button>
                      )}
                    </div>

                    {/* Dynamic Masa Jabatan / Durasi SKEP Real-time Badge */}
                    <div className="flex items-center gap-1 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-mono font-bold border ${
                          isOver4Years
                            ? "bg-rose-950/60 text-rose-300 border-rose-500/50"
                            : masaJabatanTahun > 3.0
                            ? "bg-orange-950/40 text-orange-300 border-orange-500/40"
                            : masaJabatanTahun > 2.0
                            ? "bg-yellow-950/30 text-yellow-300 border-yellow-500/30"
                            : "bg-zinc-800/50 text-zinc-400 border-zinc-700/50"
                        }`}
                        title={`Dihitung dari Tanggal SKEP: ${formatDate(row.TMT_JABATAN || row.TGL_SKEP || row.TMT_PANGKAT)}`}
                      >
                        <Clock className="w-2 h-2 shrink-0" />
                        <span>Masa Jabatan: {masaJabatanTahun} Thn</span>
                        {isOver4Years && (
                          <span className="ml-0.5 text-[7.5px] uppercase tracking-wider font-sans font-black text-rose-200 bg-rose-800/90 px-1 py-0.2 rounded border border-rose-400/40">
                            Prioritas Rotasi
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                </td>
              )}
              
              {visibleColumns.KOTAMA && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300">
                  {row.KOTAMA || "-"}
                </td>
              )}

              {visibleColumns.KOTAS && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300">
                  {row.KOTAS || "-"}
                </td>
              )}
              {visibleColumns.SATUAN && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300">
                  {row.SATUAN ? (
                    <div className="flex flex-col gap-0.5 items-start">
                      <span className="font-semibold text-zinc-200">{row.SATUAN}</span>
                      {String(row.JABATAN || "").toLowerCase().includes("satrad") && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedKosekUnit(null);
                            const m = String(row.JABATAN || "").match(/SATRAD\s*\d+/i);
                            const satName = m ? m[0].toUpperCase() : row.SATUAN;
                            handleSelectSatrad(satName);
                            const el = document.getElementById("satrad-organigram-section");
                            if (el) el.scrollIntoView({ behavior: "smooth" });
                          }}
                          className="px-1.5 py-0.2 rounded btn-level-3-inactive text-[8px] font-bold cursor-pointer inline-flex items-center gap-1"
                          title={`Buka Bagan Organisasi ${row.JABATAN}`}
                        >
                          <Radio className="w-2 h-2 text-blue-400" />
                          <span>Bagan Satrad</span>
                        </button>
                      )}
                      {(String(row.JABATAN || "").toLowerCase().includes("makosek") || String(row.JABATAN || "").toLowerCase().includes("posek")) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectSatrad(null);
                            const isPosek = String(row.JABATAN || "").toLowerCase().includes("posek");
                            const m = String(row.JABATAN || "").match(/(?:MAKOSEK|POSEK)\s*(?:KOSEK\s*)?([IV]+|\d+)/i);
                            const unitName = m ? (isPosek ? `Posek ${m[1]}` : `Makosek ${m[1]}`) : row.SATUAN;
                            handleSelectKosekUnit(unitName);
                            setTimeout(() => {
                              const el = document.getElementById("kosek-unit-organigram-section");
                              if (el) el.scrollIntoView({ behavior: "smooth" });
                            }, 50);
                          }}
                          className="px-1.5 py-0.2 rounded text-[8px] font-bold cursor-pointer inline-flex items-center gap-1 border bg-amber-950/40 text-amber-300 border-amber-700/50 hover:border-amber-400"
                          title={`Buka Bagan Struktur Komando ${row.JABATAN}`}
                        >
                          <Building2 className="w-2 h-2 text-amber-400" />
                          <span>Bagan Kosek</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    "-"
                  )}
                </td>
              )}
              {visibleColumns.SUB_KORPS && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span
                    className={`inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                      (row.PROFESI || row.SUB_KORPS || "").toLowerCase().includes("radar")
                        ? "bg-orange-950/30 text-orange-400 border-orange-900/50"
                        : (row.PROFESI || row.SUB_KORPS || "").toLowerCase().includes("komunikasi")
                        ? "bg-blue-950/30 text-blue-400 border-blue-900/50"
                        : "bg-purple-950/30 text-purple-400 border-purple-900/50"
                    }`}
                  >
                    {row.PROFESI || row.SUB_KORPS}
                  </span>
                </td>
              )}
              {visibleColumns.STATUS_DINAS && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-400 font-medium">
                  {row.STATUS_DINAS}
                </td>
              )}
              {visibleColumns.TGL_LAHIR && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300 font-mono">
                  {row.TEMPAT_LAHIR || row.TMP_LAHIR ? `${row.TEMPAT_LAHIR || row.TMP_LAHIR}, ` : ""}{formatDate(row.TGL_LAHIR)}
                </td>
              )}
              {visibleColumns.TGL_PENSIUN && (() => {
                const bupInfo = calculateBUPAndPensionDate(row.TGL_LAHIR, row.PANGKAT);
                const effectivePension = row.TGL_PENSIUN || bupInfo.tglPensiun;
                const tooltip = row.KETERANGAN_BUP || bupInfo.keteranganBUP || (row.BUP_AGE ? `BUP: ${row.BUP_AGE} Tahun` : undefined);
                return (
                  <td className="px-2.5 py-1.5 text-[11px] font-mono">
                    <span
                      className={
                        isPensionSoon
                          ? "text-red-400 font-bold flex items-center gap-1"
                          : "text-zinc-300"
                      }
                      title={tooltip}
                    >
                      {formatDate(effectivePension)}
                      {isPensionSoon && <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block animate-ping"></span>}
                    </span>
                  </td>
                );
              })()}
              {visibleColumns.TMT_PANGKAT && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-500 font-mono">
                  {formatDate(row.TMT_PANGKAT)}
                </td>
              )}
              {visibleColumns.UKP_ELIGIBLE_DATE && (
                <td className="px-2.5 py-1.5 text-[11px] font-mono">
                  <span
                    className={
                      isUkpReady
                        ? "text-blue-400 font-bold flex items-center gap-1"
                        : "text-zinc-400"
                    }
                  >
                    {formatDate(row.UKP_ELIGIBLE_DATE)}
                    {isUkpReady && <span className="w-1.5 h-1.5 rounded-full bg-blue-500 inline-block animate-ping"></span>}
                  </span>
                </td>
              )}
              {visibleColumns.SUMBER_PA && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300 font-bold">
                  <span className="px-1.5 py-0.2 rounded bg-blue-950/60 border border-blue-800/40 text-sky-200">
                    {row.sumber_masuk || row.SUMBER_PA || "-"}
                  </span>
                </td>
              )}
              {visibleColumns.TAHUN_LULUS && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-200 font-mono font-bold">
                  <span className="px-1.5 py-0.2 rounded bg-zinc-800 border border-zinc-700/60">
                    {row.tahun_lulus || row.TAHUN_LULUS || "-"}
                  </span>
                </td>
              )}
              {visibleColumns.DIKBANG && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-500 italic">
                  {row.DIKBANG || "-"}
                </td>
              )}
              {visibleColumns.PENDIDIKAN && (
                <td className="px-2.5 py-1.5 text-[11px] text-zinc-300 font-semibold text-center">
                  {row.PENDIDIKAN || "-"}
                </td>
              )}
            </tr>
          );
        };

        const renderMobileCard = (row: any, rIdx: number) => {
          const masaJabatanTahun = calculateMasaJabatan(row.TMT_JABATAN || row.TGL_SKEP, row.TMT_PANGKAT);
          const isOver4Years = masaJabatanTahun > 4.0;
          const effectivePension =
            row.TGL_PENSIUN || calculateBUPAndPensionDate(row.TGL_LAHIR, row.PANGKAT).tglPensiun;
          const isPensionSoon = (() => {
            if (!effectivePension) return false;
            const pensionDate = new Date(effectivePension);
            const oneYearFromNow = new Date();
            oneYearFromNow.setFullYear(new Date().getFullYear() + 1);
            return pensionDate >= new Date() && pensionDate <= oneYearFromNow;
          })();
          const unitLabel = [row.SATUAN, row.KOTAMA].filter(Boolean).join(" · ") || "-";

          return (
            <article
              key={`mob-${row.NRP || rIdx}`}
              className={`rounded-xl border p-4 space-y-3 transition-colors ${
                isOver4Years
                  ? "bg-rose-950/25 border-rose-500/60"
                  : isPensionSoon && activeFilter === "Pensiun"
                    ? "bg-red-950/25 border-red-500/50"
                    : "bg-zinc-900 border-zinc-700"
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={`text-[15px] font-extrabold ${getRankColorClass(row.PANGKAT)}`}>
                    {row.PANGKAT || "-"}
                  </span>
                  <span className="font-mono tabular-nums text-[15px] font-bold text-sky-300">
                    NRP {row.NRP || "-"}
                  </span>
                </div>
                <h3 className="text-[18px] leading-snug font-extrabold text-white">
                  {row.NAMA || "-"}
                </h3>
                <p className="text-[15px] text-zinc-200 leading-relaxed">
                  {row.JABATAN || "-"}
                </p>
              </div>

              <div className="text-[14px] text-zinc-300 leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-zinc-800 pt-2.5">
                <span>{unitLabel}</span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>{row.SUB_KORPS || row.PROFESI || "Elektronika"}</span>
                {row.STATUS_DINAS && (
                  <>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>{row.STATUS_DINAS}</span>
                  </>
                )}
              </div>

              <div className="text-[14px] text-zinc-300 tabular-nums flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <span className="text-zinc-400">Masa Jabatan:</span>{" "}
                  <strong className={isOver4Years ? "text-rose-300" : "text-white"}>
                    {masaJabatanTahun} thn
                  </strong>
                </span>
                {row.TMT_JABATAN && (
                  <span>
                    <span className="text-zinc-400">TMT Jab:</span>{" "}
                    <strong className="text-white">{row.TMT_JABATAN}</strong>
                  </span>
                )}
                {effectivePension && (
                  <span>
                    <span className="text-zinc-400">BUP:</span>{" "}
                    <strong className={isPensionSoon ? "text-rose-300" : "text-white"}>
                      {effectivePension}
                    </strong>
                  </span>
                )}
              </div>

              {isAdminUnlocked && anomalyFilter !== "none" && (() => {
                const anom = anomalyReport.byNrp.get(normalizeNrp(row.NRP));
                if (!anom) return null;
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {anom.labels.map((lbl, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-500/45 text-[11px] font-bold text-amber-200"
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openPersonCalculator(row.NRP)}
                  className="min-h-[44px] px-4 rounded-xl btn-level-1 text-[14px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>Analisis Kelayakan</span>
                </button>
                {onOpenKaporlap && (
                  <button
                    type="button"
                    onClick={() => onOpenKaporlap(row.NRP)}
                    className="min-h-[52px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Shirt className="w-4 h-4" />
                    <span>Input Kaporlap</span>
                  </button>
                )}
                {isAdminUnlocked && onQuickEditPersonnel && anomalyFilter !== "none" && (
                  <button
                    type="button"
                    onClick={() => onQuickEditPersonnel(row.NRP)}
                    className="sm:col-span-2 min-h-[48px] px-4 rounded-xl bg-amber-600/25 hover:bg-amber-600/45 border border-amber-500/50 text-amber-200 text-[14px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Edit Profil &amp; Lengkapi Data NRP {row.NRP}</span>
                  </button>
                )}
              </div>
            </article>
          );
        };

        if (isGroupByAbituren) {
          return (
            <div className="space-y-3">
              {/* Header Ringkasan Pengelompokan */}
              <div className="bg-[#0b1f3d] border border-blue-700/60 rounded-lg p-2.5 flex items-center justify-between flex-wrap gap-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-300 shrink-0" />
                  <div>
                    <span className="font-extrabold text-white text-sm">Mode Pengelompokan Otomatis (Group By) Aktif</span>
                    <span className="text-blue-300 ml-1.5 font-mono text-[11px]">
                      — {abiturenGroups.length} Blok Sub-Tabel ({sortedData.length} Personel)
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setIsGroupByAbituren(false)}
                  className="px-2 py-0.5 rounded btn-level-3-inactive text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-2.5 h-2.5 text-red-400" />
                  <span>Matikan Group By</span>
                </button>
              </div>

              {/* Render Sub-Tabel per Blok */}
              {abiturenGroups.length > 0 ? (
                abiturenGroups.map((group) => (
                  <div
                    key={group.key}
                    className="border border-blue-900/60 rounded-lg overflow-hidden shadow-lg bg-zinc-950"
                  >
                    {/* Blok Judul: [AAU / 1999] - Total: 15 Personel */}
                    <div className="bg-[#0b1f3d] px-3 py-1.5 border-b border-blue-800/80 flex items-center justify-between flex-wrap gap-1.5">
                      <div className="flex items-center gap-2">
                        <GraduationCap className="w-3.5 h-3.5 text-sky-300" />
                        <span className="font-mono font-extrabold text-white text-xs tracking-wide">
                          Blok Judul: [{group.key}]
                        </span>
                        <span className="text-[11px] font-semibold text-blue-200">
                          - Total: <strong className="text-white px-1.5 py-0.2 rounded bg-blue-600/40 border border-blue-400/40 font-mono">{group.total} Personel</strong>
                        </span>
                      </div>
                      <div className="text-[10px] text-blue-300 font-medium">
                        Abituren {group.sumber} {group.tahun > 0 ? `Leting Tahun ${group.tahun}` : ""}
                      </div>
                    </div>

                    {/* Mobile scannable cards */}
                    <div className="md:hidden space-y-3 p-3">
                      {group.personnel.map((row: any, rIdx: number) => renderMobileCard(row, rIdx))}
                    </div>

                    {/* Sub-tabel */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        {renderTableHeader()}
                        <tbody className="text-sm">
                          {group.personnel.map((row: any, rIdx: number) => renderPersonnelRow(row, rIdx))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-300 text-[15px]">
                  Tidak ada data personel yang cocok dengan filter yang dipilih.
                </div>
              )}
            </div>
          );
        }

        return (
          <div
            ref={resultsCardRef}
            className={`border rounded-xl overflow-hidden shadow-lg bg-zinc-950 transition-all duration-300 ${
              isResultsHighlighted
                ? "border-sky-400 ring-2 ring-sky-400 ring-offset-2 ring-offset-zinc-950"
                : "border-zinc-800"
            }`}
          >
            {/* Mobile scannable card view */}
            <div ref={mobileListRef} className="md:hidden p-3 space-y-3">
              {paginatedData.length > 0 ? (
                paginatedData.map((row: any, rIdx: number) => renderMobileCard(row, rIdx))
              ) : (
                <div className="p-6 text-center text-zinc-300 text-[15px]">
                  Tidak ada personel yang sesuai dengan kriteria filter saat ini.
                </div>
              )}
            </div>

            {/* Tablet & Desktop sortable table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                {renderTableHeader()}
                <tbody ref={tableBodyRef} className="text-sm">
                  {paginatedData.length > 0 ? (
                    paginatedData.map((row: any, rIdx: number) => renderPersonnelRow(row, rIdx))
                  ) : (
                    <tr>
                      <td colSpan={15} className="p-6 text-center text-zinc-300 text-[15px]">
                        Tidak ada personel yang sesuai dengan kriteria filter saat ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Pagination Controls (1 baris rapi di desktop) */}
      {!isGroupByAbituren && (
        <div className="flex flex-col md:flex-row items-center justify-between gap-2.5 pt-2.5 border-t border-[var(--theme-card-border)] text-[13px] text-[var(--theme-text-secondary)]">
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <span className="tabular-nums">
              Menampilkan{" "}
              <strong className="text-[var(--theme-text-primary)]">
                {sortedData.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}–
                {Math.min(sortedData.length, currentPage * itemsPerPage)}
              </strong>{" "}
              dari <strong className="text-[var(--theme-text-primary)]">{sortedData.length.toLocaleString("id-ID")}</strong> Personel
            </span>

            <select
              id="items-per-page-select"
              value={itemsPerPage}
              onChange={(e) => {
                setItemsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              style={{ fontSize: "13px" }}
              className="min-h-[36px] px-2.5 py-1 border border-[var(--theme-card-border)] rounded-lg bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] font-bold cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-[var(--theme-focus-ring)]"
            >
              <option value={25}>25 / hal</option>
              <option value={50}>50 / hal</option>
              <option value={100}>100 / hal</option>
              <option value={10}>10 / hal</option>
            </select>
          </div>

          <div className="flex items-center gap-1 whitespace-nowrap">
            <button
              id="prev-page-btn"
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="min-h-[36px] min-w-[36px] btn-level-icon disabled:opacity-30 cursor-pointer flex items-center justify-center"
              title="Halaman Sebelumnya"
              aria-label="Halaman Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {Array.from({ length: totalPages }).map((_, idx) => {
              const pageNum = idx + 1;
              if (pageNum === 1 || pageNum === totalPages || Math.abs(pageNum - currentPage) <= 1) {
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`min-h-[36px] min-w-[36px] px-2 text-[13px] font-bold tabular-nums cursor-pointer flex items-center justify-center ${
                      currentPage === pageNum
                        ? "btn-level-2-active"
                        : "btn-level-2-inactive"
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              } else if (pageNum === 2 || pageNum === totalPages - 1) {
                return <span key={pageNum} className="px-1 text-[var(--theme-text-muted)] text-[13px]">…</span>;
              }
              return null;
            })}

            <button
              id="next-page-btn"
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="min-h-[36px] min-w-[36px] btn-level-icon disabled:opacity-30 cursor-pointer flex items-center justify-center"
              title="Halaman Selanjutnya"
              aria-label="Halaman Selanjutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive Eligibility Checker Drawer / Modal (dibuka saat klik baris atau tombol Analisis) */}
      {showCalculatorDrawer && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kalkulator Elektro-Eligibility & Analisis Berkas"
        className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px] animate-fade-in no-print"
        onClick={(e) => {
          if (e.target === e.currentTarget) setShowCalculatorDrawer(false);
        }}
      >
      <div id="eligibility-checker-panel" className="relative w-full max-w-4xl h-full overflow-y-auto thin-scrollbar bg-[var(--theme-card-bg)] border-l border-[var(--theme-card-border)] p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--theme-card-border)]">
          <div>
            <h3 className="text-[16px] sm:text-[18px] font-extrabold text-[var(--theme-text-primary)] tracking-tight flex items-center gap-2">
              <Zap className="w-5 h-5 text-emerald-400 shrink-0" />
              Kalkulator Elektro-Eligibility &amp; Analisis Berkas
            </h3>
            <p className="text-[13px] text-[var(--theme-text-muted)] mt-0.5">
              Analisis otomatis kualifikasi pendidikan, kenaikan pangkat (UKP), dan kelayakan dikbang.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCalculatorDrawer(false)}
            aria-label="Tutup Kalkulator"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 relative w-full md:w-auto">
            <label htmlFor="checker-search-input" className="text-[13.5px] font-bold text-[var(--theme-text-secondary)] whitespace-nowrap">
              Ganti Personel:
            </label>
            <div className="relative w-full sm:w-72">
              <input
                id="checker-search-input"
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                placeholder="Ketik nama atau NRP..."
                value={checkerSearchQuery}
                onChange={(e) => {
                  setCheckerSearchQuery(e.target.value);
                  setShowCheckerSearchResults(true);
                  if (e.target.value === "") {
                    setSelectedPersonNrp("");
                  }
                }}
                onFocus={(e) => {
                  setShowCheckerSearchResults(true);
                  scrollInputIntoView(e.currentTarget);
                }}
                onBlur={() => {
                  setTimeout(() => setShowCheckerSearchResults(false), 200);
                }}
                className="w-full min-h-[52px] px-3.5 py-2 border border-zinc-700 rounded-xl bg-zinc-950 text-white text-[18px] font-semibold focus:outline-hidden focus:ring-2 focus:ring-sky-400 placeholder-zinc-400"
              />
              
              {/* Floating results dropdown */}
              {showCheckerSearchResults && (
                <div className="absolute right-0 mt-1 w-64 bg-zinc-950 border border-zinc-800 rounded-lg shadow-2xl z-50 max-h-56 overflow-y-auto divide-y divide-zinc-900 scrollbar-none">
                  {(() => {
                    const matched = data
                      .filter((p) => {
                        const q = checkerSearchQuery.toLowerCase();
                        return (
                          p.NAMA.toLowerCase().includes(q) ||
                          p.NRP.toLowerCase().includes(q) ||
                          p.PANGKAT.toLowerCase().includes(q)
                        );
                      })
                      .sort((a, b) => comparePersonnelByRankAndNrp(a, b, "asc"));
                    
                    if (matched.length === 0) {
                      return (
                        <div className="p-2.5 text-center text-xs text-zinc-500">
                          Personel tidak ditemukan
                        </div>
                      );
                    }
                    
                    return matched.slice(0, 10).map((p) => {
                      const durJabatan = calculateMasaJabatan(p.TMT_JABATAN || p.TGL_SKEP, p.TMT_PANGKAT);
                      return (
                        <div
                          key={p.NRP}
                          onMouseDown={() => {
                            setSelectedPersonNrp(p.NRP);
                            setCheckerSearchQuery(`${p.PANGKAT} ${p.NAMA}`);
                            setShowCheckerSearchResults(false);
                          }}
                          className="w-full text-left p-2 hover:bg-zinc-900 transition-colors flex flex-col gap-0.5 cursor-pointer"
                        >
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-black text-white truncate mr-2">{p.NAMA}</span>
                            <span className="text-[8.5px] font-extrabold text-emerald-400 bg-emerald-950/20 px-1 py-0.2 rounded border border-emerald-900/40 uppercase shrink-0">
                              {p.PANGKAT}
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-300 truncate" title={p.JABATAN}>
                            <span className="text-zinc-500 font-bold">Jabatan:</span> {p.JABATAN || "-"}
                          </div>
                          <div className="flex justify-between items-center text-[9.5px] font-mono text-zinc-400">
                            <span>NRP: {p.NRP} | {p.PROFESI || p.SUB_KORPS}</span>
                            <span className={`font-bold ${durJabatan > 4.0 ? "text-rose-400" : durJabatan > 2.0 ? "text-yellow-400" : "text-sky-300"}`}>
                              Masa Jabatan: {durJabatan} Thn
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-[9px] text-zinc-400">
                            <span>
                              <span className="text-zinc-500 font-bold">TTL:</span>{" "}
                              {p.TEMPAT_LAHIR || p.TMP_LAHIR ? `${p.TEMPAT_LAHIR || p.TMP_LAHIR}, ` : ""}
                              {formatDate(p.TGL_LAHIR)}{" "}
                              {(() => {
                                const ageInfo = getSafeBirthAge(p.TGL_LAHIR);
                                return ageInfo.isValid ? `(${ageInfo.shortLabel})` : "(Data sumber kosong)";
                              })()}
                            </span>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          </div>
        </div>

        {(() => {
          const selectedPerson = data.find(p => p.NRP === selectedPersonNrp);
          if (!selectedPerson) {
            return (
              <div className="bg-zinc-950/50 p-5 text-center text-zinc-500 text-xs border border-zinc-800/80 rounded-lg border-dashed">
                <HelpCircle className="w-6 h-6 text-zinc-600 mx-auto mb-1.5 animate-bounce" />
                Silakan cari personel pada kotak pencarian di atas atau **klik langsung pada baris data personel** di tabel di atas untuk memulai pemeriksaan kelayakan secara mendalam.
              </div>
            );
          }

          const dikbangum = checkDikbangumEligibility(selectedPerson);
          const eligibleOptions = {
            UKP: true,
            SUSPAJEMEN: dikbangum.SUSPAJEMEN.isEligible,
            SEKKAU: dikbangum.SEKKAU.isEligible,
            SESAU: dikbangum.SESAU.isEligible,
            SESKO: dikbangum.SESKOAU.isEligible,
            SESKOTNI: dikbangum.SESKOTNI.isEligible,
            LEMHANNAS: dikbangum.LEMHANNAS.isEligible,
            SUSBAMEN: checkSusbamenjurlekEligibility(selectedPerson).isEligible,
            SETUKPA: checkSetukpaEligibility(selectedPerson).isEligible,
            SUSJUR: checkSusjurlataEligibility(selectedPerson).isEligible,
            SETUKBA: checkSetukbaEligibility(selectedPerson).isEligible,
            UKPBATA: checkUKPBataEligibility(selectedPerson).isEligible,
          };

          const checkerReport = (() => {
            if (selectedCheckerTab === "UKP") {
              return checkGeneralUKPEligibility(selectedPerson);
            } else if (selectedCheckerTab === "SETUKPA") {
              return checkSetukpaEligibility(selectedPerson);
            } else if (selectedCheckerTab === "UKPBATA") {
              return checkUKPBataEligibility(selectedPerson);
            } else if (selectedCheckerTab === "SUSBAMEN") {
              return checkSusbamenjurlekEligibility(selectedPerson);
            } else if (selectedCheckerTab === "SUSJUR") {
              return checkSusjurlataEligibility(selectedPerson);
            } else if (selectedCheckerTab === "SETUKBA") {
              return checkSetukbaEligibility(selectedPerson);
            } else if (selectedCheckerTab === "SUSPAJEMEN") {
              return checkDikbangumEligibility(selectedPerson).SUSPAJEMEN;
            } else if (selectedCheckerTab === "SEKKAU") {
              return checkDikbangumEligibility(selectedPerson).SEKKAU;
            } else if (selectedCheckerTab === "SESAU") {
              return checkDikbangumEligibility(selectedPerson).SESAU;
            } else if (selectedCheckerTab === "SESKO") {
              return checkDikbangumEligibility(selectedPerson).SESKOAU;
            } else if (selectedCheckerTab === "SESKOTNI") {
              return checkDikbangumEligibility(selectedPerson).SESKOTNI;
            } else if (selectedCheckerTab === "LEMHANNAS") {
              return checkDikbangumEligibility(selectedPerson).LEMHANNAS;
            }
            return null;
          })();

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 bg-zinc-950 p-3.5 rounded-lg border border-zinc-800 shadow-lg">
              {/* Person Profile Cards */}
              <div className="lg:col-span-4 space-y-2.5 border-r border-zinc-800/50 pr-0 lg:pr-3.5">
                <div className="bg-zinc-900 p-2.5 rounded-lg border border-zinc-800 space-y-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-emerald-400 font-extrabold text-[11px] border border-zinc-700 shrink-0">
                      {selectedPerson.PANGKAT.substring(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <h4 className="text-xs font-black text-white truncate" title={selectedPerson.NAMA}>{selectedPerson.NAMA}</h4>
                        <span className="text-[8.5px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-950/40 text-emerald-400 border border-emerald-800/40 shrink-0 uppercase">
                          {selectedPerson.PANGKAT}
                        </span>
                      </div>
                      <p className="text-[9.5px] font-mono text-zinc-400 mt-0.5 truncate">NRP: {selectedPerson.NRP} | Profesi: {selectedPerson.PROFESI || selectedPerson.SUB_KORPS}</p>
                    </div>
                  </div>

                  {/* Ringkasan TTL, Jabatan & Lama Masa Jabatan pada Kartu Personel */}
                  <div className="pt-2 border-t border-zinc-800/80 space-y-1 text-xs">
                    <div className="flex items-start gap-1">
                      <span className="text-zinc-500 font-bold shrink-0 text-[11px]">Tempat, Tgl Lahir:</span>
                      {(() => {
                        const ageInfo = getSafeBirthAge(selectedPerson.TGL_LAHIR);
                        const tmp = selectedPerson.TEMPAT_LAHIR || selectedPerson.TMP_LAHIR || "";
                        const tglText = formatDate(selectedPerson.TGL_LAHIR);
                        const hasAny = Boolean(tmp) || tglText !== "-";
                        return (
                          <span className="text-amber-300 font-bold leading-tight break-words text-[11px]">
                            {hasAny ? (
                              <>
                                {tmp ? `${tmp}${tglText !== "-" ? ", " : ""}` : ""}
                                {tglText !== "-" ? tglText : ""}
                                {ageInfo.isValid ? ` (${ageInfo.shortLabel})` : " (Data sumber kosong)"}
                              </>
                            ) : (
                              "- (Data sumber kosong)"
                            )}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="flex items-start gap-1">
                      <span className="text-zinc-500 font-bold shrink-0 text-[11px]">Jabatan:</span>
                      <span className="text-sky-300 font-bold leading-tight break-words text-[11px]" title={selectedPerson.JABATAN}>
                        {selectedPerson.JABATAN || "-"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-zinc-500 font-bold shrink-0 text-[11px]">Lama Masa Jabatan:</span>
                      {(() => {
                        const dur = calculateMasaJabatan(selectedPerson.TMT_JABATAN || selectedPerson.TGL_SKEP, selectedPerson.TMT_PANGKAT);
                        return (
                          <div className="flex items-center gap-1 font-mono">
                            <span className={`font-bold text-[11px] ${dur > 4.0 ? "text-rose-400" : dur > 3.0 ? "text-orange-400" : dur > 2.0 ? "text-yellow-400" : "text-emerald-400"}`}>
                              {dur} Tahun
                            </span>
                            {dur > 4.0 && (
                              <span className="text-[8px] px-1 py-0.2 rounded font-black uppercase bg-rose-950/70 text-rose-300 border border-rose-500/50">
                                Prioritas Rotasi
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="space-y-1 text-[11px] font-medium">
                  <div className="flex justify-between items-center py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Pangkat Saat Ini:</span>
                    <span className="text-zinc-200 font-bold">{selectedPerson.PANGKAT}</span>
                  </div>

                  <div className="flex justify-between items-start py-0.5 border-b border-zinc-850 gap-1.5">
                    <span className="text-zinc-500 shrink-0">Jabatan Saat Ini:</span>
                    <span className="text-white font-bold text-right break-words text-[10.5px] leading-tight" title={selectedPerson.JABATAN}>
                      {selectedPerson.JABATAN || "-"}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Lama Masa Jabatan:</span>
                    {(() => {
                      const dur = calculateMasaJabatan(selectedPerson.TMT_JABATAN || selectedPerson.TGL_SKEP, selectedPerson.TMT_PANGKAT);
                      return (
                        <div className="flex items-center gap-1">
                          <span className={`font-mono font-bold text-[11px] ${dur > 4.0 ? "text-rose-400" : dur > 3.0 ? "text-orange-400" : dur > 2.0 ? "text-yellow-400" : "text-emerald-400"}`}>
                            {dur} Tahun
                          </span>
                          {dur > 4.0 ? (
                            <span className="text-[8px] px-1 py-0.2 rounded font-black uppercase bg-rose-950/70 text-rose-300 border border-rose-500/50">
                              Prioritas Rotasi (&gt;4 Thn)
                            </span>
                          ) : dur > 3.0 ? (
                            <span className="text-[8px] px-1 py-0.2 rounded font-bold uppercase bg-orange-950/70 text-orange-300 border border-orange-500/50">
                              Masa Jabatan &gt;3 Thn
                            </span>
                          ) : dur > 2.0 ? (
                            <span className="text-[8px] px-1 py-0.2 rounded font-bold uppercase bg-yellow-950/70 text-yellow-300 border border-yellow-500/50">
                              Masa Jabatan &gt;2 Thn
                            </span>
                          ) : (
                            <span className="text-[8px] px-1 py-0.2 rounded font-bold uppercase bg-emerald-950/40 text-emerald-300 border border-emerald-500/30">
                              Normal (&le;2 Thn)
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">TMT SKEP Jabatan:</span>
                    <span className="text-zinc-300 font-mono text-[10.5px]">{formatDate(selectedPerson.TMT_JABATAN || selectedPerson.TGL_SKEP || selectedPerson.TMT_PANGKAT)}</span>
                  </div>

                  {selectedPerson.SATUAN && (
                    <div className="flex justify-between py-0.5 border-b border-zinc-850">
                      <span className="text-zinc-500">Satuan / Kotama:</span>
                      <span className="text-zinc-200 font-semibold text-[10.5px]">{selectedPerson.SATUAN} {selectedPerson.KOTAMA ? `(${selectedPerson.KOTAMA})` : ""}</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Sub Korp / Profesi:</span>
                    <span className={`text-[9.5px] px-1.5 py-0.2 rounded font-bold uppercase ${
                      (selectedPerson.PROFESI || selectedPerson.SUB_KORPS || "").toLowerCase().includes("radar")
                        ? "bg-orange-950/40 text-orange-300 border border-orange-500/30"
                        : (selectedPerson.PROFESI || selectedPerson.SUB_KORPS || "").toLowerCase().includes("komunikasi")
                        ? "bg-blue-950/40 text-blue-300 border border-blue-500/30"
                        : "bg-purple-950/40 text-purple-300 border border-purple-500/30"
                    }`}>
                      {selectedPerson.PROFESI || selectedPerson.SUB_KORPS}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Golongan Kepangkatan:</span>
                    <span className={`text-[9.5px] px-1.5 py-0.2 rounded font-bold uppercase ${
                      getGolonganKepangkatan(selectedPerson.PANGKAT) === "Perwira"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        : getGolonganKepangkatan(selectedPerson.PANGKAT) === "Tamtama"
                        ? "bg-red-950/40 text-red-300 border border-red-500/30"
                        : "bg-zinc-800 text-zinc-200 border border-zinc-600/40"
                    }`}>
                      {getGolonganKepangkatan(selectedPerson.PANGKAT)}
                    </span>
                  </div>
                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">TMT Pangkat:</span>
                    <span className="text-zinc-300 font-mono text-[10.5px]">{formatDate(selectedPerson.TMT_PANGKAT)} ({calculateMDDP(selectedPerson.TMT_PANGKAT)} Th)</span>
                  </div>
                  {["letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya", "marsekal"].some(r => (selectedPerson.PANGKAT || "").toLowerCase().includes(r)) && (() => {
                    const mdpInfo = calculateMDPInfo(selectedPerson);
                    return (
                      <div className="flex justify-between items-center py-0.5 border-b border-zinc-850 gap-2">
                        <span className="text-zinc-500 font-bold text-emerald-400">MDP:</span>
                        {mdpInfo.hasValidTmt ? (
                          <span className="font-mono font-bold text-emerald-400 text-[10.5px]">
                            {mdpInfo.displayText}
                          </span>
                        ) : (
                          <span className="font-mono font-bold text-amber-300 text-[10px] text-right">
                            - (Belum ada TMT Perwira) ·{" "}
                            <span className="px-1 py-0.2 rounded bg-amber-950/60 border border-amber-500/40 text-[9px]">
                              Perlu Cek Berkas
                            </span>
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <div className="flex justify-between items-center py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Tempat Lahir:</span>
                    <span className="text-zinc-200 font-bold text-[10.5px]">
                      {selectedPerson.TEMPAT_LAHIR || selectedPerson.TMP_LAHIR || "- (Belum diisi)"}
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Tanggal Lahir:</span>
                    <span className="text-amber-300 font-mono font-bold text-[10.5px]">
                      {formatDate(selectedPerson.TGL_LAHIR) !== "-" ? formatDate(selectedPerson.TGL_LAHIR) : "- (Data sumber kosong)"}
                    </span>
                  </div>

                  <div className="flex justify-between items-start py-0.5 border-b border-zinc-850 gap-1.5">
                    <span className="text-zinc-500 shrink-0">Tempat, Tgl Lahir (TTL):</span>
                    <span className="text-emerald-400 font-bold text-right text-[10.5px] leading-tight">
                      {(() => {
                        const tmp = selectedPerson.TEMPAT_LAHIR || selectedPerson.TMP_LAHIR || "";
                        const tgl = formatDate(selectedPerson.TGL_LAHIR);
                        if (!tmp && tgl === "-") return "- (Data sumber kosong)";
                        if (!tmp && tgl !== "-") return `${tgl} (Tempat lahir belum diisi)`;
                        return [tmp, tgl !== "-" ? tgl : ""].filter(Boolean).join(", ");
                      })()}
                    </span>
                  </div>

                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Usia Saat Ini:</span>
                    {(() => {
                      const ageInfo = getSafeBirthAge(selectedPerson.TGL_LAHIR);
                      return ageInfo.isValid ? (
                        <span className="text-zinc-300 font-mono text-[10.5px]">{ageInfo.label}</span>
                      ) : (
                        <span className="text-amber-400 font-mono text-[10px]">- ({ageInfo.warning || "Data sumber kosong"})</span>
                      );
                    })()}
                  </div>
                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Estimasi Pensiun:</span>
                    {(() => {
                      const bupInfo = calculateBUPAndPensionDate(selectedPerson.TGL_LAHIR, selectedPerson.PANGKAT);
                      const eff = selectedPerson.TGL_PENSIUN || bupInfo.tglPensiun;
                      const ket = selectedPerson.KETERANGAN_BUP || bupInfo.keteranganBUP || (bupInfo.bupAge ? `BUP ${bupInfo.bupAge} Thn` : "Data sumber kosong");
                      return (
                        <div className="text-right">
                          <span className="text-amber-400 font-mono font-bold text-[10.5px]">{formatDate(eff)}</span>
                          <span className="text-[9px] text-zinc-400 block font-normal">({ket})</span>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">DIKUMTI (Umum):</span>
                    {(() => {
                      const dikumti = (selectedPerson as any).DIKUMTI || (selectedPerson as any).dikumti || selectedPerson.PENDIDIKAN || "";
                      const cleanDisplay =
                        !dikumti || dikumti === "-" || /^#/.test(String(dikumti).trim())
                          ? "-"
                          : String(dikumti);
                      return <span className="text-zinc-200 font-bold text-[10.5px]">{cleanDisplay}</span>;
                    })()}
                  </div>
                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Dikbang / Dikmilti:</span>
                    {(() => {
                      const dikbangArr = (selectedPerson as any).dikbangum;
                      const badgeStr = Array.isArray(dikbangArr) && dikbangArr.length > 0 ? dikbangArr.join(", ") : "";
                      const dikmiltiStr = (selectedPerson as any).DIKMILTI || selectedPerson.DIKBANG || "";
                      const dikbangStr = badgeStr && dikmiltiStr && !dikmiltiStr.includes(badgeStr)
                        ? `${badgeStr} (${dikmiltiStr})`
                        : (badgeStr || dikmiltiStr || "-");
                      return <span className="text-zinc-300 italic truncate max-w-[160px] text-[10.5px]" title={dikbangStr}>{dikbangStr}</span>;
                    })()}
                  </div>
                  {(selectedPerson as any).status_dik_satuan && (selectedPerson as any).status_dik_satuan !== "Aktif Satuan" && (
                    <div className="flex justify-between py-0.5 border-b border-zinc-850">
                      <span className="text-zinc-500">Status Dik Satuan:</span>
                      <span className="text-sky-300 font-bold text-[10.5px]">
                        {(selectedPerson as any).status_dik_satuan}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-0.5 border-b border-zinc-850">
                    <span className="text-zinc-500">Sumber / Leting:</span>
                    <span className="text-zinc-200 font-bold text-[10.5px]">
                      {selectedPerson.sumber_masuk || selectedPerson.SUMBER_PA || "-"} {selectedPerson.tahun_lulus || selectedPerson.TAHUN_LULUS ? `(${selectedPerson.tahun_lulus || selectedPerson.TAHUN_LULUS})` : ""}
                      {((selectedPerson as any).gender || (selectedPerson as any).GENDER) === "Wara" ? " · Wara" : ""}
                    </span>
                  </div>

                  {/* Aksi Cepat & Debug Sumber Kolom Khusus Administrator */}
                  {isAdminUnlocked && (() => {
                    const meta = (selectedPerson as NormalizedPersonnel)._SOURCE_META;
                    return (
                      <div className="pt-2 mt-1 border-t border-zinc-800/80 space-y-1.5">
                        {(onQuickEditPersonnel || onOpenKaporlap) && (
                          <div className="grid grid-cols-2 gap-1.5">
                            {onQuickEditPersonnel && (
                              <button
                                type="button"
                                onClick={() => onQuickEditPersonnel(selectedPerson.NRP)}
                                className="px-2 py-1.5 rounded bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/40 text-[10px] font-bold text-amber-200 cursor-pointer text-center"
                              >
                                Edit Profil NRP
                              </button>
                            )}
                            {onOpenKaporlap && (
                              <button
                                type="button"
                                onClick={() => onOpenKaporlap(selectedPerson.NRP)}
                                className="px-2 py-1.5 rounded bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-[10px] font-bold text-sky-200 cursor-pointer text-center"
                              >
                                Input Kaporlap
                              </button>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowAdminDebug((prev) => !prev)}
                          className="w-full flex items-center justify-between px-2 py-1 rounded bg-sky-950/30 border border-sky-500/30 text-[10px] font-bold text-sky-300 hover:bg-sky-950/50 cursor-pointer"
                        >
                          <span>Debug Sumber Kolom (NRP {selectedPerson.NRP})</span>
                          <span>{showAdminDebug ? "Tutup" : "Lihat"}</span>
                        </button>
                        {showAdminDebug && (
                          <div className="mt-1.5 p-2 rounded bg-zinc-900 border border-zinc-800 text-[9.5px] space-y-1 text-zinc-300 font-mono">
                            <div>
                              <span className="text-zinc-500 font-bold">Sumber:</span>{" "}
                              {meta?.sourceLabels?.length ? meta.sourceLabels.join(" + ") : "Database Lokal"}
                            </div>
                            <div className="grid grid-cols-1 gap-0.5">
                              <div>
                                <span className="text-zinc-500">TMP_LAHIR:</span>{" "}
                                {meta?.matchedFields?.TMP_LAHIR || (selectedPerson.TMP_LAHIR ? "TMP_LAHIR" : "Data sumber kosong")}
                              </div>
                              <div>
                                <span className="text-zinc-500">TGL_LAHIR:</span>{" "}
                                {meta?.matchedFields?.TGL_LAHIR || (selectedPerson.TGL_LAHIR ? "TGL_LAHIR" : "Data sumber kosong")}
                              </div>
                              <div>
                                <span className="text-zinc-500">TMT_PANGKAT:</span>{" "}
                                {meta?.matchedFields?.TMT_PANGKAT || (selectedPerson.TMT_PANGKAT ? "TMT_PANGKAT" : "Data sumber kosong")}
                              </div>
                              <div>
                                <span className="text-zinc-500">TMT_JABATAN:</span>{" "}
                                {meta?.matchedFields?.TMT_JABATAN || (selectedPerson.TMT_JABATAN || selectedPerson.TGL_SKEP ? "TMT_JABATAN" : "Data sumber kosong")}
                              </div>
                              <div>
                                <span className="text-zinc-500">PENDIDIKAN:</span>{" "}
                                {meta?.matchedFields?.PENDIDIKAN || (selectedPerson.PENDIDIKAN ? "PENDIDIKAN" : "Data sumber kosong")}
                              </div>
                            </div>
                            {meta?.detectedKeys?.length ? (
                              <div className="pt-1 border-t border-zinc-800 text-[9px] text-zinc-400 break-words">
                                <span className="text-zinc-500 font-bold">Key terdeteksi:</span>{" "}
                                {meta.detectedKeys.slice(0, 18).join(", ")}
                                {meta.detectedKeys.length > 18 ? ` (+${meta.detectedKeys.length - 18})` : ""}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Checker Tabs & Report View */}
              <div className="lg:col-span-8 flex flex-col space-y-2.5">
                {/* Tab Navigation Grouped by Classification */}
                <div className="space-y-2">
                  {/* Perwira Section */}
                  {(eligibleOptions.SUSPAJEMEN || eligibleOptions.SEKKAU || eligibleOptions.SESAU || eligibleOptions.SESKO || eligibleOptions.SESKOTNI || eligibleOptions.LEMHANNAS) && (
                    <div className="space-y-1">
                      <span className="text-[9.5px] font-black text-blue-300 uppercase tracking-widest block pl-1">Target Sekolah Golongan Perwira</span>
                      <div className="flex flex-wrap gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-900">
                        {eligibleOptions.SUSPAJEMEN && (
                          <button
                            onClick={() => setSelectedCheckerTab("SUSPAJEMEN")}
                            className={`flex-1 min-w-[70px] px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                              selectedCheckerTab === "SUSPAJEMEN"
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                          >
                            SUSPAJEMEN
                          </button>
                        )}
                        {eligibleOptions.SEKKAU && (
                          <button
                            onClick={() => setSelectedCheckerTab("SEKKAU")}
                            className={`flex-1 min-w-[70px] px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                              selectedCheckerTab === "SEKKAU"
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                          >
                            SEKKAU
                          </button>
                        )}
                        {eligibleOptions.SESAU && (
                          <button
                            onClick={() => setSelectedCheckerTab("SESAU")}
                            className={`flex-1 min-w-[70px] px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                              selectedCheckerTab === "SESAU"
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                          >
                            SESAU
                          </button>
                        )}
                        {eligibleOptions.SESKO && (
                          <button
                            onClick={() => setSelectedCheckerTab("SESKO")}
                            className={`flex-1 min-w-[70px] px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                              selectedCheckerTab === "SESKO"
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                          >
                            SESKOAU
                          </button>
                        )}
                        {eligibleOptions.SESKOTNI && (
                          <button
                            onClick={() => setSelectedCheckerTab("SESKOTNI")}
                            className={`flex-1 min-w-[70px] px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                              selectedCheckerTab === "SESKOTNI"
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                          >
                            SESKO TNI
                          </button>
                        )}
                        {eligibleOptions.LEMHANNAS && (
                          <button
                            onClick={() => setSelectedCheckerTab("LEMHANNAS")}
                            className={`flex-1 min-w-[70px] px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                              selectedCheckerTab === "LEMHANNAS"
                                ? "btn-level-3-active"
                                : "btn-level-3-inactive"
                            }`}
                          >
                            LEMHANNAS
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Bintara & Tamtama Row */}
                  {(eligibleOptions.SUSBAMEN || eligibleOptions.SETUKPA || eligibleOptions.SUSJUR || eligibleOptions.SETUKBA) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {/* Bintara Section */}
                      {(eligibleOptions.SUSBAMEN || eligibleOptions.SETUKPA) ? (
                        <div className="space-y-1">
                          <span className="text-[9.5px] font-black text-blue-300 uppercase tracking-widest block pl-1">Target Sekolah Golongan Bintara</span>
                          <div className="flex gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-900">
                            {eligibleOptions.SUSBAMEN && (
                              <button
                                onClick={() => setSelectedCheckerTab("SUSBAMEN")}
                                className={`flex-1 px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                                  selectedCheckerTab === "SUSBAMEN"
                                    ? "btn-level-3-active"
                                    : "btn-level-3-inactive"
                                }`}
                              >
                                D2 SUSBAMEN
                              </button>
                            )}
                            {eligibleOptions.SETUKPA && (
                              <button
                                onClick={() => setSelectedCheckerTab("SETUKPA")}
                                className={`flex-1 px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                                  selectedCheckerTab === "SETUKPA"
                                    ? "btn-level-3-active"
                                    : "btn-level-3-inactive"
                                }`}
                              >
                                SETUKPA (PA)
                              </button>
                            )}
                          </div>
                        </div>
                      ) : <div className="hidden sm:block"></div>}

                      {/* Tamtama Section */}
                      {(eligibleOptions.SUSJUR || eligibleOptions.SETUKBA) ? (
                        <div className="space-y-1">
                          <span className="text-[9.5px] font-black text-blue-300 uppercase tracking-widest block pl-1">Target Sekolah Golongan Tamtama</span>
                          <div className="flex gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-900">
                            {eligibleOptions.SUSJUR && (
                              <button
                                onClick={() => setSelectedCheckerTab("SUSJUR")}
                                className={`flex-1 px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                                  selectedCheckerTab === "SUSJUR"
                                    ? "btn-level-3-active"
                                    : "btn-level-3-inactive"
                                }`}
                              >
                                D1 SUSJURLATA
                              </button>
                            )}
                            {eligibleOptions.SETUKBA && (
                              <button
                                onClick={() => setSelectedCheckerTab("SETUKBA")}
                                className={`flex-1 px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer text-center ${
                                  selectedCheckerTab === "SETUKBA"
                                    ? "btn-level-3-active"
                                    : "btn-level-3-inactive"
                                }`}
                              >
                                SETUKBA (BA)
                              </button>
                            )}
                          </div>
                        </div>
                      ) : <div className="hidden sm:block"></div>}
                    </div>
                  )}

                  {/* General / UKP Utility Section */}
                  {eligibleOptions.UKP && (
                    <div className="space-y-1">
                      <span className="text-[9.5px] font-black text-blue-400 uppercase tracking-widest block pl-1">Analisis Kenaikan Pangkat (UKP)</span>
                      <div className="flex gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-900">
                        <button
                          onClick={() => setSelectedCheckerTab("UKP")}
                          className={`flex-1 px-2 py-1 rounded text-[10px] font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                            selectedCheckerTab === "UKP"
                              ? "btn-level-3-active"
                              : "btn-level-3-inactive"
                          }`}
                        >
                          <UserCheck className="w-3 h-3" />
                          Analisis Kelayakan UKP (Kenaikan Pangkat)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Empty state if NO schools/checks are eligible */}
                  {!Object.values(eligibleOptions).some(Boolean) && (
                    <div className="p-3 bg-red-950/10 border border-red-900/35 rounded-lg text-center space-y-1">
                      <AlertTriangle className="w-4 h-4 text-red-500 mx-auto animate-bounce" />
                      <h5 className="text-[11px] font-black text-white uppercase tracking-wider">Tidak Ada Data Sekolah yang Memenuhi Syarat</h5>
                      <p className="text-[10px] text-zinc-400 leading-relaxed max-w-md mx-auto">
                        Personel ini belum memenuhi kriteria kelayakan dasar untuk target sekolah manapun saat ini.
                      </p>
                    </div>
                  )}
                </div>

                {/* Report Panel */}
                <div className="flex-1 space-y-2.5">
                  {checkerReport && (
                    <div className="space-y-2.5 animate-fade-in">
                      <div className="p-2.5 bg-zinc-900 border border-zinc-800 rounded-lg space-y-2">
                        <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
                          <div>
                            <h5 className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">ANALISIS KELAYAKAN</h5>
                            <h6 className="text-xs font-extrabold text-white mt-0.5">{(checkerReport as any).criteriaName}</h6>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black border flex items-center gap-1 shrink-0 self-start sm:self-center ${
                              (checkerReport as any).isEligible
                                ? "bg-emerald-950/30 text-emerald-400 border-emerald-500/30"
                                : "bg-red-950/30 text-red-400 border-red-500/30"
                            }`}
                          >
                            {(checkerReport as any).isEligible ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                                MEMENUHI SYARAT
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3 h-3 text-red-400 shrink-0" />
                                BELUM MEMENUHI
                              </>
                            )}
                          </span>
                        </div>

                        {/* Ringkasan Personel: Tempat Tanggal Lahir, Jabatan & Lama Masa Jabatan */}
                        <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                          <div className="flex items-center gap-1">
                            <span className="text-zinc-500 font-bold">Tempat, Tgl Lahir (TTL):</span>
                            {(() => {
                              const ageInfo = getSafeBirthAge(selectedPerson.TGL_LAHIR);
                              const tmp = selectedPerson.TEMPAT_LAHIR || selectedPerson.TMP_LAHIR || "";
                              const tglText = formatDate(selectedPerson.TGL_LAHIR);
                              if (!tmp && tglText === "-") {
                                return <span className="text-amber-400 font-bold">- (Data sumber kosong)</span>;
                              }
                              return (
                                <span className="text-emerald-300 font-bold">
                                  {tmp ? `${tmp}${tglText !== "-" ? ", " : ""}` : ""}
                                  {tglText !== "-" ? tglText : ""}
                                  {!tmp && tglText !== "-" ? " (Tempat lahir belum diisi)" : ""}
                                  {ageInfo.isValid ? ` (${ageInfo.shortLabel})` : " (Data sumber kosong)"}
                                </span>
                              );
                            })()}
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-zinc-500 font-bold">Jabatan:</span>
                            <span className="text-white font-bold">{selectedPerson.JABATAN || "-"}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-zinc-500 font-bold">Lama Masa Jabatan:</span>
                            {(() => {
                              const dur = calculateMasaJabatan(selectedPerson.TMT_JABATAN || selectedPerson.TGL_SKEP, selectedPerson.TMT_PANGKAT);
                              return (
                                <div className="flex items-center gap-1 font-mono">
                                  <span className={`font-bold ${dur > 4.0 ? "text-rose-400" : dur > 3.0 ? "text-orange-400" : dur > 2.0 ? "text-yellow-400" : "text-emerald-400"}`}>
                                    {dur} Tahun
                                  </span>
                                  {dur > 4.0 && (
                                    <span className="text-[7.5px] px-1 py-0.2 rounded font-black uppercase bg-rose-950/70 text-rose-300 border border-rose-500/50">
                                      Prioritas Rotasi (&gt;4 Thn)
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                          {selectedPerson.SATUAN && (
                            <div className="flex items-center gap-1">
                              <span className="text-zinc-500 font-bold">Satuan:</span>
                              <span className="text-zinc-300 font-semibold">{selectedPerson.SATUAN}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] font-medium p-2 bg-zinc-905/60 text-zinc-300 border border-zinc-800 rounded-lg leading-relaxed">
                        {(checkerReport as any).details}
                      </div>

                      <div className="border border-zinc-800 rounded-lg overflow-hidden bg-zinc-950">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead>
                              <tr className="bg-zinc-900/50 text-zinc-500 text-[8.5px] uppercase font-bold tracking-wider border-b border-zinc-800">
                                <th className="px-2 py-1.5">Kriteria Penilaian</th>
                                <th className="px-2 py-1.5">Kesesuaian</th>
                                <th className="px-2 py-1.5">Data Aktual</th>
                                <th className="px-2 py-1.5">Kebutuhan Berkas</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(checkerReport as any).checklist.map((item: any, idx: number) => (
                                <tr key={idx} className="border-b border-zinc-800/50 hover:bg-zinc-900/30">
                                  <td className="px-2 py-1.5 font-medium text-zinc-300">{item.label}</td>
                                  <td className="px-2 py-1.5">
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.2 rounded text-[8.5px] font-extrabold border uppercase ${
                                        item.status === "pass"
                                          ? "bg-emerald-950/20 text-emerald-400 border-emerald-500/50"
                                          : item.status === "warning"
                                          ? "bg-amber-950/20 text-amber-400 border-amber-900/50"
                                          : "bg-red-950/20 text-red-400 border-red-900/50"
                                      }`}
                                    >
                                      {item.statusLabel
                                        ? item.statusLabel
                                        : item.status === "pass"
                                          ? "LULUS"
                                          : item.status === "warning"
                                            ? "DITINJAU"
                                            : "GAGAL"}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1.5 text-zinc-300 font-mono text-[10px]">{item.value}</td>
                                  <td className="px-2 py-1.5 text-zinc-400 text-[10px]">{item.required}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
      </div>
      )}

      {/* Modal Bagan Validasi Organisasi TNI AU Perpres No 84 Tahun 2025 */}
      {showBaganValidasi && (
        <BaganValidasiOrganisasi
          allPersonnel={data}
          onFilterByUnit={(k, kt, s) => {
            if (k) setKotamaFilter([k]);
            if (kt) setKotasFilter([kt]);
            if (s) setSatuanFilter([s]);
            setCurrentPage(1);
          }}
          onClose={() => setShowBaganValidasi(false)}
        />
      )}
    </div>
  );
}

