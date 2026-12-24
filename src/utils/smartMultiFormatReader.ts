import JSZip from "jszip";
import * as XLSX from "xlsx";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { LocalPersonnelRecord } from "./localHubDb";
import { COLLECTIONS } from "./vaultCollections";

if (typeof window !== "undefined" && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export async function extractDocxText(arrayBuffer: ArrayBuffer): Promise<string> {
  try {
    const zip = new JSZip();
    const contents = await zip.loadAsync(arrayBuffer);
    const docXml = contents.file("word/document.xml");
    if (!docXml) return "";
    const xmlText = await docXml.async("text");
    const matches = xmlText.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g);
    if (!matches) return "";
    const textParts = matches.map((m) =>
      m
        .replace(/<w:t[^>]*>([\s\S]*?)<\/w:t>/, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
    );
    return textParts.join(" ");
  } catch (err) {
    console.error("Gagal ekstrak Word .docx:", err);
    return "";
  }
}

export async function extractPdfTextUniversal(arrayBuffer: ArrayBuffer): Promise<{ text: string; isScanned: boolean; pageCount: number }> {
  try {
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;
    let fullText = "";
    let totalLen = 0;

    for (let i = 1; i <= pageCount; i++) {
      const page = await pdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const pageStrings = textContent.items.map((item: any) => item.str || "");
      const pageText = pageStrings.join(" ");
      fullText += `\n--- Halaman ${i} ---\n` + pageText;
      totalLen += pageText.trim().length;
    }
    await loadingTask.destroy?.();

    const isScanned = totalLen < 30 && pageCount > 0;
    return { text: fullText.trim(), isScanned, pageCount };
  } catch (err) {
    console.error("Gagal ekstrak PDF:", err);
    return { text: "", isScanned: true, pageCount: 0 };
  }
}

export async function parseMultiFormatFile(file: File): Promise<{
  fileType: string;
  extractedText: string;
  tabularRows: Record<string, any>[];
  headers: string[];
  isScanned: boolean;
}> {
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
    const workbook = XLSX.read(buffer, { type: "array" });
    const sheetName = workbook.SheetNames[0] || "Sheet1";
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });
    const headers = (matrix[0] || []).map((h) => String(h || "").trim());
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
    return {
      fileType: "Excel/CSV",
      extractedText: JSON.stringify(rows.slice(0, 20), null, 2),
      tabularRows: rows,
      headers,
      isScanned: false,
    };
  }

  if (name.endsWith(".docx")) {
    const text = await extractDocxText(buffer);
    return {
      fileType: "Word (.docx)",
      extractedText: text,
      tabularRows: [],
      headers: ["Paragraf Dokumen Word"],
      isScanned: false,
    };
  }

  if (name.endsWith(".pdf")) {
    const res = await extractPdfTextUniversal(buffer);
    return {
      fileType: "PDF",
      extractedText: res.text,
      tabularRows: [],
      headers: ["Teks PDF"],
      isScanned: res.isScanned,
    };
  }

  if (name.match(/\.(jpg|jpeg|png|webp)$/)) {
    return {
      fileType: "Gambar (OCR/AI Vision)",
      extractedText: "[File Gambar/Scan — Siap dianalisis dengan AI Vision atau input manual]",
      tabularRows: [],
      headers: ["Gambar / Scan"],
      isScanned: true,
    };
  }

  const text = await file.text();
  return {
    fileType: "Teks / Lainnya",
    extractedText: text,
    tabularRows: [],
    headers: ["Teks Mentah"],
    isScanned: false,
  };
}
