export type DashboardTheme =
  | "navy"
  | "biru-laut"
  | "biru-putih"
  | "army"
  | "black"
  | "snow";

export const THEME_STORAGE_KEY = "diskomlekau_theme";
export const DEFAULT_THEME: DashboardTheme = "navy";

export interface ThemeOption {
  id: DashboardTheme;
  label: string;
  shortLabel: string;
  description: string;
  swatchBg: string;
  swatchCard: string;
  swatchAccent: string;
  themeColor: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: "navy",
    label: "Navy TNI AU",
    shortLabel: "Navy TNI AU",
    description: "Biru dongker dirgantara & biru langit",
    swatchBg: "#0A2A52",
    swatchCard: "#1E5AA8",
    swatchAccent: "#0EA5E9",
    themeColor: "#071E3B",
  },
  {
    id: "biru-laut",
    label: "Biru Laut",
    shortLabel: "Biru Laut",
    description: "Biru samudra gelap, modern & aksen cyan",
    swatchBg: "#0C1625",
    swatchCard: "#142235",
    swatchAccent: "#0EA5E9",
    themeColor: "#0C1625",
  },
  {
    id: "biru-putih",
    label: "Biru Putih",
    shortLabel: "Biru Putih",
    description: "Header biru navy tegas & kanvas putih bersih",
    swatchBg: "#0F2A5C",
    swatchCard: "#FFFFFF",
    swatchAccent: "#1D4ED8",
    themeColor: "#0F2A5C",
  },
  {
    id: "army",
    label: "Army Green",
    shortLabel: "Army Green",
    description: "Hijau zaitun militer & sage taktis",
    swatchBg: "#1F2A1E",
    swatchCard: "#2A3828",
    swatchAccent: "#6B8E5E",
    themeColor: "#151D14",
  },
  {
    id: "black",
    label: "Black Tactical",
    shortLabel: "Black Tactical",
    description: "Hitam obsidian, gunmetal & amber HUD",
    swatchBg: "#0B0D10",
    swatchCard: "#161A20",
    swatchAccent: "#F59E0B",
    themeColor: "#0B0D10",
  },
  {
    id: "snow",
    label: "White Snow",
    shortLabel: "White Snow",
    description: "Putih salju cerah, bersih & nyaman di mata",
    swatchBg: "#F8FAFC",
    swatchCard: "#E2E8F0",
    swatchAccent: "#0284C7",
    themeColor: "#F8FAFC",
  },
];

export function isDashboardTheme(value: unknown): value is DashboardTheme {
  return (
    value === "navy" ||
    value === "biru-laut" ||
    value === "biru-putih" ||
    value === "army" ||
    value === "black" ||
    value === "snow"
  );
}

export function getStoredTheme(): DashboardTheme {
  try {
    if (typeof window === "undefined") return DEFAULT_THEME;
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isDashboardTheme(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: DashboardTheme): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
  const option = THEME_OPTIONS.find((item) => item.id === theme) || THEME_OPTIONS[0];
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", option.themeColor);
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // abaikan bila storage dibatasi
  }
}
