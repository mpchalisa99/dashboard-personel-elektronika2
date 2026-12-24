import React, { useState } from "react";
import {
  FolderOpen,
  X,
  ExternalLink,
  Lock,
  Unlock,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  FileCode,
} from "lucide-react";
import * as XLSX from "xlsx";
import {
  decryptVaultPackage,
  DEFAULT_DRIVE_FOLDER_ID,
  getStoredDriveFolderId,
} from "../utils/googleDriveVault";
import {
  saveSnapshotToLocalDB,
  formatSyncError,
  type LocalPersonnelRecord,
  type LocalKaporlapRecord,
  type LocalRegulationDoc,
  type LocalAuditEntry,
} from "../utils/localHubDb";
import {
  normalizePersonnelList,
  normalizeKategoriByPangkat,
} from "../utils/personnelNormalizer";

interface DriveReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDataLoaded: (result: {
    personnel: LocalPersonnelRecord[];
    kaporlap: LocalKaporlapRecord[];
    regulations: LocalRegulationDoc[];
    summary: string;
  }) => void;
}

export default function DriveReaderModal({
  isOpen,
  onClose,
  onDataLoaded,
}: DriveReaderModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const folderId = getStoredDriveFolderId() || DEFAULT_DRIVE_FOLDER_ID;
  const driveUrl = `https://drive.google.com/drive/folders/${folderId}`;
  const isEncryptedFile = selectedFile?.name.toLowerCase().endsWith(".lekenc");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setSelectedFile(f);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleProcessFile = async () => {
    if (!selectedFile) {
      setErrorMsg("Pilih berkas dari Google Drive terlebih dahulu.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const fileNameLower = selectedFile.name.toLowerCase();

      // 1. Ekstraksi Brankas Terenkripsi (.lekenc)
      if (fileNameLower.endsWith(".lekenc")) {
        if (!passphrase.trim()) {
          throw new Error("Masukkan passphrase AES-256-GCM untuk membuka berkas .lekenc.");
        }

        const buffer = await selectedFile.arrayBuffer();
        const payload = await decryptVaultPackage(buffer, passphrase.trim());

        const cols = payload.collections || {};
        const personnel = (cols.personnel || cols.master_perwira_records || cols.master_bata_records || []) as LocalPersonnelRecord[];
        const kaporlap = (cols.kaporlap || []) as LocalKaporlapRecord[];
        const regulations = (cols.regulations || []) as LocalRegulationDoc[];
        const auditLog = (cols.audit_log || []) as LocalAuditEntry[];
        const meta = payload.meta || {
          revision: Date.now(),
          lastSyncedAt: new Date().toISOString(),
          lastUpdatedBy: "Drive Reader (.lekenc)",
        };

        await saveSnapshotToLocalDB({
          personnel,
          kaporlap,
          regulations,
          auditLog,
          revision: Number(meta.revision || Date.now()),
          syncedAt: String(meta.lastSyncedAt || new Date().toISOString()),
          lastUpdatedBy: "Drive Reader (.lekenc)",
        });

        // Passphrase langsung dibersihkan dari memori state
        setPassphrase("");
        setSelectedFile(null);

        const summary = `Berhasil memuat ${personnel.length} personel, ${kaporlap.length} Kaporlap, dan ${regulations.length} regulasi dari Google Drive.`;
        setSuccessMsg(summary);

        setTimeout(() => {
          onDataLoaded({
            personnel,
            kaporlap,
            regulations,
            summary,
          });
          onClose();
        }, 1200);
        return;
      }

      // 2. Ekstraksi Berkas Spreadsheet (Excel / CSV)
      if (
        fileNameLower.endsWith(".xlsx") ||
        fileNameLower.endsWith(".xls") ||
        fileNameLower.endsWith(".csv")
      ) {
        const buffer = await selectedFile.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const allRows: Record<string, any>[] = [];

        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName];
          if (!sheet) continue;

          // Baca matrix untuk mendeteksi baris header
          const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });
          if (!matrix || matrix.length === 0) continue;

          // Cari indeks baris header
          let headerIdx = 0;
          for (let i = 0; i < Math.min(matrix.length, 6); i++) {
            const rowStr = (matrix[i] || []).join(" ").toUpperCase();
            if (rowStr.includes("NRP") || rowStr.includes("NAMA") || rowStr.includes("PANGKAT")) {
              headerIdx = i;
              break;
            }
          }

          // Cek subheader (misal baris di bawah header berisi "6 ANGKA", "SEKKAU2", dll)
          let dataStartIdx = headerIdx + 1;
          if (dataStartIdx < matrix.length) {
            const nextRowStr = (matrix[dataStartIdx] || []).join(" ").toUpperCase();
            if (
              nextRowStr.includes("6 ANGKA") ||
              nextRowStr.includes("SEKKAU") ||
              nextRowStr.includes("SESKOAU")
            ) {
              dataStartIdx += 1;
            }
          }

          const rawHeaderRow = matrix[headerIdx] || [];
          const headers: string[] = [];
          const seen = new Map<string, number>();

          rawHeaderRow.forEach((cell: any, idx: number) => {
            let base = String(cell ?? "").trim().toUpperCase();
            if (!base) base = `KOLOM_${idx + 1}`;
            const count = seen.get(base) || 0;
            seen.set(base, count + 1);
            headers.push(count > 0 ? `${base}_${count + 1}` : base);
          });

          for (let r = dataStartIdx; r < matrix.length; r++) {
            const arr = matrix[r];
            if (!Array.isArray(arr)) continue;
            let hasVal = false;
            const obj: Record<string, any> = {};
            for (let c = 0; c < headers.length; c++) {
              const val = arr[c] ?? "";
              if (val !== "" && val !== null && val !== undefined) hasVal = true;
              obj[headers[c]] = val;
            }
            if (hasVal) {
              allRows.push(obj);
            }
          }
        }

        if (allRows.length === 0) {
          throw new Error("Tidak ada data personel yang dapat dibaca dari file ini. Pastikan file memiliki kolom NRP dan NAMA.");
        }

        const normalized = normalizePersonnelList(allRows, {
          sourceLabel: selectedFile.name,
        }) as LocalPersonnelRecord[];

        await saveSnapshotToLocalDB({
          personnel: normalized,
          kaporlap: [],
          regulations: [],
          revision: Date.now(),
          syncedAt: new Date().toISOString(),
          lastUpdatedBy: `Drive Reader (${selectedFile.name})`,
        });

        const summary = `Berhasil memuat ${normalized.length} personel dari Google Drive.`;
        setSuccessMsg(summary);

        setTimeout(() => {
          onDataLoaded({
            personnel: normalized,
            kaporlap: [],
            regulations: [],
            summary,
          });
          onClose();
        }, 1200);
        return;
      }

      // 3. Ekstraksi Berkas JSON Backup
      if (fileNameLower.endsWith(".json")) {
        const text = await selectedFile.text();
        const parsed = JSON.parse(text);
        const personnel = Array.isArray(parsed)
          ? (parsed as LocalPersonnelRecord[])
          : Array.isArray(parsed?.personnel)
          ? (parsed.personnel as LocalPersonnelRecord[])
          : Array.isArray(parsed?.data)
          ? (parsed.data as LocalPersonnelRecord[])
          : [];

        if (personnel.length === 0) {
          throw new Error("File JSON tidak berisi daftar personel yang valid.");
        }

        const kaporlap = Array.isArray(parsed?.kaporlap) ? (parsed.kaporlap as LocalKaporlapRecord[]) : [];
        const regulations = Array.isArray(parsed?.regulations) ? (parsed.regulations as LocalRegulationDoc[]) : [];

        await saveSnapshotToLocalDB({
          personnel,
          kaporlap,
          regulations,
          revision: Date.now(),
          syncedAt: new Date().toISOString(),
          lastUpdatedBy: "Drive Reader (JSON)",
        });

        const summary = `Berhasil memuat ${personnel.length} personel dari file JSON.`;
        setSuccessMsg(summary);

        setTimeout(() => {
          onDataLoaded({
            personnel,
            kaporlap,
            regulations,
            summary,
          });
          onClose();
        }, 1200);
        return;
      }

      throw new Error("Format file tidak didukung. Gunakan .lekenc, .xlsx, .xls, .csv, atau .json.");
    } catch (err) {
      setErrorMsg(formatSyncError(err, "Gagal memproses berkas."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-reader-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-hidden flex flex-col rounded-3xl border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4 bg-zinc-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/20 border border-sky-500/40 text-sky-400 flex items-center justify-center shrink-0">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 id="drive-reader-title" className="text-[17px] sm:text-[18px] font-extrabold text-white truncate">
                Tarik Data dari Google Drive
              </h2>
              <p className="text-[13px] text-zinc-300 truncate">
                Folder Resmi Diskomlekau · Super Ringan (0 Lag)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela"
            className="min-h-[46px] min-w-[46px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Card Link Google Drive Resmi */}
          <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                  Folder Sumber Utama
                </span>
                <div className="text-[14px] font-bold text-white font-mono break-all">
                  {folderId}
                </div>
              </div>
              <a
                href={driveUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[13px] font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-md cursor-pointer"
              >
                <span>Buka Drive</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
            <p className="text-[12.5px] text-zinc-300 leading-snug">
              Buka folder Google Drive di atas untuk mengunduh berkas Master terbaru (<code className="text-sky-300 font-mono">.lekenc</code>, <code className="text-sky-300 font-mono">.xlsx</code>, atau <code className="text-sky-300 font-mono">.csv</code>).
            </p>
          </div>

          {/* Form Pemilihan File */}
          <div className="space-y-3">
            <label className="block text-[14px] font-bold text-white">
              Pilih Berkas yang Telah Diunduh:
            </label>
            <div className="relative border-2 border-dashed border-zinc-700 hover:border-sky-500/70 rounded-2xl p-5 text-center bg-zinc-950/60 transition-colors">
              <input
                id="drive-reader-file-input"
                type="file"
                accept=".lekenc,.xlsx,.xls,.csv,.json"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="w-12 h-12 rounded-xl bg-zinc-800 text-sky-400 flex items-center justify-center">
                  {selectedFile ? <FileSpreadsheet className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
                </div>
                {selectedFile ? (
                  <div>
                    <div className="text-[15px] font-extrabold text-emerald-300">
                      {selectedFile.name}
                    </div>
                    <div className="text-[12px] text-zinc-400">
                      {(selectedFile.size / 1024).toFixed(1)} KB · Klik untuk mengganti
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-[14px] font-bold text-zinc-200">
                      Sentuh untuk memilih berkas dari HP / Drive
                    </div>
                    <div className="text-[12px] text-zinc-400 mt-0.5">
                      Mendukung .lekenc (Brankas AES), .xlsx, .xls, .csv, atau .json
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Input Passphrase khusus .lekenc */}
          {isEncryptedFile && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2.5 animate-fade-in">
              <div className="flex items-center gap-2 text-amber-300 text-[14px] font-extrabold">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Passphrase Brankas AES-256-GCM</span>
              </div>
              <p className="text-[12.5px] text-zinc-300">
                Berkas <strong className="text-amber-200">.lekenc</strong> diamankan dengan enkripsi client-side. Masukkan passphrase untuk membuka (hanya diproses di memori, tidak pernah disimpan).
              </p>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Masukkan passphrase rahasia"
                autoComplete="off"
                className="w-full min-h-[46px] rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}

          {/* Pesan Sukses / Error */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-[14px] text-rose-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/50 bg-emerald-950/40 px-4 py-3 text-[14px] text-emerald-200">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Tombol Aksi */}
          <button
            type="button"
            disabled={busy || !selectedFile}
            onClick={handleProcessFile}
            className="w-full min-h-[52px] rounded-2xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-[15px] flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-transform active:scale-98"
          >
            {busy ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                <span>Memproses Data Google Drive...</span>
              </>
            ) : isEncryptedFile ? (
              <>
                <Unlock className="w-5 h-5" />
                <span>Dekripsi &amp; Tampilkan Data (.lekenc)</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-5 h-5" />
                <span>Muat Data ke Memori HP (Paginasi 25)</span>
              </>
            )}
          </button>

          <div className="flex items-center justify-center gap-2 pt-1 text-[12px] text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Penyimpanan lokal sementara (IndexedDB) · Tanpa background sync berat.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
