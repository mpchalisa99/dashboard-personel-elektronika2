export type SyncConfigSource =
  | "custom"
  | "env"
  | "window_config"
  | "same_origin_auto"
  | "local_only";

export interface SyncEndpointConfig {
  mode: "auto" | "custom" | "local_only";
  baseUrl: string;
  source: SyncConfigSource;
  envConfiguredUrl: string;
  updatedAt?: string;
}

const STORAGE_KEY = "diskomlekau_sync_endpoint_config";

interface StoredSyncConfig {
  mode: "custom" | "local_only";
  baseUrl: string;
  updatedAt: string;
}

export function normalizeSyncBaseUrl(raw?: string | null): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower === "local" || lower === "none" || lower === "disabled" || lower === "off") {
    return "";
  }
  let clean = trimmed.replace(/\/+$/, "");
  clean = clean.replace(/\/api\/hub$/i, "").replace(/\/api$/i, "");
  return clean;
}

function isLocalKeyword(raw?: string | null): boolean {
  const lower = String(raw ?? "").trim().toLowerCase();
  return lower === "local" || lower === "none" || lower === "disabled" || lower === "off";
}

export function getEnvSyncConfigRaw(): string {
  const envUrl =
    (typeof import.meta !== "undefined" &&
      (import.meta as any).env &&
      ((import.meta as any).env.VITE_SYNC_SERVER_URL ||
        (import.meta as any).env.VITE_HUB_SYNC_URL)) ||
    "";
  if (String(envUrl).trim()) return String(envUrl).trim();

  if (typeof window !== "undefined") {
    const winCfg = (window as any).__DISKOMLEKAU_CONFIG__?.syncServerUrl ||
      (window as any).__DISKOMLEKAU_SYNC_URL__ ||
      "";
    if (String(winCfg).trim()) return String(winCfg).trim();
  }
  return "";
}

export function getSyncEndpointConfig(): SyncEndpointConfig {
  const envRaw = getEnvSyncConfigRaw();
  const envUrl = normalizeSyncBaseUrl(envRaw);

  if (typeof window !== "undefined") {
    try {
      const savedRaw = localStorage.getItem(STORAGE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as StoredSyncConfig;
        if (parsed?.mode === "local_only") {
          return {
            mode: "local_only",
            baseUrl: "",
            source: "local_only",
            envConfiguredUrl: envUrl,
            updatedAt: parsed.updatedAt,
          };
        }
        if (parsed?.mode === "custom" && parsed.baseUrl) {
          return {
            mode: "custom",
            baseUrl: normalizeSyncBaseUrl(parsed.baseUrl),
            source: "custom",
            envConfiguredUrl: envUrl,
            updatedAt: parsed.updatedAt,
          };
        }
      }
    } catch {
      // abaikan storage error
    }
  }

  if (isLocalKeyword(envRaw)) {
    return {
      mode: "local_only",
      baseUrl: "",
      source: "local_only",
      envConfiguredUrl: "",
    };
  }

  if (envUrl) {
    const fromWindow =
      typeof import.meta === "undefined" ||
      !(import.meta as any).env?.VITE_SYNC_SERVER_URL;
    return {
      mode: "custom",
      baseUrl: envUrl,
      source: fromWindow ? "window_config" : "env",
      envConfiguredUrl: envUrl,
    };
  }

  return {
    mode: "auto",
    baseUrl: "",
    source: "same_origin_auto",
    envConfiguredUrl: "",
  };
}

export function validateSyncEndpointUrl(input: string): {
  ok: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    return { ok: false, error: "Masukkan URL server sinkronisasi (mis. https://hub.satuan.mil.id)." };
  }
  if (trimmed.startsWith("/")) {
    return { ok: true, normalized: normalizeSyncBaseUrl(trimmed) };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false, error: "URL harus menggunakan protokol https:// atau http://." };
    }
    return { ok: true, normalized: normalizeSyncBaseUrl(parsed.toString()) };
  } catch {
    return { ok: false, error: "Format URL endpoint tidak valid. Contoh: https://sync.domain.id" };
  }
}

export function saveCustomSyncEndpoint(inputUrl: string): {
  ok: boolean;
  config?: SyncEndpointConfig;
  error?: string;
} {
  const check = validateSyncEndpointUrl(inputUrl);
  if (!check.ok || check.normalized === undefined) {
    return { ok: false, error: check.error || "URL tidak valid." };
  }
  const payload: StoredSyncConfig = {
    mode: "custom",
    baseUrl: check.normalized,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // abaikan
  }
  return { ok: true, config: getSyncEndpointConfig() };
}

export function setLocalOnlySyncMode(): SyncEndpointConfig {
  const payload: StoredSyncConfig = {
    mode: "local_only",
    baseUrl: "",
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // abaikan
  }
  return getSyncEndpointConfig();
}

export function resetSyncEndpointConfig(): SyncEndpointConfig {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // abaikan
  }
  return getSyncEndpointConfig();
}

export function buildSyncApiUrl(apiPath: string): string {
  const pathNormalized = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const cfg = getSyncEndpointConfig();
  if (!cfg.baseUrl) return pathNormalized;
  return `${cfg.baseUrl}${pathNormalized}`;
}

export function isEndpointUnavailableResponse(res: Response, isJson: boolean): boolean {
  return res.status === 404 || res.status === 405 || res.status === 501 || (res.ok && !isJson);
}
