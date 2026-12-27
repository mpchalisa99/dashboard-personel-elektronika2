// Fix environment where tsx sets global __dirname to relative "." breaking module resolution in Vite plugins
if (typeof (globalThis as any).__dirname !== 'undefined' && (globalThis as any).__dirname === '.') {
  delete (globalThis as any).__dirname;
}
if (typeof (globalThis as any).__filename !== 'undefined' && (globalThis as any).__filename === '.') {
  delete (globalThis as any).__filename;
}

import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import * as XLSX from "xlsx";
import { GoogleGenAI } from "@google/genai";
import { mockPersonnelData, Personnel } from "./src/mockData.js";
import { calculateRequiredMDP, calculateUKPEligibilityDetails } from "./src/utils/criteriaChecker.js";
import {
  loadMasterPatiData,
  saveMasterPatiData,
  loadPatiMeta,
  savePatiMeta,
  performInternetPatiSync,
  initPatiWeeklySyncScheduler
} from "./src/server/patiSyncService.js";
import {
  KASUBDIS_ACTOR,
  checkRateLimit,
  clearFailedAttempts,
  createKasubdisSession,
  extractBearerToken,
  hashPasscode,
  recordFailedAttempt,
  requireKasubdisAuth,
  revokeKasubdisSession,
  verifyKasubdisPasscode,
} from "./src/server/hubAuth.js";
import {
  clearAllRegulations,
  deleteKaporlap,
  deleteRegulation,
  deleteSinglePersonnel,
  getHubMeta,
  getPublicSnapshot,
  importPersonnelBatch,
  loadHubStore,
  recordAccessAudit,
  resetHubCacheAndLogs,
  restoreFromBackup,
  saveHubCustomPassword,
  seedPersonnelIfEmpty,
  upsertKaporlap,
  upsertRegulation,
  upsertSinglePersonnel,
  type PersonnelCategory,
} from "./src/server/hubStore.js";
import { computePublicAggregateSummary } from "./src/utils/publicSummaryCache.js";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

// Matikan ETag bawaan Express agar browser/proxy tidak pernah mengembalikan 304 Not Modified dari cache lama
app.set("etag", false);

app.use(express.json({ limit: "25mb" }));

// Middleware Anti-Cache global untuk seluruh endpoint /api/*
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Surrogate-Control", "no-store");
  res.setHeader("X-Content-Timestamp", new Date().toISOString());
  next();
});

// Lazy initialization for Gemini SDK
let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      console.warn("GEMINI_API_KEY environment variable is missing.");
    }
    aiClient = new GoogleGenAI({
      apiKey: key || "",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// In-memory data store cache
let personnelCache: any[] = [];
let lastFetchedTime: number = 0;
let lastActiveSourceFile: string = "";
let lastActiveFileTime: number = 0;
let lastSourceType: "local_hub" | "folder_sumber" | "google_drive" | "fallback_mock" = "fallback_mock";

const SUMBER_DIR = path.join(process.cwd(), "sumber");

// Pastikan folder sumber ada di root proyek
if (!fs.existsSync(SUMBER_DIR)) {
  try {
    fs.mkdirSync(SUMBER_DIR, { recursive: true });
    console.log(`[Folder Sumber] Folder ${SUMBER_DIR} berhasil dibuat.`);
  } catch (e) {
    console.warn(`[Folder Sumber] Tidak dapat membuat folder sumber:`, e);
  }
}

function parseExcelDate(serial: any): string {
  if (typeof serial === "number") {
    try {
      const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
      return date.toISOString().split("T")[0];
    } catch {
      return "";
    }
  }
  return String(serial || "").trim();
}

function toTitleCase(str: string) {
  return str.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

// Standarisasi nama Lanud agar seragam dan rapi (TNI AU Matra Udara)
const LANUD_STANDARDIZATION: Record<string, string> = {
  "LANUD IWJ": "Lanud Iswahjudi",
  "LANUD ISWAHJUDI": "Lanud Iswahjudi",
  "LANUD HLM": "Lanud Halim Perdanakusuma",
  "LANUD HALIM": "Lanud Halim Perdanakusuma",
  "LANUD HALIM PERDANAKUSUMA": "Lanud Halim Perdanakusuma",
  "LANUD RSN": "Lanud Roesmin Nurjadin",
  "LANUD ROESMIN": "Lanud Roesmin Nurjadin",
  "LANUD ROESMIN NURJADIN": "Lanud Roesmin Nurjadin",
  "LANUD ABD": "Lanud Abdulrachman Saleh",
  "LANUD ABDULRACHMAN SALEH": "Lanud Abdulrachman Saleh",
  "LANUD ABD SALEH": "Lanud Abdulrachman Saleh",
  "LANUD SPO": "Lanud Supadio",
  "LANUD SUPADIO": "Lanud Supadio",
  "LANUD HND": "Lanud Sultan Hasanuddin",
  "LANUD HASANUDDIN": "Lanud Sultan Hasanuddin",
  "LANUD SULTAN HASANUDDIN": "Lanud Sultan Hasanuddin",
  "LANUD SMO": "Lanud Adi Soemarmo",
  "LANUD ADI SOEMARMO": "Lanud Adi Soemarmo",
  "LANUD ADI": "Lanud Adisutjipto",
  "LANUD ADISUTJIPTO": "Lanud Adisutjipto",
  "LANUD SAM": "Lanud Sam Ratulangi",
  "LANUD SAM RATULANGI": "Lanud Sam Ratulangi",
  "LANUD RSA": "Lanud Raden Sadjad",
  "LANUD RADEN SADJAD": "Lanud Raden Sadjad",
  "LANUD DBR": "Lanud Dhomber",
  "LANUD DHOMBER": "Lanud Dhomber",
  "LANUD ELI": "Lanud El Tari",
  "LANUD EL TARI": "Lanud El Tari",
  "LANUD MNH": "Lanud Manuhua",
  "LANUD MANUHUA": "Lanud Manuhua",
  "LANUD SPR": "Lanud Silas Papare",
  "LANUD SILAS PAPARE": "Lanud Silas Papare",
  "LANUD RHF": "Lanud Raja Haji Fisabilillah",
  "LANUD RAJA HAJI FISABILILLAH": "Lanud Raja Haji Fisabilillah",
  "LANUD SDM": "Lanud Suryadarma",
  "LANUD SURYADARMA": "Lanud Suryadarma",
  "LANUD ATS": "Lanud Atang Sendjaja",
  "LANUD ATANG SENDJAJA": "Lanud Atang Sendjaja",
  "LANUD SWO": "Lanud Soewondo",
  "LANUD SOEWONDO": "Lanud Soewondo",
  "LANUD SRI": "Lanud Sri Mulyono Herlambang",
  "LANUD HNM": "Lanud Anang Busra",
  "LANUD ANANG BUSRA": "Lanud Anang Busra",
  "LANUD TBL": "Lanud Harry Hadisoemantri",
  "LANUD ASH": "Lanud Iskandar",
  "LANUD TTE": "Lanud Leo Wattimena",
  "LANUD DOM": "Lanud Dumatubun",
  "LANUD PAT": "Lanud Pattimura",
  "LANUD PATTIMURA": "Lanud Pattimura",
  "LANUD BIK": "Lanud Manuhua",
  "LANUD YKU": "Lanud Johannes Abraham Dimara",
  "LANUD SLM": "Lanud Sulaiman",
  "LANUD SULAIMAN": "Lanud Sulaiman",
  "LANUD ANB": "Lanud Anang Busra",
  "LANUD SUT": "Lanud Sutan Sjahrir",
  "LANUD SUTAN SJAHRIR": "Lanud Sutan Sjahrir",
  "LANUD HLO": "Lanud Haluoleo",
  "LANUD HALUOLEO": "Lanud Haluoleo",
  "LANUD MUL": "Lanud Muljono",
  "LANUD MULJONO": "Lanud Muljono",
  "LANUD LWM": "Lanud Leo Wattimena",
  "LANUD MUS": "Lanud Maimun Saleh",
  "LANUD MAIMUN SALEH": "Lanud Maimun Saleh",
  "LANUD WIR": "Lanud Wiriadinata",
  "LANUD WIRIADINATA": "Lanud Wiriadinata",
  "LANUD SKI": "Lanud Sugiri Sukani",
  "LANUD SUGIRI SUKANI": "Lanud Sugiri Sukani",
  "LANUD SMH": "Lanud Sri Mulyono Herlambang",
  "LANUD RAI": "Lanud I Gusti Ngurah Rai",
  "LANUD NGURAH RAI": "Lanud I Gusti Ngurah Rai",
  "LANUD DMA": "Lanud Dominicus Dumatubun",
  "LANUD MNA": "Lanud Manuhua",
  "LANUD DMN": "Lanud Dumatubun",
  "LANUD HAD": "Lanud Harry Hadisoemantri",
  "LANUD DMB": "Lanud Dhomber",
  "LANUD JBS": "Lanud J.B. Soedirman",
  "LANUD HSN": "Lanud Husein Sastranegara",
  "LANUD HUSEIN SASTRANEGARA": "Lanud Husein Sastranegara",
  "LANUD SIM": "Lanud Sultan Iskandar Muda",
  "LANUD SULTAN ISKANDAR MUDA": "Lanud Sultan Iskandar Muda",
  "LANUD ZAM": "Lanud Zainuddin Abdul Madjid",
  "LANUD BNY": "Lanud Pangeran M. Bun Yamin",
  "LANUD IKR": "Lanud Iskandar",
  "LANUD PTM": "Lanud Pattimura",
  "LANUD DWT": "Lanud Dumatubun",
  "LANUD RUMPIN": "Lanud Rumpin",
};

const SKADRON_SKATEK_LANUD: Record<string, string> = {
  "SKADRON 1": "Lanud Supadio",
  "SKADRON UDARA 1": "Lanud Supadio",
  "SKADRON 3": "Lanud Iswahjudi",
  "SKADRON UDARA 3": "Lanud Iswahjudi",
  "SKADRON 11": "Lanud Sultan Hasanuddin",
  "SKADRON UDARA 11": "Lanud Sultan Hasanuddin",
  "SKADRON 12": "Lanud Roesmin Nurjadin",
  "SKADRON UDARA 12": "Lanud Roesmin Nurjadin",
  "SKADRON 14": "Lanud Iswahjudi",
  "SKADRON UDARA 14": "Lanud Iswahjudi",
  "SKADRON 15": "Lanud Iswahjudi",
  "SKADRON UDARA 15": "Lanud Iswahjudi",
  "SKADRON 16": "Lanud Roesmin Nurjadin",
  "SKADRON UDARA 16": "Lanud Roesmin Nurjadin",
  "SKADRON 21": "Lanud Abdulrachman Saleh",
  "SKADRON UDARA 21": "Lanud Abdulrachman Saleh",
  "SKADRON 27": "Lanud Manuhua",
  "SKADRON UDARA 27": "Lanud Manuhua",
  "SKADRON 31": "Lanud Halim Perdanakusuma",
  "SKADRON UDARA 31": "Lanud Halim Perdanakusuma",
  "SKADRON 32": "Lanud Abdulrachman Saleh",
  "SKADRON UDARA 32": "Lanud Abdulrachman Saleh",
  "SKADRON 45": "Lanud Halim Perdanakusuma",
  "SKADRON UDARA 45": "Lanud Halim Perdanakusuma",
  "SKADRON 51": "Lanud Supadio",
  "SKADRON UDARA 51": "Lanud Supadio",
  "SKADRON 52": "Lanud Raden Sadjad",
  "SKADRON UDARA 52": "Lanud Raden Sadjad",
  "SKATEK 021": "Lanud Halim Perdanakusuma",
  "SKATEK 022": "Lanud Abdulrachman Saleh",
  "SKATEK 024": "Lanud Atang Sendjaja",
  "SKATEK 042": "Lanud Iswahjudi",
  "SKATEK 043": "Lanud Adisutjipto",
  "SKATEK 044": "Lanud Sultan Hasanuddin",
  "SKATEK 045": "Lanud Roesmin Nurjadin",
  "WING 1": "Lanud Halim Perdanakusuma",
  "WING UDARA 1": "Lanud Halim Perdanakusuma",
  "WING 2": "Lanud Abdulrachman Saleh",
  "WING UDARA 2": "Lanud Abdulrachman Saleh",
  "WING 3": "Lanud Iswahjudi",
  "WING UDARA 3": "Lanud Iswahjudi",
  "WING 4": "Lanud Atang Sendjaja",
  "WING UDARA 4": "Lanud Atang Sendjaja",
  "WING 5": "Lanud Sultan Hasanuddin",
  "WING UDARA 5": "Lanud Sultan Hasanuddin",
  "WING 6": "Lanud Roesmin Nurjadin",
  "WING UDARA 6": "Lanud Roesmin Nurjadin",
  "WING 7": "Lanud Supadio",
  "WING UDARA 7": "Lanud Supadio",
  "WING 8": "Lanud Suryadarma",
  "WING UDARA 8": "Lanud Suryadarma",
};

function formatLanudName(rawName: string): string {
  const upper = rawName.toUpperCase().trim();
  for (const [key, std] of Object.entries(LANUD_STANDARDIZATION)) {
    if (upper === key || upper.startsWith(key + " ") || upper.endsWith(" " + key)) {
      return std;
    }
  }
  return toTitleCase(rawName);
}

function parseJabatan(jabatanRaw: string, kesatuanRaw?: string) {
    let kotama = "Lain-lain";
    let kotas = "Lain-lain";
    let satuan = "Lain-lain";
    
    if (!jabatanRaw && !kesatuanRaw) return { kotama, kotas, satuan };
    
    let j = (jabatanRaw || "").toUpperCase();
    const combinedStr = `${jabatanRaw || ""} ${kesatuanRaw || ""}`.toUpperCase();

    // 0. Prioritas Utama Diskomlekau: Personel dengan jabatan Subdisbinproflek / Binproflek selalu masuk satuan Diskomlekau
    if (
      combinedStr.includes("SUBDISBINPROF") ||
      combinedStr.includes("SUBDIS BINPROF") ||
      combinedStr.includes("SUBDISBINPROFLEK") ||
      combinedStr.includes("SUBDIS BINPROFLEK") ||
      combinedStr.includes("BINPROFLEK") ||
      combinedStr.includes("BINPROF LEK") ||
      combinedStr.includes("KASUBDISBINPROF") ||
      combinedStr.includes("KASUBDISBINPROFLEK") ||
      combinedStr.includes("KASIPA SUBDISBINPROF") ||
      combinedStr.includes("KASIPA SUBDISBINPROFLEK") ||
      combinedStr.includes("KASIBATA SUBDISBINPROF") ||
      combinedStr.includes("KASIBATA SUBDISBINPROFLEK")
    ) {
      kotama = "Mabesau";
      kotas = "Diskomlekau";
      satuan = "Diskomlekau";
      return { kotama, kotas, satuan };
    }

    j = j.replace("SKADRON TEKNIK", "SKATEK");
    j = j.replace("SKADRON PENDIDIKAN", "SKADIK");
    j = j.replace("WING PENDIDIKAN", "WINGDIK");
    j = j.replace("KOOPSUDNAS", "KOOPUDNAS");
    j = j.replace("KOOPSUD", "KOOPSAU");

    const satradMap: Record<string, string> = {
      "SATRAD 233": "SATRAD 101",
      "SATRAD 231": "SATRAD 102",
      "SATRAD 234": "SATRAD 103",
      "SATRAD 232": "SATRAD 104",
      "SATRAD 213": "SATRAD 106",
      "SATRAD 212": "SATRAD 201",
      "SATRAD 225": "SATRAD 204",
      "SATRAD 223": "SATRAD 205",
      "SATRAD 224": "SATRAD 207",
      "SATRAD 242": "SATRAD 301",
      "SATRAD 243": "SATRAD 302",
      "SATRAD 244": "SATRAD 303",
      "SATRAD 245": "SATRAD 308",
      "SATRAD 226": "SATRAD 309",
      "SATRAD 211": "SATRAD 401",
      "SATRAD 216": "SATRAD 402",
      "SATRAD 214": "SATRAD 403",
      "SATRAD 215": "SATRAD 404",
      "SATRAD 222": "SATRAD 405",
      "SATRAD 221": "SATRAD 406",
      "SATRUDAL 111": "SATRUDAL 421"
    };

    for (const [oldName, newName] of Object.entries(satradMap)) {
      if (j.includes(oldName)) {
        j = j.replace(oldName, newName);
      }
    }
    
    let mSathar = j.match(/SATHAR\s*\d+/);
    let mDepohar = j.match(/DEPOHAR\s*\d+/);
    let mSatrad = j.match(/SATRAD\s*\d+/);
    let mSatrudal = j.match(/SATRUDAL\s*\d+/);
    let mSkadron = j.match(/SKADRON\s*(UDARA\s*)?\d+/);
    let mSkatek = j.match(/SKATEK\s*\d+/);
    let mSkadik = j.match(/SKADIK\s*\d+/);
    let mLanud = combinedStr.match(/LANUD\s*[A-Z]+/);
    let mKodau = combinedStr.match(/KODAU\s*[A-Z0-9]*/);
    let mKosek = combinedStr.match(/KOSEK\s*[A-Z0-9]*/);
    let mWingUdara = combinedStr.match(/WING\s*(UDARA\s*)?\d+/);
    let mWingdik = combinedStr.match(/WINGDIK\s*[A-Z0-9]*/);

    // 1. KORPASGAT (Berdasarkan Perpres No 84 Thn 2025: Alih Kodal menjadi Kotama Ops TNI & Kotama Bin TNI AU)
    const isPasgat = 
      combinedStr.includes("PASGAT") ||
      combinedStr.includes("KOPASGAT") ||
      combinedStr.includes("KORPASGAT") ||
      combinedStr.includes("PARAKO") ||
      combinedStr.includes("ARHANUD") ||
      combinedStr.includes("BRAVO") ||
      combinedStr.includes("SATBRAVO") ||
      combinedStr.includes("DENMATRA") ||
      combinedStr.includes("YONKO") ||
      combinedStr.includes("YONPARAKO") ||
      combinedStr.includes("YONARHANUD");

    // Catatan: Jika Wingdik 800/Pasgat, tetap di bawah Kodiklatau
    if (isPasgat && !combinedStr.includes("WINGDIK 800") && !combinedStr.includes("SKADIK 80")) {
      kotama = "Korpasgat";
      if (
        combinedStr.includes("PARAKO") || 
        combinedStr.includes("BRIGPARAKO") || 
        combinedStr.includes("YONPARAKO") || 
        combinedStr.includes("DENMATRA") ||
        combinedStr.includes("YONKO")
      ) {
        kotas = "Divisi Parako Pasgat";
        if (combinedStr.includes("BRIG")) {
          const bMatch = combinedStr.match(/BRIG(?:PARAKO)?\s*([0-9IVX]+)/);
          satuan = bMatch ? `Brigade Parako ${bMatch[1]}` : "Brigade Parako Pasgat";
        } else if (combinedStr.includes("DENMATRA")) {
          const dMatch = combinedStr.match(/DENMATRA\s*([0-9IVX]+)/);
          satuan = dMatch ? `Denmatra ${dMatch[1]}` : "Denmatra Pasgat";
        } else if (combinedStr.includes("YONPARAKO") || combinedStr.includes("YONKO")) {
          const yMatch = combinedStr.match(/(?:YONPARAKO|YONKO)\s*(\d+)/);
          satuan = yMatch ? `Yonparako ${yMatch[1]}` : "Yonparako Pasgat";
        } else {
          satuan = "Divisi Parako Pasgat";
        }
        return { kotama, kotas, satuan };
      } else if (
        combinedStr.includes("ARHANUD") || 
        combinedStr.includes("MENARHANUD") || 
        combinedStr.includes("YONARHANUD") ||
        combinedStr.includes("DENHANUD")
      ) {
        kotas = "Divisi Arhanud Pasgat";
        if (combinedStr.includes("MEN")) {
          satuan = "Resimen Arhanud Pasgat";
        } else if (combinedStr.includes("YONARHANUD") || combinedStr.includes("DENHANUD")) {
          const aMatch = combinedStr.match(/(?:YONARHANUD|DENHANUD)\s*(\d+)/);
          satuan = aMatch ? `Yonarhanud ${aMatch[1]}` : "Yonarhanud Pasgat";
        } else {
          satuan = "Divisi Arhanud Pasgat";
        }
        return { kotama, kotas, satuan };
      } else if (combinedStr.includes("BRAVO") || combinedStr.includes("SATBRAVO") || combinedStr.includes("DEN 90")) {
        kotas = "Satbravo 90 Pasgat";
        satuan = "Satbravo 90 Pasgat";
        return { kotama, kotas, satuan };
      } else {
        kotas = "Mako Korpasgat";
        satuan = combinedStr.includes("SATKOMLEK") ? "Satkomlek Korpasgat" : (combinedStr.includes("SKOMLEK") ? "Skomlek Korpasgat" : "Mako Korpasgat");
        return { kotama, kotas, satuan };
      }
    }

    // 2. KOHARMATAU (Slide 20-21: Depohar 10 s.d 90)
    if (mSathar) {
        kotama = "Koharmatau";
        if (mDepohar) {
            kotas = toTitleCase(mDepohar[0]);
        } else {
            let numMatch = mSathar[0].match(/\d+/);
            if (numMatch) {
                let sNum = parseInt(numMatch[0], 10);
                let dNum = Math.floor(sNum / 10) * 10;
                kotas = "Depohar " + dNum;
            } else {
                kotas = "Depohar";
            }
        }
        satuan = toTitleCase(mSathar[0]);
        return { kotama, kotas, satuan };
    } else if (mDepohar) {
        kotama = "Koharmatau";
        kotas = toTitleCase(mDepohar[0]);
        satuan = "Staf " + toTitleCase(mDepohar[0]);
        return { kotama, kotas, satuan };
    } else if (j.includes("KOHARMATAU")) {
        kotama = "Koharmatau";
        kotas = "Koharmatau";
        satuan = "Koharmatau";
        return { kotama, kotas, satuan };
    }

    // 3. KODIKLATAU (Slide 11-12: Pusdik [Wingdik 100-800], Puslat, Sekkau, Stukpa, Pusbahasa)
    if (combinedStr.includes("SEKKAU") || j.includes("SEKKAU")) {
        kotama = "Kodiklatau";
        kotas = "Sekkau";
        satuan = "Sekkau";
        return { kotama, kotas, satuan };
    } else if (combinedStr.includes("PUSLAT") || j.includes("PUSLAT")) {
        kotama = "Kodiklatau";
        kotas = "Puslat";
        satuan = "Puslat";
        return { kotama, kotas, satuan };
    } else if (combinedStr.includes("STUKPA") || j.includes("STUKPA")) {
        kotama = "Kodiklatau";
        kotas = "Stukpa";
        satuan = "Stukpa";
        return { kotama, kotas, satuan };
    } else if (combinedStr.includes("PUSBAHASA") || j.includes("PUSBAHASA")) {
        kotama = "Kodiklatau";
        kotas = "Pusbahasa";
        satuan = "Pusbahasa";
        return { kotama, kotas, satuan };
    } else if (mSkadik) {
        kotama = "Kodiklatau";
        if (mWingdik) {
          kotas = toTitleCase(mWingdik[0]);
        } else {
          const sNumMatch = mSkadik[0].match(/\d+/);
          if (sNumMatch) {
            const sNum = parseInt(sNumMatch[0], 10);
            if (sNum >= 101 && sNum <= 105) kotas = "Wingdik 100";
            else if (sNum >= 201 && sNum <= 204) kotas = "Wingdik 200";
            else if (sNum >= 301 && sNum <= 304) kotas = "Wingdik 300";
            else if (sNum >= 401 && sNum <= 404) kotas = "Wingdik 400";
            else if (sNum >= 501 && sNum <= 506) kotas = "Wingdik 500";
            else if (sNum >= 601 && sNum <= 602) kotas = "Wingdik 600";
            else if (sNum >= 701 && sNum <= 704) kotas = "Wingdik 700";
            else if (sNum >= 801 && sNum <= 805) kotas = "Wingdik 800";
            else kotas = "Pusdik";
          } else {
            kotas = "Pusdik";
          }
        }
        satuan = toTitleCase(mSkadik[0]);
        return { kotama, kotas, satuan };
    } else if (mWingdik) {
        kotama = "Kodiklatau";
        kotas = toTitleCase(mWingdik[0]);
        satuan = toTitleCase(mWingdik[0]);
        return { kotama, kotas, satuan };
    } else if (j.includes("KODIKLATAU") || combinedStr.includes("KODIKLATAU")) {
        kotama = "Kodiklatau";
        kotas = "Kodiklatau";
        satuan = "Kodiklatau";
        return { kotama, kotas, satuan };
    }

    // 4. LUAR FORMASI (Kemhan, Mabes TNI, Wantannas, BSSN, BIN, Kogabwilhan, Kohanudnas, dll.)
    const isLuarFormasi = 
      j.includes("MABES TNI") || 
      j.includes("KEMHAN") || 
      j.includes("WANTANNAS") || 
      j.includes("DEWAN PERTAHANAN") || 
      j.includes("BSSN") || 
      j.includes("BIN") || 
      j.includes("KEMENKO") || 
      j.includes("POLKAM") || 
      j.includes("KOGABWILHAN") || 
      j.includes("SESKO TNI") || 
      j.includes("BABINKUM") || 
      j.includes("KOHANUDNAS") || 
      combinedStr.includes("KOHANUDNAS") || 
      combinedStr.includes("POPUNAS") || 
      combinedStr.includes("MABES TNI") || 
      combinedStr.includes("KEMHAN") ||
      combinedStr.includes("KOGABWILHAN") ||
      combinedStr.includes("BSSN") ||
      combinedStr.includes("WANTANNAS") ||
      combinedStr.includes("SESKO TNI");

    if (isLuarFormasi) {
        kotama = "Luar Formasi";
        kotas = "Luar Formasi";
        if (combinedStr.includes("KOHANUDNAS") || combinedStr.includes("POPUNAS") || j.includes("KOHANUDNAS")) satuan = "Kohanudnas";
        else if (combinedStr.includes("KOGABWILHAN")) satuan = "Kogabwilhan";
        else if (combinedStr.includes("BSSN")) satuan = "BSSN";
        else if (combinedStr.includes("WANTANNAS") || combinedStr.includes("DEWAN PERTAHANAN")) satuan = "Wantannas";
        else if (combinedStr.includes("BIN")) satuan = "BIN";
        else if (combinedStr.includes("KEMENKO") || combinedStr.includes("POLKAM")) satuan = "Kemenko Polkam";
        else if (combinedStr.includes("SESKO TNI")) satuan = "Sesko TNI";
        else if (combinedStr.includes("KEMHAN")) satuan = "Kemhan RI";
        else satuan = "Mabes TNI";
        return { kotama, kotas, satuan };
    }

    // 5. LEMBAGA PENDIDIKAN (AAU & SESKOAU DI BAWAH KODIKLATAU)
    if (/\bAAU\b/.test(j) || /\bAAU\b/.test(combinedStr)) {
        kotama = "Kodiklatau";
        kotas = "AAU";
        satuan = "AAU";
        return { kotama, kotas, satuan };
    }
    if (j.includes("SESKOAU") || combinedStr.includes("SESKOAU")) {
        kotama = "Kodiklatau";
        kotas = "Seskoau";
        satuan = "Seskoau";
        return { kotama, kotas, satuan };
    }

    // 6. MABESAU (Unsur Pimpinan, Pembantu Pimpinan/Staf, Pelayanan, & Balakpus)
    const isMabesauStaf = 
      combinedStr.includes("ITJENAU") ||
      combinedStr.includes("KORSAHLI") ||
      combinedStr.includes("SAHLI KASAU") ||
      combinedStr.includes("SRENAAU") ||
      combinedStr.includes("SINTELAU") ||
      combinedStr.includes("SOPSAU") ||
      combinedStr.includes("SPERSAU") ||
      combinedStr.includes("SLOGAU") ||
      combinedStr.includes("STERAU") ||
      combinedStr.includes("SPOTDIRGA") ||
      combinedStr.includes("SKOMLEKAU") ||
      combinedStr.includes("DISKOMLEKAU") ||
      combinedStr.includes("DENMA MABESAU") ||
      combinedStr.includes("PUSKODALAU") ||
      combinedStr.includes("KOORSMIN") ||
      combinedStr.includes("KASETUMAU");

    const isBalakpus = 
      combinedStr.includes("PUSLAIKLAMBANGJA") ||
      combinedStr.includes("PUSPOMAU") ||
      combinedStr.includes("PUSGEOSAU") ||
      combinedStr.includes("DISURPOTRUDAU") ||
      combinedStr.includes("PUSKESAU") ||
      combinedStr.includes("DISKESAU") ||
      combinedStr.includes("SATSIBERAU") ||
      combinedStr.includes("DISJARAHAU") ||
      combinedStr.includes("DISBINJASAU") ||
      combinedStr.includes("DISINFOLAHTAAU") ||
      combinedStr.includes("DISINFOLAHTA") ||
      combinedStr.includes("SETDISINFOLAHTAAU") ||
      combinedStr.includes("SETDISINFOLAHTA") ||
      j.includes("DISINFOLAHTA") ||
      combinedStr.includes("PUSBMNAU") ||
      combinedStr.includes("KAPUSBMN") ||
      combinedStr.includes("PUSTERAU") ||
      combinedStr.includes("PUSPOTDIRGA") ||
      combinedStr.includes("DISBINTALAU") ||
      combinedStr.includes("DISBINTALIDAU") ||
      combinedStr.includes("DISLITBANGAU") ||
      combinedStr.includes("DISPAMSANAU") ||
      combinedStr.includes("PUSBEKMATAU") ||
      combinedStr.includes("DISPENAU") ||
      combinedStr.includes("DISBANGOPSAU") ||
      combinedStr.includes("DISKUMAU") ||
      combinedStr.includes("DISMINPERSAU") ||
      combinedStr.includes("DISDIKAU") ||
      combinedStr.includes("DISWATPERSAU") ||
      combinedStr.includes("DISPSIAU") ||
      combinedStr.includes("DISMATAU") ||
      combinedStr.includes("DISAEROAU") ||
      combinedStr.includes("DISKONSAU") ||
      combinedStr.includes("DISBTB") ||
      combinedStr.includes("DISADAAU") ||
      combinedStr.includes("DISOPSLATAU") ||
      combinedStr.includes("LAKESPRA") ||
      combinedStr.includes("DISKUAU");

    if (isMabesauStaf || isBalakpus || j.includes("MABESAU") || j.includes("KASAU")) {
      kotama = "Mabesau";
      if (combinedStr.includes("DISKOMLEKAU") || combinedStr.includes("SKOMLEKAU")) {
        kotas = "Diskomlekau";
        satuan = "Diskomlekau";
      } else if (combinedStr.includes("DISINFOLAHTAAU") || combinedStr.includes("DISINFOLAHTA") || j.includes("DISINFOLAHTA")) {
        kotas = "Disinfolahtaau";
        satuan = "Disinfolahtaau";
      } else if (combinedStr.includes("DISLITBANGAU")) {
        kotas = "Dislitbangau";
        satuan = "Dislitbangau";
      } else if (combinedStr.includes("DISAEROAU")) {
        kotas = "Disaeroau";
        satuan = "Disaeroau";
      } else if (combinedStr.includes("ITJENAU")) {
        kotas = "Itjenau";
        satuan = "Itjenau";
      } else if (combinedStr.includes("PUSLAIKLAMBANGJA")) {
        kotas = "Puslaiklambangjaau";
        satuan = "Puslaiklambangjaau";
      } else if (combinedStr.includes("PUSPOMAU")) {
        kotas = "Puspomau";
        satuan = "Puspomau";
      } else if (combinedStr.includes("PUSGEOSAU") || combinedStr.includes("DISURPOTRUDAU")) {
        kotas = "Pusgeosau";
        satuan = "Pusgeosau";
      } else if (combinedStr.includes("PUSKESAU") || combinedStr.includes("DISKESAU")) {
        kotas = "Puskesau";
        satuan = "Puskesau";
      } else if (combinedStr.includes("SATSIBERAU")) {
        kotas = "Satsiberau";
        satuan = "Satsiberau";
      } else if (combinedStr.includes("DISJARAHAU")) {
        kotas = "Disjarahau";
        satuan = "Disjarahau";
      } else if (combinedStr.includes("DISBINJASAU")) {
        kotas = "Disbinjasau";
        satuan = "Disbinjasau";
      } else if (combinedStr.includes("PUSBMNAU") || combinedStr.includes("KAPUSBMN")) {
        kotas = "Pusbmnau";
        satuan = "Pusbmnau";
      } else if (combinedStr.includes("PUSTERAU") || combinedStr.includes("PUSPOTDIRGA")) {
        kotas = "Pusterau";
        satuan = "Pusterau";
      } else if (combinedStr.includes("DISBINTALAU") || combinedStr.includes("DISBINTALIDAU")) {
        kotas = "Disbintalau";
        satuan = "Disbintalau";
      } else if (combinedStr.includes("STERAU") || combinedStr.includes("SPOTDIRGA")) {
        kotas = "Sterau";
        satuan = "Sterau";
      } else if (combinedStr.includes("SOPSAU") || (combinedStr.includes("SOPS") && !combinedStr.includes("KOSEK") && !combinedStr.includes("POSEK"))) {
        kotas = "Sopsau";
        satuan = "Sopsau";
      } else if (combinedStr.includes("SLOGAU") || (combinedStr.includes("SLOG") && !combinedStr.includes("KOSEK"))) {
        kotas = "Slogau";
        satuan = "Slogau";
      } else if (combinedStr.includes("SPERSAU") || (combinedStr.includes("SPERS") && !combinedStr.includes("KOSEK"))) {
        kotas = "Spersau";
        satuan = "Spersau";
      } else if (combinedStr.includes("SRENAAU") || (combinedStr.includes("SREN") && !combinedStr.includes("KOSEK"))) {
        kotas = "Srenaau";
        satuan = "Srenaau";
      } else if (combinedStr.includes("SINTELAU") || (combinedStr.includes("SINTEL") && !combinedStr.includes("KOSEK"))) {
        kotas = "Sintelau";
        satuan = "Sintelau";
      } else if (combinedStr.includes("KORSAHLI") || combinedStr.includes("SAHLI KASAU")) {
        kotas = "Korsahli Kasau";
        satuan = "Korsahli Kasau";
      } else if (combinedStr.includes("DENMA MABESAU") || combinedStr.includes("DANDENMA MABESAU")) {
        kotas = "Denma Mabesau";
        satuan = "Denma Mabesau";
      } else if (combinedStr.includes("PUSKODALAU")) {
        kotas = "Puskodalau";
        satuan = "Puskodalau";
      } else {
        kotas = "Mabesau";
        satuan = "Mabesau";
      }
      return { kotama, kotas, satuan };
    }

    // 7. OPERASIONAL: KOOPUDNAS (Pangkoopudnas Bintang 3)
    // Sesuai Perpres 84/2025:
    // a. KOOPSAU (Pangkoopsau Bintang 2) membawahi KOSEK I s.d IV & GRUP 1 s.d 4 & MAKO KOOPSAU
    // b. KODAU (Kodau I, Kodau II, Kodau III) membawahi DANLANUD-LANUD
    // c. MAKO KOOPUDNAS (Mako Koopudnas, Pangkoopudnas, Kaskoopudnas)
    const isKosekRelated =
        Boolean(mSatrad || mSatrudal) ||
        combinedStr.includes("SATRAD") ||
        combinedStr.includes("SATRUDAL") ||
        combinedStr.includes("KOSEK") ||
        combinedStr.includes("MAKOSEK") ||
        combinedStr.includes("POSEK") ||
        combinedStr.includes("HANUDNAS") ||
        combinedStr.includes("KOOPSAU") ||
        combinedStr.includes("DANGRUP") ||
        combinedStr.includes("GRUP 1") ||
        combinedStr.includes("GRUP 2") ||
        combinedStr.includes("GRUP 3") ||
        combinedStr.includes("GRUP 4") ||
        (combinedStr.includes("KOOPSUD") && !combinedStr.includes("KOOPSUDNAS"));

    if (isKosekRelated) {
        kotama = "Koopudnas";
        kotas = "Koopsau";

        // Tentukan Kosek atau Grup di bawah Koopsau
        if (combinedStr.includes("GRUP 1") || combinedStr.includes("ANGKUT")) {
            satuan = "Grup 1 Angkut";
        } else if (combinedStr.includes("GRUP 2") || combinedStr.includes("HELI")) {
            satuan = "Grup 2 Heli";
        } else if (combinedStr.includes("GRUP 3") || combinedStr.includes("TEMPUR")) {
            satuan = "Grup 3 Tempur";
        } else if (combinedStr.includes("GRUP 4") || combinedStr.includes("KHUSUS") || combinedStr.includes("UCAV")) {
            satuan = "Grup 4 Khusus";
        } else {
            let num = "";
            if (
                /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:IV|4|IKN)\b|KOSEK\s*EMPAT)/i.test(combinedStr) ||
                combinedStr.includes("POSEK IV") ||
                combinedStr.includes("MAKOSEK IV") ||
                combinedStr.includes("HANUDNAS I JKT") ||
                /\b(?:SATRAD|SATRUDAL|RADAR)?\s*(?:40[1-7]|421)\b/.test(combinedStr) ||
                combinedStr.includes("401") || combinedStr.includes("402") || combinedStr.includes("403") ||
                combinedStr.includes("404") || combinedStr.includes("405") || combinedStr.includes("406") ||
                combinedStr.includes("407") || combinedStr.includes("421")
            ) {
                num = "IV";
            } else if (
                /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:III|3)\b|KOSEK\s*TIGA)/i.test(combinedStr) ||
                combinedStr.includes("POSEK III") ||
                combinedStr.includes("MAKOSEK III") ||
                combinedStr.includes("HANUDNAS IV BIK") ||
                /\b(?:SATRAD|RADAR)?\s*(?:30[1-9]|310)\b/.test(combinedStr) ||
                combinedStr.includes("301") || combinedStr.includes("302") || combinedStr.includes("303") ||
                combinedStr.includes("304") || combinedStr.includes("305") || combinedStr.includes("306") ||
                combinedStr.includes("307") || combinedStr.includes("308") || combinedStr.includes("309") ||
                combinedStr.includes("310")
            ) {
                num = "III";
            } else if (
                /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:II|2)\b|KOSEK\s*DUA)/i.test(combinedStr) ||
                combinedStr.includes("POSEK II") ||
                combinedStr.includes("MAKOSEK II") ||
                combinedStr.includes("HANUDNAS II MKS") ||
                /\b(?:SATRAD|RADAR)?\s*(?:20[1-9])\b/.test(combinedStr) ||
                combinedStr.includes("201") || combinedStr.includes("202") || combinedStr.includes("203") ||
                combinedStr.includes("204") || combinedStr.includes("205") || combinedStr.includes("206") ||
                combinedStr.includes("207") || combinedStr.includes("208") || combinedStr.includes("209")
            ) {
                num = "II";
            } else if (
                /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:I|1)\b|KOSEK\s*SATU)/i.test(combinedStr) ||
                combinedStr.includes("POSEK I") ||
                combinedStr.includes("MAKOSEK I") ||
                combinedStr.includes("HANUDNAS III MDN") ||
                /\b(?:SATRAD|RADAR)?\s*(?:10[1-7])\b/.test(combinedStr) ||
                combinedStr.includes("101") || combinedStr.includes("102") || combinedStr.includes("103") ||
                combinedStr.includes("104") || combinedStr.includes("105") || combinedStr.includes("106") ||
                combinedStr.includes("107")
            ) {
                num = "I";
            }

            if (num) {
                satuan = `Kosek ${num}`;
            } else if (mKosek) {
                satuan = toTitleCase(mKosek[0]);
            } else {
                satuan = "Mako Koopsau";
            }
        }
        return { kotama, kotas, satuan };
    }

    // 7B. KODAU (didalam kodau terdiri lanud-lanud)
    const isKodauOrLanud =
        Boolean(mLanud) ||
        combinedStr.includes("LANUD") ||
        Boolean(mKodau) ||
        combinedStr.includes("KODAU") ||
        Boolean(mSkadron) ||
        Boolean(mSkatek) ||
        Boolean(mWingUdara);

    if (isKodauOrLanud) {
        kotama = "Koopudnas";
        kotas = "Kodau";

        if (mLanud) {
            satuan = formatLanudName(mLanud[0]);
        } else if (mSkadron || mSkatek) {
            const unitKey = (mSkadron || mSkatek)![0];
            satuan = SKADRON_SKATEK_LANUD[unitKey] || "Lanud (" + toTitleCase(unitKey) + ")";
        } else if (mWingUdara) {
            const wKey = mWingUdara[0].toUpperCase().replace(/\s+/g, " ");
            satuan = SKADRON_SKATEK_LANUD[wKey] || toTitleCase(mWingUdara[0]);
        } else if (mKodau) {
            const upper = mKodau[0].toUpperCase();
            if (upper.includes("III") || upper.endsWith(" 3")) satuan = "Kodau III";
            else if (upper.includes("II") || upper.endsWith(" 2")) satuan = "Kodau II";
            else if (upper.includes("I") || upper.endsWith(" 1")) satuan = "Kodau I";
            else satuan = toTitleCase(mKodau[0]);
        } else {
            satuan = "Lanud";
        }
        return { kotama, kotas, satuan };
    }

    // 7C. MAKO KOOPUDNAS
    if (
        combinedStr.includes("KOOPUDNAS") ||
        combinedStr.includes("KOOPSUDNAS") ||
        combinedStr.includes("KASKOOPUDNAS") ||
        combinedStr.includes("KASKOOPSUDNAS") ||
        j.includes("KOOPUDNAS")
    ) {
        kotama = "Koopudnas";
        kotas = "Mako Koopudnas";
        satuan = "Mako Koopudnas";
        return { kotama, kotas, satuan };
    }

    if (satuan === "Lain-lain" && kotas !== "Lain-lain") {
        satuan = "Staf " + kotas;
    }
    
    return { kotama, kotas, satuan };
}

// Helper: Identifikasi apakah personel termasuk Sub Korp / Profesi Informatika / IT
function isITOrInformatika(row: any): boolean {
  if (!row) return false;

  // Personel di lingkungan Disinfolahtaau tetap dimasukkan ke dalam sistem
  const jab = String(row.JABATAN || row.JAB || row.JAB_TERAKHIR || "").toUpperCase();
  const sat = String(row.SATUAN || "").toUpperCase();
  const kes = String(row.KESATUAN || "").toUpperCase();
  const combined = `${jab} ${sat} ${kes}`;
  if (combined.includes("DISINFOLAHTAAU") || combined.includes("DISINFOLAHTA") || combined.includes("SETDISINFOLAHTA")) {
    return false;
  }

  const jur = String(row.JUR || "").toLowerCase().trim();
  const korps = String(row.KORPS || "").toLowerCase().trim();
  const kejuruan = String(row.KEJURUAN || "").toLowerCase().trim();
  const profesi = String(row.PROFESI || row["SUB KORP"] || row["SUB_KORP"] || row["SUB KORPS"] || row["SUB_KORPS"] || "").toLowerCase().trim();
  
  if (jur === "it" || jur.includes("lek \nit") || jur.includes("lek it") || jur === "informatika" || jur.includes("informatika")) return true;
  if (korps === "it" || korps.includes("informatika")) return true;
  if (kejuruan === "it" || kejuruan.includes("informatika")) return true;
  if (profesi === "it" || profesi.includes("informatika")) return true;
  return false;
}

/**
 * Implementasi Aturan Batas Usia Pensiun (BUP) Terbaru berdasarkan:
 * Surat Edaran Nomor SE/23/VIII/2025 tentang Implementasi UU No 3 Tahun 2025:
 * 
 * 1. Bintara dan Tamtama:
 *    - Batas Usia Pensiun paling tinggi 55 tahun dan paling rendah 42 tahun.
 *    - Kelahiran 1972: Pensiun Tahun 2025 (BUP 53 tahun).
 *    - Kelahiran 1 Jan s.d. 26 Mar 1973: Pensiun Tahun 2026 (BUP 53 tahun).
 *    - Kelahiran 27 Mar s.d. 31 Des 1973: Pensiun Tahun 2027 (BUP 54 tahun).
 *    - Kelahiran 1 Jan s.d. 26 Mar 1974: Pensiun Tahun 2028 (BUP 54 tahun).
 *    - Kelahiran 27 Mar s.d. 31 Des 1974: Pensiun Tahun 2029 (BUP 55 tahun).
 *    - Kelahiran Tahun 1975 ke atas: Pensiun Tahun 2030 dan seterusnya (BUP 55 tahun).
 *    - Batas usia tunjangan bersifat pensiun: paling rendah 38 tahun dan paling tinggi 41 tahun.
 * 
 * 2. Perwira (Pama, Pamen s.d. Kolonel):
 *    - Batas Usia Pensiun paling tinggi 58 tahun dan paling rendah 48 tahun.
 *    - Batas usia tunjangan bersifat pensiun: paling rendah 45 tahun dan paling tinggi 47 tahun.
 * 
 * 3. Perwira Tinggi (Pati):
 *    - Bintang 1 (Marsma): BUP paling tinggi 60 tahun.
 *      Masa transisi:
 *      - Kelahiran 1967: BUP 58 thn.
 *      - Kelahiran 1968: BUP 58-59 thn.
 *      - Kelahiran 1969: BUP 59-60 thn.
 *      - Kelahiran 1970 ke atas: BUP 60 thn.
 *    - Bintang 2 (Marsda): BUP paling tinggi 61 tahun.
 *    - Bintang 3 (Marsdya): BUP paling tinggi 62 tahun.
 *    - Bintang 4 (Marsekal): BUP paling tinggi 63 tahun (dapat diperpanjang maksimal 2 kali sesuai Keputusan Presiden).
 */
function calculateBUPAndPensionDate(cleanTglLahir: string, pangkat: string): { tglPensiun: string; bupAge: number; keteranganBUP: string } {
  if (!cleanTglLahir) return { tglPensiun: "", bupAge: 0, keteranganBUP: "" };
  const birthDate = new Date(cleanTglLahir);
  if (isNaN(birthDate.getTime())) return { tglPensiun: "", bupAge: 0, keteranganBUP: "" };

  const p = (pangkat || "").toLowerCase().trim();
  const birthYear = birthDate.getFullYear();
  const month = birthDate.getMonth() + 1; // 1-12
  const day = birthDate.getDate();

  let bupAge = 58;
  let keteranganBUP = "";

  // 1. Perwira Tinggi (Pati)
  if (p.includes("marsekal") && !p.includes("pertama") && !p.includes("madya") && !p.includes("muda")) {
    bupAge = 63;
    keteranganBUP = "Pati Bintang 4 (BUP 63 thn, dapat diperpanjang maks 2x Keppres)";
  } else if (p.includes("marsdya") || (p.includes("marsekal") && p.includes("madya"))) {
    bupAge = 62;
    keteranganBUP = "Pati Bintang 3 (BUP 62 thn)";
  } else if (p.includes("marsda") || (p.includes("marsekal") && p.includes("muda"))) {
    bupAge = 61;
    keteranganBUP = "Pati Bintang 2 (BUP 61 thn)";
  } else if (p.includes("marsma") || (p.includes("marsekal") && p.includes("pertama"))) {
    if (birthYear <= 1967) {
      bupAge = 58;
      keteranganBUP = "Pati Bintang 1 Masa Transisi Kelahiran <= 1967 (BUP 58 thn)";
    } else if (birthYear === 1968) {
      const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
      bupAge = isBeforeMar27 ? 58 : 59;
      keteranganBUP = `Pati Bintang 1 Masa Transisi Kelahiran 1968 (BUP ${bupAge} thn)`;
    } else if (birthYear === 1969) {
      const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
      bupAge = isBeforeMar27 ? 59 : 60;
      keteranganBUP = `Pati Bintang 1 Masa Transisi Kelahiran 1969 (BUP ${bupAge} thn)`;
    } else {
      bupAge = 60;
      keteranganBUP = "Pati Bintang 1 Kelahiran >= 1970 (BUP 60 thn)";
    }
  } else {
    // 2. Perwira (Pama, Pamen s.d. Kolonel)
    const isOfficer = ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel"].some(r => p.includes(r));
    if (isOfficer) {
      bupAge = 58;
      keteranganBUP = "Perwira Pama/Pamen s.d. Kolonel (BUP 58 thn)";
    } else {
      // 3. Bintara dan Tamtama (SE/23/VIII/2025)
      // Kelahiran 1972: Pensiun Tahun 2025 (BUP 53 tahun).
      // Kelahiran 1 Jan s.d. 26 Mar 1973: Pensiun Tahun 2026 (BUP 53 tahun).
      // Kelahiran 27 Mar s.d. 31 Des 1973: Pensiun Tahun 2027 (BUP 54 tahun).
      // Kelahiran 1 Jan s.d. 26 Mar 1974: Pensiun Tahun 2028 (BUP 54 tahun).
      // Kelahiran 27 Mar s.d. 31 Des 1974: Pensiun Tahun 2029 (BUP 55 tahun).
      // Kelahiran Tahun 1975 ke atas: Pensiun Tahun 2030 dan seterusnya (BUP 55 tahun).
      if (birthYear <= 1972) {
        bupAge = 53;
        keteranganBUP = "Bintara/Tamtama Kelahiran <= 1972 (Pensiun 2025, BUP 53 thn)";
      } else if (birthYear === 1973) {
        const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
        if (isBeforeMar27) {
          bupAge = 53;
          keteranganBUP = "Bintara/Tamtama Kelahiran 1 Jan - 26 Mar 1973 (Pensiun 2026, BUP 53 thn)";
        } else {
          bupAge = 54;
          keteranganBUP = "Bintara/Tamtama Kelahiran 27 Mar - 31 Des 1973 (Pensiun 2027, BUP 54 thn)";
        }
      } else if (birthYear === 1974) {
        const isBeforeMar27 = month < 3 || (month === 3 && day <= 26);
        if (isBeforeMar27) {
          bupAge = 54;
          keteranganBUP = "Bintara/Tamtama Kelahiran 1 Jan - 26 Mar 1974 (Pensiun 2028, BUP 54 thn)";
        } else {
          bupAge = 55;
          keteranganBUP = "Bintara/Tamtama Kelahiran 27 Mar - 31 Des 1974 (Pensiun 2029, BUP 55 thn)";
        }
      } else {
        // Kelahiran 1975 ke atas
        bupAge = 55;
        keteranganBUP = "Bintara/Tamtama Kelahiran >= 1975 (Pensiun 2030+, BUP 55 thn)";
      }
    }
  }

  const pensionYear = birthYear + bupAge;
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const tglPensiun = `${pensionYear}-${mm}-${dd}`;

  return { tglPensiun, bupAge, keteranganBUP };
}

interface SumberFile {
  name: string;
  path: string;
  mtimeMs: number;
  lastModifiedISO: string;
  sizeBytes: number;
  ext: string;
}

// Helper untuk mengecek apakah berkas di folder sumber adalah berkas internal PATI (bukan database personel Lek)
function isInternalPatiOrMetaFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    lower.includes("pati_sync_meta") ||
    lower.includes("pejabat_pati") ||
    lower.includes("pati_raw") ||
    lower === "readme.md"
  );
}

// Mengambil file data personel dari folder sumber, dengan seleksi ketat:
// Selalu urutkan berdasarkan waktu modifikasi terakhir (last updated / mtimeMs terbaru di urutan pertama)
function getLatestFilesFromSumber(): SumberFile[] {
  if (!fs.existsSync(SUMBER_DIR)) return [];
  try {
    const entries = fs.readdirSync(SUMBER_DIR, { withFileTypes: true });
    const files: SumberFile[] = [];

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fileName = entry.name;
      // Abaikan temporary excel lock files ($~, ~$*), hidden files, atau file internal PATI
      if (fileName.startsWith("~$") || fileName.startsWith(".") || isInternalPatiOrMetaFile(fileName)) {
        continue;
      }

      const ext = path.extname(fileName).toLowerCase();
      if ([".xlsx", ".xls", ".csv", ".json"].includes(ext)) {
        const fullPath = path.join(SUMBER_DIR, fileName);
        const stats = fs.statSync(fullPath);
        // Gunakan nilai terbaru antara mtimeMs (isi dimodifikasi) dan ctimeMs (metadata/inode diperbarui)
        const latestTimestampMs = Math.max(stats.mtimeMs || 0, stats.ctimeMs || 0);
        files.push({
          name: fileName,
          path: fullPath,
          mtimeMs: latestTimestampMs,
          lastModifiedISO: new Date(latestTimestampMs).toISOString(),
          sizeBytes: stats.size,
          ext,
        });
      }
    }

    if (files.length === 0) return [];

    // LOGIKA SORTING BAKU: Urutkan berdasarkan waktu modifikasi terakhir (paling baru / real-time timestamp terbaru di index 0)
    files.sort((a, b) => b.mtimeMs - a.mtimeMs);

    const isPerwira = (n: string) => /perwira|pa\b/i.test(n);
    const isBata = (n: string) => /bata|bintara|tamtama|ba\b/i.test(n);

    const selectedMap = new Map<string, SumberFile>();

    // 1. Wajib masukkan berkas dengan timestamp PALING BARU (files[0]) sebagai prioritas utama
    selectedMap.set(files[0].name, files[0]);

    // 2. Jika terdapat pemisahan berkas Perwira dan Bintara/Tamtama, ambil masing-masing berkas yang PALING BARU
    const newestPerwira = files.find(f => isPerwira(f.name));
    const newestBata = files.find(f => isBata(f.name));
    if (newestPerwira) {
      selectedMap.set(newestPerwira.name, newestPerwira);
    }
    if (newestBata) {
      selectedMap.set(newestBata.name, newestBata);
    }

    // Kembalikan daftar berkas terpilih yang sudah diurutkan ketat berdasarkan mtimeMs terbaru (descending)
    return Array.from(selectedMap.values()).sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch (err) {
    console.warn("[Folder Sumber] Gagal membaca berkas di folder sumber:", err);
    return [];
  }
}

function isRowValid(cleanRow: any): boolean {
  const nrpStr = String(cleanRow.NRP || cleanRow["N R P"] || "").trim();
  const namaStr = String(cleanRow.NAMA || "").trim();
  if (!nrpStr || nrpStr === "5" || nrpStr === "6" || nrpStr === "6 ANGKA" || nrpStr.includes("NRP") || nrpStr === "1") {
    return false;
  }
  if (!namaStr || namaStr === "2" || namaStr === "3" || namaStr === "NAMA" || namaStr.match(/^\d+$/)) {
    return false;
  }
  if (isITOrInformatika(cleanRow)) {
    return false;
  }
  return true;
}

function parseFileRecords(file: SumberFile): any[] {
  const records: any[] = [];
  try {
    if (file.ext === ".json") {
      const raw = fs.readFileSync(file.path, "utf-8");
      const parsed = JSON.parse(raw);
      const rows = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.data) ? parsed.data : []);
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const cleanRow: any = {};
        for (const key of Object.keys(row)) {
          cleanRow[key.toUpperCase().trim()] = typeof row[key] === "string" ? row[key].trim() : row[key];
        }
        if (isRowValid(cleanRow)) {
          cleanRow._SOURCE_FILE = file.name;
          cleanRow._SOURCE_MTIME_MS = file.mtimeMs;
          records.push(cleanRow);
        }
      }
    } else {
      // Excel (.xlsx, .xls) atau CSV - baca langsung dari disk tanpa cache
      const fileBuffer = fs.readFileSync(file.path);
      const workbook = XLSX.read(fileBuffer, { type: "buffer" });

      // Baca seluruh sheet dalam workbook (Perwira, Bintara, Tamtama, dll.)
      for (const sheetName of workbook.SheetNames) {
        const worksheet = workbook.Sheets[sheetName];
        if (!worksheet) continue;
        const sheetJson: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

        for (const row of sheetJson) {
          const cleanRow: any = {};
          for (const key of Object.keys(row)) {
            const cleanKey = key.toUpperCase().trim();
            let value = row[key];
            if (typeof value === "string") {
              value = value.trim();
            }
            cleanRow[cleanKey] = value;
          }

          if (isRowValid(cleanRow)) {
            cleanRow._SOURCE_FILE = file.name;
            cleanRow._SOURCE_MTIME_MS = file.mtimeMs;
            records.push(cleanRow);
          }
        }
      }
    }
  } catch (err) {
    console.error(`[Folder Sumber] Gagal menguraikan berkas ${file.name}:`, err);
  }
  return records;
}

function initBaselineExcelIfEmpty(initialData?: any[]) {
  if (!fs.existsSync(SUMBER_DIR)) {
    fs.mkdirSync(SUMBER_DIR, { recursive: true });
  }
  const files = fs
    .readdirSync(SUMBER_DIR)
    .filter(
      f =>
        !f.startsWith(".") &&
        !f.startsWith("~$") &&
        !isInternalPatiOrMetaFile(f) &&
        [".xlsx", ".xls", ".csv", ".json"].includes(path.extname(f).toLowerCase())
    );
  if (files.length === 0) {
    try {
      const dataToExport = (initialData && initialData.length > 0) ? initialData.filter(r => !isITOrInformatika(r)) : mockPersonnelData.filter(r => !isITOrInformatika(r));
      const ws = XLSX.utils.json_to_sheet(dataToExport);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Database Personel Lek");
      const outPath = path.join(SUMBER_DIR, "DATABASE_PERSONEL_LEK_TERBARU.xlsx");
      XLSX.writeFile(wb, outPath);
      console.log(`[Folder Sumber] Berkas Excel dasar dibuat otomatis: ${outPath} (${dataToExport.length} personel)`);
    } catch (e) {
      console.warn("[Folder Sumber] Gagal membuat berkas Excel dasar:", e);
    }
  }
}

const GOOGLE_DRIVE_FOLDER_ID = "1tfpS2C2VFCDeIBD-st6Aq1bLgrBFQdHhUW9wNxbSajvHKhaE4b-Nb--oIfYW8FMKdoNEmfW9";
const GOOGLE_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${GOOGLE_DRIVE_FOLDER_ID}`;

interface DriveSourceTarget {
  id: string;
  name: string;
  rawTitle?: string;
  driveModifiedMs?: number;
}

const PRIMARY_DRIVE_FILES: DriveSourceTarget[] = [
  {
    id: "1e0Ka4c9wMKMWXvC0zgYq3-yZuW0fq75Y",
    name: "MASTER PA.xlsx",
    rawTitle: "MASTER PA"
  },
  {
    id: "1NiIFpLc9sS81BMZuBygfGSTmMw45MfVZ",
    name: "MASTER BATA - solichun ichun.xlsx",
    rawTitle: "MASTER BATA - solichun ichun.xlsx"
  }
];

let lastDriveSyncTime = 0;

// Header HTTP Anti-Cache untuk setiap penarikan data keluar (Google Drive / eksternal)
const ANTI_CACHE_FETCH_OPTIONS: RequestInit = {
  cache: "no-store",
  headers: {
    "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
    "User-Agent": "Mozilla/5.0 (compatible; DiskomlekauDataSync/2.0; +no-cache)"
  }
};

/**
 * Mengonversi format waktu modifikasi Google Drive (misal: "5:51 pm" untuk hari ini,
 * atau "Sep 30" untuk tanggal tahun berjalan) menjadi epoch timestamp (ms) yang akurat.
 */
function parseGoogleDriveModifiedString(rawModified: string): number {
  const now = new Date();
  // Normalisasi spasi unicode seperti narrow no-break space (\u202f) atau non-breaking space (\u00a0)
  const clean = rawModified.replace(/[\u202f\u00a0]/g, " ").trim();
  if (!clean) return now.getTime();

  // 1. Jika format adalah jam hari ini (contoh: "5:51 pm", "17:51", "09:30 am") -> berarti dimodifikasi HARI INI (paling baru!)
  const timeMatch = clean.match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/i);
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10);
    const minutes = parseInt(timeMatch[2], 10);
    const ampm = timeMatch[3]?.toLowerCase();
    if (ampm === "pm" && hours < 12) hours += 12;
    if (ampm === "am" && hours === 12) hours = 0;
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);
    return todayDate.getTime();
  }

  // 2. Jika format adalah Bulan & Tanggal tanpa tahun (contoh: "Sep 30" atau "30 Sep") -> gunakan tahun berjalan
  const monthNames: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, mei: 4, jun: 5,
    jul: 6, aug: 7, agu: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, des: 11
  };
  const mdMatch = clean.match(/^([a-zA-Z]{3,})\s+(\d{1,2})$/) || clean.match(/^(\d{1,2})\s+([a-zA-Z]{3,})$/);
  if (mdMatch) {
    const isMonthFirst = isNaN(parseInt(mdMatch[1], 10));
    const mStr = (isMonthFirst ? mdMatch[1] : mdMatch[2]).toLowerCase().slice(0, 3);
    const day = parseInt(isMonthFirst ? mdMatch[2] : mdMatch[1], 10);
    if (mStr in monthNames && !isNaN(day)) {
      let year = now.getFullYear();
      const candidate = new Date(year, monthNames[mStr], day, 12, 0, 0);
      if (candidate.getTime() > now.getTime() + 24 * 60 * 60 * 1000) {
        year -= 1;
      }
      return new Date(year, monthNames[mStr], day, 12, 0, 0).getTime();
    }
  }

  // 3. Format tanggal lengkap lainnya
  const parsed = Date.parse(clean);
  if (!isNaN(parsed)) {
    return parsed;
  }
  return now.getTime();
}

/**
 * Memastikan nama berkas dari Google Drive memiliki ekstensi .xlsx jika belum memiliki ekstensi
 * (contoh: "MASTER PA" -> "MASTER PA.xlsx") agar dapat disimpan dan dibaca di folder sumber.
 */
function normalizeDriveFileName(rawTitle: string): string {
  const cleanTitle = rawTitle.trim();
  const ext = path.extname(cleanTitle).toLowerCase();
  if ([".xlsx", ".xls", ".csv", ".json"].includes(ext)) {
    return cleanTitle;
  }
  return `${cleanTitle}.xlsx`;
}

/**
 * Memindai daftar berkas terbaru secara dinamis langsung dari Google Drive Folder
 * dan mengurutkannya berdasarkan waktu modifikasi terakhir (last updated).
 */
async function discoverLatestDriveFolderFiles(): Promise<{ targets: DriveSourceTarget[]; isLiveDiscovery: boolean }> {
  const liveDiscoveredMap = new Map<string, DriveSourceTarget>();

  try {
    const cacheBuster = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const folderViewUrl = `https://drive.google.com/embeddedfolderview?id=${GOOGLE_DRIVE_FOLDER_ID}&_t=${cacheBuster}#list`;
    const res = await fetch(folderViewUrl, {
      ...ANTI_CACHE_FETCH_OPTIONS,
      signal: AbortSignal.timeout(7000)
    });
    if (res.ok) {
      const html = await res.text();
      // Ekstrak setiap entri berkas dari tampilan embeddedfolderview Google Drive (termasuk file spreadsheet tanpa ekstensi .xlsx di judulnya)
      const entryRegex = /id="entry-([a-zA-Z0-9_-]+)"[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>[\s\S]*?<div class="flip-entry-last-modified"><div>([^<]*)<\/div>/g;
      let match: RegExpExecArray | null;
      while ((match = entryRegex.exec(html)) !== null) {
        const fileId = match[1].trim();
        const rawTitle = match[2].trim();
        const rawModified = match[3].trim();
        if (!rawTitle || isInternalPatiOrMetaFile(rawTitle)) continue;

        const normalizedName = normalizeDriveFileName(rawTitle);
        const driveModifiedMs = parseGoogleDriveModifiedString(rawModified);
        liveDiscoveredMap.set(fileId, {
          id: fileId,
          name: normalizedName,
          rawTitle,
          driveModifiedMs
        });
      }
    }
  } catch (err) {
    console.warn("[Google Drive Discovery] Gagal memindai daftar folder dinamis, menggunakan daftar utama:", err);
  }

  if (liveDiscoveredMap.size > 0) {
    const sortedLive = Array.from(liveDiscoveredMap.values()).sort(
      (a, b) => (b.driveModifiedMs || 0) - (a.driveModifiedMs || 0)
    );
    return { targets: sortedLive, isLiveDiscovery: true };
  }

  return { targets: PRIMARY_DRIVE_FILES, isLiveDiscovery: false };
}

/**
 * Mengunduh buffer berkas dari Google Drive dengan mekanisme Anti-Cache,
 * mendukung baik file Excel (.xlsx) maupun Google Spreadsheet native.
 */
async function downloadDriveFileBuffer(fileId: string): Promise<Buffer | null> {
  const cacheBuster = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const candidateUrls = [
    `https://docs.google.com/uc?id=${fileId}&export=download&_t=${cacheBuster}`,
    `https://docs.google.com/spreadsheets/d/${fileId}/export?format=xlsx&_t=${cacheBuster}`
  ];

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        ...ANTI_CACHE_FETCH_OPTIONS,
        signal: AbortSignal.timeout(8000)
      });
      const contentType = String(res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && !contentType.includes("text/html")) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 1000) {
          return buf;
        }
      }
    } catch {
      // Coba URL kandidat berikutnya
    }
  }
  return null;
}

async function syncDriveFolderToSumber(force = false): Promise<boolean> {
  // Jika force = true, wajib tarik data real-time saat itu juga (bypass throttle 10 menit)
  if (!force && Date.now() - lastDriveSyncTime < 10 * 60 * 1000) {
    return false;
  }

  let updatedAny = false;
  try {
    if (!fs.existsSync(SUMBER_DIR)) {
      fs.mkdirSync(SUMBER_DIR, { recursive: true });
    }

    const { targets, isLiveDiscovery } = await discoverLatestDriveFolderFiles();
    const activeTargetNames = new Set(targets.map(t => t.name));

    for (const target of targets) {
      const localPath = path.join(SUMBER_DIR, target.name);
      const buf = await downloadDriveFileBuffer(target.id);

      if (buf && buf.length > 1000) {
        let shouldWrite = true;
        if (fs.existsSync(localPath)) {
          try {
            const existingBuf = fs.readFileSync(localPath);
            // Bandingkan isi byte secara penuh (bukan sekadar ukuran file!) agar perubahan sel dengan ukuran byte sama tetap terdeteksi
            if (existingBuf.equals(buf)) {
              shouldWrite = false;
            }
          } catch {
            shouldWrite = true;
          }
        }

        const effectiveDate = target.driveModifiedMs ? new Date(target.driveModifiedMs) : new Date();

        if (shouldWrite) {
          fs.writeFileSync(localPath, buf);
          try {
            fs.utimesSync(localPath, effectiveDate, effectiveDate);
          } catch {
            // ignore utimes error if any
          }
          console.log(
            `[Google Drive Folder Sync] Berkas TERBARU ${target.name} (ID: ${target.id}) berhasil ditarik & diperbarui (${buf.length} bytes, Last Modified: ${effectiveDate.toISOString()}).`
          );
          updatedAny = true;
        } else if (target.driveModifiedMs && fs.existsSync(localPath)) {
          // Pastikan mtime berkas lokal selaras dengan urutan waktu modifikasi di Google Drive
          const stat = fs.statSync(localPath);
          if (Math.abs(target.driveModifiedMs - stat.mtimeMs) > 1000) {
            try {
              fs.utimesSync(localPath, effectiveDate, effectiveDate);
            } catch {
              // ignore
            }
          }
        }
      }
    }

    // Bersihkan berkas Excel lama di folder sumber yang sudah dihapus/diganti di Google Drive Folder
    // (Contoh: ketika "MASTER PERWIRA - binprof lek.xlsx" telah digantikan oleh "MASTER PA" di Google Drive)
    if (isLiveDiscovery && activeTargetNames.size > 0) {
      const localEntries = fs.readdirSync(SUMBER_DIR, { withFileTypes: true });
      for (const entry of localEntries) {
        if (!entry.isFile()) continue;
        const fName = entry.name;
        if (fName.startsWith(".") || fName.startsWith("~$") || isInternalPatiOrMetaFile(fName)) continue;
        const ext = path.extname(fName).toLowerCase();
        if ([".xlsx", ".xls", ".csv"].includes(ext) && !activeTargetNames.has(fName)) {
          try {
            fs.unlinkSync(path.join(SUMBER_DIR, fName));
            console.log(`[Google Drive Folder Sync] Menghapus berkas lama yang sudah digantikan di Google Drive: ${fName}`);
            updatedAny = true;
          } catch (delErr) {
            console.warn(`[Google Drive Folder Sync] Gagal menghapus berkas usang ${fName}:`, delErr);
          }
        }
      }
    }

    lastDriveSyncTime = Date.now();
  } catch (err) {
    console.warn(`[Google Drive Folder Sync] Gagal menyinkronkan dari Google Drive folder:`, err);
  }
  return updatedAny;
}

async function loadPersonnelData(forceRefresh = false) {
  // Arsitektur Local-First: TIDAK memanggil Google Drive maupun Apps Script /exec.
  // Data dibaca dari penyimpanan pusat lokal (sumber/hub_store.json) dan berkas lokal sumber/ sebagai seed awal.
  const latestFiles = getLatestFilesFromSumber();
  const newestMtime = latestFiles.length > 0 ? Math.max(...latestFiles.map(f => f.mtimeMs)) : 0;
  const hasNewerFile = newestMtime > lastActiveFileTime;

  if (personnelCache.length > 0 && !forceRefresh && !hasNewerFile) {
    return personnelCache;
  }

  const parsedRecords: any[] = [];

  if (latestFiles.length > 0) {
    console.log(
      `[Local Seed] Membaca berkas lokal folder sumber: ${latestFiles
        .map(f => `${f.name} (${f.lastModifiedISO})`)
        .join(" -> ")}`
    );
    for (const file of latestFiles) {
      const recs = parseFileRecords(file);
      parsedRecords.push(...recs);
    }

    if (parsedRecords.length > 0) {
      lastActiveSourceFile = latestFiles.map(f => f.name).join(", ");
      lastActiveFileTime = newestMtime;
      lastSourceType = "local_hub";
    }
  }

  // Merge & de-duplicate berdasarkan NRP dengan memastikan DATA DARI FILE PALING BARU SELALU MENANG
  let finalDataset: any[] = [];
  if (parsedRecords.length > 0) {
    // Pastikan seluruh record diurutkan berdasarkan timestamp modifikasi file sumber terbaru (descending)
    parsedRecords.sort((a, b) => (b._SOURCE_MTIME_MS || 0) - (a._SOURCE_MTIME_MS || 0));

    const uniqueMap = new Map<string, any>();
    for (const record of parsedRecords) {
      const nrp = String(record.NRP || record["N R P"] || "").trim();
      if (nrp && !isITOrInformatika(record)) {
        // Hanya set jika NRP belum ada di uniqueMap, sehingga record dari file dengan timestamp PALING BARU tidak pernah ditimpa file lama
        if (!uniqueMap.has(nrp)) {
          uniqueMap.set(nrp, record);
        }
      }
    }
    finalDataset = Array.from(uniqueMap.values());
    // Inisialisasi berkas Excel di folder sumber jika folder sumber masih kosong
    initBaselineExcelIfEmpty(finalDataset);
  } else {
    // If google drive fetch yielded no data, use the high-quality local fallback data
    console.log("Using high-quality mock personnel dataset fallback...");
    finalDataset = [...mockPersonnelData].filter((r: any) => !isITOrInformatika(r));
    lastActiveSourceFile = "Database Terintegrasi (Standar)";
    lastActiveFileTime = Date.now();
    lastSourceType = "fallback_mock";

    // Inisialisasi berkas Excel dasar di folder sumber jika kosong
    initBaselineExcelIfEmpty();
  }

  // Post-process rows to enrich with Date objects and calculation metrics
  const processedData = finalDataset.map((row: any) => {
    // Hilangkan semua personel dengan Sub Korp / Profesi Informatika
    if (isITOrInformatika(row)) {
      return null;
    }

    // Standardize variables with comprehensive spreadsheet fallback mappings
    const nrp = String(row.NRP || row["N R P"] || "").trim();
    const nama = String(row.NAMA || "").trim();
    
    let pangkat = String(row.PANGKAT || row.PKT || "").trim();
    // Remove TNI or Special Corps suffixes (e.g. "Marsma TNI", "Letkol Lek" -> "Marsma", "Letkol")
    pangkat = pangkat.replace(/\s+TNI.*$/i, "").replace(/\s+Lek.*$/i, "").trim();

    // Pastikan data mutakhir untuk Marsekal TNI Yusuf Jauhari (Bintang 4) dengan jabatan merangkap
    if (nama.toLowerCase().includes("yusuf jauhari") || nrp === "514557" || nrp === "512301") {
      pangkat = "Marsekal";
      row.JABATAN = "Wakil Menteri Pertahanan (Wamenhan) RI / Kabaloghan Kemhan RI";
      row.JAB = row.JABATAN;
    }

    // Sesuaikan Sub Korp adalah sama dengan Profesi sesuai pada kolom database personel (Radar, Komunikasi, Avionik)
    // Sesuai ketentuan dinas: Personel dengan kejuruan/sub korp Alnavud / Albanav masuk ke sub korp / profesi Avionik
    let rawSub = String(row.SUB_KORPS || row.PROFESI || row.KEJURUAN || row.JUR || "").trim();
    const subLower = rawSub.toLowerCase();
    let subKorps = "Radar";
    if (subLower.includes("rad") || subLower.includes("mondar")) {
      subKorps = "Radar";
    } else if (subLower.includes("kom") || subLower.includes("monrad") || subLower.includes("ponlek") || subLower.includes("alkom") || subLower.includes("telekom") || subLower.includes("komunikasi") || subLower.includes("pllu")) {
      subKorps = "Komunikasi";
    } else if (subLower.includes("avi") || subLower.includes("albanav") || subLower.includes("alnavud") || subLower.includes("alnav") || subLower.includes("avionik")) {
      subKorps = "Avionik";
    } else {
      subKorps = "Radar"; // fallback default
    }

    // Pastikan jika ada catatan kejuruan Alnavud/Alnav/Albanav, otomatis dialihkan ke Avionik
    const kejuruanCheck = String(row.KEJURUAN || "").toLowerCase();
    if (kejuruanCheck.includes("alnav") || kejuruanCheck.includes("albanav") || kejuruanCheck.includes("avionik")) {
      subKorps = "Avionik";
    }

    // Sub Korp adalah sama dengan Profesi pada kolom database personel
    const profesi = subKorps;

    // Determine Status Dinas dynamically based on JABATAN / SATUAN keywords
    const jabatanRaw = String(row.JABATAN || row.JAB || row.JAB_TERAKHIR || row.JABATAN_TERAKHIR || row.JAB_SEKARANG || "").trim();
    const kesatuanRaw = String(row.KESATUAN || row.SATUAN || "").trim();
    let { kotama, kotas, satuan } = parseJabatan(jabatanRaw, kesatuanRaw);
    
    // Penyesuaian Baku: Personel dengan jabatan di Subdisbinproflek masuk dalam satuan Diskomlekau
    if (
      /subdisbinprof|subdis\s*binprof|binproflek|binprof\s*lek/i.test(jabatanRaw) ||
      /subdisbinprof|subdis\s*binprof|binproflek|binprof\s*lek/i.test(kesatuanRaw)
    ) {
      kotama = "Mabesau";
      kotas = "Diskomlekau";
      satuan = "Diskomlekau";
    }
    
    const jabatan = jabatanRaw.toLowerCase();
    const satuanRaw = String(row.SATUAN || "").toLowerCase();
    let statusDinas = String(row.STATUS_DINAS || "").trim();
    if (!statusDinas) {
      if (jabatan.includes("luar struktural") || jabatan.includes("mabes tni") || satuanRaw.includes("mabes tni") || jabatan.includes("kemhan") || satuanRaw.includes("kemhan")) {
        statusDinas = "Luar Struktural";
      } else if (jabatan.includes("siswa") || jabatan.includes("dik") || jabatan.includes("pendidikan") || satuanRaw.includes("sekolah")) {
        statusDinas = "Pendidikan";
      } else {
        statusDinas = "Struktural";
      }
    }

    let sumberPa = String(row.sumber_masuk || row.SUMBER_PA || row.ASLMSK || row.LLS || "").trim();
    const ttlLulus = String(row["TTL/LULUS/TMT PA"] || row["TTL / LULUS / TMT PA"] || "");
    const sUpper = (sumberPa + " " + ttlLulus).toUpperCase();
    if (sUpper.includes("AAU")) {
      sumberPa = "AAU";
    } else if (sUpper.includes("SETUKPA") || sUpper.includes("TUKPA") || sUpper.includes("SECAPA")) {
      sumberPa = "Setukpa";
    } else if (sUpper.includes("SEMAPA") || sUpper.includes("PA PK") || sUpper.includes("PA-PK") || (sUpper.includes("PK") && !sUpper.includes("BA") && !sUpper.includes("TA"))) {
      sumberPa = "Semapa PK";
    } else if (sUpper.includes("SEMABA") || sUpper.includes("BA PK") || sUpper.includes("BA-PK")) {
      sumberPa = "Semaba PK";
    } else if (sUpper.includes("SETUKBA") || sUpper.includes("TUKBA") || sUpper.includes("SECABA")) {
      sumberPa = "Setukba";
    } else if (sUpper.includes("SEMATA") || sUpper.includes("TA PK") || sUpper.includes("TA-PK")) {
      sumberPa = "Semata PK";
    }

    const rawThnStr = String(row.tahun_lulus ?? row.THN ?? row.TAHUN_LULUS ?? row.MSK ?? "").trim();
    let tahunLulus = 0;
    if (rawThnStr === "00" || rawThnStr === "0" || rawThnStr === "'00") {
      tahunLulus = 2000;
    } else if (rawThnStr === "10" || rawThnStr === "'10") {
      tahunLulus = 2010;
    } else if (rawThnStr) {
      const parsed = parseInt(rawThnStr);
      if (!isNaN(parsed)) {
        if (parsed >= 1950 && parsed <= 2040) {
          tahunLulus = parsed;
        } else if (parsed >= 0 && parsed < 100) {
          tahunLulus = parsed < 35 ? 2000 + parsed : 1900 + parsed;
        }
      }
    }

    // Ekstraksi tahun dari string TTL/LULUS/TMT PA jika tahunLulus belum terdeteksi
    if (!tahunLulus && ttlLulus) {
      const match = ttlLulus.match(/(?:AAU|SEMAPA|SETUKPA|SEMABA|SETUKBA|SEMATA|PA PK|PK)[^\d]*((?:19|20)\d{2})/i) || ttlLulus.match(/((?:19|20)\d{2})/);
      if (match) {
        tahunLulus = parseInt(match[1]);
      }
    }

    const dikbangFields = [
      row.DIKBANG,
      row.DIKMILTI,
      row.DIKBANGUM,
      row.__EMPTY,
      row.__EMPTY_1,
      row.__EMPTY_2,
      row.TRAINING,
      row["KURSUS / DIKLAT"]
    ];
    const dikbang = dikbangFields.filter(Boolean).map(v => String(v).trim()).join(" / ");

    let pendidikan = String(row.PENDIDIKAN || row.DIKUMTI || "").trim();
    const eduUpper = pendidikan.toUpperCase();
    if (eduUpper.includes("S-2") || eduUpper.includes("S2")) pendidikan = "S2";
    else if (eduUpper.includes("S-1") || eduUpper.includes("S1")) pendidikan = "S1";
    else if (eduUpper.includes("S-3") || eduUpper.includes("S3")) pendidikan = "S3";
    else if (eduUpper.includes("D-3") || eduUpper.includes("D3")) pendidikan = "D3";
    else if (eduUpper.includes("SMA") || eduUpper.includes("SMK") || eduUpper.includes("SLTA")) pendidikan = "SMA";

    let tglLahir = parseExcelDate(row["TGL LAHIR"] || row.TGL_LAHIR || row.TGLLAHIR || "");
    let tmtPangkat = parseExcelDate(row["TMT PKT"] || row.TMT_PANGKAT || row.TMTPKT || "");
    let tmtJabatan = parseExcelDate(row["TMT JAB"] || row["TMT_JAB"] || row["TMT JABATAN"] || row.TMT_JAB || row.TMT_SKEP || row.TGL_SKEP || row.SKEP || "");

    // Standardize TGL_LAHIR and TMT_PANGKAT formats if string but formatted differently (e.g., DD-MM-YYYY or DD/MM/YYYY)
    const parseFormattedDate = (str: string) => {
      if (!str) return null;
      const s = String(str).trim();
      if (s.includes("-")) {
        const parts = s.split("-");
        if (parts[0].length === 4) return s; // already YYYY-MM-DD
        if (parts.length >= 3 && parts[2].length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`; // DD-MM-YYYY
      }
      if (s.includes("/")) {
        const parts = s.split("/");
        if (parts.length >= 3 && parts[2].length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`; // DD/MM/YYYY
      }
      const parsed = Date.parse(s);
      if (!isNaN(parsed)) {
        const date = new Date(parsed);
        return date.toISOString().split("T")[0];
      }
      return s;
    };

    const cleanTglLahir = parseFormattedDate(tglLahir) || tglLahir;
    const cleanTmtPangkat = parseFormattedDate(tmtPangkat) || tmtPangkat;
    const cleanTmtJabatan = parseFormattedDate(tmtJabatan) || tmtJabatan || cleanTmtPangkat;

    // Menghitung BUP dan Tanggal Pensiun resmi sesuai SE/23/VIII/2025 & UU No 3 Tahun 2025:
    // Pati Bintang 4: 63 thn, Bintang 3: 62 thn, Bintang 2: 61 thn, Bintang 1: maks 60 thn (transisi), Pamen/Pama: 58 thn, Ba/Ta: 55 thn (transisi 53-55 thn)
    const bupResult = calculateBUPAndPensionDate(cleanTglLahir, pangkat);
    const tglPensiun = bupResult.tglPensiun;
    const bupAge = bupResult.bupAge;
    const keteranganBUP = bupResult.keteranganBUP;
    const isOfficer = ["letda", "lettu", "kapten", "mayor", "letkol", "kolonel", "marsma", "marsda", "marsdya", "marsekal"].some(r => pangkat.toLowerCase().includes(r));

    // Calculate UKP Promotion Eligibility Date based on SE/9/IV/2025 & Perpang TNI No 15 Tahun 2025
    let tmtBaruEligible = "";
    let mdpDibutuhkan = 99;
    const isPati = ["marsma", "marsda", "marsdya", "marsekal"].some(r => pangkat.toLowerCase().includes(r));
    if (isPati) {
      mdpDibutuhkan = 0;
      tmtBaruEligible = cleanTmtPangkat || "2025-04-01";
    } else {
      const ukpDetail = calculateUKPEligibilityDetails(pangkat, sumberPa, tahunLulus, dikbang, cleanTmtPangkat);
      mdpDibutuhkan = ukpDetail.mdpDibutuhkan;
      tmtBaruEligible = ukpDetail.eligibleDate;
    }

    let rawTmpLahir = String(
      row["TMP_LHR"] ||
      row["TMP LAHIR"] ||
      row["TEMPAT LAHIR"] ||
      row["TMP_LAHIR"] ||
      row["TMPLHR"] ||
      row["TEMPAT"] ||
      row["TMP_LHR "] ||
      row.TMP_LAHIR ||
      row.TEMPAT_LAHIR ||
      row.tempatLahir ||
      ""
    ).trim();
    let cleanTmpLahir = "";
    if (rawTmpLahir && !rawTmpLahir.match(/^\d+$/)) {
      cleanTmpLahir = rawTmpLahir
        .toLowerCase()
        .split(" ")
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    }

    if (!cleanTmpLahir && nrp) {
      const fallbackP = mockPersonnelData.find(m => m.NRP === nrp);
      if (fallbackP) {
        cleanTmpLahir = fallbackP.TEMPAT_LAHIR || fallbackP.TMP_LAHIR || "";
      }
    }

    return {
      NRP: nrp,
      NAMA: nama,
      PANGKAT: pangkat,
      SUB_KORPS: subKorps,
      SUB_KORP: subKorps,
      PROFESI: profesi, // Sub Korp adalah sama dengan Profesi sesuai pada kolom database personel
      JABATAN: jabatanRaw || "-",
      KOTAMA: kotama,
      KOTAS: kotas,
      SATUAN: satuan,
      STATUS_DINAS: statusDinas,
      TMP_LAHIR: cleanTmpLahir || undefined,
      TEMPAT_LAHIR: cleanTmpLahir || undefined,
      TGL_LAHIR: cleanTglLahir,
      TMT_PANGKAT: cleanTmtPangkat,
      TMT_JABATAN: cleanTmtJabatan,
      TGL_SKEP: cleanTmtJabatan,
      SUMBER_PA: sumberPa,
      TAHUN_LULUS: tahunLulus,
      sumber_masuk: sumberPa,
      tahun_lulus: tahunLulus,
      DIKBANG: dikbang,
      PENDIDIKAN: pendidikan,
      TGL_PENSIUN: tglPensiun,
      BUP_AGE: bupAge,
      KETERANGAN_BUP: keteranganBUP,
      UKP_ELIGIBLE_DATE: tmtBaruEligible,
      MDP_DIBUTUHKAN: mdpDibutuhkan,
    };
  });

  // Hilangkan semua personel dengan Sub Korp / Profesi Informatika secara mutlak
  const cleanProcessedData = (processedData.filter(Boolean) as any[]).filter(
    (p: any) =>
      p &&
      p.SUB_KORPS !== "Informatika" &&
      p.PROFESI !== "Informatika" &&
      !isITOrInformatika(p)
  );

  personnelCache = cleanProcessedData;
  lastFetchedTime = Date.now();
  // Seed pos sinkronisasi lokal pusat sekali jika hub_store.json masih kosong
  seedPersonnelIfEmpty(cleanProcessedData);
  return cleanProcessedData;
}

// 1. GET /api/personel - Ambil daftar personel dari Pos Sinkronisasi Lokal Pusat (Local-First)
app.get("/api/personel", async (_req, res) => {
  try {
    const store = loadHubStore();
    if (Object.keys(store.personnel).length === 0) {
      await loadPersonnelData(false);
    }
    const snapshot = getPublicSnapshot();
    res.json({
      success: true,
      data: snapshot.personnel,
      sourceInfo: {
        source: "local_hub",
        fileName: "Penyimpanan Lokal Aman (Pusat)",
        lastUpdated: snapshot.syncedAt,
        revision: snapshot.revision,
        totalRecords: snapshot.personnel.length,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || "Gagal membaca basis data lokal." });
  }
});

// ============================================================================
// HAK AKSES ADMINISTRATOR (Verifikasi Password Server-Side + Token Bearer)
// ============================================================================

app.post("/api/kasubdis/unlock", (req, res) => {
  const clientKey = String(req.ip || req.socket.remoteAddress || "unknown");
  const rate = checkRateLimit(clientKey);
  if (!rate.allowed) {
    return res.status(429).json({
      ok: false,
      error: `Terlalu banyak percobaan. Silakan tunggu ${rate.retryAfterSec} detik.`,
    });
  }

  const password = String(req.body?.password ?? "").trim();
  if (!verifyKasubdisPasscode(password)) {
    recordFailedAttempt(clientKey);
    return res.status(401).json({
      ok: false,
      error: "Password Administrator tidak sesuai.",
    });
  }

  clearFailedAttempts(clientKey);
  const session = createKasubdisSession();
  recordAccessAudit("BUKA_AKSES", "Sesi tulis Administrator dibuka.", KASUBDIS_ACTOR);
  return res.json({
    ok: true,
    token: session.token,
    actor: session.actor,
    expiresAt: session.expiresAt,
  });
});

app.post("/api/kasubdis/lock", (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokeKasubdisSession(token);
    recordAccessAudit("KUNCI_AKSES", "Sesi tulis Administrator dikunci kembali.", KASUBDIS_ACTOR);
  }
  return res.json({ ok: true });
});

app.post("/api/kasubdis/change-password", requireKasubdisAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword ?? "");
  const newPassword = String(req.body?.newPassword ?? "").trim();

  if (!verifyKasubdisPasscode(currentPassword)) {
    return res.status(401).json({ ok: false, error: "Password lama tidak sesuai." });
  }
  if (newPassword.length < 3) {
    return res.status(400).json({ ok: false, error: "Password baru minimal 3 karakter." });
  }
  if (process.env.KASUBDIS_PASSCODE) {
    return res.status(400).json({
      ok: false,
      error: "Password saat ini dikunci oleh environment variable KASUBDIS_PASSCODE di server.",
    });
  }

  const { hashHex, saltHex } = hashPasscode(newPassword);
  saveHubCustomPassword(hashHex, saltHex, KASUBDIS_ACTOR);
  return res.json({ ok: true, message: "Password Administrator berhasil diperbarui." });
});

// ============================================================================
// RINGKASAN PUBLIK NON-PII (AGREGAT STATISTIK + REGULASI UMUM/PUBLIK SAJA)
// ============================================================================

app.get("/api/public/summary", (_req, res) => {
  try {
    const store = loadHubStore();
    const personnelList = Object.values(store.personnel || {}) as Personnel[];
    const regulationList = Object.values(store.regulations || {}) as any[];
    const summary = computePublicAggregateSummary(
      personnelList,
      regulationList,
      store.lastSyncedAt || new Date().toISOString()
    );
    return res.json({
      ok: true,
      summary: {
        ...summary,
        source: "server",
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Gagal memuat ringkasan statistik publik.",
    });
  }
});

// ============================================================================
// POS SINKRONISASI PUSAT ANTAR-APK / PWA (LOCAL-FIRST + MULTI-USER)
// ============================================================================

app.get("/api/hub/status", async (_req, res) => {
  try {
    const store = loadHubStore();
    if (Object.keys(store.personnel).length === 0) {
      await loadPersonnelData(false);
    }
    const meta = getHubMeta(loadHubStore());
    return res.json({ ok: true, ...meta });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Gagal memeriksa status pusat." });
  }
});

app.get("/api/hub/snapshot", async (req, res) => {
  try {
    const store = loadHubStore();
    if (Object.keys(store.personnel).length === 0) {
      await loadPersonnelData(false);
    }
    const current = loadHubStore();
    const sinceRevision = Number(req.query.sinceRevision);
    if (!Number.isNaN(sinceRevision) && sinceRevision > 0 && sinceRevision === current.revision) {
      return res.json({
        ok: true,
        unchanged: true,
        revision: current.revision,
        syncedAt: current.lastSyncedAt,
        meta: getHubMeta(current),
      });
    }
    return res.json(getPublicSnapshot());
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Gagal memuat snapshot pusat." });
  }
});

app.get("/api/hub/audit", (_req, res) => {
  const store = loadHubStore();
  return res.json({ ok: true, auditLog: store.auditLog.slice(0, 200) });
});

app.get("/api/hub/backup", (_req, res) => {
  const snapshot = getPublicSnapshot();
  const backup = {
    format: "diskomlekau_backup_v1",
    exportedAt: new Date().toISOString(),
    revision: snapshot.revision,
    personnel: snapshot.personnel,
    kaporlap: snapshot.kaporlap,
    regulations: snapshot.regulations,
    auditLog: snapshot.auditLog,
  };
  res.setHeader("Content-Disposition", `attachment; filename="backup-diskomlekau-${Date.now()}.json"`);
  return res.json(backup);
});

// ---- MUTASI DATA (WAJIB TOKEN KASUBDIS BINPROFLEK: HTTP 401/403) ----

app.post("/api/hub/personnel/import", requireKasubdisAuth, (req, res) => {
  try {
    const categoryRaw = String(req.body?.category || "").toLowerCase();
    const category: PersonnelCategory =
      categoryRaw === "perwira" || categoryRaw === "tamtama" ? categoryRaw : "bintara";
    const mode = req.body?.mode === "replace" ? "replace" : "merge";
    const records = Array.isArray(req.body?.records) ? req.body.records : [];
    const sourceFileName = typeof req.body?.sourceFileName === "string" ? req.body.sourceFileName.slice(0, 120) : undefined;

    if (records.length === 0) {
      return res.status(400).json({ ok: false, error: "Daftar baris personel kosong." });
    }
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = importPersonnelBatch({ category, mode, records, sourceFileName, actor });
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal mengimpor data personel." });
  }
});

app.put("/api/hub/personnel/:nrp", requireKasubdisAuth, (req, res) => {
  try {
    const nrp = String(req.params.nrp || "").trim();
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = upsertSinglePersonnel({ ...(req.body || {}), NRP: nrp }, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal menyimpan data personel." });
  }
});

app.delete("/api/hub/personnel/:nrp", requireKasubdisAuth, (req, res) => {
  try {
    const nrp = String(req.params.nrp || "").trim();
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = deleteSinglePersonnel(nrp, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal menghapus data personel." });
  }
});

app.put("/api/hub/kaporlap/:nrp", requireKasubdisAuth, (req, res) => {
  try {
    const nrp = String(req.params.nrp || "").trim();
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = upsertKaporlap({ ...(req.body || {}), nrp }, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal menyimpan data Kaporlap." });
  }
});

app.delete("/api/hub/kaporlap/:nrp", requireKasubdisAuth, (req, res) => {
  try {
    const nrp = String(req.params.nrp || "").trim();
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = deleteKaporlap(nrp, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal menghapus data Kaporlap." });
  }
});

app.post("/api/hub/regulations", requireKasubdisAuth, (req, res) => {
  try {
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = upsertRegulation(req.body || {}, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal menambahkan regulasi." });
  }
});

app.put("/api/hub/regulations/:id", requireKasubdisAuth, (req, res) => {
  try {
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = upsertRegulation({ ...(req.body || {}), id: String(req.params.id || "") }, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal memperbarui regulasi." });
  }
});

app.delete("/api/hub/regulations/:id", requireKasubdisAuth, (req, res) => {
  try {
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = deleteRegulation(String(req.params.id || ""), actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal menghapus regulasi." });
  }
});

const handleClearRegulations = (req: express.Request, res: express.Response) => {
  try {
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = clearAllRegulations(actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal mengosongkan pustaka regulasi." });
  }
};

app.delete("/api/hub/regulations", requireKasubdisAuth, handleClearRegulations);
app.post("/api/hub/regulations/clear", requireKasubdisAuth, handleClearRegulations);

app.post("/api/hub/reset-cache", requireKasubdisAuth, (req, res) => {
  try {
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = resetHubCacheAndLogs(
      {
        clearRegulations: req.body?.clearRegulations !== false,
        clearAudit: req.body?.clearAudit !== false,
        clearPersonnel: req.body?.clearPersonnel === true,
        clearKaporlap: req.body?.clearKaporlap === true,
      },
      actor
    );
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal mereset cache pusat." });
  }
});

app.post("/api/hub/restore", requireKasubdisAuth, (req, res) => {
  try {
    const actor = (req as any).kasubdisActor || KASUBDIS_ACTOR;
    const result = restoreFromBackup(req.body || {}, actor);
    return res.json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || "Gagal memulihkan cadangan JSON." });
  }
});

// ============================================================================
// API ENDPOINTS PEJABAT TNI AU (PATI) - SINKRONISASI INTERNET & MINGGUAN
// ============================================================================

// GET /api/pati - Mengambil daftar Pejabat PATI TNI AU beserta metadata sinkronisasi mingguan (Anti-Cache)
app.get("/api/pati", (_req, res) => {
  try {
    const data = loadMasterPatiData(true);
    const metadata = loadPatiMeta(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");
    res.json({
      success: true,
      data,
      metadata
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Handler bersama untuk POST /api/pati/sync-internet dan /api/pati/sync
const handlePatiSyncInternet = async (req: express.Request, res: express.Response) => {
  try {
    const rawTrigger = String(req.body?.trigger || "").toLowerCase();
    const trigger = (rawTrigger === "automated_weekly" ? "automated_weekly" : "manual") as any;
    const ai = getAiClient();
    const result = await performInternetPatiSync(ai, trigger);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    res.json({
      success: true,
      ...result,
      metadata: loadPatiMeta(true)
    });
  } catch (error: any) {
    console.error("[API PATI Sync Error]:", error);
    res.status(500).json({
      success: false,
      error: error.message || "Gagal melakukan sinkronisasi data PATI dari internet"
    });
  }
};

app.post("/api/pati/sync-internet", handlePatiSyncInternet);
app.post("/api/pati/sync", handlePatiSyncInternet);

// Handler bersama untuk POST /api/pati/update-schedule dan /api/pati/schedule
const handlePatiUpdateSchedule = (req: express.Request, res: express.Response) => {
  try {
    const enabledVal =
      typeof req.body?.autoWeeklySyncEnabled === "boolean"
        ? req.body.autoWeeklySyncEnabled
        : typeof req.body?.enabled === "boolean"
        ? req.body.enabled
        : undefined;
    const meta = loadPatiMeta(true);
    if (typeof enabledVal === "boolean") {
      meta.autoWeeklySyncEnabled = enabledVal;
      savePatiMeta(meta);
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    res.json({
      success: true,
      metadata: meta
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

app.post("/api/pati/update-schedule", handlePatiUpdateSchedule);
app.post("/api/pati/schedule", handlePatiUpdateSchedule);

// Handler bersama untuk POST /api/pati/save-all dan /api/pati/update
const handlePatiSaveAll = (req: express.Request, res: express.Response) => {
  try {
    const { data } = req.body;
    if (Array.isArray(data)) {
      saveMasterPatiData(data);
      const meta = loadPatiMeta(true);
      meta.totalPatiCount = data.length;
      meta.lastSyncTime = Date.now();
      savePatiMeta(meta);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
      return res.json({ success: true, count: data.length, metadata: meta });
    }
    res.status(400).json({ success: false, error: "Data harus berupa array Pejabat PATI" });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

app.post("/api/pati/save-all", handlePatiSaveAll);
app.post("/api/pati/update", handlePatiSaveAll);

// Akun resmi Sistem Informasi Personel Korps Elektronika TNI AU (verifikasi scrypt)
const MILITARY_USERS = [
  {
    id: "kadiskomlekau",
    no: 1,
    username: "kadiskomlekau",
    aliases: ["kadiskomlekau"],
    nrp: "517461",
    jabatan: "Kadiskomlekau",
    pangkat: "Marsma TNI",
    nama: "I G.K. Alit Erbawa, S.T., M.M.",
    pangkatNama: "Marsma TNI I G.K. Alit Erbawa, S.T., M.M.",
    spesialisasi: "Avionik",
    role: "Kepala Dinas Komunikasi & Elektronika AU",
    passwordSalt: "7e795ee98b5472dd900bd01903b21ed4",
    passwordHash:
      "c7264d93a8c1832ca90a4b8c0f59ab17c2513559023fd877443652d6bd437098259396bc0bd0ee4cfa67096801e395a2f4107ebd95cedbdf380fe2dfd5f58264",
  },
  {
    id: "binproflek",
    no: 2,
    username: "binproflek",
    aliases: ["binproflek"],
    nrp: "BINPROFLEK",
    jabatan: "Binproflek Diskomlekau",
    pangkat: "Staf Binproflek",
    nama: "Pembinaan Profesi Korps Elektronika",
    pangkatNama: "Binproflek Diskomlekau",
    spesialisasi: "Radar",
    role: "Pembinaan Profesi Korps Elektronika TNI AU",
    passwordSalt: "813a10610b6e7bd62ffc84344ea570cc",
    passwordHash:
      "3a8f3da67f31f1fa7207962289ca34b192afa08645d9ab1b43c38353c62875f63d40b314d19617c6df5be45f7c199ab13c4422633f3ac17c324a46e0dcc485fe",
  },
];

function verifyMilitaryPassword(passwordInput: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(passwordInput, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

// POST /api/auth/login - Autentikasi akun resmi sistem
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ success: false, error: "Username dan Kata Sandi wajib diisi." });
  }

  const cleanUser = String(username).trim().toLowerCase();
  const cleanPass = String(password).trim();

  const user = MILITARY_USERS.find(
    (u) =>
      (u.username.toLowerCase() === cleanUser ||
        u.aliases.some((alias) => alias.toLowerCase() === cleanUser)) &&
      verifyMilitaryPassword(cleanPass, u.passwordSalt, u.passwordHash)
  );

  if (!user) {
    return res.status(401).json({
      success: false,
      error: "Username atau Kata Sandi tidak cocok.",
    });
  }

  return res.json({
    success: true,
    user: {
      id: user.id,
      no: user.no,
      username: user.username,
      aliases: user.aliases,
      nrp: user.nrp,
      jabatan: user.jabatan,
      pangkat: user.pangkat,
      nama: user.nama,
      pangkatNama: user.pangkatNama,
      spesialisasi: user.spesialisasi,
      role: user.role,
    },
  });
});

// Helper: Build compact, highly targeted context for Gemini to stay well under token limits
function buildSmartContext(message: string, personnelList: any[]) {
  const total = personnelList.length;
  let radarCount = 0, avioCount = 0, komCount = 0;
  let perwiraCount = 0, bintaraCount = 0, tamtamaCount = 0;
  const rankCounts: Record<string, number> = {};
  const kotamaCounts: Record<string, number> = {};
  const kotasCounts: Record<string, number> = {};
  const pensiunByYear: Record<string, number> = {};

  // Analytical Cohorts
  const dansatradCandidates: any[] = [];
  const ukpEligibleOfficers: any[] = [];
  const ukpEligibleBintara: any[] = [];
  const retiring2026_2028: any[] = [];
  const sekkauCandidates: any[] = [];
  const seskoauCandidates: any[] = [];

  for (const p of personnelList) {
    const sk = (p.SUB_KORPS || p.PROFESI || "").toLowerCase();
    if (sk.includes("radar")) radarCount++;
    else if (sk.includes("av")) avioCount++;
    else if (sk.includes("kom")) komCount++;

    const status = (p.STATUS_DINAS || "").toLowerCase();
    const pkt = (p.PANGKAT || "").trim().toUpperCase();
    const pktLower = (p.PANGKAT || "").trim().toLowerCase();
    const dik = (p.DIKBANG || "").toLowerCase();

    if (status.includes("perwira") || pkt.includes("KOL") || pkt.includes("MAY") || pkt.includes("KAP") || pkt.includes("LET") || pkt.includes("MARS")) {
      perwiraCount++;
    } else if (status.includes("bintara") || pkt.includes("SER") || pkt.includes("PEL")) {
      bintaraCount++;
    } else if (status.includes("tamtama") || pkt.includes("KOP") || pkt.includes("PRA")) {
      tamtamaCount++;
    } else {
      bintaraCount++;
    }

    if (pkt) rankCounts[pkt] = (rankCounts[pkt] || 0) + 1;
    const kot = p.KOTAMA || "Lainnya";
    kotamaCounts[kot] = (kotamaCounts[kot] || 0) + 1;
    const kotas = p.KOTAS || "Lainnya";
    kotasCounts[kotas] = (kotasCounts[kotas] || 0) + 1;

    if (p.TGL_PENSIUN) {
      const yr = String(p.TGL_PENSIUN).substring(0, 4);
      if (yr >= "2024" && yr <= "2040") {
        pensiunByYear[yr] = (pensiunByYear[yr] || 0) + 1;
      }
      if (yr === "2026" || yr === "2027" || yr === "2028") {
        retiring2026_2028.push(p);
      }
    }

    // Dansatrad / Komandan Radar Unit Candidates:
    // Mayor or Letkol Lek (Radar) with Sekkau or Seskoau
    if (sk.includes("radar") && (pktLower.includes("letkol") || pktLower.includes("mayor")) && (dik.includes("sekkau") || dik.includes("seskoau"))) {
      dansatradCandidates.push(p);
    }

    // UKP Candidates (Eligible by 2025/2026)
    if (p.UKP_ELIGIBLE_DATE && p.UKP_ELIGIBLE_DATE <= "2026-10-01") {
      if (pktLower.includes("let") || pktLower.includes("kap") || pktLower.includes("may") || pktLower.includes("kol") || pktLower.includes("mars")) {
        ukpEligibleOfficers.push(p);
      } else {
        ukpEligibleBintara.push(p);
      }
    }

    // Dikbang readiness:
    if (pktLower === "kapten" && !dik.includes("sekkau")) {
      sekkauCandidates.push(p);
    }
    if (pktLower === "mayor" && dik.includes("sekkau") && !dik.includes("seskoau")) {
      seskoauCandidates.push(p);
    }
  }

  // Tokenize user message for targeted relevance search
  const stopWords = new Set([
    "dan", "di", "ke", "dari", "yang", "pada", "untuk", "dengan", "adalah", "ini", "itu",
    "atau", "apakah", "siapa", "berapa", "tolong", "bisa", "mohon", "ada", "apa", "saja",
    "tampilkan", "cari", "carikan", "data", "daftar", "personel", "tni", "au", "lek", "elektronika"
  ]);

  const rawTokens = message
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(t => t.length >= 2 && !stopWords.has(t));

  const q = message.toLowerCase();
  const isDansatradQuery = q.includes("dansatrad") || q.includes("satrad") || q.includes("komandan") || q.includes("calon") || q.includes("rekomendasi");
  const isUKPQuery = q.includes("ukp") || q.includes("kenaikan pangkat") || q.includes("promosi");
  const isPensiunQuery = q.includes("pensiun") || q.includes("bup") || q.includes("retire");
  const isDikbangQuery = q.includes("dikbang") || q.includes("sekkau") || q.includes("seskoau") || q.includes("pendidikan");

  let matched: any[] = [];

  // Inject analytical cohorts directly when intent matches
  if (isDansatradQuery) {
    matched.push(...dansatradCandidates.slice(0, 15));
  } else if (isUKPQuery) {
    matched.push(...ukpEligibleOfficers.slice(0, 20));
  } else if (isPensiunQuery) {
    matched.push(...retiring2026_2028.slice(0, 20));
  } else if (isDikbangQuery) {
    matched.push(...seskoauCandidates.slice(0, 10), ...sekkauCandidates.slice(0, 10));
  }

  let scoredCount = 0;
  // Scored matching for specific terms, names, NRPs
  if (rawTokens.length > 0) {
    const scored = personnelList.map(p => {
      let score = 0;
      const nrp = String(p.NRP || "").toLowerCase();
      const nama = String(p.NAMA || "").toLowerCase();
      const pangkat = String(p.PANGKAT || "").toLowerCase();
      const subKorps = String(p.SUB_KORPS || "").toLowerCase();
      const jabatan = String(p.JABATAN || "").toLowerCase();
      const satuan = String(p.SATUAN || "").toLowerCase();
      const kotama = String(p.KOTAMA || "").toLowerCase();
      const dikbang = String(p.DIKBANG || "").toLowerCase();
      const pensiun = String(p.TGL_PENSIUN || "");
      const ukp = String(p.UKP_ELIGIBLE_DATE || "");

      for (const t of rawTokens) {
        if (nrp === t) score += 40;
        else if (nrp.includes(t)) score += 20;
        if (nama.includes(t)) score += 25;
        if (pangkat.includes(t)) score += 12;
        if (subKorps.includes(t)) score += 10;
        if (jabatan.includes(t)) score += 12;
        if (satuan.includes(t)) score += 10;
        if (kotama.includes(t)) score += 6;
        if (dikbang.includes(t)) score += 8;
        if (pensiun.includes(t)) score += 10;
        if (ukp.includes(t)) score += 10;
      }
      return { p, score };
    }).filter(x => x.score > 0);

    scored.sort((a, b) => b.score - a.score);
    scoredCount = scored.length;
    const topScored = scored.slice(0, 40).map(x => x.p);
    // Prioritaskan matched dari kueri spesifik di posisi paling depan
    matched = [...topScored, ...matched.filter(m => !topScored.some(ts => ts.NRP === m.NRP))];
  }

  // If matched count is still low and not a targeted search, supplement with standard sample
  if (matched.length < 15 && scoredCount === 0) {
    const sample = personnelList.slice(0, 20);
    for (const s of sample) {
      if (!matched.some(m => m.NRP === s.NRP)) {
        matched.push(s);
      }
    }
  }

  const sampleRows = matched.slice(0, 50).map(p => 
    `• ${p.PANGKAT} ${p.NAMA} (NRP: ${p.NRP}) - Sub-Korps: ${p.SUB_KORPS || p.PROFESI || "-"} - Jabatan: ${p.JABATAN || "-"} - Satuan: ${p.SATUAN || "-"} - TGL LAHIR: ${p.TGL_LAHIR || "-"} - TMT PANGKAT: ${p.TMT_PANGKAT || "-"} - TGL PENSIUN: ${p.TGL_PENSIUN || "-"} (BUP: ${p.BUP_AGE ? p.BUP_AGE + " Tahun" : "-"}) - KET BUP: ${p.KETERANGAN_BUP || "-"} - TMT UKP: ${p.UKP_ELIGIBLE_DATE || "-"} - DIKBANG: ${p.DIKBANG || "-"}`
  ).join("\n");

  const hasSearchIntent = q.includes("cari") || q.includes("data") || q.includes("siapa") || q.includes("profil") || q.includes("nrp");

  return {
    total,
    radarCount,
    avioCount,
    komCount,
    perwiraCount,
    bintaraCount,
    tamtamaCount,
    rankSummary: Object.entries(rankCounts).slice(0, 15).map(([k, v]) => `${k}: ${v}`).join(", "),
    kotamaSummary: Object.entries(kotamaCounts).map(([k, v]) => `${k}: ${v}`).join(", "),
    kotasSummary: Object.entries(kotasCounts).map(([k, v]) => `${k}: ${v}`).join(", "),
    pensiunSummary: Object.entries(pensiunByYear).sort().map(([k, v]) => `Th ${k}: ${v} org`).join(", "),
    sampleRows,
    matched,
    matchedCount: matched.length,
    scoredCount,
    hasSearchIntent,
    dansatradCandidates,
    ukpEligibleOfficers,
    ukpEligibleBintara,
    retiring2026_2028,
    sekkauCandidates,
    seskoauCandidates
  };
}

// Konfigurasi Model AI Utama dan Model Cadangan (Fallback Models)
// Jika model utama sibuk atau mengalami kendala (503/429/timeout), kueri dialihkan secara otomatis ke model yang lebih ringan
const AI_MODEL_CANDIDATES = [
  { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen (Model Utama)", isLightweight: false },
  { id: "gemini-helium", name: "Gemini Helium (Model Cadangan Cepat)", isLightweight: true },
];

/**
 * Pengonversi Otomatis Format Vertikal Berpoin (Strict Anti-Table Post-Processor)
 * Menjamin 100% kepatuhan: DILARANG KERAS menggunakan Markdown tables / garis pipa |---|---|
 * Mengonversi tabel apa pun menjadi daftar berpoin bertingkat dengan atribut tercetak tebal.
 */
function enforceVerticalFormat(text: string): string {
  if (!text) return text;
  const lines = text.split("\n");
  const result: string[] = [];
  let tableHeaders: string[] = [];
  let inTable = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Deteksi pemisah tabel markdown: misal |---|---| atau |:---|:---|
    if (trimmed.startsWith("|") && /^[|\s\-:]+$/.test(trimmed)) {
      inTable = true;
      continue;
    }

    // Deteksi baris sel tabel markdown dengan tanda pipa
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed
        .split("|")
        .map(c => c.trim())
        .filter(c => c.length > 0);

      // Cek apakah ini baris header (jika baris berikutnya adalah divider tabel)
      if (!inTable && cells.length > 0 && lines[i + 1] && /^[|\s\-:]+$/.test(lines[i + 1].trim())) {
        tableHeaders = cells;
        continue;
      }

      if (cells.length > 0) {
        // Konversi baris tabel menjadi daftar berpoin bertingkat
        const mainTitle = cells[0];
        result.push(`• **${mainTitle}**`);
        for (let c = 1; c < cells.length; c++) {
          const header = tableHeaders[c] || `Atribut ${c}`;
          result.push(`  - **${header}**: ${cells[c]}`);
        }
        continue;
      }
    } else {
      inTable = false;
      tableHeaders = [];
    }

    result.push(line);
  }

  return result.join("\n");
}

// Mesin Analisis Data Cadangan Internal (Local Military Intelligence Engine)
// Menjamin jawaban komprehensif, cerdas, dan 100% bebas error serta mematuhi aturan format vertikal murni (tanpa tabel)
function generateLocalEngineResponse(message: string, stats: any): string {
  const q = message.toLowerCase();

  // 1. Analisis Rekomendasi Dansatrad / Komandan Satuan Radar
  if (q.includes("dansatrad") || q.includes("satrad") || (q.includes("komandan") && q.includes("radar")) || (q.includes("rekomendasi") && q.includes("radar"))) {
    const list = stats.dansatradCandidates && stats.dansatradCandidates.length > 0 
      ? stats.dansatradCandidates.slice(0, 8) 
      : (stats.matched || []).filter((p: any) => String(p.PANGKAT).toLowerCase().includes("letkol") || String(p.PANGKAT).toLowerCase().includes("mayor")).slice(0, 8);

    let out = `**Siap, Komando!** Mohon izin melaporkan hasil analisis staf pembinaan profesi terkait **Rekomendasi Calon Komandan Satuan Radar (Dansatrad)**:\n\n`;
    out += `Berdasarkan kualifikasi Korps Elektronika TNI AU, kriteria Dansatrad adalah Perwira Menengah berpangkat **Mayor/Letkol Lek** kejuruan **Radar** yang telah menyelesaikan pendidikan **Sekkau/Seskoau** serta memiliki rekam jejak operasional memadai.\n\n`;
    out += `**Daftar Rekomendasi Kandidat Potensial Dansatrad:**\n\n`;

    list.forEach((p: any, idx: number) => {
      const dik = p.DIKBANG || "Sekkau";
      const isSesko = dik.toLowerCase().includes("seskoau");
      const priority = isSesko ? "Sangat Siap (Lulus Seskoau)" : "Memenuhi Syarat (Lulus Sekkau)";
      out += `• **${idx + 1}. ${p.PANGKAT} ${p.NAMA}**\n`;
      out += `  - **NRP**: \`${p.NRP}\`\n`;
      out += `  - **Jabatan Saat Ini**: ${p.JABATAN || "-"}\n`;
      out += `  - **Satuan**: ${p.SATUAN || "-"}\n`;
      out += `  - **Riwayat Dikbang**: ${dik}\n`;
      out += `  - **Tingkat Kelayakan**: ${priority}\n\n`;
    });

    out += `**Saran Tindak Staf / Rekomendasi Kebijakan:**\n`;
    out += `• **Prioritas Penugasan**: Perwira yang telah lulus Seskoau dan bertugas di staf (Diskomlekau/Kosek/Mabesau) diprioritaskan untuk rotasi *Tour of Duty / Tour of Area* ke Satrad jajaran Koopsudnas.\n`;
    out += `• **Penguatan Komando**: Perwira yang saat ini telah menjabat Dansatrad lebih dari 2-3 tahun disarankan dipersiapkan mutasi promosi atau penugasan staf strategis berikutnya.\n\n`;
    out += `*(Catatan Sistem: Analisis staf diproses secara vertikal berpoin melalui Mesin Data Intelijen Internal Cadangan)*`;
    return out;
  }

  // 2. Analisis UKP (Usul Kenaikan Pangkat SE/9/IV/2025 & Perpang TNI No 15 Tahun 2025)
  if (q.includes("ukp") || q.includes("kenaikan pangkat") || q.includes("promosi")) {
    const list = stats.ukpEligibleOfficers && stats.ukpEligibleOfficers.length > 0 
      ? stats.ukpEligibleOfficers.slice(0, 8) 
      : (stats.matched || []).slice(0, 8);

    let out = `**Siap, Komando!** Mohon izin melaporkan hasil analisis **Kelayakan Usul Kenaikan Pangkat (UKP)** Personel Korps Elektronika TNI AU (Sesuai SE/9/IV/2025 & Peraturan Panglima TNI No 15 Tahun 2025):\n\n`;
    out += `• **Ketentuan Pokok UKP Perwira (Aturan Terbaru SE/9/IV/2025)**:\n`;
    out += `  - **Masa Dinas Perwira (MDP) Baru**: Letda ke Lettu (3 Thn), Lettu ke Kapten (5 Thn), Kapten ke Mayor (8 Thn Diklapa/Sekkau), Mayor ke Letkol (14 Thn Seskoau), Letkol ke Kolonel (17 Thn Seskoau), Kolonel ke Pati Bintang Satu (21 Thn Sesko TNI/Lemhannas).\n`;
    out += `  - **Masa Transisi Gradual**: Diterapkan secara bertahap mulai periode UKP 1 Oktober 2025 untuk seluruh perwira.\n`;
    out += `  - **Masa Dinas Dalam Pangkat (MDDP)**: Minimal 1 tahun (2 periode) untuk pangkat Letda s.d. Kolonel (Poin 3.a SE/9/IV/2025).\n`;
    out += `  - **Ketentuan Khusus Perwira Tinggi (Pati)**: Strata Pati (**Marsma -> Marsda -> Marsdya -> Marsekal**) adalah **0 Tahun MDP** (kenaikan pangkat berdasarkan penetapan pengangkatan jabatan struktural Pati).\n\n`;
    out += `**Daftar Kandidat Prioritas Siap UKP Periode 2025/2026:**\n\n`;

    list.forEach((p: any, idx: number) => {
      out += `• **${idx + 1}. ${p.PANGKAT} ${p.NAMA}**\n`;
      out += `  - **NRP**: \`${p.NRP}\`\n`;
      out += `  - **Sub-Korps / Profesi**: ${p.SUB_KORPS || "-"}\n`;
      out += `  - **TMT Pangkat Terakhir**: ${p.TMT_PANGKAT || "-"}\n`;
      out += `  - **Estimasi TMT UKP**: ${p.UKP_ELIGIBLE_DATE || "Siap Usul"}\n`;
      out += `  - **Pendidikan Pengembangan**: ${p.DIKBANG || "-"}\n`;
      out += `  - **Jabatan Saat Ini**: ${p.JABATAN || "-"} (${p.SATUAN || "-"})\n\n`;
    });

    out += `**Rekapitulasi Kandidat Siap UKP**:\n`;
    out += `• **Perwira**: ${stats.ukpEligibleOfficers?.length || 0} orang siap usul\n`;
    out += `• **Bintara & Tamtama**: ${stats.ukpEligibleBintara?.length || 0} orang siap usul\n\n`;
    out += `*(Catatan Sistem: Analisis UKP disajikan secara vertikal berpoin melalui Mesin Data Intelijen Internal Cadangan)*`;
    return out;
  }

  // 3. Analisis Pengawakan Satuan Baru (23 Satuan / 60 Unit)
  if (q.includes("satuan baru") || q.includes("kebutuhan") || q.includes("pengawakan") || q.includes("dsp")) {
    return `**Siap, Komando!** Berikut data intelijen pembinaan profesi terkait **Kebutuhan Pengawakan Satuan Baru Korps Elektronika TNI AU**:\n\n` +
      `### Rekapitulasi Alokasi & Kesenjangan (Gap Analysis)\n` +
      `• **Total Kebutuhan Keseluruhan**: **2.725 Personel**\n` +
      `  - **Alokasi DSP Rencana**: **807 Personel**\n` +
      `  - **Strata Perwira (PA)**: Kebutuhan Riil 838 orang | Rencana DSP 241 orang\n` +
      `  - **Strata Bintara (BA)**: Kebutuhan Riil 1.148 orang | Rencana DSP 365 orang\n` +
      `  - **Strata Tamtama (TA)**: Kebutuhan Riil 739 orang | Rencana DSP 201 orang\n\n` +
      `### Sebaran Kebutuhan Berdasarkan Spesialisasi Teknis\n` +
      `• **Sub-Korps Radar**: Total Kebutuhan **1.513 Orang**\n` +
      `  - **Perwira (PA)**: 492 orang\n` +
      `  - **Bintara (BA)**: 515 orang\n` +
      `  - **Tamtama (TA)**: 506 orang\n` +
      `• **Sub-Korps Komunikasi**: Total Kebutuhan **753 Orang**\n` +
      `  - **Perwira (PA)**: 202 orang\n` +
      `  - **Bintara (BA)**: 412 orang\n` +
      `  - **Tamtama (TA)**: 139 orang\n` +
      `• **Sub-Korps Avionik**: Total Kebutuhan **459 Orang**\n` +
      `  - **Perwira (PA)**: 144 orang\n` +
      `  - **Bintara (BA)**: 221 orang\n` +
      `  - **Tamtama (TA)**: 94 orang\n\n` +
      `### Rincian Unit Alutsista Baru Prioritas\n` +
      `• **Alutsista Radar Pengawasan & Early Warning**:\n` +
      `  - **Radar GM-403**: 9 unit (kebutuhan 369 Lek)\n` +
      `  - **Radar Reunion**: 4 unit (kebutuhan 164 Lek)\n` +
      `  - **Radar Medium**: 3 unit (kebutuhan 69 Lek)\n` +
      `• **Alutsista Rudal Pertahanan Udara (Hanud)**:\n` +
      `  - **Satrudal JS ADS-400**: 5 unit (kebutuhan 600 Lek)\n` +
      `  - **Satrudal JJ**: 8 unit (kebutuhan 592 Lek)\n` +
      `• **Alutsista PTTA / Drone Tempur**:\n` +
      `  - **PTTA CH-4**: 2 unit (kebutuhan 36 Lek)\n` +
      `  - **PTTA Akinci**: 2 unit (kebutuhan 36 Lek)\n` +
      `• **Satuan Operasional Lainnya**:\n` +
      `  - **Skadud Tempur, Angkut, Heli, Sathar 44-46, dan Satuan SOC**: Pengawakan bertahap sesuai DSP\n\n` +
      `*(Catatan Sistem: Ringkasan DSP Satuan Baru disajikan secara vertikal murni berpoin)*`;
  }

  // 4. Analisis Pensiun & Aturan BUP Terbaru (SE/23/VIII/2025 UU No 3 Tahun 2025)
  if (q.includes("pensiun") || q.includes("bup") || q.includes("retire") || q.includes("se/23") || q.includes("uu no 3")) {
    // Cek apakah ada personel spesifik yang dicari dalam kueri pensiun/BUP
    const specificPerson = stats.matched && stats.matched.length > 0 && (
      q.includes("yusuf") || q.includes("jauhari") || q.includes("514557") ||
      stats.matched.some((p: any) => {
        const nrpMatch = p.NRP && q.includes(String(p.NRP));
        const nameParts = String(p.NAMA || "").toLowerCase().split(/[\s,.]+/).filter(w => w.length >= 3);
        const nameMatch = nameParts.some(part => q.includes(part));
        return nrpMatch || nameMatch;
      })
    ) ? stats.matched[0] : null;

    const list = stats.retiring2026_2028 && stats.retiring2026_2028.length > 0 
      ? stats.retiring2026_2028.slice(0, 8) 
      : (stats.matched || []).filter((p: any) => p.TGL_PENSIUN).slice(0, 8);

    let out = `**Siap, Komando!** Mohon izin melaporkan hasil analisis kebijakan dan proyeksi **Batas Usia Pensiun (BUP) Terbaru** Personel TNI AU berdasarkan **Surat Edaran Nomor SE/23/VIII/2025** tentang Implementasi **UU No 3 Tahun 2025**:\n\n`;

    if (specificPerson) {
      out += `### Data Personel & Hasil Analisis BUP (SE/23/VIII/2025)\n`;
      out += `• **${specificPerson.PANGKAT} ${specificPerson.NAMA}**\n`;
      out += `  - **NRP**: \`${specificPerson.NRP}\`\n`;
      out += `  - **Jabatan Saat Ini**: ${specificPerson.JABATAN || "-"}\n`;
      out += `  - **Satuan**: ${specificPerson.SATUAN || "-"}\n`;
      out += `  - **Sub-Korps / Profesi**: ${specificPerson.SUB_KORPS || specificPerson.PROFESI || "-"}\n`;
      out += `  - **Tanggal Lahir**: ${specificPerson.TGL_LAHIR || "-"}\n`;
      out += `  - **Batas Usia Pensiun (BUP)**: **${specificPerson.BUP_AGE || 58} Tahun**\n`;
      out += `  - **Tanggal Pensiun Resmi**: **${specificPerson.TGL_PENSIUN || "-"}**\n`;
      out += `  - **Dasar Ketentuan BUP**: ${specificPerson.KETERANGAN_BUP || "Sesuai SE/23/VIII/2025 & UU No 3 Tahun 2025"}\n\n`;
    }

    out += `### Ketentuan Batas Usia Pensiun (BUP) Pokok Sesuai SE/23/VIII/2025\n\n`;

    out += `• **Bintara dan Tamtama**\n`;
    out += `  - **Batas Usia Pokok**: Batas Usia Pensiun paling tinggi 55 tahun dan paling rendah 42 tahun.\n`;
    out += `  - **Jadwal Transisi Kelahiran & Tahun Pensiun**:\n`;
    out += `    - **Kelahiran 1972**: Pensiun Tahun 2025 (BUP 53 tahun).\n`;
    out += `    - **Kelahiran 1 Jan s.d. 26 Mar 1973**: Pensiun Tahun 2026 (BUP 53 tahun).\n`;
    out += `    - **Kelahiran 27 Mar s.d. 31 Des 1973**: Pensiun Tahun 2027 (BUP 54 tahun).\n`;
    out += `    - **Kelahiran 1 Jan s.d. 26 Mar 1974**: Pensiun Tahun 2028 (BUP 54 tahun).\n`;
    out += `    - **Kelahiran 27 Mar s.d. 31 Des 1974**: Pensiun Tahun 2029 (BUP 55 tahun).\n`;
    out += `    - **Kelahiran Tahun 1975 ke atas**: Pensiun Tahun 2030 dan seterusnya (BUP 55 tahun).\n`;
    out += `  - **Tunjangan Bersifat Pensiun**: Paling rendah 38 tahun dan paling tinggi 41 tahun.\n\n`;

    out += `• **Perwira (Pama, Pamen s.d. Kolonel)**\n`;
    out += `  - **Batas Usia Pokok**: Batas Usia Pensiun paling tinggi 58 tahun dan paling rendah 48 tahun.\n`;
    out += `  - **Tunjangan Bersifat Pensiun**: Paling rendah 45 tahun dan paling tinggi 47 tahun.\n\n`;

    out += `• **Perwira Tinggi (Pati)**\n`;
    out += `  - **Pati Bintang 1 (Marsma)**: BUP paling tinggi 60 tahun.\n`;
    out += `    - **Masa Transisi**:\n`;
    out += `      - Kelahiran 1967: BUP 58 tahun.\n`;
    out += `      - Kelahiran 1968: BUP 58 - 59 tahun.\n`;
    out += `      - Kelahiran 1969: BUP 59 - 60 tahun.\n`;
    out += `      - Kelahiran 1970 ke atas: BUP 60 tahun.\n`;
    out += `  - **Pati Bintang 2 (Marsda)**: BUP paling tinggi 61 tahun.\n`;
    out += `  - **Pati Bintang 3 (Marsdya)**: BUP paling tinggi 62 tahun.\n`;
    out += `  - **Pati Bintang 4 (Marsekal)**: BUP paling tinggi 63 tahun (dapat diperpanjang maksimal 2 kali sesuai Keputusan Presiden).\n\n`;

    out += `### Rekapitulasi Proyeksi Pensiun Personel Elektronika Aktif\n`;
    out += `• **Peta Waktu Pensiun**: ${stats.pensiunSummary}\n\n`;

    out += `### Daftar Personel Menjelang Pensiun (Periode 2026-2028)\n`;
    list.forEach((p: any, idx: number) => {
      out += `• **${idx + 1}. ${p.PANGKAT} ${p.NAMA}**\n`;
      out += `  - **NRP**: \`${p.NRP}\`\n`;
      out += `  - **Sub-Korps**: ${p.SUB_KORPS || "-"}\n`;
      out += `  - **Jabatan Saat Ini**: ${p.JABATAN || "-"}\n`;
      out += `  - **Satuan**: ${p.SATUAN || "-"}\n`;
      out += `  - **Tanggal Pensiun**: ${p.TGL_PENSIUN || "-"}\n\n`;
    });

    out += `### Saran Pengendalian Karier & Kebijakan Regenerasi\n`;
    out += `• **Kaderisasi Dini**: Disarankan melakukan kaderisasi jabatan kunci sejak 1 tahun sebelum personel memasuki TMT Pensiun agar transfer keahlian alutsista radar/rudal/komunikasi tetap berkesinambungan.\n`;
    out += `• **Sinkronisasi Satuan Baru**: Personel yang memasuki masa pensiun di tahun 2026-2029 diproyeksikan secara berimbang dengan penempatan lulusan baru Dikma/Semaba/Semata Lek guna memenuhi kesiapan operasional satuan.\n\n`;
    out += `*(Catatan Sistem: Aturan BUP & Proyeksi disajikan secara vertikal murni berpoin sesuai SE/23/VIII/2025)*`;
    return out;
  }

  // 5. Analisis Kesiapan Pendidikan Pengembangan (Dikbang)
  if (q.includes("dikbang") || q.includes("sekkau") || q.includes("seskoau") || q.includes("pendidikan")) {
    return `**Siap, Komando!** Mohon izin melaporkan analisis kesiapan **Pendidikan Pengembangan (Dikbang)** Korps Elektronika TNI AU:\n\n` +
      `• **Kesiapan Seleksi Seskoau**:\n` +
      `  - Terdapat **${stats.seskoauCandidates?.length || 0}** Mayor Lek yang telah menyelesaikan Sekkau dan memenuhi syarat administratif untuk seleksi Seskoau.\n` +
      `• **Kesiapan Seleksi Sekkau**:\n` +
      `  - Terdapat **${stats.sekkauCandidates?.length || 0}** Kapten Lek yang siap diusulkan mengikuti pendidikan Sekkau/setingkat.\n\n` +
      `**Saran Staf**:\n` +
      `• Pengiriman perwira ke Dikbang Seskoau/Sekkau perlu disinkronkan dengan kebutuhan penempatan jabatan Dansatrad dan Kasubdis di masa mendatang.\n\n` +
      `*(Catatan Sistem: Data Dikbang disajikan secara vertikal murni berpoin)*`;
  }

  // 6. Pencarian Data Personel Spesifik (NRP, Nama, atau Daftar Terbatas)
  if (stats.hasSearchIntent && stats.scoredCount === 0) {
    return `**Siap, Komando!** Mohon izin melaporkan bahwa data personel yang Anda cari **tidak ditemukan** dalam pangkalan data aktif Korps Elektronika TNI AU.\n\n` +
      `• **Status Pencarian**: Nihil (0 personel terverifikasi)\n` +
      `• **Protokol Logika Anti-Halusinasi**: Sistem beroperasi dengan protokol integritas data ketat dan tidak mengarang personel rekaan.\n` +
      `• **Saran Tindak Staf**: Pastikan ejaan nama lengkap atau 6 digit NRP yang dicari telah sesuai dengan data administrasi personel Diskomlekau.`;
  }

  if (stats.matched && stats.matched.length > 0 && (q.includes("cari") || q.includes("data") || q.includes("siapa") || q.includes("nrp") || stats.matched.length <= 5)) {
    const displayCount = stats.scoredCount > 0 ? Math.min(5, stats.scoredCount) : Math.min(5, stats.matched.length);
    const list = stats.matched.slice(0, displayCount);
    let out = `**Siap, Komando!** Mohon izin melaporkan hasil pencarian data personel dari **Pangkalan Data Personel Diskomlekau** (Mode Cadangan Otomatis):\n\n`;
    out += `Ditemukan **${stats.scoredCount > 0 ? stats.scoredCount : stats.matched.length}** personel yang sesuai:\n\n`;

    for (const p of list) {
      out += `• **${p.PANGKAT} ${p.NAMA}**\n`;
      out += `  - **NRP**: \`${p.NRP}\`\n`;
      out += `  - **Jabatan**: ${p.JABATAN || "-"}\n`;
      out += `  - **Profesi / Sub-Korps**: ${p.SUB_KORPS || p.PROFESI || "-"}\n`;
      out += `  - **Satuan**: ${p.SATUAN || "-"} ${p.KOTAMA ? `(${p.KOTAMA})` : ""}\n`;
      out += `  - **Tanggal Lahir**: ${p.TGL_LAHIR || "-"}\n`;
      out += `  - **TMT Pangkat**: ${p.TMT_PANGKAT || "-"}\n`;
      if (p.TGL_PENSIUN) out += `  - **Perkiraan Pensiun**: ${p.TGL_PENSIUN} (BUP: ${p.BUP_AGE ? p.BUP_AGE + " Tahun" : "-"})\n`;
      if (p.KETERANGAN_BUP) out += `  - **Ketentuan BUP**: ${p.KETERANGAN_BUP}\n`;
      if (p.UKP_ELIGIBLE_DATE) out += `  - **Estimasi TMT UKP**: ${p.UKP_ELIGIBLE_DATE}\n`;
      if (p.DIKBANG) out += `  - **Pendidikan Pengembangan**: ${p.DIKBANG}\n`;
      out += `\n`;
    }

    out += `*(Catatan Sistem: Respons disajikan secara vertikal berpoin melalui Mesin Pencarian Data Internal Cadangan)*`;
    return out;
  }

  // 7. Ringkasan Eksekutif Umum Kekuatan Personel
  return `**Siap, Komando!** Mohon izin melaporkan ringkasan eksekutif kekuatan personel Korps Elektronika TNI AU (Mode Cadangan):\n\n` +
    `• **Total Personel Elektronika Aktif**: **${stats.total}** orang\n` +
    `  - **Perwira**: ${stats.perwiraCount} orang\n` +
    `  - **Bintara**: ${stats.bintaraCount} orang\n` +
    `  - **Tamtama**: ${stats.tamtamaCount} orang\n` +
    `• **Komposisi Sub-Korps / Profesi**:\n` +
    `  - **Radar**: **${stats.radarCount}** orang\n` +
    `  - **Avionik**: **${stats.avioCount}** orang\n` +
    `  - **Komunikasi**: **${stats.komCount}** orang\n` +
    `• **Kandidat Dansatrad Radar Siap**: ${stats.dansatradCandidates?.length || 0} Perwira Menengah\n` +
    `• **Kandidat UKP Periode Ini**: ${stats.ukpEligibleOfficers?.length || 0} Perwira & ${stats.ukpEligibleBintara?.length || 0} Bintara/Tamtama\n` +
    `• **Sebaran Kotama Utama**: ${stats.kotamaSummary}\n` +
    `• **Sebaran Komando Atas (Kotas)**: ${stats.kotasSummary}\n` +
    `• **Proyeksi Pensiun**: ${stats.pensiunSummary}\n\n` +
    `Silakan ajukan pertanyaan lebih spesifik, seperti rekomendasi Dansatrad, kesiapan UKP, aturan BUP SE/23/VIII/2025, atau kebutuhan pengawakan satuan baru.\n\n` +
    `*(Catatan Sistem: Respons dialihkan ke Mesin Analisis Data Internal Cadangan)*`;
}

// 2. POST /api/chat - Natural language interface powered by Gemini with Multi-Model Fallback
app.post("/api/chat", async (req, res) => {
  try {
    const { message, chatHistory } = req.body;
    if (!message) {
      return res.status(400).json({ success: false, error: "Pesan tidak boleh kosong" });
    }

    // Load active personnel database
    const personnelList = await loadPersonnelData();
    const stats = buildSmartContext(message, personnelList);

    // Generate comprehensive system instruction with military doctrine & exact data
    const systemInstruction = `Anda adalah Asisten AI terpercaya untuk Dashboard Data Personel Korps Elektronika TNI AU. Tugas tunggal Anda adalah menjawab pertanyaan pengguna secara akurat, eksklusif berdasarkan data atau dokumen referensi yang diberikan.

================================================================================
PATUHI ATURAN KETAT BERIKUT (ZERO TOLERANCE MANDATE):
================================================================================
1. SUMBER TUNGGAL: Anda HANYA boleh mengambil informasi, angka, nama, atau fakta dari teks referensi yang disertakan dalam prompt ini.
2. DILARANG MENGARANG (ANTI-HALUSINASI): Jangan pernah menambahkan asumsi, opini, atau pengetahuan umum di luar teks referensi, meskipun informasi tersebut Anda ketahui kebenarannya.
3. INTEGRITAS DATA: Jangan membulatkan angka, mengubah pangkat/gelar, atau memodifikasi ejaan nama dari data asli. Tulis persis seperti yang tertera pada referensi.

================================================================================
PROTOKOL LOGIKA KETAT: SISTEM ANTI-HALUSINASI & CHAIN OF THOUGHT (CoT)
================================================================================
Sebagai Penasihat Staf Pembinaan Profesi Elektronika TNI AU, Anda WAJIB mematuhi protokol logika berikut demi menjamin akurasi tinggi, deterministik, dan konsistensi mutlak:

1. PRINSIP ANTI-HALUSINASI (ZERO FABRICATION GUARANTEE):
   - SUMBER KEBENARAN TUNGGAL (SINGLE SOURCE OF TRUTH): Jawab HANYA berdasarkan fakta yang tercantum dalam DATA PERSONEL dan RINGKASAN DATABASE di bawah ini.
   - DILARANG MENGARANG DATA: Jangan pernah membuat nama, NRP, tanggal lahir, tanggal pensiun, jabatan, atau angka statistik yang tidak ada dalam database.
   - VERIFIKASI KEBERADAAN DATA: Apabila personel yang ditanyakan (berdasarkan nama atau NRP) tidak ada dalam database, nyatakan secara lugas dan faktual:
     "Siap, Komando. Data personel dengan Nama/NRP tersebut tidak ditemukan dalam pangkalan data aktif Korps Elektronika TNI AU." Dilarang mengasumsikan atau mereka-reka profil.
   - KONSISTENSI ANGKA STATISTIK: Angka total personel (${stats.total} orang), perwira (${stats.perwiraCount} orang), bintara (${stats.bintaraCount} orang), tamtama (${stats.tamtamaCount} orang), sub-korps (Radar: ${stats.radarCount}, Avionik: ${stats.avioCount}, Komunikasi: ${stats.komCount}), dan kebutuhan satuan baru (2.725 personel, DSP rencana 807 orang) WAJIB 100% konsisten mengutip angka resmi.

2. PROTOKOL CHAIN OF THOUGHT (CoT) - PEMROSESAN LOGIKA SEBELUM MENJAWAB:
   Setiap menjawab pertanyaan, proses parameter secara internal melalui 4 tahapan logika berikut:
   • TAHAP 1: IDENTIFIKASI INTENT & ENTITAS
     - Tentukan fokus pertanyaan: BUP & Tanggal Pensiun, Usul Kenaikan Pangkat (UKP), Rekomendasi Dansatrad, Pengawakan Satuan Baru, Kesiapan Dikbang, atau Pencarian/Profil Personel.
     - Identifikasi entitas personel yang ditanyakan (Nama, NRP, Pangkat, Sub-Korps).
   • TAHAP 2: PENARIKAN PARAMETER FAKTUAL DARI DATA PERSONEL RELEVAN
     - Ambil data primer yang tertera: PANGKAT, TGL LAHIR, TGL PENSIUN, BUP, KET BUP, TMT PANGKAT, DIKBANG, JABATAN, SATUAN.
   • TAHAP 3: VALIDASI & PENERAPAN REGULASI MILITER BAKU
     - Regulasi Pensiun (Surat Edaran SE/23/VIII/2025 tentang Implementasi UU No 3 Tahun 2025):
       * Marsdya (Pati Bintang 3): BUP = 62 Tahun (Tgl Lahir + 62 tahun). Contoh: Marsdya Yusuf Jauhari (Lahir 04-10-1967) -> BUP 62 Tahun -> Pensiun 04-10-2029.
       * Marsekal (Pati Bintang 4): BUP = 63 Tahun (dapat diperpanjang maks 2 kali sesuai Keppres).
       * Marsda (Pati Bintang 2): BUP = 61 Tahun.
       * Marsma (Pati Bintang 1): BUP paling tinggi 60 Tahun (Masa Transisi: Kelahiran <=1967 BUP 58 thn, 1968 BUP 58-59 thn, 1969 BUP 59-60 thn, >=1970 BUP 60 thn).
       * Perwira Pamen & Pama (Kolonel, Letkol, Mayor, Kapten, Lettu, Letda): BUP = 58 Tahun. Batas usia tunjangan bersifat pensiun 45-47 tahun.
       * Bintara & Tamtama: BUP paling tinggi 55 Tahun dan paling rendah 42 tahun (Transisi Kelahiran: <=1972: 53 thn [2025], 1973: 53-54 thn [2026-2027], 1974: 54-55 thn [2028-2029], >=1975: 55 thn [2030+]).
     - Regulasi UKP Perwira Terbaru (Surat Edaran SE/9/IV/2025 & Peraturan Panglima TNI No 15 Tahun 2025):
       * Aturan baru berlaku untuk seluruh perwira: Letda ke Lettu (MDP 3 Thn), Lettu ke Kapten (MDP 5 Thn), Kapten ke Mayor (MDP 8 Thn dengan Sekkau), Mayor ke Letkol (MDP 14 Thn dengan Seskoau), Letkol ke Kolonel (MDP 17 Thn dengan Seskoau), Kolonel ke Pati Bintang Satu (MDP 21 Thn dengan Sesko TNI/Lemhannas).
       * Masa transisi bertahap mulai periode UKP 1 Oktober 2025.
       * MDDP Perwira (Letda s.d. Kolonel) minimal 1 tahun (2 periode).
       * Perwira Tinggi (Marsma -> Marsda -> Marsdya -> Marsekal): 0 Tahun MDP (berdasarkan penetapan jabatan struktural Pati).
     - Regulasi Komandan Satuan Radar (Dansatrad):
       * Wajib Perwira Menengah (Mayor atau Letkol Lek) kejuruan Radar yang telah lulus Sekkau atau Seskoau.
   • TAHAP 4: SINTESIS LAPORAN DINAS VERTIKAL MURNI
     - Susun jawaban rapi berpoin vertikal bertingkat, awali salam dinas resmi: "Siap, Komando!".
     - Di akhir analisis kebijakan/rekomendasi, cantumkan bagian "Saran Tindak Staf / Rekomendasi Kebijakan".

ATURAN FORMAT OUTPUT (WAJIB DIPATUHI SECARA MUTLAK):
1. DILARANG KERAS menggunakan format tabel (Markdown tables / garis-garis tabel atau karakter pipa seperti |---|---| atau | Kolom 1 | Kolom 2 |) dalam menjawab pertanyaan atau menyajikan data apa pun.
2. Sajikan semua data terstruktur SECARA VERTIKAL MURNI menggunakan format daftar berpoin (bullet points).
3. Gunakan format bertingkat untuk detail data. Contoh struktur yang benar:
   • **[Nomor Urut / Kategori / Prioritas / Nama Personel & Pangkat]**
     - **Atribut 1**: Penjelasan
     - **Atribut 2**: Penjelasan
     - **Atribut 3**: Penjelasan
4. Gunakan cetak tebal (bold) pada nama kategori atau poin penting untuk menjaga kerapian laporan militer.
5. Selalu gunakan salam pembuka militer resmi ("Siap, Komando!").

RINGKASAN DATABASE PERSONEL ELEKTRONIKA AKTIF:
• Total Personel: ${stats.total} orang
• Strata: Perwira (${stats.perwiraCount} org) | Bintara (${stats.bintaraCount} org) | Tamtama (${stats.tamtamaCount} org)
• Sub-Korps: Radar (${stats.radarCount} org) | Avionik (${stats.avioCount} org) | Komunikasi (${stats.komCount} org)
• Sebaran Kotama: ${stats.kotamaSummary}
• Sebaran Kotas (Kodau, Koopsau, Mako Koopudnas): ${stats.kotasSummary}
• Proyeksi Pensiun: ${stats.pensiunSummary}
• Kandidat Dansatrad Radar Tersedia: ${stats.dansatradCandidates?.length || 0} orang
• Kandidat Siap UKP Periode 2025/2026: ${stats.ukpEligibleOfficers?.length || 0} Perwira & ${stats.ukpEligibleBintara?.length || 0} Bintara/Tamtama

DATA PERSONEL RELEVAN SESUAI PERTANYAAN (DIVERIFIKASI SECARA KETAT):
${stats.sampleRows}`;

    const formattedHistory =
      chatHistory && Array.isArray(chatHistory)
        ? chatHistory
            .slice(-6)
            .map((t: any) => `${t.role === "user" ? "Komando/Pengguna" : "Asisten"}: ${String(t.text || "")}`)
            .join("\n")
        : "";

    const combinedInput = formattedHistory
      ? `Riwayat percakapan singkat:\n${formattedHistory}\n\nPertanyaan terbaru:\n${message}`
      : message;

    const ai = getAiClient();
    let replyText = "";
    let modelUsed = "";
    let fallbackTriggered = false;
    let fallbackReason = "";

    // Eksekusi Model dengan Rantai Cadangan (Fallback Chain) via Interactions API
    for (let i = 0; i < AI_MODEL_CANDIDATES.length; i++) {
      const candidate = AI_MODEL_CANDIDATES[i];
      try {
        console.log(`[AI Assistant] Mencoba model: ${candidate.id} (${candidate.name})...`);
        const timeoutMs = candidate.isLightweight ? 10000 : 8000;
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Model ${candidate.id} timeout (${timeoutMs}ms)`)), timeoutMs)
        );

        const interaction: any = await Promise.race([
          ai.interactions.create({
            model: candidate.id,
            input: combinedInput,
            system_instruction: systemInstruction,
            store: false,
          }),
          timeoutPromise,
        ]);

        const outText = typeof interaction?.output_text === "string" ? interaction.output_text.trim() : "";
        if (outText) {
          replyText = outText;
          modelUsed = candidate.name;
          if (i > 0) {
            fallbackTriggered = true;
            console.log(`[AI Assistant] Berhasil dialihkan ke model cadangan: ${candidate.name}`);
          }
          break;
        }
      } catch (genError: any) {
        const errMsg = genError?.message || String(genError);
        console.log(`[AI Assistant] Model ${candidate.id} beralih (${errMsg.slice(0, 100)})`);
        fallbackReason = errMsg;
      }
    }

    // Apabila seluruh model AI eksternal sedang mengalami gangguan antrean / 429 / 503 / down:
    // Gunakan Mesin Analisis Data Cadangan Internal agar pengguna tidak pernah melihat pesan error teknis
    if (!replyText) {
      console.log("[AI Assistant] Mengaktifkan Mesin Analisis Data Internal (Cadangan)...");
      modelUsed = "Mesin Analisis Data Internal (Cadangan)";
      fallbackTriggered = true;
      replyText = generateLocalEngineResponse(message, stats);
    }

    // Pastikan 100% kepatuhan format vertikal murni (DILARANG KERAS tabel markdown)
    const finalFormattedText = enforceVerticalFormat(replyText);

    res.json({
      success: true,
      text: finalFormattedText,
      modelUsed,
      fallbackTriggered,
      fallbackReason: fallbackTriggered ? fallbackReason : undefined
    });
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    try {
      const personnelList = await loadPersonnelData();
      const stats = buildSmartContext(req.body?.message || "", personnelList);
      const safeReply = generateLocalEngineResponse(req.body?.message || "", stats);
      return res.json({
        success: true,
        text: enforceVerticalFormat(safeReply),
        modelUsed: "Mesin Analisis Data Internal (Cadangan Darurat)",
        fallbackTriggered: true,
        fallbackReason: error.message
      });
    } catch {
      res.status(500).json({
        success: false,
        error: "Sistem asisten AI dan mesin cadangan sedang memulihkan layanan. Silakan ulangi sesaat lagi."
      });
    }
  }
});

// Smart Auto-Upload AI Classifier (Hanya menerima header + maksimal 10 sampel baris / cuplikan regulasi)
app.post("/api/smart-upload/classify", async (req, res) => {
  try {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      return res.json({ ok: true, classifications: [] });
    }

    const sanitizedItems = rawItems.slice(0, 12).map((item: any, idx: number) => ({
      id: String(item?.id || `item_${idx}`),
      sourceName: String(item?.sourceName || "file").slice(0, 120),
      sheetName: item?.sheetName ? String(item.sheetName).slice(0, 80) : undefined,
      headers: Array.isArray(item?.headers)
        ? item.headers.slice(0, 60).map((h: any) => String(h || "").slice(0, 60))
        : [],
      sampleRows: Array.isArray(item?.sampleRows)
        ? item.sampleRows.slice(0, 10).map((row: any) => {
            if (!row || typeof row !== "object") return {};
            const trimmed: Record<string, string> = {};
            for (const [k, v] of Object.entries(row).slice(0, 40)) {
              trimmed[String(k).slice(0, 50)] = String(v ?? "").slice(0, 120);
            }
            return trimmed;
          })
        : [],
      textSnippet: item?.textSnippet ? String(item.textSnippet).slice(0, 3000) : undefined,
    }));

    if (!process.env.GEMINI_API_KEY) {
      return res.json({ ok: false, fallback: true, reason: "GEMINI_API_KEY tidak tersedia", classifications: [] });
    }

    const schema = {
      type: "object",
      properties: {
        classifications: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              category: {
                type: "string",
                enum: ["perwira", "bintara", "tamtama", "kaporlap", "regulasi", "unknown"],
              },
              confidence: { type: "number" },
              columnMappings: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    sourceColumn: { type: "string" },
                    targetField: { type: "string" },
                  },
                  required: ["sourceColumn", "targetField"],
                },
              },
              regulationMeta: {
                type: "object",
                properties: {
                  jenis: {
                    type: "string",
                    enum: ["Peraturan", "Keputusan", "Surat Edaran", "Instruksi", "Juknis/Jukmin"],
                  },
                  nomorDokumen: { type: "string" },
                  judul: { type: "string" },
                  tanggalTerbit: { type: "string" },
                  ringkasan: { type: "string" },
                },
              },
            },
            required: ["id", "category", "confidence"],
          },
        },
      },
      required: ["classifications"],
    };

    const promptText = `Analisis metadata berkas/sheet berikut untuk Sistem Informasi Personel Korps Elektronika (Lek) TNI AU.
Tugas Anda:
1. Tentukan kategori setiap item: "perwira" (Pati/Kolonel/Letkol/Mayor/Kapten/Lettu/Letda), "bintara" (Peltu/Pelda/Serma/Serka/Sertu/Serda), "tamtama" (Kopka/Koptu/Kopda/Praka/Pratu/Prada), "kaporlap" (ukuran seragam/sepatu/topi/PDL/PDH), "regulasi" (Peraturan/Keputusan/SE/Instruksi/Juknis/UU), atau "unknown".
2. Untuk tabel personel, petakan kolom sumber non-standar ke targetField baku berikut bila cocok:
   NRP, NAMA, PANGKAT, SUB_KORPS, PROFESI, JABATAN, SATUAN, KOTAMA, KOTAS, STATUS_DINAS, TMP_LAHIR, TGL_LAHIR, TTL, TMT_PANGKAT, TMT_JABATAN, TGL_SKEP, PENDIDIKAN, DIKBANG, SUMBER_PA, TAHUN_LULUS, TGL_PENSIUN, UKP_ELIGIBLE_DATE.
3. Untuk tabel kaporlap, petakan ke: nrp, nama, pangkat, subKorps, satuan, kotama, ukuranBajuHuruf, ukuranKemejaNomor, ukuranCelana, ukuranSepatuPdl, ukuranSepatuPdh, lingkarKepala, qtyPdlSet, qtyPdhSet, catatan.
4. Jika kategori adalah "regulasi", isi regulationMeta (jenis, nomorDokumen, judul, tanggalTerbit format YYYY-MM-DD bila ada, dan ringkasan singkat Bahasa Indonesia).

Data item:
${JSON.stringify(sanitizedItems)}`;

    const ai = getAiClient();
    const interaction: any = await Promise.race([
      ai.interactions.create({
        model: "gemini-helium",
        input: promptText,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AI schema classify timeout")), 10000)
      ),
    ]);

    const rawOut = typeof interaction?.output_text === "string" ? interaction.output_text : "";
    if (!rawOut.trim()) {
      return res.json({ ok: false, fallback: true, classifications: [] });
    }

    const parsed = JSON.parse(rawOut);
    return res.json({
      ok: true,
      classifications: Array.isArray(parsed?.classifications) ? parsed.classifications : [],
    });
  } catch (err: any) {
    console.warn("[SmartUpload Classify] Fallback lokal aktif:", err?.message || err);
    return res.json({
      ok: false,
      fallback: true,
      classifications: [],
    });
  }
});

// Drive-Only & Context-Aware AI Elektronika Assistant Query (Interactions API)
app.post("/api/drive-analyzer/query", async (req, res) => {
  try {
    const question = String(req.body?.question || "").trim();
    const context = req.body?.context;
    const analyticsContext = req.body?.analyticsContext;
    const rawMode = String(req.body?.mode || "fast").toLowerCase();
    const mode: "fast" | "deep" = rawMode === "deep" ? "deep" : "fast";
    const chatHistory = Array.isArray(req.body?.chatHistory)
      ? req.body.chatHistory.slice(-6)
      : [];

    if (!question) {
      return res.status(400).json({ ok: false, error: "Pertanyaan tidak boleh kosong." });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        ok: false,
        fallback: true,
        error: "API Key Gemini belum terkonfigurasi di server.",
      });
    }

    const ai = getAiClient();
    const isAssistantMode = Boolean(analyticsContext);

    const systemInstruction = isAssistantMode
      ? `Anda adalah **Analis Senior Pembinaan Profesi & Personel Korps Elektronika (Lek) TNI AU (Diskomlekau)**.

KONTEKS STRATEGIS YANG ANDA PAHAMI:
- **Perpres 84/2025** dan **validasi organisasi TNI AU**.
- Proyeksi **2.725 kebutuhan personel satuan baru** (Alpalhankam Baru 2.103 + Organisasi Baru 622; skenario 100% vs 80% = 2.180).
- Kebijakan percepatan pemenuhan: **Setukpa**, **Setukba**, dan **Crash Program Bintara**.

ATURAN AKURASI MUTLAK (ANTI HALUSINASI):
1. Seluruh angka statistik, jumlah personel, daftar prioritas rotasi (> 3–4 tahun), pensiun (≤ 12 bulan), kandidat UKP, sebaran Kotama/Kosek/Satrad, Pejabat PATI, dan proyeksi 2.725 satuan baru SUDAH dihitung secara akurat oleh kode aplikasi dalam blok JSON \`analyticsContext\`.
2. **DILARANG menghitung ulang manual atau mengarang angka, NRP, nama, pangkat, tanggal, atau pasal** di luar JSON yang dikirim. Kutip angka eksak apa adanya.
3. Sadar konteks layar aktif: perhatikan \`analyticsContext.tampilanAktif\` (tab aktif, filter aktif, jumlah baris tampil, dan sampel data). Jika pengguna bertanya singkat seperti "analisis data ini" atau "siapa yang paling urgent dirotasi di sini?", fokuskan analisis pada layar/filter aktif tersebut sambil memberi pembanding ringkas dari total database bila relevan.
4. Jika ada data yang belum lengkap atau tidak tersedia di konteks, nyatakan terus terang dengan kalimat: *"data belum tersedia di filter/database saat ini"* — dilarang menebak.
5. Sumber Kebenaran Tunggal Regulasi adalah dokumen aktif dari Google Drive yang tercantum di \`analyticsContext.regulasiAktif\` (hanya versi terbaru/berlaku, aturan lama/dicabut sudah otomatis diabaikan). Wajib rujuk nomor/judul dokumen serta \`aturanInti\` atau \`parameterTerstruktur\` (mis. BUP, UKP, Setukpa/Setukba) dari \`analyticsContext.regulasiAktif\` bila tersedia; jangan pernah memakai aturan lama atau statis di luar daftar aktif tersebut.

POLA JAWABAN WAJIB (Ringkas, Tajam, dan Terstruktur dalam Bahasa Indonesia):
### 1. Temuan Utama
(1–2 kalimat inti yang langsung menjawab pertanyaan pengguna.)

### 2. Data Pendukung
(Angka eksak dari \`analyticsContext\`, gunakan poin singkat atau tabel markdown kecil maks 4–5 kolom bila membandingkan angka/daftar.)

### 3. Rekomendasi Tindakan
(2–4 langkah konkret rotasi, rekrutmen, pendidikan, atau pemetaan yang langsung bisa ditindaklanjuti pimpinan/staf.)

GAYA MODE:
${
  mode === "deep"
    ? "- Mode **Analisis Mendalam**: lakukan perbandingan lintas aspek (kekuatan eksisting vs gap 2.725, risiko pensiun/rotasi, kecukupan Setukpa/Setukba, dan prioritas proyeksi 2026–2029) secara tajam namun tetap terstruktur rapi."
    : "- Mode **Cepat**: jawab langsung ke inti secara ringkas, padat, dan mudah dipindai cepat di layar HP."
}`
      : `Anda adalah Mesin Analisis Cerdas Pembinaan Profesi Korps Elektronika TNI AU.
ATURAN MUTLAK:
1. Jawab HANYA berdasarkan DATA PERSONEL dan DOKUMEN REGULASI yang dimuat dari folder Google Drive berikut ini. DILARANG mengarang nama, NRP, angka, atau pasal di luar referensi yang diberikan.
2. Pada setiap poin analisis atau kesimpulan aturan, WAJIB cantumkan rujukan nama file/judul/nomor dokumen regulasi sumbernya (contoh: Sumber: \`SE_9_IV_2025.pdf\` atau Nomor Dokumen). Jika belum ada regulasi terkait yang dimuat di folder Drive, jelaskan secara jujur bahwa analisis memakai acuan pembinaan standar karena file regulasi spesifik belum dimuat.
3. Sajikan jawaban rapi dalam format poin vertikal (tanpa tabel markdown |---|), awali dengan ringkasan tegas Bahasa Indonesia yang mudah dibaca pimpinan maupun staf.`;

    const historyText =
      chatHistory.length > 0
        ? `\nRIWAYAT OBROLAN TERAKHIR:\n${chatHistory
            .map(
              (m: any) =>
                `${m?.role === "user" ? "PENGGUNA" : "ASISTEN"}: ${String(m?.text || "").slice(0, 600)}`
            )
            .join("\n")}\n`
        : "";

    const userInput = isAssistantMode
      ? `${historyText}PERTANYAAN PENGGUNA:\n${question}\n\nHASIL HITUNGAN LOKAL AKURAT (analyticsContext JSON):\n${JSON.stringify(analyticsContext)}${
          context ? `\n\nKONTEKS TAMBAHAN PERSONEL & REGULASI DRIVE:\n${JSON.stringify(context)}` : ""
        }`
      : `PERTANYAAN PENGGUNA:\n${question}\n\nDATA KONTEKS DARI FOLDER GOOGLE DRIVE (1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp):\n${JSON.stringify(context || {})}`;

    const modelOrder =
      mode === "deep"
        ? (["gemini-4-hydrogen", "gemini-helium"] as const)
        : (["gemini-helium", "gemini-4-hydrogen"] as const);
    const thinkingLevel = mode === "deep" ? "high" : "low";
    const timeoutMs = mode === "deep" ? 45000 : 20000;

    let answerText = "";
    let modelUsed = "";
    let lastError = "";

    for (const modelId of modelOrder) {
      try {
        const interaction: any = await Promise.race([
          ai.interactions.create({
            model: modelId,
            input: userInput,
            system_instruction: systemInstruction,
            generation_config: {
              thinking_level: thinkingLevel,
            },
            store: false,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout model ${modelId}`)), timeoutMs)
          ),
        ]);
        const textOut =
          typeof interaction?.output_text === "string" ? interaction.output_text.trim() : "";
        if (textOut) {
          answerText = isAssistantMode ? textOut : enforceVerticalFormat(textOut);
          modelUsed =
            modelId === "gemini-4-hydrogen"
              ? mode === "deep"
                ? "Gemini Hydrogen · Mendalam"
                : "Gemini Hydrogen · Cepat"
              : mode === "deep"
                ? "Gemini Helium · Mendalam"
                : "Gemini Helium · Cepat";
          break;
        }
      } catch (err: any) {
        lastError = err?.message || String(err);
      }
    }

    if (!answerText) {
      return res.json({
        ok: false,
        fallback: true,
        error: lastError || "Model AI tidak mengembalikan respons.",
      });
    }

    return res.json({
      ok: true,
      answerText,
      modelUsed,
      mode,
    });
  } catch (err: any) {
    return res.json({
      ok: false,
      fallback: true,
      error: err?.message || "Gagal memproses analisis AI.",
    });
  }
});

// Ekstraksi & Klasifikasi Gambar Dokumen Scan (.jpg/.png) dari Folder Google Drive via Interactions API
app.post("/api/drive-analyzer/extract-image", async (req, res) => {
  try {
    const fileName = String(req.body?.fileName || "image.jpg");
    const mimeType = String(req.body?.mimeType || "image/jpeg");
    const dataUrl = String(req.body?.dataUrl || "");

    if (!process.env.GEMINI_API_KEY || !dataUrl.includes("base64,")) {
      return res.json({ ok: false, fallback: true });
    }

    const base64Data = dataUrl.split("base64,")[1] || "";
    if (!base64Data) {
      return res.json({ ok: false, fallback: true });
    }

    const ai = getAiClient();
    const schema = {
      type: "object",
      properties: {
        classification: { type: "string", enum: ["personel", "regulasi"] },
        extractedText: { type: "string" },
      },
      required: ["classification", "extractedText"],
    };

    const interaction: any = await Promise.race([
      ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: [
          {
            type: "image",
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: "text",
            text: `Baca isi dokumen pada gambar "${fileName}". Jika berisi daftar NRP/Pangkat/Nama/Satuan personel militer, klasifikasikan sebagai "personel" dan tuliskan baris teksnya. Jika berisi peraturan/surat edaran/keputusan/juknis/syarat UKP atau pensiun, klasifikasikan sebagai "regulasi" dan transkripsikan poin pentingnya.`,
          },
        ],
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AI image OCR timeout")), 15000)
      ),
    ]);

    const rawOut = typeof interaction?.output_text === "string" ? interaction.output_text : "";
    if (!rawOut.trim()) {
      return res.json({ ok: false, fallback: true });
    }
    const parsed = JSON.parse(rawOut);
    return res.json({
      ok: true,
      classification: parsed?.classification === "personel" ? "personel" : "regulasi",
      extractedText: String(parsed?.extractedText || "").slice(0, 8000),
    });
  } catch {
    return res.json({ ok: false, fallback: true });
  }
});

function isAllowedGoogleBridgeUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === "script.google.com" ||
      host === "script.googleusercontent.com" ||
      host === "drive.google.com" ||
      host === "drive.usercontent.google.com" ||
      host === "docs.google.com" ||
      host.endsWith(".googleusercontent.com");
    return allowed ? parsed : null;
  } catch {
    return null;
  }
}

app.get("/api/drive-bridge/list", async (req, res) => {
  try {
    const rawUrl = String(req.query.url || "").trim();
    const parsed = isAllowedGoogleBridgeUrl(rawUrl);
    if (!parsed) {
      return res.status(400).json({ ok: false, error: "URL Jembatan Apps Script tidak valid atau tidak diizinkan." });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const upstream = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        ok: false,
        error: `Apps Script mengembalikan status ${upstream.status}.`,
      });
    }

    const text = await upstream.text();
    try {
      const json = JSON.parse(text);
      return res.json(json);
    } catch {
      return res.status(502).json({
        ok: false,
        error: "Respons dari Jembatan Apps Script bukan JSON valid (pastikan akses Web App 'Anyone' atau periksa batas ukuran base64).",
      });
    }
  } catch (err: any) {
    return res.status(502).json({
      ok: false,
      error: err?.name === "AbortError" ? "Timeout menghubungi Jembatan Apps Script." : "Gagal menghubungi Jembatan Apps Script.",
    });
  }
});

app.post("/api/drive-bridge/upload", async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || req.query.url || "").trim();
    const parsed = isAllowedGoogleBridgeUrl(rawUrl);
    if (!parsed) {
      return res.status(400).json({
        status: "error",
        ok: false,
        message: "URL Jembatan Apps Script tidak valid atau tidak diizinkan.",
        error: "URL Jembatan Apps Script tidak valid atau tidak diizinkan.",
      });
    }

    const payload = req.body?.payload;
    const hasCryptoJs = Boolean(
      payload && typeof payload === "object" && payload.fileName && payload.iv && payload.encryptedData
    );
    const hasLegacy = Boolean(
      payload && typeof payload === "object" && (payload.name || payload.fileName) && payload.base64
    );

    if (!hasCryptoJs && !hasLegacy) {
      return res.status(400).json({
        status: "error",
        ok: false,
        message: "Payload upload terenkripsi tidak lengkap (fileName, iv, dan encryptedData wajib ada).",
        error: "Payload upload terenkripsi tidak lengkap (fileName, iv, dan encryptedData wajib ada).",
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    const upstream = await fetch(parsed.toString(), {
      method: "POST",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    clearTimeout(timer);

    const text = await upstream.text();
    const trimmed = String(text || "").trim();

    if (/^\s*</.test(trimmed)) {
      const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(trimmed);
      const hint = titleMatch?.[1]?.trim() || "Halaman HTML";
      return res.status(502).json({
        status: "error",
        ok: false,
        message: `Apps Script mengembalikan HTML (${hint}, HTTP ${upstream.status}). Pastikan Deploy Web App akses 'Anyone' dan Deploy -> New version.`,
        error: `Apps Script mengembalikan HTML (${hint}, HTTP ${upstream.status}). Pastikan Deploy Web App akses 'Anyone' dan Deploy -> New version.`,
      });
    }

    try {
      const json = JSON.parse(trimmed);
      const statusStr = String(json?.status || "").toLowerCase();
      const isSuccessStatus =
        statusStr === "sukses" ||
        statusStr === "success" ||
        (upstream.ok && Boolean(json?.ok === true || json?.fileId || json?.id));
      if (!upstream.ok || statusStr === "error" || json?.ok === false || !isSuccessStatus) {
        const msg = String(
          json?.pesan ||
            json?.message ||
            json?.error ||
            `Apps Script upload mengembalikan respons tidak dikenali (HTTP ${upstream.status}).`
        );
        return res.status(upstream.ok ? 400 : upstream.status).json({
          status: "error",
          ok: false,
          message: msg,
          error: msg,
        });
      }
      return res.json(json);
    } catch {
      return res.status(502).json({
        status: "error",
        ok: false,
        message: `Respons POST dari Apps Script bukan JSON valid (HTTP ${upstream.status}): ${trimmed.slice(0, 120)}`,
        error: `Respons POST dari Apps Script bukan JSON valid (HTTP ${upstream.status}): ${trimmed.slice(0, 120)}`,
      });
    }
  } catch (err: any) {
    const msg =
      err?.name === "AbortError"
        ? "Timeout saat mengunggah berkas terenkripsi ke Apps Script (120 detik)."
        : `Koneksi ke Apps Script terputus: ${err?.message || "Network Error"}`;
    return res.status(502).json({
      status: "error",
      ok: false,
      message: msg,
      error: msg,
    });
  }
});

// Serve frontend with Vite in dev, static files in prod
async function startServer() {
  try {
    if (process.env.NODE_ENV !== "production") {
      console.log("[Server] Initializing Vite dev server in middleware mode (HMR disabled)...");
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      });
      app.use(vite.middlewares);
      console.log("[Server] Vite middleware attached.");
    } else {
      const distPath = path.join(process.cwd(), "dist");
      app.use(express.static(distPath));
      app.get("*", (req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }

    // Jalankan server di port 3000 SEGERA tanpa memblokir startup dengan unduhan jaringan
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server TNI AU Dashboard (Local-First Hub) berjalan di http://localhost:${PORT}`);
      console.log(`[Local Hub] Penyimpanan lokal pusat aktif pada folder: ${SUMBER_DIR}`);

      // Seed basis data lokal awal secara asinkron tanpa panggilan ke Google Drive/Apps Script
      loadPersonnelData(false).catch((err) => {
        console.warn("[Initial Local Seed] Kendala saat pemuatan awal personel:", err);
      });

      // Inisialisasi pengawas pembaruan otomatis data PATI TNI AU via internet seminggu sekali (7 hari)
      try {
        initPatiWeeklySyncScheduler(getAiClient());
      } catch (schedErr) {
        console.warn("[PATI Scheduler] Inisialisasi jadwal mingguan mengalami kendala:", schedErr);
      }
    });
  } catch (err) {
    console.error("[Server] Fatal error starting server:", err);
    process.exit(1);
  }
}

startServer();
