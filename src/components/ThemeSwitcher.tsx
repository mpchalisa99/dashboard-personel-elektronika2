import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Palette } from "lucide-react";
import { DashboardTheme, THEME_OPTIONS } from "../utils/theme";

interface ThemeSwitcherProps {
  theme: DashboardTheme;
  onChangeTheme: (next: DashboardTheme) => void;
}

export default function ThemeSwitcher({ theme, onChangeTheme }: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeOption = THEME_OPTIONS.find((opt) => opt.id === theme) || THEME_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id="btn-theme-switcher"
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Pilih tema tampilan (saat ini ${activeOption.label})`}
        className="min-h-[48px] sm:min-h-[52px] px-3.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-inset-bg)] hover:border-[var(--theme-accent-border)] text-[var(--theme-text-primary)] flex items-center gap-2 text-[14px] sm:text-[15px] font-bold cursor-pointer whitespace-nowrap shrink-0"
      >
        <Palette className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
        <span
          className="w-3 h-3 rounded-full shrink-0 border border-[var(--theme-card-border)]"
          style={{ backgroundColor: activeOption.swatchAccent }}
          aria-hidden="true"
        />
        <span className="whitespace-nowrap">{activeOption.shortLabel}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Pilihan tema dashboard"
          className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] z-50 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-header-bg)] p-2 shadow-2xl space-y-1 animate-fade-in"
        >
          <div className="px-2.5 py-1.5 text-[12px] font-bold text-[var(--theme-text-secondary)]">
            Pilih Tema Tampilan
          </div>
          {THEME_OPTIONS.map((opt) => {
            const isActive = opt.id === theme;
            return (
              <button
                key={opt.id}
                id={`btn-theme-option-${opt.id}`}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  onChangeTheme(opt.id);
                  setOpen(false);
                }}
                className={`w-full min-h-[52px] px-3 py-2 rounded-lg text-left flex items-center gap-3 cursor-pointer border transition-colors ${
                  isActive
                    ? "border-[var(--theme-accent-border)] bg-[var(--theme-accent-soft)] text-[var(--theme-text-primary)]"
                    : "border-transparent hover:bg-[var(--theme-inset-bg)] text-[var(--theme-text-primary)]"
                }`}
              >
                <span
                  className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center border border-[var(--theme-card-border)]"
                  style={{
                    background: `linear-gradient(135deg, ${opt.swatchBg} 0%, ${opt.swatchCard} 60%, ${opt.swatchAccent} 100%)`,
                  }}
                  aria-hidden="true"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-extrabold leading-tight truncate">
                    {opt.label}
                  </div>
                  <div className="text-[12px] text-[var(--theme-text-secondary)] leading-tight mt-0.5 truncate">
                    {opt.description}
                  </div>
                </div>
                {isActive && (
                  <Check className="w-4 h-4 shrink-0 text-[var(--theme-accent-soft-text)]" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
