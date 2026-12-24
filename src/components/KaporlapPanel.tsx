import React, { useState, useMemo, useEffect } from "react";
import { Personnel } from "../mockData";
import { scrollInputIntoView } from "../utils/scrollIntoView";
import { comparePersonnelByRankAndNrp } from "../utils/rankHierarchy";
import {
  Search,
  Plus,
  Minus,
  Save,
  Trash2,
  Download,
  CheckCircle2,
  X,
  Shirt,
  UserCheck,
  Edit3,
  RotateCcw,
  Lock,
} from "lucide-react";
import * as XLSX from "xlsx";

export interface KaporlapRecord {
  nrp: string;
  nama: string;
  pangkat: string;
  subKorps: string;
  satuan: string;
  kotama: string;
  // Ukuran pakaian & alas kaki
  ukuranBajuHuruf: string;
  ukuranKemejaNomor: number; // e.g. 14 - 18.5
  ukuranCelana: number; // e.g. 26 - 48
  ukuranSepatuPdl: number; // e.g. 36 - 48
  ukuranSepatuPdh: number; // e.g. 36 - 48
  lingkarKepala: number; // e.g. 52 - 62 cm
  // Jumlah kelengkapan (Qty)
  qtyPdlSet: number;
  qtyPdhSet: number;
  qtyKaosDalam: number;
  qtyKaosKaki: number;
  qtyIkatPinggang: number;
  qtyRansel: number;
  catatan: string;
  updatedAt: string;
}

const STORAGE_KEY = "diskomlekau_kaporlap_records";
const BAJU_SIZES = ["S", "M", "L", "XL", "XXL", "XXXL"];

const DEFAULT_VALUES = {
  ukuranBajuHuruf: "L",
  ukuranKemejaNomor: 15.5,
  ukuranCelana: 32,
  ukuranSepatuPdl: 42,
  ukuranSepatuPdh: 42,
  lingkarKepala: 56,
  qtyPdlSet: 2,
  qtyPdhSet: 1,
  qtyKaosDalam: 4,
  qtyKaosKaki: 4,
  qtyIkatPinggang: 1,
  qtyRansel: 1,
  catatan: "",
};

interface StepperFieldProps {
  id: string;
  label: string;
  helper?: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  decimal?: boolean;
  onChange: (next: number) => void;
}

function NumericStepperField({
  id,
  label,
  helper,
  unit,
  value,
  min,
  max,
  step = 1,
  decimal = false,
  onChange,
}: StepperFieldProps) {
  const clamp = (v: number) => {
    const rounded = decimal ? Math.round(v * 10) / 10 : Math.round(v);
    return Math.min(max, Math.max(min, rounded));
  };

  return (
    <div className="space-y-2 bg-zinc-950/70 border border-zinc-800 rounded-xl p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[15px] sm:text-base font-bold text-zinc-100 leading-snug">
          {label}
        </label>
        {unit && (
          <span className="text-[13px] font-mono text-zinc-400 shrink-0">{unit}</span>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onChange(clamp(value - step))}
          disabled={value <= min}
          aria-label={`Kurangi ${label}`}
          className="min-h-[52px] min-w-[52px] flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white border border-zinc-600 rounded-lg cursor-pointer shrink-0"
        >
          <Minus className="w-6 h-6 stroke-[2.5]" />
        </button>

        <input
          id={id}
          type="text"
          inputMode={decimal ? "decimal" : "numeric"}
          pattern={decimal ? "[0-9]*[.,]?[0-9]*" : "[0-9]*"}
          enterKeyHint="next"
          value={String(value)}
          onFocus={(e) => {
            scrollInputIntoView(e.currentTarget);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const raw = e.target.value.replace(",", ".");
            if (raw === "") {
              onChange(min);
              return;
            }
            const parsed = decimal ? parseFloat(raw) : parseInt(raw, 10);
            if (!Number.isNaN(parsed)) {
              onChange(parsed > max ? max : parsed < 0 ? 0 : parsed);
            }
          }}
          onBlur={() => onChange(clamp(value))}
          className="w-full min-h-[52px] px-3 bg-zinc-900 border-2 border-zinc-700 focus:border-sky-400 rounded-lg text-center text-[20px] font-bold font-mono tabular-nums text-white"
        />

        <button
          type="button"
          onClick={() => onChange(clamp(value + step))}
          disabled={value >= max}
          aria-label={`Tambah ${label}`}
          className="min-h-[52px] min-w-[52px] flex items-center justify-center bg-blue-700 hover:bg-blue-600 disabled:opacity-40 text-white border border-blue-400 rounded-lg cursor-pointer shrink-0"
        >
          <Plus className="w-6 h-6 stroke-[2.5]" />
        </button>
      </div>

      {helper && (
        <p className="text-[13px] text-zinc-400 leading-snug">{helper}</p>
      )}
    </div>
  );
}

interface KaporlapPanelProps {
  allPersonnel: Personnel[];
  initialNrp?: string;
  isUnlocked?: boolean;
  onRequestUnlock?: () => void;
  externalRecords?: KaporlapRecord[];
  onSaveKaporlap?: (record: KaporlapRecord) => Promise<{ ok: boolean; error?: string }>;
  onDeleteKaporlap?: (nrp: string) => Promise<{ ok: boolean; error?: string }>;
}

export default function KaporlapPanel({
  allPersonnel,
  initialNrp,
  isUnlocked = false,
  onRequestUnlock,
  externalRecords,
  onSaveKaporlap,
  onDeleteKaporlap,
}: KaporlapPanelProps) {
  const [searchMode, setSearchMode] = useState<"nrp" | "nama">("nrp");
  const [nrpQuery, setNrpQuery] = useState(initialNrp || "");
  const [selectedPerson, setSelectedPerson] = useState<Personnel | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);

  const [formState, setFormState] = useState({ ...DEFAULT_VALUES });
  const [savedRecords, setSavedRecords] = useState<KaporlapRecord[]>(() => {
    if (Array.isArray(externalRecords)) return externalRecords;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [savedSearch, setSavedSearch] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (Array.isArray(externalRecords)) {
      setSavedRecords(externalRecords);
    }
  }, [externalRecords]);

  // Sync jika dibuka dari kartu personel dengan initialNrp
  useEffect(() => {
    if (initialNrp) {
      const found = allPersonnel.find((p) => p.NRP === initialNrp);
      if (found) {
        handleSelectPerson(found);
      } else {
        setNrpQuery(initialNrp);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialNrp, allPersonnel]);

  // Persist ke localStorage sebagai cadangan lokal cepat
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedRecords));
    } catch {
      // ignore storage errors
    }
  }, [savedRecords]);

  const handleSelectPerson = (person: Personnel) => {
    setSelectedPerson(person);
    setNrpQuery(person.NRP);
    setShowDropdown(false);
    setFeedback(null);

    const existing = savedRecords.find((r) => r.nrp === person.NRP);
    if (existing) {
      setFormState({
        ukuranBajuHuruf: existing.ukuranBajuHuruf,
        ukuranKemejaNomor: existing.ukuranKemejaNomor,
        ukuranCelana: existing.ukuranCelana,
        ukuranSepatuPdl: existing.ukuranSepatuPdl,
        ukuranSepatuPdh: existing.ukuranSepatuPdh,
        lingkarKepala: existing.lingkarKepala,
        qtyPdlSet: existing.qtyPdlSet,
        qtyPdhSet: existing.qtyPdhSet,
        qtyKaosDalam: existing.qtyKaosDalam,
        qtyKaosKaki: existing.qtyKaosKaki,
        qtyIkatPinggang: existing.qtyIkatPinggang,
        qtyRansel: existing.qtyRansel,
        catatan: existing.catatan || "",
      });
    } else {
      setFormState({ ...DEFAULT_VALUES });
    }
  };

  const matchedPersonnel = useMemo(() => {
    const q = nrpQuery.trim().toLowerCase();
    const filtered = !q
      ? allPersonnel
      : allPersonnel.filter((p) =>
          searchMode === "nrp"
            ? (p.NRP || "").toLowerCase().includes(q)
            : (p.NAMA || "").toLowerCase().includes(q) ||
              (p.NRP || "").toLowerCase().includes(q) ||
              (p.PANGKAT || "").toLowerCase().includes(q)
        );
    return [...filtered]
      .sort((a, b) => comparePersonnelByRankAndNrp(a, b, "asc"))
      .slice(0, 10);
  }, [allPersonnel, nrpQuery, searchMode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isUnlocked) {
      setFeedback("Buka akses Administrator untuk menyimpan perubahan Kaporlap.");
      onRequestUnlock?.();
      return;
    }

    const targetNrp = selectedPerson?.NRP || nrpQuery.trim();
    if (!targetNrp) {
      setFeedback("Pilih personel atau masukkan NRP terlebih dahulu.");
      return;
    }

    const matched = selectedPerson || allPersonnel.find((p) => p.NRP === targetNrp);
    const record: KaporlapRecord = {
      nrp: targetNrp,
      nama: matched?.NAMA || `Personel NRP ${targetNrp}`,
      pangkat: matched?.PANGKAT || "-",
      subKorps: matched?.SUB_KORPS || matched?.PROFESI || "-",
      satuan: matched?.SATUAN || "-",
      kotama: matched?.KOTAMA || "-",
      ...formState,
      updatedAt: new Date().toISOString(),
    };

    if (onSaveKaporlap) {
      const res = await onSaveKaporlap(record);
      if (!res.ok) {
        setFeedback(res.error || "Gagal menyimpan data Kaporlap.");
        return;
      }
    }

    setSavedRecords((prev) => {
      const filtered = prev.filter((r) => r.nrp !== targetNrp);
      return [record, ...filtered];
    });
    setFeedback(`Data Kaporlap ${record.pangkat} ${record.nama} (NRP ${record.nrp}) berhasil disimpan & disinkronkan.`);
    setTimeout(() => setFeedback(null), 4500);
  };

  const handleDeleteRecord = async (nrp: string) => {
    if (!isUnlocked) {
      setFeedback("Buka akses Administrator untuk menghapus data Kaporlap.");
      onRequestUnlock?.();
      return;
    }
    if (onDeleteKaporlap) {
      const res = await onDeleteKaporlap(nrp);
      if (!res.ok) {
        setFeedback(res.error || "Gagal menghapus data Kaporlap.");
        return;
      }
    }
    setSavedRecords((prev) => prev.filter((r) => r.nrp !== nrp));
    if (selectedPerson?.NRP === nrp) {
      setFormState({ ...DEFAULT_VALUES });
    }
  };

  const handleResetForm = () => {
    setFormState({ ...DEFAULT_VALUES });
    setFeedback("Ukuran dikembalikan ke nilai standar.");
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleExportExcel = () => {
    if (savedRecords.length === 0) return;
    const rows = savedRecords.map((r, i) => ({
      No: i + 1,
      NRP: r.nrp,
      Pangkat: r.pangkat,
      Nama: r.nama,
      "Sub Korps": r.subKorps,
      Satuan: r.satuan,
      Kotama: r.kotama,
      "Ukuran Baju": r.ukuranBajuHuruf,
      "Nomor Kemeja": r.ukuranKemejaNomor,
      "Ukuran Celana": r.ukuranCelana,
      "Sepatu PDL": r.ukuranSepatuPdl,
      "Sepatu PDH": r.ukuranSepatuPdh,
      "Lingkar Kepala (cm)": r.lingkarKepala,
      "PDL (Set)": r.qtyPdlSet,
      "PDH (Set)": r.qtyPdhSet,
      "Kaos Dalam (Pcs)": r.qtyKaosDalam,
      "Kaos Kaki (Pasang)": r.qtyKaosKaki,
      "Ikat Pinggang (Pcs)": r.qtyIkatPinggang,
      "Ransel (Pcs)": r.qtyRansel,
      Catatan: r.catatan,
      "Diperbarui": new Date(r.updatedAt).toLocaleString("id-ID"),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rekap Kaporlap");
    XLSX.writeFile(wb, `Rekap_Kaporlap_Lek_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filteredSaved = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    const list = !q
      ? savedRecords
      : savedRecords.filter(
          (r) =>
            r.nrp.toLowerCase().includes(q) ||
            r.nama.toLowerCase().includes(q) ||
            r.pangkat.toLowerCase().includes(q) ||
            r.satuan.toLowerCase().includes(q)
        );
    return [...list].sort((a, b) => comparePersonnelByRankAndNrp(a, b, "asc"));
  }, [savedRecords, savedSearch]);

  const totalItems =
    formState.qtyPdlSet +
    formState.qtyPdhSet +
    formState.qtyKaosDalam +
    formState.qtyKaosKaki +
    formState.qtyIkatPinggang +
    formState.qtyRansel;

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start pb-keyboard-safe animate-fade-in">
      {/* Kolom Kiri (Full width di HP, Split-view 7 kolom di Tablet/Desktop): Form Input Kaporlap */}
      <div className="md:col-span-7 space-y-5">
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-blue-950 border border-blue-500/40 flex items-center justify-center text-sky-300 shrink-0">
                <Shirt className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-tight">
                  Input Data Kaporlap
                </h2>
                <p className="text-[15px] text-zinc-300 mt-0.5">
                  Cari personel berdasarkan NRP lalu atur ukuran dengan tombol cepat.
                </p>
              </div>
            </div>
          </div>

          {!isUnlocked && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5 text-[14px] text-amber-100">
              <div className="flex items-start gap-2.5">
                <Lock className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  <strong>Mode Baca:</strong> Anda dapat melihat ukuran Kaporlap, namun tombol simpan &amp; hapus terkunci hingga masuk sebagai <strong>Administrator</strong>.
                </span>
              </div>
              {onRequestUnlock && (
                <button
                  type="button"
                  onClick={onRequestUnlock}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold shrink-0 cursor-pointer"
                >
                  Masuk Administrator
                </button>
              )}
            </div>
          )}

          {/* Pencarian NRP / Nama dengan Toggle inputMode Numerik */}
          <div className="space-y-3 relative">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor="kaporlap-nrp-search" className="text-[16px] font-bold text-white">
                Cari Personel ({searchMode === "nrp" ? "NRP Numerik" : "Nama / NRP"})
              </label>

              <div className="inline-flex rounded-lg bg-zinc-950 p-1 border border-zinc-700 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode("nrp");
                    setShowDropdown(true);
                  }}
                  className={`min-h-[44px] sm:min-h-[52px] px-4 text-[15px] font-bold rounded-md cursor-pointer whitespace-nowrap ${
                    searchMode === "nrp" ? "btn-level-2-active" : "text-zinc-300 hover:text-white"
                  }`}
                >
                  123 NRP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode("nama");
                    setShowDropdown(true);
                  }}
                  className={`min-h-[44px] sm:min-h-[52px] px-4 text-[15px] font-bold rounded-md cursor-pointer whitespace-nowrap ${
                    searchMode === "nama" ? "btn-level-2-active" : "text-zinc-300 hover:text-white"
                  }`}
                >
                  Abc Nama
                </button>
              </div>
            </div>

            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="kaporlap-nrp-search"
                  type="text"
                  inputMode={searchMode === "nrp" ? "numeric" : "search"}
                  pattern={searchMode === "nrp" ? "[0-9]*" : undefined}
                  enterKeyHint="search"
                  value={nrpQuery}
                  onFocus={(e) => {
                    setShowDropdown(true);
                    scrollInputIntoView(e.currentTarget);
                  }}
                  onBlur={() => {
                    window.setTimeout(() => setShowDropdown(false), 220);
                  }}
                  onChange={(e) => {
                    const val = searchMode === "nrp" ? e.target.value.replace(/[^\d]/g, "") : e.target.value;
                    setNrpQuery(val);
                    setShowDropdown(true);
                    const exact = allPersonnel.find((p) => p.NRP === val.trim());
                    if (exact) {
                      setSelectedPerson(exact);
                    } else if (val === "") {
                      setSelectedPerson(null);
                    }
                  }}
                  placeholder={searchMode === "nrp" ? "Ketik 6 digit NRP..." : "Ketik nama atau NRP..."}
                  className="w-full min-h-[56px] pl-12 pr-4 bg-zinc-950 border-2 border-zinc-700 focus:border-sky-400 rounded-xl text-[18px] font-mono tabular-nums text-white placeholder-zinc-400"
                />
              </div>

              {nrpQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setNrpQuery("");
                    setSelectedPerson(null);
                    setFormState({ ...DEFAULT_VALUES });
                  }}
                  aria-label="Hapus pencarian"
                  className="min-h-[56px] min-w-[56px] flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-100 rounded-xl cursor-pointer shrink-0"
                >
                  <X className="w-6 h-6" />
                </button>
              )}
            </div>

            {/* Dropdown Hasil Pencarian */}
            {showDropdown && (
              <div className="bg-zinc-950 border-2 border-zinc-700 rounded-xl shadow-2xl max-h-80 overflow-y-auto divide-y divide-zinc-800">
                {matchedPersonnel.length > 0 ? (
                  matchedPersonnel.map((person) => (
                    <button
                      key={person.NRP}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectPerson(person)}
                      className="w-full min-h-[60px] px-4 py-3 text-left hover:bg-blue-950/60 transition-colors cursor-pointer flex flex-col gap-0.5"
                    >
                      <span className="text-[16px] font-bold text-white leading-snug">
                        {person.PANGKAT} {person.NAMA}
                      </span>
                      <span className="text-[14px] text-zinc-300 font-mono tabular-nums">
                        NRP {person.NRP} · {person.SUB_KORPS || person.PROFESI} · {person.SATUAN}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="p-4 text-[15px] text-zinc-300">
                    Tidak ada personel ditemukan untuk &ldquo;{nrpQuery}&rdquo;. Anda tetap dapat menyimpan berdasarkan NRP tersebut.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Kartu Ringkas Personel Terpilih */}
          {selectedPerson && (
            <div className="bg-blue-950/40 border border-blue-500/40 rounded-xl p-4 flex items-start gap-3">
              <UserCheck className="w-6 h-6 text-sky-300 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[18px] font-extrabold text-white leading-snug">
                  {selectedPerson.PANGKAT} {selectedPerson.NAMA}
                </div>
                <div className="text-[15px] text-sky-200 font-mono tabular-nums">
                  NRP {selectedPerson.NRP} · {selectedPerson.SUB_KORPS || selectedPerson.PROFESI}
                </div>
                <div className="text-[15px] text-zinc-200 leading-snug">
                  {selectedPerson.JABATAN} · {selectedPerson.SATUAN}
                </div>
              </div>
            </div>
          )}

          {/* Feedback Pesan */}
          {feedback && (
            <div className="bg-emerald-950/70 border border-emerald-500/60 text-emerald-100 rounded-xl p-4 flex items-center gap-3 text-[15px] font-semibold">
              <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-6">
            {/* Pilihan Cepat Ukuran Baju Huruf */}
            <div className="space-y-2.5">
              <span className="block text-[16px] font-bold text-white">
                Ukuran Baju / Kaos (Huruf)
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {BAJU_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setFormState((prev) => ({ ...prev, ukuranBajuHuruf: sz }))}
                    className={`min-h-[52px] text-[17px] font-extrabold cursor-pointer ${
                      formState.ukuranBajuHuruf === sz
                        ? "btn-level-2-active"
                        : "bg-zinc-950 text-zinc-200 border border-zinc-700 hover:border-sky-400"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {/* Ukuran Numerik Pakaian & Alas Kaki */}
            <div className="space-y-3">
              <h3 className="text-[17px] font-extrabold text-sky-300 border-b border-zinc-800 pb-2">
                Ukuran Pakaian &amp; Alas Kaki
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <NumericStepperField
                  id="kaporlap-sepatu-pdl"
                  label="Sepatu PDL"
                  unit="No."
                  helper="Standar 36 s.d. 48"
                  value={formState.ukuranSepatuPdl}
                  min={36}
                  max={48}
                  step={1}
                  onChange={(v) => setFormState((prev) => ({ ...prev, ukuranSepatuPdl: v }))}
                />
                <NumericStepperField
                  id="kaporlap-sepatu-pdh"
                  label="Sepatu PDH"
                  unit="No."
                  helper="Standar 36 s.d. 48"
                  value={formState.ukuranSepatuPdh}
                  min={36}
                  max={48}
                  step={1}
                  onChange={(v) => setFormState((prev) => ({ ...prev, ukuranSepatuPdh: v }))}
                />
                <NumericStepperField
                  id="kaporlap-kemeja"
                  label="Kemeja / Kerah"
                  unit="Inci"
                  helper="Langkah 0.5 (13.5 s.d. 18.5)"
                  value={formState.ukuranKemejaNomor}
                  min={13.5}
                  max={18.5}
                  step={0.5}
                  decimal
                  onChange={(v) => setFormState((prev) => ({ ...prev, ukuranKemejaNomor: v }))}
                />
                <NumericStepperField
                  id="kaporlap-celana"
                  label="Nomor Celana"
                  unit="No."
                  helper="Standar 26 s.d. 48"
                  value={formState.ukuranCelana}
                  min={26}
                  max={48}
                  step={1}
                  onChange={(v) => setFormState((prev) => ({ ...prev, ukuranCelana: v }))}
                />
                <NumericStepperField
                  id="kaporlap-topi"
                  label="Topi / Baret"
                  unit="cm"
                  helper="Lingkar kepala 52 s.d. 62 cm"
                  value={formState.lingkarKepala}
                  min={52}
                  max={62}
                  step={1}
                  onChange={(v) => setFormState((prev) => ({ ...prev, lingkarKepala: v }))}
                />
              </div>
            </div>

            {/* Jumlah Kelengkapan */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-zinc-800 pb-2">
                <h3 className="text-[17px] font-extrabold text-sky-300">
                  Jumlah Kelengkapan (Qty)
                </h3>
                <span className="text-[14px] font-mono tabular-nums text-zinc-300">
                  Total: {totalItems} item
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <NumericStepperField
                  id="kaporlap-qty-pdl"
                  label="Seragam PDL"
                  unit="Set"
                  value={formState.qtyPdlSet}
                  min={0}
                  max={10}
                  onChange={(v) => setFormState((prev) => ({ ...prev, qtyPdlSet: v }))}
                />
                <NumericStepperField
                  id="kaporlap-qty-pdh"
                  label="Seragam PDH"
                  unit="Set"
                  value={formState.qtyPdhSet}
                  min={0}
                  max={10}
                  onChange={(v) => setFormState((prev) => ({ ...prev, qtyPdhSet: v }))}
                />
                <NumericStepperField
                  id="kaporlap-qty-kaos"
                  label="Kaos Dalam"
                  unit="Pcs"
                  value={formState.qtyKaosDalam}
                  min={0}
                  max={20}
                  onChange={(v) => setFormState((prev) => ({ ...prev, qtyKaosDalam: v }))}
                />
                <NumericStepperField
                  id="kaporlap-qty-kaoskaki"
                  label="Kaos Kaki PDL"
                  unit="Psg"
                  value={formState.qtyKaosKaki}
                  min={0}
                  max={20}
                  onChange={(v) => setFormState((prev) => ({ ...prev, qtyKaosKaki: v }))}
                />
                <NumericStepperField
                  id="kaporlap-qty-kopel"
                  label="Ikat Pinggang"
                  unit="Pcs"
                  value={formState.qtyIkatPinggang}
                  min={0}
                  max={5}
                  onChange={(v) => setFormState((prev) => ({ ...prev, qtyIkatPinggang: v }))}
                />
                <NumericStepperField
                  id="kaporlap-qty-ransel"
                  label="Ransel Lapangan"
                  unit="Pcs"
                  value={formState.qtyRansel}
                  min={0}
                  max={5}
                  onChange={(v) => setFormState((prev) => ({ ...prev, qtyRansel: v }))}
                />
              </div>
            </div>

            {/* Catatan Tambahan */}
            <div className="space-y-2">
              <label htmlFor="kaporlap-catatan" className="block text-[16px] font-bold text-white">
                Catatan Tambahan (Opsional)
              </label>
              <textarea
                id="kaporlap-catatan"
                rows={3}
                value={formState.catatan}
                onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                onChange={(e) => setFormState((prev) => ({ ...prev, catatan: e.target.value }))}
                placeholder="Misal: sepatu lebar, lengan panjang, dll."
                className="w-full min-h-[96px] p-4 bg-zinc-950 border-2 border-zinc-700 focus:border-sky-400 rounded-xl text-[18px] text-white placeholder-zinc-400"
              />
            </div>

            {/* Tombol Aksi Utama (Min 56px Touch Target) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                type="submit"
                id="btn-save-kaporlap"
                disabled={!isUnlocked}
                title={isUnlocked ? "Simpan data Kaporlap" : "Terkunci di Mode Baca — Masuk sebagai Administrator untuk menyimpan"}
                className="sm:col-span-2 min-h-[56px] px-5 text-[17px] font-extrabold flex items-center justify-center gap-2.5 rounded-xl btn-level-1 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isUnlocked ? <Save className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                <span>{isUnlocked ? "Simpan Data Kaporlap" : "Simpan Terkunci (Mode Baca)"}</span>
              </button>
              <button
                type="button"
                onClick={handleResetForm}
                className="min-h-[56px] px-4 btn-level-2-inactive text-[16px] font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span>Reset</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Kolom Kanan (Split-view di Tablet/Desktop): Daftar Tersimpan & Ekspor */}
      <div className="md:col-span-5 space-y-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
            <div>
              <h3 className="text-[19px] font-extrabold text-white leading-tight">
                Data Kaporlap Tersimpan
              </h3>
              <p className="text-[14px] text-zinc-300 mt-0.5 tabular-nums">
                {savedRecords.length} personel tercatat di perangkat ini
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={savedRecords.length === 0}
              className="min-h-[52px] px-4 btn-level-1 disabled:opacity-40 text-[15px] font-bold flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Download className="w-5 h-5" />
              <span>Excel</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-5 h-5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              value={savedSearch}
              onFocus={(e) => scrollInputIntoView(e.currentTarget)}
              onChange={(e) => setSavedSearch(e.target.value)}
              placeholder="Filter NRP / nama tersimpan..."
              className="w-full min-h-[52px] pl-11 pr-3 bg-zinc-950 border-2 border-zinc-700 focus:border-sky-400 rounded-xl text-[18px] text-white placeholder-zinc-400"
            />
          </div>

          {filteredSaved.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-zinc-700 rounded-xl text-[15px] text-zinc-300 space-y-1">
              <p className="font-bold text-white">Belum ada data tersimpan</p>
              <p>Pilih NRP personel di formulir untuk mulai mencatat ukuran Kaporlap.</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
              {filteredSaved.map((rec) => (
                <div
                  key={rec.nrp}
                  className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="space-y-0.5">
                    <div className="text-[17px] font-extrabold text-white leading-snug">
                      {rec.pangkat} {rec.nama}
                    </div>
                    <div className="text-[14px] text-zinc-300 font-mono tabular-nums">
                      NRP {rec.nrp} · {rec.satuan}
                    </div>
                  </div>

                  <div className="text-[15px] text-zinc-200 leading-relaxed tabular-nums">
                    Baju <strong className="text-sky-300">{rec.ukuranBajuHuruf}</strong> ({rec.ukuranKemejaNomor})
                    {" · "}Celana <strong className="text-sky-300">{rec.ukuranCelana}</strong>
                    {" · "}PDL <strong className="text-sky-300">{rec.ukuranSepatuPdl}</strong>
                    {" · "}PDH <strong className="text-sky-300">{rec.ukuranSepatuPdh}</strong>
                    {" · "}Topi <strong className="text-sky-300">{rec.lingkarKepala} cm</strong>
                  </div>

                  <div className="text-[14px] text-zinc-300 tabular-nums">
                    Qty: PDL {rec.qtyPdlSet} set · PDH {rec.qtyPdhSet} set · Kaos {rec.qtyKaosDalam} · Kaki {rec.qtyKaosKaki} · Kopel {rec.qtyIkatPinggang} · Ransel {rec.qtyRansel}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                    <button
                      type="button"
                      onClick={() => {
                        const p = allPersonnel.find((x) => x.NRP === rec.nrp);
                        if (p) {
                          handleSelectPerson(p);
                        } else {
                          setNrpQuery(rec.nrp);
                          setSelectedPerson(null);
                          setFormState({
                            ukuranBajuHuruf: rec.ukuranBajuHuruf,
                            ukuranKemejaNomor: rec.ukuranKemejaNomor,
                            ukuranCelana: rec.ukuranCelana,
                            ukuranSepatuPdl: rec.ukuranSepatuPdl,
                            ukuranSepatuPdh: rec.ukuranSepatuPdh,
                            lingkarKepala: rec.lingkarKepala,
                            qtyPdlSet: rec.qtyPdlSet,
                            qtyPdhSet: rec.qtyPdhSet,
                            qtyKaosDalam: rec.qtyKaosDalam,
                            qtyKaosKaki: rec.qtyKaosKaki,
                            qtyIkatPinggang: rec.qtyIkatPinggang,
                            qtyRansel: rec.qtyRansel,
                            catatan: rec.catatan,
                          });
                        }
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="flex-1 min-h-[52px] px-3 btn-level-2-inactive text-[15px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      disabled={!isUnlocked}
                      onClick={() => handleDeleteRecord(rec.nrp)}
                      aria-label={`Hapus data ${rec.nama}`}
                      title={isUnlocked ? `Hapus data ${rec.nama}` : "Terkunci di Mode Baca"}
                      className="min-h-[52px] min-w-[52px] flex items-center justify-center bg-red-950/70 hover:bg-red-900 disabled:opacity-40 disabled:cursor-not-allowed text-red-200 border border-red-700/70 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
