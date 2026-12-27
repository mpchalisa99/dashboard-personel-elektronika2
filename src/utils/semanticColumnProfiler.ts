import { extractStrictSixDigitNrp } from "./excelMatrixParser";
import { findRankDefinition } from "./rankHierarchy";
import { parseFlexibleDate, splitCombinedTTL } from "./personnelNormalizer";

export type CanonicalPersonnelField =
  | "NRP"
  | "NRP_PANJANG"
  | "NAMA"
  | "PANGKAT"
  | "KORPS"
  | "SUB_KORPS"
  | "JABATAN"
  | "GOL_JAB"
  | "SATUAN"
  | "KOTAMA"
  | "TGL_LAHIR"
  | "TMP_LAHIR"
  | "TTL"
  | "TMT_PANGKAT"
  | "TMT_PERWIRA"
  | "TMT_PERTAMA"
  | "TMT_JABATAN"
  | "SUMBER_PA"
  | "TAHUN_LULUS"
  | "DIKUMTI"
  | "DIKMILTI"
  | "TRAINING"
  | "SEKKAU"
  | "SESKOAU"
  | "SESKO_TNI"
  | "LEMHANNAS";

export type DetectedPersonnelSchema = "Master PA" | "Master BA/TA" | "Campuran";

export interface SemanticColumnResult {
  columnMappings: Record<string, CanonicalPersonnelField>;
  fieldScores: Record<string, number>;
}

function normHeader(h: string): string {
  return String(h || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Normalisasi header ringkas: huruf kecil, hapus spasi, titik, garis miring, underscore, dan tanda hubung.
 */
export function compactHeaderKey(h: string): string {
  return String(h || "")
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[\s./_\-]+/g, "")
    .trim();
}

const COMPACT_SYNONYM_FIELDS = new Map<string, CanonicalPersonnelField>([
  // Nama
  ["nama", "NAMA"],
  ["namalengkap", "NAMA"],
  ["namapersonel", "NAMA"],
  ["namapersonil", "NAMA"],
  ["nm", "NAMA"],
  ["name", "NAMA"],
  ["fullname", "NAMA"],
  // NRP
  ["nrp", "NRP"],
  ["nonrp", "NRP"],
  ["nomornrp", "NRP"],
  ["nrp6angka", "NRP"],
  ["idpersonel", "NRP"],
  ["idpersonil", "NRP"],
  ["kodepers", "NRP"],
  ["nrppanjang", "NRP_PANJANG"],
  ["nrp16digit", "NRP_PANJANG"],
  // Pangkat
  ["pangkat", "PANGKAT"],
  ["pkt", "PANGKAT"],
  ["pangkatkorps", "PANGKAT"],
  ["rank", "PANGKAT"],
  // TTL / Tempat & Tanggal Lahir
  ["ttl", "TTL"],
  ["tmptgllahir", "TTL"],
  ["tempattanggallahir", "TTL"],
  ["tempattgllahir", "TTL"],
  ["temptgllahir", "TTL"],
  ["tmplahir", "TMP_LAHIR"],
  ["tempatlahir", "TMP_LAHIR"],
  ["kotalahir", "TMP_LAHIR"],
  ["tgllahir", "TGL_LAHIR"],
  ["tanggallahir", "TGL_LAHIR"],
  ["lahir", "TGL_LAHIR"],
  ["dob", "TGL_LAHIR"],
  // TMT Pangkat
  ["tmtpkt", "TMT_PANGKAT"],
  ["tmtpangkat", "TMT_PANGKAT"],
  // TMT Jabatan
  ["tmtjab", "TMT_JABATAN"],
  ["tmtjabatan", "TMT_JABATAN"],
  ["tmtskep", "TMT_JABATAN"],
  ["tglskep", "TMT_JABATAN"],
  ["tanggalskep", "TMT_JABATAN"],
  ["tmtkep", "TMT_JABATAN"],
  // TMT Pertama / Masuk Dinas / PA / BA / TA
  ["tmtpa", "TMT_PERWIRA"],
  ["tmtperwira", "TMT_PERWIRA"],
  ["tmtletda", "TMT_PERWIRA"],
  ["tmtmasuk", "TMT_PERTAMA"],
  ["tmtdinas", "TMT_PERTAMA"],
  ["tmttni", "TMT_PERTAMA"],
  ["tmtpertama", "TMT_PERTAMA"],
  ["tmtba", "TMT_PERTAMA"],
  ["tmtta", "TMT_PERTAMA"],
  ["tmtdikma", "TMT_PERTAMA"],
  // Jurusan / Sub-Korps / Korps
  ["jur", "SUB_KORPS"],
  ["jurusan", "SUB_KORPS"],
  ["subkorps", "SUB_KORPS"],
  ["subkorp", "SUB_KORPS"],
  ["profesi", "SUB_KORPS"],
  ["kecabangan", "SUB_KORPS"],
  ["kejuruan", "SUB_KORPS"],
  ["korps", "KORPS"],
  ["korp", "KORPS"],
  // Satuan & Kotama
  ["satuan", "SATUAN"],
  ["sat", "SATUAN"],
  ["kesatuan", "SATUAN"],
  ["satker", "SATUAN"],
  ["unit", "SATUAN"],
  ["kotama", "KOTAMA"],
  ["kotas", "KOTAMA"],
  // Jabatan / Golongan Jabatan
  ["jabatan", "JABATAN"],
  ["jab", "JABATAN"],
  ["goljab", "GOL_JAB"],
  ["golonganjabatan", "GOL_JAB"],
  ["gol", "GOL_JAB"],
  // Pendidikan Umum
  ["dikumti", "DIKUMTI"],
  ["dikum", "DIKUMTI"],
  ["pendumum", "DIKUMTI"],
  ["pendidikanumum", "DIKUMTI"],
  ["ijazahumum", "DIKUMTI"],
  ["strata", "DIKUMTI"],
  ["pendidikan", "DIKUMTI"],
  // Pendidikan Militer
  ["dikmilti", "DIKMILTI"],
  ["dikmil", "DIKMILTI"],
  ["dikbang", "DIKMILTI"],
  ["dikbangum", "DIKMILTI"],
  ["dikbangspes", "DIKMILTI"],
  ["setukpa", "DIKMILTI"],
  ["suspajemen", "DIKMILTI"],
  ["secaba", "DIKMILTI"],
  ["secata", "DIKMILTI"],
  ["sekkau", "SEKKAU"],
  ["sekkau2", "SEKKAU"],
  ["seskoau", "SESKOAU"],
  ["seskotni", "SESKO_TNI"],
  ["lemhannas", "LEMHANNAS"],
  ["lemhanas", "LEMHANNAS"],
  // Lulusan / Leting / Sumber
  ["lls", "TAHUN_LULUS"],
  ["thn", "TAHUN_LULUS"],
  ["thnlulus", "TAHUN_LULUS"],
  ["tahunlulus", "TAHUN_LULUS"],
  ["leting", "TAHUN_LULUS"],
  ["angkatan", "TAHUN_LULUS"],
  ["sumber", "SUMBER_PA"],
  ["sumberpa", "SUMBER_PA"],
  ["sumberba", "SUMBER_PA"],
  ["sumbermasuk", "SUMBER_PA"],
  ["aslmsk", "SUMBER_PA"],
  ["asalmasuk", "SUMBER_PA"],
  ["abituren", "SUMBER_PA"],
  // Training / Kualifikasi
  ["training", "TRAINING"],
  ["kursus", "TRAINING"],
  ["kualifikasi", "TRAINING"],
  ["sertifikasi", "TRAINING"],
  ["brewet", "TRAINING"],
]);

function scoreHeaderFuzzy(ck: string, rawHeader?: string): Partial<Record<CanonicalPersonnelField, number>> {
  const scores: Partial<Record<CanonicalPersonnelField, number>> = {};
  const compact = compactHeaderKey(rawHeader || ck);
  const exact = COMPACT_SYNONYM_FIELDS.get(compact);
  if (exact) {
    scores[exact] = 95;
    return scores;
  }

  // Periksa segmen gabungan multi-row header ("TMT - PKT", "PENDIDIKAN - UMUM", "DIKBANGUM - SESKOAU")
  if (rawHeader && rawHeader.includes(" - ")) {
    const joinedClean = compactHeaderKey(rawHeader.replace(/\s*-\s*/g, ""));
    const combinedHit = COMPACT_SYNONYM_FIELDS.get(joinedClean);
    if (combinedHit) {
      scores[combinedHit] = 92;
      return scores;
    }
  }

  // Fuzzy header token hints (termasuk typo ringan seperti PAGKAT, JABATN, TGL_LHR, SATKR)
  if (/(^|_)(NRP|NIP|NO_REG|ID_PERSONEL|KODE_PERS)/.test(ck) && !/(PANJANG|16)/.test(ck)) scores.NRP = 65;
  if (/(16_DIGIT|NRP_PANJANG|NIK_MIL)/.test(ck)) scores.NRP_PANJANG = 70;
  if (/(NAMA|PERSONIL|PERSONEL|ANGGOTA|PEGAWAI|NME|^NM$)/.test(ck) && !/(SATUAN|UNIT|JABATAN)/.test(ck)) {
    scores.NAMA = 60;
  }
  if (/(PANGKAT|PAGKAT|PNGKAT|PKT|RANK|GOL_PKT)/.test(ck)) scores.PANGKAT = 65;
  if (/(KORPS|KORP|CORPS)/.test(ck) && !/SUB|PANGKAT/.test(ck)) scores.KORPS = 60;
  if (/(SUB_?KORP|KEJUR|JURUSAN|KECABANGAN|PROFESI|BIDANG|SPESIALIS|^JUR$)/.test(ck)) scores.SUB_KORPS = 65;
  if (/(JABAT|JBTN|POSISI|POSITION|^JAB$)/.test(ck) && !/TMT|GOL/.test(ck)) scores.JABATAN = 60;
  if (/(GOL_?JAB|GOLONGAN_JAB)/.test(ck)) scores.GOL_JAB = 68;
  if (/(SATUAN|SATKER|KESATUAN|UNIT|LANUD|SKADRON)/.test(ck)) scores.SATUAN = 60;
  if (/(KOTAMA|KOTAS|KOMANDO)/.test(ck)) scores.KOTAMA = 60;
  if (/(TTL|TMP_TGL|TEMPAT_TGL|TEMPAT_TANGGAL)/.test(ck)) scores.TTL = 70;
  if (/(TGL_L|TGLL|LHR|LAHIR|BIRTH|DOB)/.test(ck) && !/TMP|TEMPAT/.test(ck)) scores.TGL_LAHIR = 65;
  if (/(TMP|TEMPAT|KOTA).*(LHR|LAHIR|BIRTH)/.test(ck)) scores.TMP_LAHIR = 65;
  if (/TMT.*(PKT|PANGKAT|PGKT)/.test(ck)) scores.TMT_PANGKAT = 70;
  if (/TMT.*(PA|PERWIRA|LETDA)/.test(ck)) scores.TMT_PERWIRA = 70;
  if (/TMT.*(PERTAMA|MASUK|DINAS|TNI|BA|TA|DIKMA)/.test(ck)) scores.TMT_PERTAMA = 70;
  if (/(TMT.*(JAB|JBTN|SKEP|KEP)|TGL.*SKEP)/.test(ck)) scores.TMT_JABATAN = 70;
  if (/(SUMBER|ASAL|ABITUR|DIKTUK|MASUK)/.test(ck) && !/(THN|TMT)/.test(ck)) scores.SUMBER_PA = 55;
  if (/(THN|TAHUN|LETING|ANGKATAN|LLS)/.test(ck)) scores.TAHUN_LULUS = 55;
  if (/(DIKUM|IJAZAH|PEND.*UMUM|SARJANA|AKADEMIK)/.test(ck)) scores.DIKUMTI = 60;
  if (/(DIKMIL|DIKBANG|DIKLAT|DIKSUS|SETUKPA|SUSPAJEMEN|SECABA|SECATA)/.test(ck)) scores.DIKMILTI = 60;
  if (/(TRAINING|KURSUS|KUALIFIKASI|SERTIFIKASI|BREWET)/.test(ck)) scores.TRAINING = 65;
  return scores;
}

const UNIT_VALUE_REGEX =
  /\b(lanudd?|sat\.?\s*rad|satrad|skadud|skadorn|skadron|skatek|skatk|skadik|wingdik|wing\s*\d|kosek|depohar|diskomlek|skomlek|mabesau|kodiklatau|kodikaltau|koharmatau|kohramatau|koopsud|koopsudnas|kopasgat|denhanud|batalyon|yonko|sesko)\b/i;

const KOTAMA_VALUE_REGEX =
  /^(koopsoud\s*(i|ii|iii|nas)?|koopsu\s*(i|ii|iii)?|koopsud\s*(i|ii|iii|nas)?|koopsudnas|kodiklatau|kodikaltau|koharmatau|kohramatau|kopasgat|kohanudnas|mabesau|kemhan|unhan|puspomau|puskesau|disdikau|diskomlekau|sejursarbalek|sejurba)/i;

const SUBKORPS_VALUE_REGEX =
  /\b(radar|radr|radarr|mon\s*rad|monrad|mondar|tek\s*rad|tekrad|har\s*rad|harrad|radum|radrat|radud|komunikasi|komnikasi|komunukasi|tekponkomdata|alkomalbanav|monponlek|jurkom|\bkom\b|avionik|avionika|avionic|avonik|monavi|mon\s*avi|alnavud|albanav|albnav|\bavi\b)\b/i;

const DIKUMTI_VALUE_REGEX =
  /^(s-?[123]|d-?[34]|sma|smk|smu|stm|slta|sltp|smp|mts|sarjana|magister|doktor|a\.?md|s\.?(t|kom|e|h|si|sos|pd)|m\.?(m|han|t|si|kom))\b/i;

const DIKMILTI_VALUE_REGEX =
  /\b(sekkau|sekau|suspajemen|suspajamen|suspa\s*manajemen|seskoau|sesko[-\s]*au|sesko[-\s]*tni|seskotni|lemhannas|lemhanas|setukpa|stukpa|setukba|stukba|secaba|secata|sesarcab|dikspespa|diklapa|sesau|dikbangspes|sejursar|sejurba|diktuk)\b/i;

const SUMBER_VALUE_REGEX =
  /^(aau|idp|pa\s*pk|semapa|sepa\s*pk|seba|semaba|seta|semata|setukpa|stukpa|setukba|psdp)\b/i;

const JABATAN_VALUE_REGEX =
  /\b(kadis|kasubdis|kasi|kaur|paur|dansatrad|danlanud|danskadron|danskat|danskd|danden|komandan|kepala|asisten|aspers|asops|askomlek|ps\.|pa\s*lek|teknisi|operator|bintara|tamtama|perwira\s+pertama|pama|pamen)\b/i;

const COMBINED_RANK_NAME_REGEX =
  /^(Marsdya|Marsda|Marsma|Marsekal|Kolonel|Letkol|Mayor|Kapten|Lettu|Letda|Peltu|Pelda|Serma|Serka|Sertu|Serda|Kopka|Koptu|Kopda|Praka|Pratu|Prada)\s+[A-Za-zÀ-ÿ.'\-]+(?:\s+[A-Za-zÀ-ÿ.'\-]+)+$/i;

/**
 * Pemahaman Semantik Kolom Berbasis Konteks (Context-Aware Mapping):
 * Mendeteksi makna setiap kolom dari kombinasi nama header + distribusi pola isi datanya,
 * sehingga tabel dengan nama kolom aneh, salah ketik, atau posisi acak tetap terbaca utuh.
 */
export function inferSemanticColumnMappings(
  headers: string[],
  sampleRows: Record<string, any>[]
): SemanticColumnResult {
  const result: Record<string, CanonicalPersonnelField> = {};
  const fieldScores: Record<string, number> = {};
  if (!headers || headers.length === 0 || !sampleRows || sampleRows.length === 0) {
    return { columnMappings: result, fieldScores };
  }

  const slice = sampleRows.slice(0, 45);
  const currentYear = new Date().getFullYear();

  // Hitung skor setiap pasangan (kolom -> field kanonik)
  const candidates: Array<{ header: string; field: CanonicalPersonnelField; score: number }> = [];

  for (const header of headers) {
    const ck = normHeader(header);
    const hdrScores = scoreHeaderFuzzy(ck, header);

    // Kumpulkan nilai sampel non-kosong untuk kolom ini
    const values: unknown[] = [];
    for (const r of slice) {
      const v = r?.[header];
      if (v !== null && v !== undefined && String(v).trim() !== "" && String(v).trim() !== "-") {
        values.push(v);
      }
    }

    const n = values.length;
    const valScores: Partial<Record<CanonicalPersonnelField, number>> = {};

    if (n > 0) {
      let nrp6Hits = 0;
      let nrp16Hits = 0;
      let rankHits = 0;
      let subKorpsHits = 0;
      let unitHits = 0;
      let kotamaHits = 0;
      let dikumtiHits = 0;
      let dikmiltiHits = 0;
      let sumberHits = 0;
      let jabatanHits = 0;
      let ttlHits = 0;
      let birthDateHits = 0;
      let tmtDateHits = 0;
      let recentDateHits = 0;
      let nameLikeHits = 0;
      let smallSeqHits = 0;

      for (const v of values) {
        const s = String(v).replace(/\s+/g, " ").trim();

        if (/^\d{1,3}$/.test(s) && Number(s) <= slice.length + 20) {
          smallSeqHits++;
        }
        if (extractStrictSixDigitNrp(v) !== "") {
          nrp6Hits++;
        } else {
          const digits = s.replace(/\.0+$/, "").replace(/\D+/g, "");
          if (digits.length >= 14 && digits.length <= 18) nrp16Hits++;
        }

        const isCombinedRankName = COMBINED_RANK_NAME_REGEX.test(s);
        const rankDef = !isCombinedRankName ? findRankDefinition(s) : undefined;
        if (rankDef) rankHits++;
        if (SUBKORPS_VALUE_REGEX.test(s)) subKorpsHits++;
        if (KOTAMA_VALUE_REGEX.test(s)) kotamaHits++;
        if (UNIT_VALUE_REGEX.test(s)) unitHits++;
        if (DIKUMTI_VALUE_REGEX.test(s)) dikumtiHits++;
        if (DIKMILTI_VALUE_REGEX.test(s)) dikmiltiHits++;
        if (SUMBER_VALUE_REGEX.test(s)) sumberHits++;
        if (JABATAN_VALUE_REGEX.test(s)) jabatanHits++;

        if (/[a-zA-Z]{3,}[,;/\s]+\d/.test(s)) {
          const sp = splitCombinedTTL(s);
          if (sp.tmpLahir && sp.tglLahir) ttlHits++;
        }

        const birthIso = parseFlexibleDate(v, { context: "birth_date" });
        if (birthIso) {
          const yr = Number(birthIso.slice(0, 4));
          const age = currentYear - yr;
          if (age >= 19 && age <= 65) birthDateHits++;
        }

        const tmtIso = parseFlexibleDate(v, { context: "tmt" });
        if (tmtIso) {
          const yr = Number(tmtIso.slice(0, 4));
          tmtDateHits++;
          if (yr >= currentYear - 18) recentDateHits++;
        }

        // Nama orang: dominan huruf (termasuk kombinasi Pangkat+Nama), bukan rank murni/unit/tanggal/angka
        if (
          /^[A-Za-zÀ-ÿ.'\-, ]{4,65}$/.test(s) &&
          !rankDef &&
          !UNIT_VALUE_REGEX.test(s) &&
          !KOTAMA_VALUE_REGEX.test(s) &&
          !SUBKORPS_VALUE_REGEX.test(s) &&
          !DIKUMTI_VALUE_REGEX.test(s) &&
          !DIKMILTI_VALUE_REGEX.test(s) &&
          !SUMBER_VALUE_REGEX.test(s) &&
          !birthIso &&
          !/^(v|x|ya|tidak|belum|ok)$/i.test(s)
        ) {
          const words = s.split(/\s+/).filter((w) => w.length >= 2);
          if (words.length >= 1 && words.length <= 7) nameLikeHits++;
        }
      }

      const ratio = (hits: number) => hits / n;
      // Jangan pernah salah mengira kolom nomor urut "1,2,3" sebagai NRP
      if (ratio(smallSeqHits) < 0.7 && ratio(nrp6Hits) >= 0.55) {
        valScores.NRP = Math.round(60 + ratio(nrp6Hits) * 40);
      }
      if (ratio(nrp16Hits) >= 0.55) {
        valScores.NRP_PANJANG = Math.round(60 + ratio(nrp16Hits) * 35);
      }
      if (ratio(rankHits) >= 0.5) {
        valScores.PANGKAT = Math.round(55 + ratio(rankHits) * 40);
      }
      if (ratio(subKorpsHits) >= 0.45) {
        valScores.SUB_KORPS = Math.round(50 + ratio(subKorpsHits) * 40);
      }
      if (ratio(kotamaHits) >= 0.45) {
        valScores.KOTAMA = Math.round(45 + ratio(kotamaHits) * 40);
      }
      if (ratio(unitHits) >= 0.45) {
        valScores.SATUAN = Math.round(45 + ratio(unitHits) * 40);
      }
      if (ratio(dikumtiHits) >= 0.45) {
        valScores.DIKUMTI = Math.round(45 + ratio(dikumtiHits) * 40);
      }
      if (ratio(dikmiltiHits) >= 0.35) {
        valScores.DIKMILTI = Math.round(45 + ratio(dikmiltiHits) * 40);
      }
      if (ratio(sumberHits) >= 0.45) {
        valScores.SUMBER_PA = Math.round(45 + ratio(sumberHits) * 40);
      }
      if (ratio(jabatanHits) >= 0.35 && ratio(unitHits) < 0.6) {
        valScores.JABATAN = Math.round(40 + ratio(jabatanHits) * 40);
      }
      if (ratio(ttlHits) >= 0.4) {
        valScores.TTL = Math.round(55 + ratio(ttlHits) * 40);
      }
      if (ratio(birthDateHits) >= 0.5 && ratio(ttlHits) < 0.3) {
        valScores.TGL_LAHIR = Math.round(50 + ratio(birthDateHits) * 45);
      } else if (ratio(tmtDateHits) >= 0.5 && ratio(recentDateHits) >= 0.35) {
        // Kolom tanggal modern tanpa header jelas -> TMT Pangkat atau Jabatan
        const tmtBonus = Math.round(40 + ratio(recentDateHits) * 40);
        if (hdrScores.TMT_JABATAN) valScores.TMT_JABATAN = tmtBonus + 15;
        else if (hdrScores.TMT_PERWIRA) valScores.TMT_PERWIRA = tmtBonus + 15;
        else valScores.TMT_PANGKAT = tmtBonus;
      }
      if (
        ratio(nameLikeHits) >= 0.65 &&
        ratio(rankHits) < 0.25 &&
        ratio(unitHits) < 0.25 &&
        ratio(subKorpsHits) < 0.25
      ) {
        valScores.NAMA = Math.round(45 + ratio(nameLikeHits) * 35);
      }
    }

    const allFields = new Set<CanonicalPersonnelField>([
      ...(Object.keys(hdrScores) as CanonicalPersonnelField[]),
      ...(Object.keys(valScores) as CanonicalPersonnelField[]),
    ]);

    for (const f of allFields) {
      const hs = hdrScores[f] || 0;
      const vs = valScores[f] || 0;
      // Cegah kolom STRATA berisi "PAMEN"/"PAMA"/"PATI" disalahpahami sebagai pendidikan umum (DIKUMTI)
      if (f === "DIKUMTI" && compactHeaderKey(header) === "strata" && values.length > 0) {
        const hasMilitaryStrataValues = values.some((v) =>
          /\b(pati|pamen|pama|perwira|bintara|tamtama)\b/i.test(String(v))
        );
        const eduHits = values.filter((v) => DIKUMTI_VALUE_REGEX.test(String(v).trim())).length;
        if (hasMilitaryStrataValues && eduHits / values.length < 0.3) {
          continue;
        }
      }
      // Kombinasikan header + konten (jika keduanya cocok, confidence sangat tinggi!)
      let total = hs + vs;
      if (hs >= 90 && vs > 0) total += 25;
      if (total >= 55) {
        candidates.push({ header, field: f, score: total });
      }
    }
  }

  // Greedy assignment 1-ke-1 dengan prioritas skor tertinggi
  candidates.sort((a, b) => b.score - a.score);
  const usedHeaders = new Set<string>();
  const usedFields = new Set<CanonicalPersonnelField>();

  for (const c of candidates) {
    if (usedHeaders.has(c.header) || usedFields.has(c.field)) continue;
    result[c.header] = c.field;
    fieldScores[c.header] = c.score;
    usedHeaders.add(c.header);
    usedFields.add(c.field);
  }

  return { columnMappings: result, fieldScores };
}

/**
 * Mengisi field kanonik kosong pada baris menggunakan peta semantik tanpa menimpa field yang sudah ada.
 */
export function applySemanticRowMapping(
  row: Record<string, any>,
  columnMappings: Record<string, string>
): Record<string, any> {
  if (!row || !columnMappings || Object.keys(columnMappings).length === 0) return row;
  const out: Record<string, any> = { ...row };
  for (const [srcCol, targetField] of Object.entries(columnMappings)) {
    if (!srcCol || !targetField) continue;
    const rawVal = row[srcCol];
    if (rawVal === undefined || rawVal === null || String(rawVal).trim() === "") continue;
    const cur = out[targetField];
    if (cur === undefined || cur === null || String(cur).trim() === "") {
      out[targetField] = rawVal;
    }
  }
  return out;
}

/**
 * Deteksi otomatis skema file Master PA vs Master BA/TA berdasarkan pangkat baris sampel
 * dan petunjuk header khas Perwira (TMT PA, Sekkau, Seskoau, Sumber PA) vs Bintara/Tamtama (TMT BA/TA, Secaba, Secata, Sumber BA).
 */
export function detectPersonnelSchema(
  headers: string[],
  rows: Record<string, any>[],
  columnMappings?: Record<string, string>,
  sourceLabel?: string
): DetectedPersonnelSchema {
  const compactHeaders = (headers || []).map((h) => compactHeaderKey(h));
  const joinedLabel = String(sourceLabel || "").toLowerCase();

  let paHintScore = 0;
  let baTaHintScore = 0;

  for (const h of compactHeaders) {
    if (/^(tmtpa|tmtperwira|tmtletda|sekkau|sekkau2|seskoau|seskotni|lemhannas|sumberpa|dikbangum)$/.test(h)) {
      paHintScore += 2;
    }
    if (/^(tmtba|tmtta|secaba|secata|sumberba|sumberta)$/.test(h)) {
      baTaHintScore += 2;
    }
  }

  if (/\b(master\s*pa|perwira|\bpa\b)\b/i.test(joinedLabel) && !/\b(ba\/ta|bintara|tamtama)\b/i.test(joinedLabel)) {
    paHintScore += 2;
  }
  if (/\b(ba\/ta|bata|bintara|tamtama|\bba\b|\bta\b)\b/i.test(joinedLabel)) {
    baTaHintScore += 2;
  }

  // Hitung distribusi golongan pangkat dari hingga 60 baris sampel
  const pangkatHeader =
    Object.entries(columnMappings || {}).find(([, target]) => target === "PANGKAT")?.[0] ||
    (headers || []).find((h) => /^(pangkat|pkt|pangkatkorps|rank)$/.test(compactHeaderKey(h)));

  let paRows = 0;
  let baTaRows = 0;
  if (pangkatHeader) {
    for (const row of (rows || []).slice(0, 60)) {
      const raw = String(row?.[pangkatHeader] ?? "").trim();
      if (!raw) continue;
      const cleaned = raw.replace(/\(\s*w\s*\)/gi, "").replace(/\s+lek$/i, "").trim();
      const def = findRankDefinition(cleaned);
      if (!def) continue;
      if (def.golongan === "Perwira") paRows++;
      else baTaRows++;
    }
  }

  if (paRows > 0 && baTaRows > 0) {
    const ratio = paRows / (paRows + baTaRows);
    if (ratio >= 0.8) return "Master PA";
    if (ratio <= 0.2) return "Master BA/TA";
    return "Campuran";
  }

  if (paRows > 0) return "Master PA";
  if (baTaRows > 0) return "Master BA/TA";
  if (paHintScore > baTaHintScore && paHintScore >= 2) return "Master PA";
  if (baTaHintScore > paHintScore && baTaHintScore >= 2) return "Master BA/TA";
  return "Campuran";
}
