export const PPTX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export type PptxSaveMethod = "download" | "share";

interface CapacitorFilesystemPlugin {
  writeFile: (options: {
    path: string;
    data: string;
    directory: string;
    recursive?: boolean;
  }) => Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share: (options: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
  };
}

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function") return null;
  return cap;
}

function isAndroidWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /\bwv\b/i.test(ua) || (/Android/i.test(ua) && /Version\/\d+\.\d+/i.test(ua));
}

export function ensurePptxExtension(name: string, fallback: string): string {
  const trimmed = (name || fallback).trim();
  const base = trimmed.replace(/\.(zip|bin)$/i, "");
  return base.toLowerCase().endsWith(".pptx") ? base : `${base}.pptx`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function normalizePptxOutputToArrayBuffer(
  rawOutput: unknown
): Promise<ArrayBuffer> {
  if (rawOutput instanceof ArrayBuffer) return rawOutput;
  if (rawOutput instanceof Uint8Array) {
    const copy = new Uint8Array(rawOutput.byteLength);
    copy.set(rawOutput);
    return copy.buffer;
  }
  if (rawOutput instanceof Blob) {
    return rawOutput.arrayBuffer();
  }
  if (typeof rawOutput === "string") {
    const binary = atob(rawOutput);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }
  throw new Error("Keluaran file PowerPoint tidak dikenali.");
}

async function saveViaCapacitor(
  arrayBuffer: ArrayBuffer,
  filename: string,
  title: string,
  text: string
): Promise<boolean> {
  const cap = getCapacitor();
  if (!cap?.isNativePlatform?.()) return false;

  const filesystem = cap.Plugins?.Filesystem;
  if (!filesystem || typeof filesystem.writeFile !== "function") return false;

  const base64Data = arrayBufferToBase64(arrayBuffer);
  const share = cap.Plugins?.Share;
  const targetDirectory =
    share && typeof share.share === "function" ? "CACHE" : "DOCUMENTS";

  try {
    const writeRes = await filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: targetDirectory,
      recursive: true,
    });

    if (share && typeof share.share === "function" && writeRes?.uri) {
      await share.share({
        title,
        text,
        url: writeRes.uri,
        dialogTitle: "Simpan atau Bagikan Presentasi (.pptx)",
      });
    }
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    if (targetDirectory === "CACHE") {
      try {
        await filesystem.writeFile({
          path: filename,
          data: base64Data,
          directory: "DOCUMENTS",
          recursive: true,
        });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function savePptxArrayBuffer(
  arrayBuffer: ArrayBuffer,
  rawFilename: string,
  options: { title: string; text: string }
): Promise<PptxSaveMethod> {
  const filename = ensurePptxExtension(rawFilename, rawFilename);

  // 1. Android / Capacitor APK
  const savedNative = await saveViaCapacitor(
    arrayBuffer,
    filename,
    options.title,
    options.text
  );
  if (savedNative) {
    return "share";
  }

  // 2. Selalu bungkus ArrayBuffer ke Blob BARU dengan MIME type resmi PowerPoint
  const pptxBlob = new Blob([arrayBuffer], { type: PPTX_MIME_TYPE });

  const canTryWebShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    typeof File !== "undefined";

  // 3. Android WebView (non-Capacitor plugin): coba Web Share File .pptx
  if (isAndroidWebView() && canTryWebShare) {
    try {
      const pptxFile = new File([pptxBlob], filename, { type: PPTX_MIME_TYPE });
      if (navigator.canShare({ files: [pptxFile] })) {
        await navigator.share({
          files: [pptxFile],
          title: options.title,
          text: options.text,
        });
        return "share";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
    }
  }

  // 4. Browser web standar: <a download="...pptx"> dari Blob ber-MIME resmi PowerPoint
  try {
    const url = URL.createObjectURL(pptxBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.type = PPTX_MIME_TYPE;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 2000);
    return "download";
  } catch (downloadErr) {
    if (canTryWebShare) {
      const pptxFile = new File([pptxBlob], filename, { type: PPTX_MIME_TYPE });
      if (navigator.canShare({ files: [pptxFile] })) {
        await navigator.share({
          files: [pptxFile],
          title: options.title,
        });
        return "share";
      }
    }
    throw downloadErr;
  }
}
