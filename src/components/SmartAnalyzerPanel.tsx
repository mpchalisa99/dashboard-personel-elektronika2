import React, { useMemo, useState } from "react";
import {
  Award,
  AlertTriangle,
  BookOpen,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Database,
  FileText,
  GraduationCap,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
  FolderOpen,
} from "lucide-react";
import type { Personnel } from "../mockData";
import type { LocalKaporlapRecord, LocalRegulationDoc } from "../utils/localHubDb";
import {
  ANOMALY_CATEGORY_META,
  type AnomalyCategory,
} from "../utils/anomalyDetector";
import {
  answerDriveQuestionLocally,
  buildCompactDriveContextForAI,
  buildCrossAnalysisReport,
  type RegulationSourceCitation,
} from "../utils/personnelRegulationAnalyzer";
import { scrollInputIntoView } from "../utils/scrollIntoView";

interface SmartAnalyzerPanelProps {
  personnel: Personnel[];
  kaporlapList: LocalKaporlapRecord[];
  regulations: LocalRegulationDoc[];
  isOnline: boolean;
  onOpenDriveReader: () => void;
  lastDriveSyncAt?: string;
  isDriveSyncing?: boolean;
  onSyncDriveNow?: () => void;
}

type AnalyzerTab = "ukp" | "bup" | "pendidikan" | "anomali";

interface QaEntry {
  id: string;
  question: string;
  answerText: string;
  modeUsed: string;
  citedSources: RegulationSourceCitation[];
  timestamp: string;
}

const QUICK_PROMPTS = [
  "Siapa saja perwira yang siap UKP sesuai regulasi di folder?",
  "Daftar personel yang memasuki Batas Usia Pensiun (BUP) dalam 2 tahun ke depan",
  "Rekap lulusan & calon Dikbangum (Sekkau, Seskoau, Sesko TNI, Lemhannas)",
  "Tampilkan audit anomali kelengkapan data inti personel",
];

const PAGE_SIZE = 25;

function renderFormattedLines(text: string) {
  return text.split("\n").map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={`sp-${i}`} className="h-2" />;
    if (trimmed.startsWith("### ")) {
      return (
        <h4 key={`h-${i}`} className="text-[14px] font-extrabold text-sky-300 mt-2 mb-1">
          {trimmed.slice(4)}
        </h4>
      );
    }
    const html = trimmed
      .replace(/\*\*(.*?)\*\*/g, "<strong class='font-extrabold text-[var(--theme-text-primary)]'>$1</strong>")
      .replace(/`([^`]+)`/g, "<code class='px-1.5 py-0.5 rounded bg-black/30 text-sky-300 font-mono text-[12px]'>$1</code>");

    if (trimmed.startsWith("• ") || trimmed.startsWith("- ")) {
      const isNested = line.startsWith("  ");
      return (
        <div
          key={`li-${i}`}
          className={`flex items-start gap-2 text-[13.5px] leading-relaxed text-[var(--theme-text-secondary)] ${
            isNested ? "ml-5" : "ml-1"
          }`}
        >
          <span className="text-sky-400 font-bold shrink-0">{isNested ? "-" : "•"}</span>
          <span dangerouslySetInnerHTML={{ __html: html.replace(/^[•-]\s*/, "") }} />
        </div>
      );
    }

    return (
      <p
        key={`p-${i}`}
        className="text-[13.5px] leading-relaxed text-[var(--theme-text-secondary)]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  });
}

export default function SmartAnalyzerPanel({
  personnel,
  kaporlapList,
  regulations,
  isOnline,
  onOpenDriveReader,
  lastDriveSyncAt,
  isDriveSyncing = false,
  onSyncDriveNow,
}: SmartAnalyzerPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState<AnalyzerTab>("ukp");
  const [ukpFilter, setUkpFilter] = useState<"all" | "perwira" | "bata">("all");
  const [bupFilter, setBupFilter] = useState<"all" | "le_12" | "13_24">("all");
  const [anomFilter, setAnomFilter] = useState<"all" | AnomalyCategory>("all");
  const [page, setPage] = useState<number>(1);

  // Tanya-Jawab State
  const [question, setQuestion] = useState<string>("");
  const [asking, setAsking] = useState<boolean>(false);
  const [qaHistory, setQaHistory] = useState<QaEntry[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const report = useMemo(
    () => buildCrossAnalysisReport(personnel, regulations, kaporlapList),
    [personnel, regulations, kaporlapList]
  );

  const filteredUkp = useMemo(() => {
    return report.ukpItems.filter((item) => {
      if (ukpFilter === "perwira") return item.kategori === "perwira";
      if (ukpFilter === "bata") return item.kategori !== "perwira";
      return true;
    });
  }, [report.ukpItems, ukpFilter]);

  const filteredBup = useMemo(() => {
    return report.bupItems.filter((item) => {
      if (bupFilter === "le_12") return item.monthsRemaining <= 12;
      if (bupFilter === "13_24") return item.monthsRemaining > 12 && item.monthsRemaining <= 24;
      return true;
    });
  }, [report.bupItems, bupFilter]);

  const filteredAnomalies = useMemo(() => {
    const out: Array<{ person: Personnel; labels: string[] }> = [];
    for (const p of personnel) {
      const sum = report.anomalies.byNrp.get(p.NRP);
      if (!sum) continue;
      if (anomFilter !== "all" && !sum.categories.includes(anomFilter)) continue;
      out.push({ person: p, labels: sum.labels });
    }
    return out;
  }, [personnel, report.anomalies.byNrp, anomFilter]);

  const switchSubTab = (t: AnalyzerTab) => {
    setActiveSubTab(t);
    setPage(1);
  };

  const handleAsk = async (promptOverride?: string) => {
    const q = (promptOverride ?? question).trim();
    if (!q || asking) return;
    if (!promptOverride) setQuestion("");
    setAsking(true);

    const domainCitations =
      /(ukp|pangkat|mdp)/i.test(q) && report.regulationsByDomain.ukp.length > 0
        ? report.regulationsByDomain.ukp
        : /(pensiun|bup|usia)/i.test(q) && report.regulationsByDomain.bup.length > 0
        ? report.regulationsByDomain.bup
        : /(dikbang|sesko|sekkau|lemhannas|setukpa)/i.test(q) && report.regulationsByDomain.dikbang.length > 0
        ? report.regulationsByDomain.dikbang
        : report.regulationsByDomain.all;

    try {
      if (isOnline && personnel.length > 0) {
        const contextPayload = buildCompactDriveContextForAI(q, report, personnel, regulations);
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 16000);
        const resp = await fetch("/api/drive-analyzer/query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ question: q, context: contextPayload }),
        });
        window.clearTimeout(timer);

        if (resp.ok) {
          const json = await resp.json();
          if (json?.ok && json.answerText) {
            setQaHistory((prev) => [
              {
                id: `qa-${Date.now()}`,
                question: q,
                answerText: json.answerText,
                modeUsed: `${json.modelUsed || "Gemini AI"} (Online)`,
                citedSources: domainCitations,
                timestamp: new Date().toLocaleTimeString("id-ID"),
              },
              ...prev,
            ]);
            setAsking(false);
            return;
          }
        }
      }
    } catch {
      // Fall through cleanly to local deterministic analyzer
    }

    const localRes = answerDriveQuestionLocally(q, report, personnel, regulations);
    setQaHistory((prev) => [
      {
        id: `qa-${Date.now()}`,
        question: q,
        answerText: localRes.answerText,
        modeUsed: isOnline ? `${localRes.modeUsed} (Cadangan)` : `${localRes.modeUsed} (Offline)`,
        citedSources: localRes.citedSources,
        timestamp: new Date().toLocaleTimeString("id-ID"),
      },
      ...prev,
    ]);
    setAsking(false);
  };

  const handleCopyQa = (entry: QaEntry) => {
    const sourcesText =
      entry.citedSources.length > 0
        ? "\n\nRujukan Regulasi:\n" +
          entry.citedSources.map((s) => `- ${s.fileName} (${s.nomorDokumen})`).join("\n")
        : "";
    navigator.clipboard?.writeText(`${entry.question}\n\n${entry.answerText}${sourcesText}`);
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const activeCitationList =
    activeSubTab === "ukp"
      ? report.regulationsByDomain.ukp
      : activeSubTab === "bup"
      ? report.regulationsByDomain.bup
      : activeSubTab === "pendidikan"
      ? report.regulationsByDomain.dikbang
      : report.regulationsByDomain.all;

  const activeListLen =
    activeSubTab === "ukp"
      ? filteredUkp.length
      : activeSubTab === "bup"
      ? filteredBup.length
      : activeSubTab === "anomali"
      ? filteredAnomalies.length
      : 0;
  const totalPages = Math.max(1, Math.ceil(activeListLen / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;

  if (personnel.length === 0 && regulations.length === 0) {
    return (
      <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-8 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
          <Sparkles className="w-8 h-8" />
        </div>
        <div className="max-w-xl mx-auto space-y-1.5">
          <h2 className="text-xl font-black text-[var(--theme-text-primary)]">
            Analisis Cerdas Personel × Regulasi Siap
          </h2>
          <p className="text-[14.5px] text-[var(--theme-text-muted)] leading-relaxed">
            Belum ada file personel maupun regulasi yang dimuat dari folder Google Drive. Tarik berkas dari folder Drive untuk menyilangkan syarat UKP, BUP, Dikbang, dan kelengkapan data secara otomatis.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDriveReader}
          className="min-h-[48px] px-6 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-[14.5px] inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <FolderOpen className="w-5 h-5" />
          <span>Muat &amp; Analisis dari Drive</span>
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header & Ringkasan Cross-Matching */}
      <section className="rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--theme-card-border)] pb-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-[var(--theme-text-primary)] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-sky-400 shrink-0" />
              <span>Analisis Cerdas Personel vs Regulasi</span>
            </h2>
            <p className="text-[13.5px] text-[var(--theme-text-muted)] mt-0.5 tabular-nums">
              Sumber: Google Drive Aktif · {report.summary.totalPersonnel} personel × {report.summary.totalRegulations} regulasi terbaru ({report.summary.ignoredRegulationsCount} versi lama/dicabut diabaikan).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold">
            {onSyncDriveNow && (
              <button
                type="button"
                disabled={isDriveSyncing}
                onClick={onSyncDriveNow}
                className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isDriveSyncing ? "animate-spin" : ""}`} />
                <span>{isDriveSyncing ? "Menyinkronkan..." : "Sinkronkan Drive"}</span>
              </button>
            )}
            <span className={isOnline ? "text-emerald-400 inline-flex items-center gap-1.5" : "text-amber-300 inline-flex items-center gap-1.5"}>
              {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              <span>
                {isOnline ? "Online · Gemini AI + Aturan Drive" : "Offline · Aturan Drive Tersimpan"}
                {lastDriveSyncAt ? ` · ${new Date(lastDriveSyncAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} WIB` : ""}
              </span>
            </span>
          </div>
        </div>

        {/* 4 Angka Ringkas Lintas Regulasi */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => switchSubTab("ukp")}
            className={`text-left rounded-xl border p-3.5 cursor-pointer transition-colors ${
              activeSubTab === "ukp"
                ? "border-sky-400 bg-sky-500/10"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-sky-500/40"
            }`}
          >
            <div className="text-[12px] font-bold text-[var(--theme-text-muted)] flex items-center justify-between">
              <span>Siap Usul UKP</span>
              <Award className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-1">
              {report.summary.readyUkpTotal}
            </div>
            <div className="text-[12px] text-[var(--theme-text-secondary)] mt-0.5 tabular-nums">
              {report.summary.readyUkpOfficers} Perwira · {report.summary.readyUkpBintaraTamtama} Ba/Ta
            </div>
          </button>

          <button
            type="button"
            onClick={() => switchSubTab("bup")}
            className={`text-left rounded-xl border p-3.5 cursor-pointer transition-colors ${
              activeSubTab === "bup"
                ? "border-amber-400 bg-amber-500/10"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-amber-500/40"
            }`}
          >
            <div className="text-[12px] font-bold text-[var(--theme-text-muted)] flex items-center justify-between">
              <span>Proyeksi Pensiun (≤2 Thn)</span>
              <CalendarClock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-1">
              {report.summary.bupWithin24Months}
            </div>
            <div className="text-[12px] text-[var(--theme-text-secondary)] mt-0.5 tabular-nums">
              {report.summary.bupWithin12Months} personel masuk ≤ 12 bulan
            </div>
          </button>

          <button
            type="button"
            onClick={() => switchSubTab("pendidikan")}
            className={`text-left rounded-xl border p-3.5 cursor-pointer transition-colors ${
              activeSubTab === "pendidikan"
                ? "border-emerald-400 bg-emerald-500/10"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-emerald-500/40"
            }`}
          >
            <div className="text-[12px] font-bold text-[var(--theme-text-muted)] flex items-center justify-between">
              <span>Dikbangum Strategis</span>
              <GraduationCap className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-1">
              {report.education.dikbangCounts.seskoTni + report.education.dikbangCounts.lemhannas}
            </div>
            <div className="text-[12px] text-[var(--theme-text-secondary)] mt-0.5 tabular-nums">
              Sesko TNI {report.education.dikbangCounts.seskoTni} · Lemhannas {report.education.dikbangCounts.lemhannas}
            </div>
          </button>

          <button
            type="button"
            onClick={() => switchSubTab("anomali")}
            className={`text-left rounded-xl border p-3.5 cursor-pointer transition-colors ${
              activeSubTab === "anomali"
                ? "border-rose-400 bg-rose-500/10"
                : "border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-rose-500/40"
            }`}
          >
            <div className="text-[12px] font-bold text-[var(--theme-text-muted)] flex items-center justify-between">
              <span>Anomali Data Inti</span>
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-2xl font-black text-[var(--theme-text-primary)] tabular-nums mt-1">
              {report.summary.coreAnomaliesCount}
            </div>
            <div className="text-[12px] text-[var(--theme-text-secondary)] mt-0.5">
              TTL · TMT · Dikum · Kaporlap (Anti False-Positive)
            </div>
          </button>
        </div>
      </section>

      {/* Grid Utama: Peta Kelayakan (Kiri/Atas) + Tanya Jawab Instan (Kanan/Bawah) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Panel Kiri: Peta Kelayakan & Anomali + Rujukan Regulasi Sumber */}
        <section className="xl:col-span-7 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-4">
          {/* Segmented Sub-Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[var(--theme-inset-bg)] border border-[var(--theme-card-border)]">
            {(
              [
                { id: "ukp", label: "Kesiapan UKP" },
                { id: "bup", label: "Proyeksi BUP" },
                { id: "pendidikan", label: "Pendidikan & Dikbang" },
                { id: "anomali", label: "Kelengkapan Inti" },
              ] as Array<{ id: AnalyzerTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchSubTab(tab.id)}
                className={`min-h-[40px] px-3 rounded-lg text-[13px] font-bold cursor-pointer transition-colors ${
                  activeSubTab === tab.id
                    ? "btn-level-2-active"
                    : "text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Rujukan Regulasi Sumber dari Folder Drive */}
          <div className="rounded-xl border border-sky-500/30 bg-[var(--theme-inset-bg)] p-3.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] font-extrabold text-sky-400">
              <span className="inline-flex items-center gap-2">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Rujukan Regulasi Aktif (Sumber: Google Drive Aktif · Versi Terbaru)</span>
              </span>
              {report.summary.ignoredRegulationsCount > 0 && (
                <span className="text-[11.5px] text-amber-300 tabular-nums">
                  {report.summary.ignoredRegulationsCount} aturan lama/dicabut diabaikan
                </span>
              )}
            </div>
            {activeCitationList.length > 0 ? (
              <div className="space-y-1 text-[12.5px] text-[var(--theme-text-secondary)]">
                {activeCitationList.slice(0, 4).map((c) => (
                  <div key={`${c.regId}-${c.domain}`} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-mono font-bold text-[var(--theme-text-primary)]">
                      {c.fileName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{c.nomorDokumen}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--theme-text-muted)]">{c.judul}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-[var(--theme-text-muted)]">
                Belum ada file regulasi khusus kategori ini di Google Drive. Unggah regulasi ke Google Drive atau klik Sinkronkan Drive agar analisis memakai dokumen terbaru.
              </p>
            )}
          </div>

          {/* Isi Sub-Tab */}
          {activeSubTab === "ukp" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `Semua (${report.ukpItems.length})` },
                      { id: "perwira", label: "Perwira" },
                      { id: "bata", label: "Bintara / Tamtama" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setUkpFilter(f.id);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer border ${
                        ukpFilter === f.id
                          ? "bg-sky-600 text-white border-sky-400"
                          : "bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-card-border)]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[12px] text-[var(--theme-text-muted)] tabular-nums">
                  Menampilkan {filteredUkp.length === 0 ? 0 : startIdx + 1}–
                  {Math.min(filteredUkp.length, startIdx + PAGE_SIZE)} dari {filteredUkp.length}
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[var(--theme-inset-bg)] text-[var(--theme-text-muted)] border-b border-[var(--theme-card-border)]">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Personel / NRP</th>
                      <th className="py-2.5 px-3 font-bold">Kenaikan</th>
                      <th className="py-2.5 px-3 font-bold">MDDP / Syarat</th>
                      <th className="py-2.5 px-3 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]/60">
                    {filteredUkp.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[var(--theme-text-muted)]">
                          Tidak ada kandidat UKP siap/mendekati pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredUkp.slice(startIdx, startIdx + PAGE_SIZE).map((u) => (
                        <tr key={u.person.NRP} className="hover:bg-[var(--theme-inset-bg)]/50">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[var(--theme-text-primary)]">
                              {u.currentRank} {u.person.NAMA}
                            </div>
                            <div className="text-[11.5px] text-[var(--theme-text-muted)] font-mono tabular-nums">
                              NRP {u.person.NRP} · {u.person.SATUAN || "-"}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-sky-300">
                            {u.currentRank} → {u.targetRank}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums text-[var(--theme-text-secondary)]">
                            {u.mddpYears} Thn / {u.requiredMdpOrMddp} Thn
                            <div className="text-[11px] text-[var(--theme-text-muted)]">{u.eligibleDate}</div>
                          </td>
                          <td className="py-2.5 px-3 font-bold">
                            <span
                              className={
                                u.status === "siap_ukp" ? "text-emerald-400" : "text-amber-300"
                              }
                            >
                              {u.status === "siap_ukp" ? "Siap UKP" : "Mendekati"}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeSubTab === "bup" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `≤ 3 Thn (${report.bupItems.length})` },
                      { id: "le_12", label: `≤ 12 Bulan (${report.summary.bupWithin12Months})` },
                      { id: "13_24", label: "13–24 Bulan" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setBupFilter(f.id);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer border ${
                        bupFilter === f.id
                          ? "bg-amber-600 text-white border-amber-400"
                          : "bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-card-border)]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[12px] text-[var(--theme-text-muted)] tabular-nums">
                  {filteredBup.length} personel
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[var(--theme-inset-bg)] text-[var(--theme-text-muted)] border-b border-[var(--theme-card-border)]">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Personel / NRP</th>
                      <th className="py-2.5 px-3 font-bold">Usia / BUP</th>
                      <th className="py-2.5 px-3 font-bold">Est. Pensiun</th>
                      <th className="py-2.5 px-3 font-bold">Sisa Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]/60">
                    {filteredBup.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[var(--theme-text-muted)]">
                          Tidak ada personel mendekati BUP pada rentang ini.
                        </td>
                      </tr>
                    ) : (
                      filteredBup.slice(startIdx, startIdx + PAGE_SIZE).map((b) => (
                        <tr key={b.person.NRP} className="hover:bg-[var(--theme-inset-bg)]/50">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[var(--theme-text-primary)]">
                              {b.person.PANGKAT} {b.person.NAMA}
                            </div>
                            <div className="text-[11.5px] text-[var(--theme-text-muted)] font-mono tabular-nums">
                              NRP {b.person.NRP} · {b.person.SATUAN || "-"}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 tabular-nums text-[var(--theme-text-secondary)]">
                            {b.ageYears.toFixed(1)} Thn / BUP {b.bupAge}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--theme-text-primary)]">
                            {b.tglPensiun}
                          </td>
                          <td className="py-2.5 px-3 font-bold tabular-nums">
                            <span className={b.monthsRemaining <= 12 ? "text-rose-400" : "text-amber-300"}>
                              {b.monthsRemaining <= 0 ? "Jatuh Tempo" : `${b.monthsRemaining} Bulan`}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeSubTab === "pendidikan" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3">
                  <div className="text-[11.5px] text-[var(--theme-text-muted)] font-bold">Lulusan Lemhannas</div>
                  <div className="text-xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
                    {report.education.dikbangCounts.lemhannas}
                  </div>
                  <div className="text-[11px] text-emerald-400 mt-0.5">
                    Calon siap: {report.education.eligibleCandidates.lemhannas.length}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3">
                  <div className="text-[11.5px] text-[var(--theme-text-muted)] font-bold">Lulusan Sesko TNI</div>
                  <div className="text-xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
                    {report.education.dikbangCounts.seskoTni}
                  </div>
                  <div className="text-[11px] text-emerald-400 mt-0.5">
                    Calon siap: {report.education.eligibleCandidates.seskoTni.length}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3">
                  <div className="text-[11.5px] text-[var(--theme-text-muted)] font-bold">Lulusan Seskoau</div>
                  <div className="text-xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
                    {report.education.dikbangCounts.seskoau}
                  </div>
                  <div className="text-[11px] text-emerald-400 mt-0.5">
                    Calon siap: {report.education.eligibleCandidates.seskoau.length}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3">
                  <div className="text-[11.5px] text-[var(--theme-text-muted)] font-bold">Lulusan Sekkau</div>
                  <div className="text-xl font-black text-[var(--theme-text-primary)] tabular-nums mt-0.5">
                    {report.education.dikbangCounts.sekkau}
                  </div>
                  <div className="text-[11px] text-emerald-400 mt-0.5">
                    Calon siap: {report.education.eligibleCandidates.sekkau.length}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 text-[13px] text-[var(--theme-text-secondary)] space-y-1">
                <div className="font-bold text-[var(--theme-text-primary)]">
                  Sebaran Pendidikan Umum (Dikum) &amp; Kualifikasi Setukpa
                </div>
                <div className="tabular-nums">
                  S-3: <strong>{report.education.dikumCounts.s3}</strong> · S-2:{" "}
                  <strong>{report.education.dikumCounts.s2}</strong> · S-1/D-4:{" "}
                  <strong>{report.education.dikumCounts.s1}</strong> · D-3:{" "}
                  <strong>{report.education.dikumCounts.d3}</strong> · SLTA/Lainnya:{" "}
                  <strong>{report.education.dikumCounts.sltaOrOther}</strong> · Bintara Siap Setukpa:{" "}
                  <strong className="text-sky-300">{report.education.eligibleCandidates.setukpa.length}</strong>
                </div>
                <div className="text-[12px] text-[var(--theme-text-muted)] pt-1">
                  Personel non-Sesko dan non-Lemhannas tidak dipaksa menjadi anomali data belum lengkap.
                </div>
              </div>
            </div>
          )}

          {activeSubTab === "anomali" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAnomFilter("all");
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer border ${
                    anomFilter === "all"
                      ? "bg-rose-600 text-white border-rose-400"
                      : "bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-card-border)]"
                  }`}
                >
                  Semua ({report.anomalies.totalAnomalousPersonnel})
                </button>
                {(Object.keys(ANOMALY_CATEGORY_META) as AnomalyCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setAnomFilter(cat);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-bold cursor-pointer border ${
                      anomFilter === cat
                        ? "bg-rose-600 text-white border-rose-400"
                        : "bg-[var(--theme-inset-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-card-border)]"
                    }`}
                  >
                    {ANOMALY_CATEGORY_META[cat].shortLabel} ({report.anomalies.counts[cat]})
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[var(--theme-inset-bg)] text-[var(--theme-text-muted)] border-b border-[var(--theme-card-border)]">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Personel / NRP</th>
                      <th className="py-2.5 px-3 font-bold">Satuan</th>
                      <th className="py-2.5 px-3 font-bold">Field Inti Kosong</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--theme-card-border)]/60">
                    {filteredAnomalies.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-emerald-400 font-semibold">
                          Tidak ada anomali pada kategori ini.
                        </td>
                      </tr>
                    ) : (
                      filteredAnomalies.slice(startIdx, startIdx + PAGE_SIZE).map((a) => (
                        <tr key={a.person.NRP} className="hover:bg-[var(--theme-inset-bg)]/50">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[var(--theme-text-primary)]">
                              {a.person.PANGKAT} {a.person.NAMA}
                            </div>
                            <div className="text-[11.5px] text-[var(--theme-text-muted)] font-mono tabular-nums">
                              NRP {a.person.NRP}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[var(--theme-text-secondary)]">
                            {a.person.SATUAN || "-"}
                          </td>
                          <td className="py-2.5 px-3 text-rose-300 font-semibold">
                            {a.labels.join(" · ")}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pagination Bar (25 baris/halaman) */}
          {activeSubTab !== "pendidikan" && totalPages > 1 && (
            <div className="flex items-center justify-between pt-1 text-[13px] text-[var(--theme-text-secondary)]">
              <span className="tabular-nums">
                Halaman <strong>{safePage}</strong> / {totalPages} (25 baris/hal)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[38px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[38px] px-3 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Panel Kanan: Tanya-Jawab / Analisis Instan (Online Gemini AI / Offline Rule Engine) */}
        <section className="xl:col-span-5 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5 space-y-4">
          <div className="border-b border-[var(--theme-card-border)] pb-3 space-y-1">
            <h3 className="text-[16px] font-black text-[var(--theme-text-primary)] flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Tanya-Jawab &amp; Analisis Instan</span>
            </h3>
            <p className="text-[12.5px] text-[var(--theme-text-muted)]">
              Ajukan pertanyaan bebas atas data personel &amp; regulasi dari folder Drive. Otomatis memakai AI saat online dan mesin aturan deterministik saat offline.
            </p>
          </div>

          {/* Form Pertanyaan */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onFocus={(e) => scrollInputIntoView(e.currentTarget)}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Contoh: Siapa saja perwira siap UKP sesuai regulasi di folder?"
              className="flex-1 min-h-[46px] rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] px-3.5 text-[14px] text-[var(--theme-text-primary)] placeholder-[var(--theme-text-muted)] focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!question.trim() || asking}
              className="min-h-[46px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-extrabold text-[14px] flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {asking ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Analisis</span>
            </button>
          </form>

          {/* Pertanyaan Cepat */}
          <div className="space-y-1.5">
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)]">
              Contoh Pertanyaan Cepat
            </div>
            <div className="flex flex-col gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={asking}
                  onClick={() => void handleAsk(qp)}
                  className="text-left px-3 py-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-sky-400/60 text-[12.5px] font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer transition-colors"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>

          {/* Hasil Jawaban */}
          {qaHistory.length > 0 && (
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {qaHistory.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-[var(--theme-card-border)]/70 pb-2">
                    <div className="text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
                      {item.question}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyQa(item)}
                      className="px-2 py-1 rounded-lg text-[11.5px] font-bold text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] cursor-pointer inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-1">{renderFormattedLines(item.answerText)}</div>

                  {/* Footer Transparansi Rujukan Regulasi & Mode */}
                  <div className="pt-2 border-t border-[var(--theme-card-border)]/70 space-y-1 text-[11.5px] text-[var(--theme-text-muted)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{item.modeUsed}</span>
                      </span>
                      <span className="tabular-nums">{item.timestamp}</span>
                    </div>
                    {item.citedSources.length > 0 && (
                      <div className="flex items-start gap-1.5 text-[var(--theme-text-secondary)]">
                        <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-400" />
                        <span>
                          Rujukan sumber:{" "}
                          {item.citedSources
                            .slice(0, 3)
                            .map((s) => `${s.fileName} (${s.nomorDokumen})`)
                            .join(" · ")}
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
