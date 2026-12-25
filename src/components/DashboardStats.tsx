import React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Personnel } from "../mockData";
import { 
  Shield, 
  Radio, 
  Server, 
  Cpu, 
  GraduationCap, 
  Users, 
  CalendarDays, 
  Award, 
  ArrowRight, 
  ShieldAlert,
  Medal
} from "lucide-react";
import { 
  RANK_HIERARCHY, 
  STANDARD_RANK_CODES, 
  findRankDefinition, 
  getGolonganKepangkatan, 
  getStandardRankCode 
} from "../utils/rankHierarchy";
import {
  classifyAcademicQualification,
  classifySubKorps,
  normalizeDikumti,
} from "../utils/personnelNormalizer";

interface DashboardStatsProps {
  data: Personnel[];
  onNavigateToSatuanBaru?: () => void;
  onSelectSatrad?: (satrad: string) => void;
}

export default function DashboardStats({ data, onNavigateToSatuanBaru, onSelectSatrad }: DashboardStatsProps) {
  // 1. Calculate general numbers (gunakan classifySubKorps agar total = 100%)
  const total = data.length;
  let radar = 0;
  let komunikasi = 0;
  let avionik = 0;
  let belumTerpetakan = 0;
  data.forEach((p) => {
    const sub = classifySubKorps(p);
    if (sub === "Radar") radar++;
    else if (sub === "Komunikasi") komunikasi++;
    else if (sub === "Avionik") avionik++;
    else belumTerpetakan++;
  });

  const radarPct = total > 0 ? Math.round((radar / total) * 100) : 0;
  const komunikasiPct = total > 0 ? Math.round((komunikasi / total) * 100) : 0;
  const avionikPct = total > 0 ? Math.round((avionik / total) * 100) : 0;
  const belumTerpetakanPct = total > 0 ? Math.round((belumTerpetakan / total) * 100) : 0;

  // 2. Data for Sub-Korps / Profesi Pie Chart
  const subKorpsChartData = [
    { name: "Radar", value: radar, color: "#f97316" }, // orange
    { name: "Komunikasi", value: komunikasi, color: "#3b82f6" }, // blue
    { name: "Avionik", value: avionik, color: "#a855f7" }, // purple
    { name: "Belum Terpetakan", value: belumTerpetakan, color: "#64748b" }, // slate
  ].filter((item) => item.value > 0);

  // 3. Golongan Kepangkatan calculation (Perwira, Bintara, Tamtama)
  const perwiraPersonnel = data.filter((p) => getGolonganKepangkatan(p.PANGKAT) === "Perwira");
  const bintaraPersonnel = data.filter((p) => getGolonganKepangkatan(p.PANGKAT) === "Bintara");
  const tamtamaPersonnel = data.filter((p) => getGolonganKepangkatan(p.PANGKAT) === "Tamtama");

  const perwiraCount = perwiraPersonnel.length;
  const bintaraCount = bintaraPersonnel.length;
  const tamtamaCount = tamtamaPersonnel.length;

  const perwiraPct = total > 0 ? Math.round((perwiraCount / total) * 100) : 0;
  const bintaraPct = total > 0 ? Math.round((bintaraCount / total) * 100) : 0;
  const tamtamaPct = total > 0 ? Math.round((tamtamaCount / total) * 100) : 0;

  // Breakdown Perwira
  const patiCount = perwiraPersonnel.filter((p) =>
    ["marsekal", "marsdya", "marsda", "marsma"].some((r) =>
      (p.PANGKAT || "").toLowerCase().includes(r)
    )
  ).length;
  const pamenCount = perwiraPersonnel.filter((p) =>
    ["kolonel", "letkol", "mayor", "kol", "may"].some((r) =>
      (p.PANGKAT || "").toLowerCase().includes(r)
    )
  ).length;
  const pamaCount = perwiraPersonnel.filter((p) =>
    ["kapten", "lettu", "letda", "kpt"].some((r) =>
      (p.PANGKAT || "").toLowerCase().includes(r)
    )
  ).length;

  // 4. Data for Rank Distribution Bar Chart (Standardized 22 Ranks in Official Order)
  const rankChartData = RANK_HIERARCHY.map((def) => {
    const matching = data.filter((p) => {
      const pDef = findRankDefinition(p.PANGKAT);
      return pDef && pDef.id === def.id;
    });
    return {
      name: def.code,
      fullName: def.fullName,
      Jumlah: matching.length,
      golongan: def.golongan,
      color: def.colorTheme.hex,
    };
  }).filter((item) => item.Jumlah > 0);

  // 5. Data for Education distribution (Hanya pendidikan formal umum DIKUMTI & gelar nama — kosong/#N/A tidak dihitung sebagai SMA)
  const eduCounts: { [key: string]: number } = { S3: 0, S2: 0, S1: 0, D3: 0, SMA: 0 };
  data.forEach((p) => {
    const rawDikumti = (p as any).DIKUMTI || (p as any).dikumti || p.PENDIDIKAN || "";
    const normDikumti = normalizeDikumti(rawDikumti);
    if (normDikumti.level) {
      eduCounts[normDikumti.level]++;
      return;
    }
    const fromNama = classifyAcademicQualification({ NAMA: p.NAMA });
    if (fromNama !== "SMA") {
      eduCounts[fromNama]++;
    }
  });

  const maxEduCount = Math.max(...Object.values(eduCounts), 1);
  const s1PlusCount = eduCounts.S1 + eduCounts.S2 + eduCounts.S3;
  const s1PlusPct = total > 0 ? Math.round((s1PlusCount / total) * 100) : 0;

  // 5. Dynamic UKP candidate calculations for sidebar block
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

  const eligibleUKP = data.filter((row: any) => {
    const isPati = ["marsma", "marsda", "marsdya", "marsekal"].some(r => (row.PANGKAT || "").toLowerCase().includes(r));
    if (isPati) return true; // Perwira Tinggi (Pati): UKP 0 tahun berdasarkan jabatan
    if (!row.UKP_ELIGIBLE_DATE) return false;
    const eligibleDate = new Date(row.UKP_ELIGIBLE_DATE);
    return eligibleDate <= targetUKPDate;
  });

  const waitingPrereq = eligibleUKP.filter((p) => {
    const rank = p.PANGKAT.toLowerCase();
    const dik = p.DIKBANG ? p.DIKBANG.toLowerCase() : "";
    
    // Perwira Rules
    if (rank === "kapten" && !dik.includes("sekkau") && !dik.includes("setingkat")) return true;
    if (rank === "mayor" && !dik.includes("seskoau")) return true;
    
    // Bintara Tinggi Rules (Sertu, Serka, Serma, Pelda, Peltu)
    const isBintaraTinggi = ["peltu", "pelda", "serma", "serka", "pembantu letnan", "sersan mayor", "sersan kepala"].some(r => rank.includes(r));
    if (isBintaraTinggi && !dik.includes("susbamen") && !dik.includes("setukba")) return true;
    
    // Tamtama Tinggi Rules (Kopda, Koptu, Kopka)
    const isTamtamaTinggi = ["kopka", "koptu", "kopda", "kopral"].some(r => rank.includes(r));
    if (isTamtamaTinggi && !dik.includes("susjurlata")) return true;
    
    return false;
  });

  const dataCompletenessPct = total > 0 ? Math.round(
    (data.filter(p => p.NRP && p.NAMA && p.TMT_PANGKAT && p.TGL_LAHIR).length / total) * 100
  ) : 88;

  return (
    <div className="space-y-4">
      {/* Metrics Grid (2x2) */}
      <div className="grid grid-cols-2 gap-3">
        {/* Metric 1: Total */}
        <div id="stat-total" className="theme-hud-panel border p-4 rounded-xl flex flex-col justify-between min-h-[112px] overflow-hidden">
          <div className="theme-panel-topline absolute inset-x-4 top-0 h-[1.5px] pointer-events-none" aria-hidden="true" />
          <div className="flex justify-between items-center gap-2">
            <span className="text-[14px] font-bold text-[var(--theme-text-secondary)]">Total</span>
            <Users className="w-5 h-5 text-[var(--theme-kpi-accent)] shrink-0" />
          </div>
          <div className="my-1">
            <div className="text-3xl font-extrabold theme-kpi-value leading-none tabular-nums">{total}</div>
            <p className="text-[13px] text-[var(--theme-text-secondary)] font-medium mt-1">
              Personel aktif
              {belumTerpetakan > 0 && (
                <span className="block text-[11px] text-amber-300/90 font-semibold tabular-nums mt-0.5">
                  Belum Terpetakan: {belumTerpetakan} ({belumTerpetakanPct}%)
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Metric 2: Radar */}
        <div id="stat-radar" className="theme-hud-panel border p-4 rounded-xl flex flex-col justify-between min-h-[112px] overflow-hidden">
          <div className="theme-panel-topline absolute inset-x-4 top-0 h-[1.5px] pointer-events-none" aria-hidden="true" />
          <div className="flex justify-between items-center gap-2">
            <span className="text-[14px] font-bold text-[var(--theme-text-secondary)]">Radar</span>
            <Radio className="w-5 h-5 text-orange-400 shrink-0" />
          </div>
          <div className="my-1">
            <div className="text-3xl font-extrabold text-orange-400 leading-none tabular-nums">{radar}</div>
            <p className="text-[13px] text-[var(--theme-text-secondary)] font-medium mt-1 tabular-nums">{radarPct}% kekuatan</p>
          </div>
          <div className="w-full h-1.5 bg-[var(--theme-inset-bg)] rounded-full overflow-hidden">
            <div className="h-full bg-orange-500 rounded-full" style={{ width: `${radarPct}%` }}></div>
          </div>
          {onSelectSatrad && (
            <button
              type="button"
              onClick={() => onSelectSatrad("Makosek I")}
              className="mt-2 min-h-[44px] px-2.5 border-t border-[var(--theme-card-border)] flex items-center justify-between text-[13px] font-bold text-[var(--theme-accent-soft-text)] hover:text-[var(--theme-text-primary)] cursor-pointer w-full"
              title="Buka Hirarki Organisasi Kosek"
            >
              <span>Hirarki Kosek</span>
              <ArrowRight className="w-4 h-4 text-[var(--theme-accent-soft-text)] shrink-0" />
            </button>
          )}
        </div>

        {/* Metric 3: Komunikasi */}
        <div id="stat-komunikasi" className="theme-hud-panel border p-4 rounded-xl flex flex-col justify-between min-h-[112px] overflow-hidden">
          <div className="theme-panel-topline absolute inset-x-4 top-0 h-[1.5px] pointer-events-none" aria-hidden="true" />
          <div className="flex justify-between items-center gap-2">
            <span className="text-[14px] font-bold text-[var(--theme-text-secondary)]">Komunikasi</span>
            <Server className="w-5 h-5 text-sky-400 shrink-0" />
          </div>
          <div className="my-1">
            <div className="text-3xl font-extrabold text-sky-400 leading-none tabular-nums">{komunikasi}</div>
            <p className="text-[13px] text-[var(--theme-text-secondary)] font-medium mt-1 tabular-nums">{komunikasiPct}% kekuatan</p>
          </div>
          <div className="w-full h-1.5 bg-[var(--theme-inset-bg)] rounded-full overflow-hidden">
            <div className="h-full bg-sky-500 rounded-full" style={{ width: `${komunikasiPct}%` }}></div>
          </div>
        </div>

        {/* Metric 4: Avionik */}
        <div id="stat-avionik" className="theme-hud-panel border p-4 rounded-xl flex flex-col justify-between min-h-[112px] overflow-hidden">
          <div className="theme-panel-topline absolute inset-x-4 top-0 h-[1.5px] pointer-events-none" aria-hidden="true" />
          <div className="flex justify-between items-center gap-2">
            <span className="text-[14px] font-bold text-[var(--theme-text-secondary)]">Avionik</span>
            <Cpu className="w-5 h-5 text-purple-400 shrink-0" />
          </div>
          <div className="my-1">
            <div className="text-3xl font-extrabold text-purple-400 leading-none tabular-nums">{avionik}</div>
            <p className="text-[13px] text-[var(--theme-text-secondary)] font-medium mt-1 tabular-nums">{avionikPct}% kekuatan</p>
          </div>
          <div className="w-full h-1.5 bg-[var(--theme-inset-bg)] rounded-full overflow-hidden">
            <div className="h-full bg-purple-500 rounded-full" style={{ width: `${avionikPct}%` }}></div>
          </div>
        </div>
      </div>

      {/* Sidebar Content Stack */}
      <div className="space-y-4">
        {/* Golongan Kepangkatan Card (Perwira, Bintara, Tamtama) */}
        <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Medal className="w-5 h-5 text-amber-400 shrink-0" />
              <h4 className="text-[16px] font-extrabold text-white">Golongan Kepangkatan</h4>
            </div>
            <span className="text-[13px] font-mono text-zinc-300">3 Golongan</span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-zinc-950 border border-amber-500/40 p-3 rounded-lg flex flex-col justify-between">
              <div className="text-[13px] font-bold text-amber-300">Perwira</div>
              <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{perwiraCount}</div>
              <div className="text-[13px] text-zinc-300 font-mono tabular-nums">{perwiraPct}%</div>
            </div>

            <div className="bg-zinc-950 border border-zinc-600 p-3 rounded-lg flex flex-col justify-between">
              <div className="text-[13px] font-bold text-zinc-200">Bintara</div>
              <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{bintaraCount}</div>
              <div className="text-[13px] text-zinc-300 font-mono tabular-nums">{bintaraPct}%</div>
            </div>

            <div className="bg-zinc-950 border border-red-500/40 p-3 rounded-lg flex flex-col justify-between">
              <div className="text-[13px] font-bold text-red-300">Tamtama</div>
              <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{tamtamaCount}</div>
              <div className="text-[13px] text-zinc-300 font-mono tabular-nums">{tamtamaPct}%</div>
            </div>
          </div>
        </div>

        {/* Quick Analysis Sidebar */}
        <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl shadow-sm space-y-3">
          <div className="border-b border-zinc-800 pb-2.5">
            <h3 className="text-[16px] font-extrabold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Analisis UKP Periode 10/04</span>
            </h3>
            <p className="text-[13px] text-zinc-300 mt-0.5">Kelayakan kenaikan pangkat otomatis.</p>
          </div>

          <div className="space-y-2.5 text-[15px]">
            <div className="flex justify-between items-center border-b border-zinc-800 pb-2">
              <span className="text-zinc-200">Kandidat Layak</span>
              <span className="font-extrabold text-white tabular-nums">{eligibleUKP.length} Personel</span>
            </div>
            <div className="flex justify-between items-center border-b border-zinc-800 pb-2">
              <span className="text-zinc-200">Belum Dikbang</span>
              <span className="font-extrabold text-amber-300 tabular-nums">{waitingPrereq.length} Personel</span>
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-[13px] text-zinc-300 font-semibold">
                <span>Kelengkapan Data</span>
                <span className="font-mono tabular-nums">{dataCompletenessPct}%</span>
              </div>
              <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${dataCompletenessPct}%` }}></div>
              </div>
            </div>
          </div>
        </div>

        {/* Pie Card */}
        <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl flex flex-col justify-between shadow-sm space-y-3">
          <div>
            <h4 className="text-[16px] font-extrabold text-white flex items-center gap-2">
              <Shield className="w-5 h-5 text-sky-400 shrink-0" />
              <span>Komposisi Sub Korps</span>
            </h4>
            <p className="text-[13px] text-zinc-300 mt-0.5">Perbandingan Radar, Komunikasi, Avionik.</p>
          </div>
          <div className="h-44 relative flex items-center justify-center">
            {subKorpsChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={subKorpsChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={68}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {subKorpsChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#18181b",
                      border: "1px solid #3f3f46",
                      borderRadius: "8px",
                      color: "#fff",
                      fontSize: "14px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-zinc-300 text-[15px]">Tidak ada data</div>
            )}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-extrabold text-white tabular-nums">{total}</span>
              <span className="text-[12px] text-zinc-300 font-semibold">Personel</span>
            </div>
          </div>
          <div className="flex justify-center flex-wrap gap-3 text-[13px] font-semibold text-zinc-200 border-t border-zinc-800 pt-3">
            {subKorpsChartData.map((item, index) => (
              <div key={index} className="flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: item.color }}></span>
                <span>{item.name} ({item.value})</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bar Chart: Rank Strength */}
        <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl flex flex-col justify-between shadow-sm space-y-3">
          <div>
            <h4 className="text-[16px] font-extrabold text-white flex items-center gap-2">
              <Shield className="w-5 h-5 text-sky-400 shrink-0" />
              <span>Distribusi Pangkat</span>
            </h4>
            <p className="text-[13px] text-zinc-300 mt-0.5">Sebaran strata kepangkatan TNI AU.</p>
          </div>
          <div className="h-52">
            {rankChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rankChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fill: "var(--theme-text-secondary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "var(--theme-text-secondary)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: "rgba(63, 63, 70, 0.35)" }}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const row = payload[0].payload;
                        return (
                          <div className="bg-zinc-950 border border-zinc-600 p-3 rounded-lg shadow-xl text-[14px] space-y-1">
                            <div className="font-bold text-white">{row.fullName}</div>
                            <div className="text-sky-300 font-extrabold tabular-nums">
                              {row.Jumlah} Personel · {row.golongan}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Bar dataKey="Jumlah" radius={[2, 2, 0, 0]} barSize={10}>
                    {rankChartData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.color}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-zinc-500 text-xs h-full flex items-center justify-center">Tidak ada data</div>
            )}
          </div>
          {/* Legend for Golongan Kepangkatan */}
          <div className="flex items-center justify-between text-[7px] border-t border-zinc-850 pt-1 flex-wrap gap-1.5">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 font-bold text-amber-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                Perwira (Emas)
              </span>
              <span className="flex items-center gap-1 font-bold text-zinc-200">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
                Bintara (Putih)
              </span>
              <span className="flex items-center gap-1 font-bold text-red-400">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                Tamtama (Merah)
              </span>
            </div>
            <span className="text-zinc-500 font-mono">22 Strata</span>
          </div>
        </div>

        {/* Education Breakdown (Bento Box) */}
        <div className="bg-zinc-900 border border-zinc-800 p-2.5 rounded-lg flex flex-col gap-1.5 shadow-sm">
          <div>
            <div className="text-[8px] font-bold text-zinc-500 uppercase tracking-wider mb-1">Kualifikasi Akademik (Ijazah Umum)</div>
            <div className="flex items-end justify-between gap-1">
              {Object.keys(eduCounts).map((edu) => {
                const count = eduCounts[edu];
                const heightPct = Math.max(8, Math.round((count / maxEduCount) * 100));
                return (
                  <div key={edu} className="flex flex-col items-center gap-0.5 flex-1">
                    <div className="w-full bg-zinc-800 rounded-t relative group flex items-end justify-center" style={{ height: "42px" }}>
                      {/* Hover count indicator */}
                      <span className="absolute -top-4 text-[7px] font-bold text-zinc-300 opacity-0 group-hover:opacity-100 transition-opacity bg-zinc-950 px-1 rounded border border-zinc-800">
                        {count}
                      </span>
                      <div
                        className={`w-full rounded-t transition-all duration-500 ${
                          edu === "S1" ? "bg-emerald-500" : "bg-zinc-600 group-hover:bg-zinc-500"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      ></div>
                    </div>
                    <span className="text-[7.5px] font-bold text-zinc-400">{edu}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="border-t border-zinc-800 pt-1.5 flex items-center justify-between">
            <div>
              <div className="text-[7px] text-zinc-500 uppercase tracking-widest font-bold">Kualifikasi Tertinggi</div>
              <p className="text-[8px] text-zinc-400 mt-0.2">Sarjana (S1+) ke atas.</p>
            </div>
            <div className="text-base font-black text-white">{s1PlusPct}% S1+</div>
          </div>
        </div>

        {/* Satuan Baru Plan Card */}
        {onNavigateToSatuanBaru && (
          <div
            onClick={onNavigateToSatuanBaru}
            className="bg-zinc-850 hover:bg-zinc-800 border border-emerald-500/30 hover:border-emerald-500/60 p-2 rounded-lg shadow-sm flex items-center justify-between group cursor-pointer transition-all"
          >
            <div>
              <div className="text-[7.5px] font-bold uppercase text-emerald-400 tracking-wider flex items-center gap-1">
                <ShieldAlert className="w-2.5 h-2.5 text-emerald-400" />
                <span>DSP Satuan Baru</span>
              </div>
              <div className="text-[11px] font-black text-white leading-tight mt-0.5">
                2.725 KEBUTUHAN LEK
              </div>
              <p className="text-[8px] text-zinc-400 mt-0.5">
                23 Satuan Baru (Radar, Avionik, Kom)
              </p>
            </div>
            <div className="p-1 bg-zinc-800 group-hover:bg-emerald-500 group-hover:text-zinc-950 text-zinc-400 rounded transition-colors">
              <ArrowRight className="w-3 h-3" />
            </div>
          </div>
        )}

        {/* Quick Print Callout Bento Card */}
        <div className="bg-emerald-600 p-2 rounded-lg shadow-sm flex items-center justify-between group cursor-pointer hover:bg-emerald-500 transition-colors">
          <div>
            <div className="text-[7.5px] font-bold uppercase text-emerald-100 tracking-widest">Cetak Dokumen Kekuatan</div>
            <div className="text-[11px] font-black text-white leading-tight mt-0.5">REKAP BULANAN</div>
            <p className="text-[7.5px] text-emerald-200 mt-0.5">Ekspor format standar militer.</p>
          </div>
          <div className="w-6 h-6 bg-emerald-700/50 rounded flex items-center justify-center text-white group-hover:scale-105 transition-transform">
            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"></path>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

