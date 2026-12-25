import React, { useMemo, useState } from "react";
import { Building2, Layers, Radio, ArrowRight, Shield } from "lucide-react";
import { Personnel } from "../mockData";
import { SATRAD_LIST, isPersonnelInUnit } from "../utils/satradOrgParser";
import { filterKosekPersonnel } from "../utils/kosekOrgParser";
import BaganSatrad from "./BaganSatrad";
import BaganKosekUnit from "./BaganKosekUnit";
import SatuanBaruTable from "./SatuanBaruTable";

interface OrganisasiSatradViewProps {
  allPersonnel: Personnel[];
  onOpenBaganValidasi: () => void;
  onFilterPersonnelBySatrad: (satrad: string) => void;
  onFilterPersonnelByKosekUnit: (unit: string) => void;
  onFilterPersonnelByKotama: (kotama: string) => void;
  initialSubView?: "satrad" | "satuan_baru";
}

const KOTAMA_LIST = [
  "Koopudnas",
  "Korpasgat",
  "Kodiklatau",
  "Koharmatau",
  "Mabesau",
  "Luar Formasi",
];

export default function OrganisasiSatradView({
  allPersonnel,
  onOpenBaganValidasi,
  onFilterPersonnelBySatrad,
  onFilterPersonnelByKosekUnit,
  onFilterPersonnelByKotama,
  initialSubView = "satrad",
}: OrganisasiSatradViewProps) {
  const [subView, setSubView] = useState<"satrad" | "satuan_baru">(initialSubView);
  const [selectedSatrad, setSelectedSatrad] = useState<string | null>(null);
  const [selectedKosekUnit, setSelectedKosekUnit] = useState<string | null>(null);

  const kotamaCounts = useMemo(() => {
    const map = new Map<string, number>();
    allPersonnel.forEach((p) => {
      if (p.KOTAMA) map.set(p.KOTAMA, (map.get(p.KOTAMA) || 0) + 1);
    });
    return KOTAMA_LIST.map((name) => ({ name, count: map.get(name) || 0 })).filter(
      (x) => x.count > 0 || x.name !== "Luar Formasi"
    );
  }, [allPersonnel]);

  const kosekGroups = useMemo(() => {
    return ["I", "II", "III", "IV"].map((num) => {
      const satrads = SATRAD_LIST.filter((s) => s.kosek === `Kosek ${num}`).map((s) => ({
        ...s,
        count: allPersonnel.filter((p) => isPersonnelInUnit(s.name, p)).length,
      }));
      const makosekCount = filterKosekPersonnel(num, "makosek", allPersonnel).length;
      const posekCount = filterKosekPersonnel(num, "posek", allPersonnel).length;
      const totalSatradCount = satrads.reduce((acc, s) => acc + s.count, 0);
      return {
        num,
        label: `Kosek ${num}`,
        satrads,
        makosekCount,
        posekCount,
        total: totalSatradCount + makosekCount + posekCount,
      };
    });
  }, [allPersonnel]);

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Unified sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="org-subtab-satrad"
            type="button"
            onClick={() => setSubView("satrad")}
            className={`min-h-[42px] px-3.5 text-[13.5px] font-bold flex items-center gap-2 cursor-pointer ${
              subView === "satrad" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span>Satrad, Makosek &amp; Posek (Kosek I–IV)</span>
          </button>

          <button
            id="org-subtab-satuan-baru"
            type="button"
            onClick={() => setSubView("satuan_baru")}
            className={`min-h-[42px] px-3.5 text-[13.5px] font-bold flex items-center gap-2 cursor-pointer ${
              subView === "satuan_baru" ? "btn-level-2-active" : "btn-level-2-inactive"
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span>Satuan Baru (23) · DSP 2.725</span>
          </button>
        </div>

        <button
          id="org-open-bagan-perpres"
          type="button"
          onClick={onOpenBaganValidasi}
          className="min-h-[42px] px-4 btn-level-1 flex items-center gap-2 text-[13.5px] font-bold cursor-pointer"
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span>Bagan Organisasi (Perpres 84/2025)</span>
        </button>
      </div>

      {subView === "satuan_baru" ? (
        <SatuanBaruTable />
      ) : (
        <div className="space-y-4">
          {/* Kotama Quick Access */}
          <section className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                <h2 className="text-[15px] font-extrabold text-[var(--theme-text-primary)]">
                  Kotama TNI AU
                </h2>
              </div>
              <span className="text-[12px] text-[var(--theme-text-muted)]">
                Klik Kotama untuk memfilter tabel personel
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {kotamaCounts.map((k) => (
                <button
                  key={k.name}
                  type="button"
                  onClick={() => onFilterPersonnelByKotama(k.name)}
                  className="p-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-left cursor-pointer transition-colors group"
                >
                  <div className="text-[12px] font-bold text-[var(--theme-text-secondary)] truncate">
                    {k.name}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1">
                    <span className="text-lg font-black tabular-nums text-[var(--theme-text-primary)]">
                      {k.count.toLocaleString("id-ID")}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--theme-text-muted)] group-hover:text-[var(--theme-accent-soft-text)] transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Kosek I-IV & Satrad Grid */}
          <section className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
                <h2 className="text-[15px] font-extrabold text-[var(--theme-text-primary)]">
                  Akses Cepat Satrad, Makosek &amp; Posek
                </h2>
              </div>
              <span className="text-[12px] text-[var(--theme-text-muted)]">
                Pilih satuan untuk melihat bagan organisasi atau buka daftar personelnya
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {kosekGroups.map((group) => (
                <div
                  key={group.label}
                  className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] p-3 space-y-2.5 flex flex-col"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--theme-card-border)]/80">
                    <span className="text-[13.5px] font-extrabold text-[var(--theme-text-primary)]">
                      {group.label}
                    </span>
                    <span className="text-[11.5px] font-bold tabular-nums text-[var(--theme-accent-soft-text)]">
                      {group.total.toLocaleString("id-ID")} Pers
                    </span>
                  </div>

                  {/* Makosek & Posek */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSatrad(null);
                        setSelectedKosekUnit(`Makosek ${group.num}`);
                      }}
                      className={`px-2.5 py-2 rounded-lg text-[12px] font-bold border text-left cursor-pointer flex items-center justify-between gap-1 ${
                        selectedKosekUnit === `Makosek ${group.num}`
                          ? "btn-level-2-active"
                          : "border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)]"
                      }`}
                    >
                      <span className="truncate">Makosek {group.num}</span>
                      <span className="tabular-nums text-[11px] opacity-80">{group.makosekCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSatrad(null);
                        setSelectedKosekUnit(`Posek ${group.num}`);
                      }}
                      className={`px-2.5 py-2 rounded-lg text-[12px] font-bold border text-left cursor-pointer flex items-center justify-between gap-1 ${
                        selectedKosekUnit === `Posek ${group.num}`
                          ? "btn-level-2-active"
                          : "border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)]"
                      }`}
                    >
                      <span className="truncate">Posek {group.num}</span>
                      <span className="tabular-nums text-[11px] opacity-80">{group.posekCount}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSatrad(null);
                      setSelectedKosekUnit(`Makosek & Posek Kosek ${group.num}`);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-[11.5px] font-bold border text-left cursor-pointer flex items-center justify-between gap-1 ${
                      selectedKosekUnit === `Makosek & Posek Kosek ${group.num}`
                        ? "btn-level-2-active"
                        : "border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-secondary)]"
                    }`}
                  >
                    <span className="truncate">Makosek &amp; Posek {group.num}</span>
                    <span className="tabular-nums text-[10.5px] opacity-75">
                      {group.makosekCount + group.posekCount}
                    </span>
                  </button>

                  {/* Satrad chips */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {group.satrads.map((sat) => {
                      const active = selectedSatrad === sat.name;
                      return (
                        <button
                          key={sat.name}
                          type="button"
                          onClick={() => {
                            setSelectedKosekUnit(null);
                            setSelectedSatrad(sat.name);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? "btn-level-2-active"
                              : "border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                          }`}
                        >
                          <span>{sat.name.replace("Satrad ", "")}</span>
                          <span className="tabular-nums text-[10.5px] opacity-75">{sat.count}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Active Satrad Bagan */}
          {selectedSatrad && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h3 className="text-[14px] font-extrabold text-[var(--theme-text-primary)]">
                  Bagan &amp; Personel {selectedSatrad}
                </h3>
                <button
                  type="button"
                  onClick={() => onFilterPersonnelBySatrad(selectedSatrad)}
                  className="min-h-[38px] px-3 btn-level-1 text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Buka di Tabel Personel</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <BaganSatrad
                satradName={selectedSatrad}
                allPersonnel={allPersonnel}
                onSelectSatrad={(s) => setSelectedSatrad(s)}
                onClose={() => setSelectedSatrad(null)}
              />
            </div>
          )}

          {/* Active Kosek Unit Bagan */}
          {selectedKosekUnit && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <h3 className="text-[14px] font-extrabold text-[var(--theme-text-primary)]">
                  Bagan &amp; Personel {selectedKosekUnit}
                </h3>
                <button
                  type="button"
                  onClick={() => onFilterPersonnelByKosekUnit(selectedKosekUnit)}
                  className="min-h-[38px] px-3 btn-level-1 text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Buka di Tabel Personel</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <BaganKosekUnit
                unitName={selectedKosekUnit}
                allPersonnel={allPersonnel}
                onClose={() => setSelectedKosekUnit(null)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
