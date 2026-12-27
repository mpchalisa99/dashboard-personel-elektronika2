import * as XLSX from "xlsx";

const PERSONNEL_HEADER_SIGNAL_REGEX =
  /\b(NRP|NO\s*NRP|NAMA|PERSONIL|PERSONEL|ANGGOTA|PANGKAT|PAGKAT|PKT|GOL|SATUAN|SAT|SATKER|KESATUAN|KOTAMA|TMT|TTL|TGL\s*LAHIR|TGLLAHIR|LAHIR|LHR|DIKUM|DIKUMTI|DIKMILTI|DIKBANG|DIKBANGUM|JABATAN|JAB|GOL\s*JAB|SUB\s*KORPS|PROFESI|ABITUREN|SUMBER|ASLMSK|LLS|JUR|JURUSAN|KEJURUAN|BIDANG|SEKKAU|SESKOAU|SESKO|LEMHANNAS|KORPS|KODE\s*PERS|UNIT|KURSUS)\b/i;

const KAPORLAP_HEADER_SIGNAL_REGEX =
  /\b(KAPORLAP|UKURAN\s*BAJU|UKURAN\s*KEMEJA|CELANA|SEPATU\s*PDL|SEPATU\s*PDH|LINGKAR\s*KEPALA|QTY\s*PDL|RANSEL|KAOS)\b/i;

const RECAP_ROW_REGEX =
  /^(TOTAL|JUMLAH|REKAP|REKAPITULASI|SUB\s*TOTAL|SUBTOTAL|GRAND\s*TOTAL|CATATAN|KETERANGAN|MENGETAHUI|KOMANDAN|KEPALA|A\.?\s*N\.?|DIBUAT|DISAHKAN)\b/i;

export function cleanHeaderToken(key: unknown): string {
  return String(key ?? "")
    .replace(/^[\uFEFF\u200B-\u200D\u2060]+/, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Membersihkan NRP dan memvalidasi pola wajib 5-6 digit angka (/^\d{5,6}$/).
 * Mengubah float ".0" (mis. 526451.0 -> "526451"), menghapus spasi, titik, strip, dan prefix "NRP".
 */
export function extractStrictSixDigitNrp(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let s = String(raw)
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, " ")
    .trim();
  if (!s) return "";
  // Tangani notasi ilmiah atau float .0 dari Excel (mis. 526451.0)
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return "";
    s = String(Math.trunc(raw));
  } else {
    s = s
      .replace(/^(?:NRP|NO\.?\s*NRP)\s*[:.\-]?\s*/i, "")
      .replace(/\.0+$/, "")
      .replace(/[\s.\-]+/g, "");
  }
  return /^\d{5,6}$/.test(s) ? s : "";
}

/**
 * Mendeteksi baris penomoran kolom seperti "1, 2, 3, 4, 5..."
 */
export function isColumnNumberingRow(row: any[]): boolean {
  if (!Array.isArray(row)) return false;
  const nonEmpty = row
    .map((c) => cleanHeaderToken(c))
    .filter(Boolean);
  if (nonEmpty.length < 3) return false;

  let smallIntCount = 0;
  let prevNum = -1;
  let sequentialHits = 0;

  for (const cell of nonEmpty) {
    const cleaned = cell.replace(/[.()\-]/g, "").trim();
    if (/^\d{1,2}$/.test(cleaned)) {
      const n = Number(cleaned);
      if (n >= 1 && n <= 60) {
        smallIntCount++;
        if (prevNum !== -1 && n === prevNum + 1) {
          sequentialHits++;
        }
        prevNum = n;
      }
    }
  }

  return smallIntCount / nonEmpty.length >= 0.7 && sequentialHits >= 2;
}

/**
 * Mendeteksi baris sub-header seperti "6 ANGKA | 16 DIGIT | SEKKAU2 | SESKOAU | SESKO TNI | LEMHANNAS"
 */
export function isSubHeaderRow(row: any[]): boolean {
  if (!Array.isArray(row)) return false;
  if (isColumnNumberingRow(row)) return true;

  const joined = row.map((c) => cleanHeaderToken(c).toUpperCase()).join(" ");
  if (/\b(6\s*ANGKA|16\s*DIGIT|SEKKAU2|SEKKAU|SESKOAU|SESKO\s*TNI|LEMHANNAS|LEMHANAS|PPRA)\b/.test(joined)) {
    // Pastikan bukan baris data personel asli (tidak mengandung NRP 5-6 digit + nama panjang)
    const hasStrictNrp = row.some((c) => extractStrictSixDigitNrp(c) !== "");
    if (!hasStrictNrp) return true;
  }
  return false;
}

/**
 * Mendeteksi baris rekap / total / tanda tangan di bagian bawah tabel.
 */
export function isRecapOrFooterRow(row: any[]): boolean {
  if (!Array.isArray(row)) return true;
  const nonEmpty = row.map((c) => cleanHeaderToken(c)).filter(Boolean);
  if (nonEmpty.length === 0) return true;

  const firstThree = nonEmpty.slice(0, 3);
  if (firstThree.some((cell) => RECAP_ROW_REGEX.test(cell))) {
    const hasValidNrp = row.some((c) => extractStrictSixDigitNrp(c) !== "");
    if (!hasValidNrp) return true;
  }
  return false;
}

export interface DetectedHeaderInfo {
  headerIdx: number;
  subHeaderIdx: number | null;
  dataStartIdx: number;
  skippedIntroRows: number;
  skippedNumberRows: number;
}

const RANK_HINT_IN_CELL_REGEX =
  /\b(marsdya|marsda|marsma|marsekal|kolonel|letkol|mayor|kapten|lettu|letda|peltu|pelda|serma|serka|sertu|serda|kopka|koptu|kopda|praka|pratu|prada)\b/i;

/**
 * Memindai baris 1-15 secara otonom untuk menemukan baris header asli berdasarkan kata kunci kolom
 * sekaligus memverifikasi apakah baris di bawahnya berisi data personel nyata (NRP/pangkat/tanggal).
 */
export function findHeaderAndSubheader(matrix: any[][]): DetectedHeaderInfo {
  let bestHeaderIdx = 0;
  let bestScore = -999;
  const scanLimit = Math.min(matrix.length, 15);

  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    if (isColumnNumberingRow(row)) continue;

    let score = 0;
    let keywordCells = 0;
    let nonEmptyCells = 0;
    let strictNrpInSelf = 0;

    for (const cell of row) {
      const s = cleanHeaderToken(cell).toUpperCase().replace(/[./\n_]+/g, " ").replace(/\s+/g, " ").trim();
      if (!s) continue;
      nonEmptyCells++;
      if (extractStrictSixDigitNrp(cell) !== "") strictNrpInSelf++;
      if (PERSONNEL_HEADER_SIGNAL_REGEX.test(s) || KAPORLAP_HEADER_SIGNAL_REGEX.test(s)) {
        score += 3;
        keywordCells++;
      }
      if (/^(NRP|NO\s*NRP|NAMA|NAMA\s*LENGKAP|PANGKAT|PKT|JABATAN|JAB|SATUAN|SAT|KOTAMA|DIKBANGUM|DIKMILTI|DIKUMTI|DIKUM|TMT\s*PKT|TMTPKT)$/.test(s)) {
        score += 5;
      }
    }

    // Baris judul dokumen tunggal (mis. "DAFTAR PERSONEL KORPS ELEKTRONIKA") tidak boleh menang atas baris header multi-kolom
    if (nonEmptyCells <= 2) score -= 12;
    else if (nonEmptyCells >= 4) score += 4;
    // Baris yang sudah berisi NRP data (bukan header) dikenakan penalti
    if (strictNrpInSelf >= 1) score -= 15;

    // Bonus jika baris memiliki >= 3 kolom header yang dikenali
    if (keywordCells >= 3) score += 6;

    // Lookahead ke 1-4 baris berikutnya untuk memverifikasi keberadaan baris data personel nyata
    let lookaheadNrpRows = 0;
    let lookaheadRankHits = 0;
    for (let next = i + 1; next <= Math.min(i + 4, matrix.length - 1); next++) {
      const nextRow = matrix[next];
      if (!Array.isArray(nextRow) || isColumnNumberingRow(nextRow) || isSubHeaderRow(nextRow)) continue;
      if (nextRow.some((c) => extractStrictSixDigitNrp(c) !== "")) lookaheadNrpRows++;
      if (nextRow.some((c) => RANK_HINT_IN_CELL_REGEX.test(cleanHeaderToken(c)))) lookaheadRankHits++;
    }
    score += Math.min(lookaheadNrpRows, 3) * 3 + Math.min(lookaheadRankHits, 2) * 2;

    if (score > bestScore) {
      bestScore = score;
      bestHeaderIdx = i;
    }
  }

  let subHeaderIdx: number | null = null;
  let dataStartIdx = bestHeaderIdx + 1;
  let skippedNumberRows = 0;

  // Periksa sampai 2 baris setelah header untuk sub-header dan/atau baris penomoran "1, 2, 3..."
  for (let offset = 1; offset <= 2; offset++) {
    const candidateIdx = bestHeaderIdx + offset;
    if (candidateIdx >= matrix.length) break;
    const candidateRow = matrix[candidateIdx];
    if (!Array.isArray(candidateRow)) {
      dataStartIdx = candidateIdx + 1;
      continue;
    }

    if (isColumnNumberingRow(candidateRow)) {
      skippedNumberRows++;
      dataStartIdx = candidateIdx + 1;
      continue;
    }

    if (subHeaderIdx === null && isSubHeaderRow(candidateRow)) {
      subHeaderIdx = candidateIdx;
      dataStartIdx = candidateIdx + 1;
      continue;
    }

    break;
  }

  return {
    headerIdx: bestHeaderIdx,
    subHeaderIdx,
    dataStartIdx,
    skippedIntroRows: bestHeaderIdx,
    skippedNumberRows,
  };
}

export interface ExcelMatrixParseResult {
  headers: string[];
  rows: Record<string, any>[];
  meta: {
    headerRowNumber: number;
    skippedRows: number;
    skippedNumberingRows: number;
    skippedRecapRows: number;
    totalRawDataRows: number;
  };
}

/**
 * Parser matriks Excel/CSV defensif:
 * - Deteksi header otomatis di baris 1-10
 * - Lewati sub-header, baris penomoran "1, 2, 3...", baris kosong, dan baris rekap/total
 * - Pisahkan kolom DIKBANGUM (SEKKAU2, SESKOAU, SESKO TNI, LEMHANNAS) secara eksplisit
 * - JANGAN PERNAH mengisi DIKUMTI/PENDIDIKAN dengan nilai dari DIKMILTI!
 */
export function parseExcelMatrixWithSubheaders(sheet: XLSX.WorkSheet): ExcelMatrixParseResult {
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "", raw: true });
  if (!matrix || matrix.length === 0) {
    return {
      headers: [],
      rows: [],
      meta: {
        headerRowNumber: 0,
        skippedRows: 0,
        skippedNumberingRows: 0,
        skippedRecapRows: 0,
        totalRawDataRows: 0,
      },
    };
  }

  const { headerIdx, subHeaderIdx, dataStartIdx, skippedNumberRows } = findHeaderAndSubheader(matrix);
  const rawHeaders = matrix[headerIdx] || [];
  const rawSubHeaders = subHeaderIdx !== null ? matrix[subHeaderIdx] || [] : [];

  const maxCols = Math.max(rawHeaders.length, rawSubHeaders.length);
  const headers: string[] = [];
  const seen = new Map<string, number>();

  let inDikbangumBlock = false;
  const dikbangColIndices: Array<{ idx: number; field: "SEKKAU" | "SESKOAU" | "SESKO_TNI" | "LEMHANNAS"; label: string }> = [];

  for (let c = 0; c < maxCols; c++) {
    const h = cleanHeaderToken(rawHeaders[c]);
    const sub = cleanHeaderToken(rawSubHeaders[c]);
    const hUpper = h.toUpperCase();
    const subUpper = sub.toUpperCase();

    if (hUpper.includes("DIKBANGUM")) {
      inDikbangumBlock = true;
    } else if (
      h &&
      !hUpper.startsWith("UNNAMED") &&
      !hUpper.startsWith("KOLOM_") &&
      !/(SEKKAU|SESKO|LEMHANNAS|LEMHANAS|PPRA)/i.test(subUpper)
    ) {
      inDikbangumBlock = false;
    }

    const combinedUpper = `${subUpper} ${hUpper}`;
    if (inDikbangumBlock || /(SEKKAU2?|SESKOAU|SESKO\s*TNI|SESKOTNI|LEMHANNAS|LEMHANAS|PPRA)/i.test(combinedUpper)) {
      const targetText = sub || h;
      if (/SEKKAU/i.test(targetText)) {
        dikbangColIndices.push({ idx: c, field: "SEKKAU", label: "Sekkau" });
      } else if (/SESKO\s*TNI|SESKOTNI/i.test(targetText)) {
        dikbangColIndices.push({ idx: c, field: "SESKO_TNI", label: "Sesko TNI" });
      } else if (/SESKOAU|\bSESKO\b/i.test(targetText)) {
        dikbangColIndices.push({ idx: c, field: "SESKOAU", label: "Seskoau" });
      } else if (/LEMHANNAS|LEMHANAS|PPRA/i.test(targetText)) {
        dikbangColIndices.push({ idx: c, field: "LEMHANNAS", label: "Lemhannas" });
      }
    }

    // Jika sub-header spesifik tersedia (mis. "SEKKAU2", "SESKO TNI", "NRP PANJANG"), utamakan sub-header agar tidak bentrok dengan header gabungan
    let colName = "";
    if (sub && (!h || hUpper.includes("DIKBANGUM") || /^NRP$/i.test(hUpper) || /^UNNAMED/.test(hUpper))) {
      colName = sub;
    } else {
      colName = h || sub || `KOLOM_${c + 1}`;
    }

    // Jaga agar kolom "NRP" utama tetap bernama "NRP" jika sub-header adalah "6 ANGKA"
    if (/^NRP$/i.test(hUpper) && /6\s*ANGKA/i.test(subUpper)) {
      colName = "NRP";
    } else if (/^NRP$/i.test(hUpper) && /16\s*DIGIT|PANJANG/i.test(subUpper)) {
      colName = "NRP PANJANG";
    }

    const count = seen.get(colName) || 0;
    seen.set(colName, count + 1);
    if (count > 0) colName = `${colName}_${count + 1}`;
    headers.push(colName);
  }

  const rows: Record<string, any>[] = [];
  let skippedRows = 0;
  let skippedNumberingRows = skippedNumberRows;
  let skippedRecapRows = 0;

  for (let r = dataStartIdx; r < matrix.length; r++) {
    const arr = matrix[r];
    if (!Array.isArray(arr)) {
      skippedRows++;
      continue;
    }

    if (isColumnNumberingRow(arr)) {
      skippedNumberingRows++;
      skippedRows++;
      continue;
    }

    if (isRecapOrFooterRow(arr)) {
      skippedRecapRows++;
      skippedRows++;
      continue;
    }

    let hasValue = false;
    const obj: Record<string, any> = {};

    for (let c = 0; c < headers.length; c++) {
      const val = arr[c] ?? "";
      if (val !== "" && val !== null && val !== undefined) hasValue = true;
      obj[headers[c]] = val;
    }

    if (!hasValue) {
      skippedRows++;
      continue;
    }

    // Simpan kolom pendidikan militer strategis (SEKKAU, SESKOAU, SESKO_TNI, LEMHANNAS) tanpa menyentuh DIKUMTI/PENDIDIKAN
    if (dikbangColIndices.length > 0) {
      for (const dCol of dikbangColIndices) {
        const rawVal = cleanHeaderToken(arr[dCol.idx]);
        if (rawVal && !obj[dCol.field]) {
          obj[dCol.field] = rawVal;
        }
      }
    }

    rows.push(obj);
  }

  return {
    headers,
    rows,
    meta: {
      headerRowNumber: headerIdx + 1,
      skippedRows,
      skippedNumberingRows,
      skippedRecapRows,
      totalRawDataRows: Math.max(0, matrix.length - dataStartIdx),
    },
  };
}
