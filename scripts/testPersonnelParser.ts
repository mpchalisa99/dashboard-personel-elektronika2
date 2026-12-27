import * as XLSX from "xlsx";
import { parseExcelMatrixWithSubheaders, extractStrictSixDigitNrp } from "../src/utils/excelMatrixParser";
import {
  normalizePersonnelList,
  normalizePersonnelRecord,
  normalizeDikumti,
  normalizeRankAndStrata,
  normalizeSumberMasuk,
  parseDateDetailed,
  parseFlexibleDate,
  getSafeBirthAge,
} from "../src/utils/personnelNormalizer";
import { detectPersonnelAnomalies } from "../src/utils/anomalyDetector";
import { inferSemanticColumnMappings, applySemanticRowMapping } from "../src/utils/semanticColumnProfiler";
import { extractAutonomousRegulationDate, resolveActiveRegulationsFromDrive } from "../src/utils/regulationResolver";
import { calculateBUPAndPensionDate } from "../src/utils/pensionRules";

function assertEq<T>(label: string, actual: T, expected: T) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`FAIL [${label}]\n  actual:   ${a}\n  expected: ${e}`);
  }
  console.log(`PASS [${label}]`);
}

function run() {
  // 1. Header detection across intro rows + sub-header + numbered row (1,2,3,4...) + recap row + invalid NRP
  const aoa = [
    ["DAFTAR PERSONEL KORPS ELEKTRONIKA TNI AU"],
    ["PERIODE DESEMBER 2026"],
    [],
    ["NRP", "NRP", "NAMA", "PKT", "TMTPKT", "ASLMSK", "THN", "JUR", "JAB", "SAT", "KOTAMA", "DIKUMTI", "DIKMILTI", "DIKBANGUM", "", "", ""],
    ["6 ANGKA", "16 DIGIT", "", "", "", "", "", "", "", "", "", "", "", "SEKKAU2", "SESKOAU", "SESKO TNI", "LEMHANNAS"],
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
    ["526451.0", "1105001234560001", "Budi Santoso", "Mayor", 44105, "AAU 2008", "2008", "Monrad", "Kasi Radar", "Satrad 211", "Koopsud I", "S-1 Elektro", "Sespimti Polri", "v", "2022", "", "AWC Pakistan"],
    ["526.451", "", "Budi Santoso", "Mayor", "", "", "", "", "", "", "", "", "", "", "", "", ""], // Duplicate less complete
    ["527001", "", "Siti Rahma", "Kapten (W)", "Kapten", "Pa PK", "2015", "Tekponkomdata", "Paur Kom", "Diskomlekau", "Koopsudnas", "#N/A", "Seskoau", "v", "v", "", ""],
    ["528002", "", "Andi Wijaya", "Serda", "15-08-2023", "Seba PK", "2023", "", "Siswa", "Skadik 202", "Sejursarbalek", "", "", "", "", "", ""],
    ["529003", "", "Dedi Pratama", "Letda", "2024/04/01", "Seta", "2024", "Monavi", "Paur Avi", "Skadud 11", "Sejurba Avionik", "D3 STTAL", "", "", "", "", ""],
    ["530004", "", "Roni Saputra", "Lettu", "01/10/2021", "Setukpa", "2021", "SARLEK", "Pama", "Lanud Halim", "Koopsud I", "D-III Elektronika", "", "", "", "", ""],
    ["531005", "", "Taufik Hidayat", "Praka", "01-04-2020", "Seta", "2020", "Alkomalbanav", "Ta Kom", "Lanud Adi", "Kodiklatau", "SLTA", "", "", "", "", ""],
    ["INVALID", "", "Bukan Data", "Kolonel", "", "", "", "", "", "", "", "", "", "", "", "", ""],
    ["1234567", "", "NRP 7 Digit", "Kolonel", "", "", "", "", "", "", "", "", "", "", "", "", ""],
    ["TOTAL", "", "5 Orang", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, "Master");

  const parsedMatrix = parseExcelMatrixWithSubheaders(ws);
  assertEq("Header row detected at row 4", parsedMatrix.meta.headerRowNumber, 4);
  assertEq("Numbered row skipped", parsedMatrix.meta.skippedNumberingRows >= 1, true);
  assertEq("Recap row skipped", parsedMatrix.meta.skippedRecapRows >= 1, true);

  const personnel = normalizePersonnelList(parsedMatrix.rows, {
    sourceLabel: "test.xlsx",
    strictNrp: true,
  });

  // Strict NRP filter + deduplication => exactly 6 valid personnel (526451, 527001, 528002, 529003, 530004, 531005)
  assertEq("Valid deduped personnel count", personnel.length, 6);

  const byNrp = new Map(personnel.map((p) => [p.NRP, p]));

  // Check 526451 (Budi Santoso)
  const budi = byNrp.get("526451")!;
  assertEq("NRP float cleaned", budi.NRP, "526451");
  assertEq("Dedupe keeps complete row (JABATAN)", budi.JABATAN, "Kasi Radar");
  assertEq("Sub-Korps Monrad -> Radar", budi.SUB_KORPS, "Radar");
  assertEq("Excel serial 44105 -> 2020-10-01", budi.TMT_PANGKAT, "2020-10-01");
  assertEq("Display date DD/MM/YYYY", budi.TMT_PANGKAT_DISPLAY, "01/10/2020");
  assertEq("DIKUMTI S-1 Elektro -> S1", budi.DIKUMTI, "S1");
  assertEq("Sumber AAU 2008 -> AAU", budi.sumber_masuk, "AAU");
  assertEq("Tahun lulus 2008", budi.TAHUN_LULUS, 2008);
  assertEq("Rank & strata Mayor -> PAMEN", budi.STRATA, "PAMEN");
  assertEq("Gender Pria", budi.gender, "Pria");
  assertEq("Strategic badges include Sesko TNI & Lemhannas equivalents", budi.dikbangum, ["Sekkau", "Seskoau", "Sesko TNI", "Lemhannas"]);
  assertEq("Kotama Koopsud I -> Aktif Satuan", budi.status_dik_satuan, "Aktif Satuan");

  // Check 527001 (Siti Rahma - Wara, Tekponkomdata, #N/A DIKUMTI, "Kapten" in TMTPKT)
  const siti = byNrp.get("527001")!;
  assertEq("Wara gender detected from Kapten (W)", siti.gender, "Wara");
  assertEq("Pangkat Kapten (W) -> Kapten", siti.PANGKAT, "Kapten");
  assertEq("Strata PAMA", siti.STRATA, "PAMA");
  assertEq("Sub-Korps Tekponkomdata -> Komunikasi", siti.SUB_KORPS, "Komunikasi");
  assertEq("Sumber Pa PK -> Semapa PK", siti.sumber_masuk, "Semapa PK");
  assertEq("DIKUMTI #N/A stays empty (NOT filled by Seskoau)", siti.DIKUMTI, "");
  assertEq("PENDIDIKAN stays empty (NOT filled by Seskoau)", siti.PENDIDIKAN, "");
  assertEq("TMTPKT 'Kapten' becomes empty without throw", siti.TMT_PANGKAT, "");
  assertEq("Siti has 2 silent verification issues (TMTPKT + DIKUMTI)", siti.DATA_VERIFICATION_ISSUES?.length, 2);
  assertEq("Siti strategic badges include Sekkau & Seskoau", siti.dikbangum, ["Sekkau", "Seskoau"]);

  // Check 528002 (Andi Wijaya - Siswa Sejursarbalek)
  const andi = byNrp.get("528002")!;
  assertEq("KOTAMA Sejursarbalek -> Kodiklatau", andi.KOTAMA, "Kodiklatau");
  assertEq("status_dik_satuan preserved", andi.status_dik_satuan, "Sejursarbalek");
  assertEq("Empty sub-korps on Sejursarbalek -> Siswa", andi.SUB_KORPS, "Belum Penjurusan (Siswa)");
  assertEq("Siswa has zero verification issues", andi.DATA_VERIFICATION_ISSUES, undefined);
  assertEq("Sumber Seba PK -> Semaba PK", andi.sumber_masuk, "Semaba PK");
  assertEq("Date DD-MM-YYYY -> ISO", andi.TMT_PANGKAT, "2023-08-15");

  // Check 529003 (Dedi Pratama - Monavi, Sejurba Avionik, D3 STTAL)
  const dedi = byNrp.get("529003")!;
  assertEq("Sub-Korps Monavi -> Avionik", dedi.SUB_KORPS, "Avionik");
  assertEq("KOTAMA Sejurba Avionik -> Kodiklatau", dedi.KOTAMA, "Kodiklatau");
  assertEq("status_dik_satuan = Sejurba Avionik", dedi.status_dik_satuan, "Sejurba Avionik");
  assertEq("DIKUMTI D3 STTAL -> D3", dedi.DIKUMTI, "D3");
  assertEq("Sumber Seta -> Semata PK", dedi.sumber_masuk, "Semata PK");

  // Check 530004 (Roni Saputra - SARLEK outside dictionary, D-III Elektronika)
  const roni = byNrp.get("530004")!;
  assertEq("SARLEK -> Belum Penjurusan / Perlu Konfirmasi", roni.SUB_KORPS, "Belum Penjurusan / Perlu Konfirmasi");
  assertEq("DIKUMTI D-III Elektronika -> D3", roni.DIKUMTI, "D3");
  assertEq("Sumber Setukpa -> Setukpa", roni.sumber_masuk, "Setukpa");
  assertEq("Roni logs unmapped subkorps issue", roni.DATA_VERIFICATION_ISSUES?.[0]?.type, "unmapped_subkorps");

  // Check 531005 (Taufik Hidayat - Alkomalbanav -> Komunikasi, NOT Avionik; SLTA -> SMA/SMK/MA)
  const taufik = byNrp.get("531005")!;
  assertEq("Alkomalbanav -> Komunikasi", taufik.SUB_KORPS, "Komunikasi");
  assertEq("SLTA -> SMA/SMK/MA", taufik.DIKUMTI, "SMA/SMK/MA");

  // Verify Anomaly detector counts ONLY genuine source verification issues (Siti + Roni = 2, NOT Siswa Andi!)
  const anom = detectPersonnelAnomalies(personnel, []);
  assertEq("Genuine source verification count = 2 (Siti & Roni)", anom.totalSourceVerificationIssues, 2);

  // Additional quick checks
  assertEq("Strict NRP rejects 4 digits", extractStrictSixDigitNrp("1234"), "");
  assertEq("Strict NRP accepts 5 digits", extractStrictSixDigitNrp("54321"), "54321");
  assertEq("Dikumti SMP/MTs -> SMP/SLTP", normalizeDikumti("MTs Negeri").value, "SMP/SLTP");
  assertEq("Dikumti rejects Lemhannas", normalizeDikumti("Lemhannas").value, "");
  assertEq("Rank Marsda TNI -> PATI", normalizeRankAndStrata("Marsda TNI").strata, "PATI");
  assertEq("Sumber Semapa -> Semapa PK", normalizeSumberMasuk("Semapa PK 2019"), "Semapa PK");
  assertEq("Invalid date text returns isError=true without throwing", parseDateDetailed("Kapten").isError, true);

  // Partial schema tolerance test (Bata without SEKKAU/SESKOAU/SESKO_TNI/LEMHANNAS/KOTAMA)
  const partialRows = [
    { NRP: "612345", NAMA: "Bata Test", PKT: "Prada", SAT: "Lanud Husein", JUR: "Radar" },
  ];
  const partialParsed = normalizePersonnelList(partialRows, { strictNrp: true });
  assertEq("Partial schema succeeds", partialParsed.length, 1);
  assertEq("Partial schema Prada -> Tamtama", partialParsed[0].STRATA, "Tamtama");
  assertEq("Partial schema Radar", partialParsed[0].SUB_KORPS, "Radar");
  assertEq("Partial schema empty DIKUMTI stays empty", partialParsed[0].DIKUMTI, "");

  // --- SELF-HEALING DATE ENGINE TESTS ---
  assertEq("Dirty date 10-081970", parseFlexibleDate("10-081970", { context: "birth_date" }), "1970-08-10");
  assertEq("Pure 8 digits 10081970", parseFlexibleDate("10081970", { context: "birth_date" }), "1970-08-10");
  assertEq("Mixed separator 2-digit year 10.08/70", parseFlexibleDate("10.08/70", { context: "birth_date" }), "1970-08-10");
  assertEq("Indonesian month abbrev 10 Ags 1970", parseFlexibleDate("10 Ags 1970", { context: "birth_date" }), "1970-08-10");
  assertEq("MM-DD-YYYY auto-swap 08/25/1975", parseFlexibleDate("08/25/1975", { context: "birth_date" }), "1975-08-25");
  assertEq(
    "Zero-width + NBSP dirty date",
    parseFlexibleDate(" 10\u200B-\u00A008 / 1970 ", { context: "birth_date" }),
    "1970-08-10"
  );
  assertEq("Pure 6 digits leading zero 051285 (NOT Excel serial)", parseFlexibleDate("051285", { context: "birth_date" }), "1985-12-05");
  assertEq("Pure 7 digits 5081970", parseFlexibleDate("5081970", { context: "birth_date" }), "1970-08-05");
  assertEq(
    "Contextual TMT before TGLLAHIR rejected",
    parseFlexibleDate("10-08-1968", { context: "tmt", birthDateIso: "1970-08-10" }),
    ""
  );

  // --- TYPO & ABBREVIATION NORMALIZER TESTS ---
  assertEq("Rank typo Let.Kol -> Letkol", normalizeRankAndStrata("Let.Kol").pangkat, "Letkol");
  assertEq("Rank typo Kolnel -> Kolonel", normalizeRankAndStrata("Kolnel").pangkat, "Kolonel");
  assertEq("Rank Serda preserved (no cross-rank typo drift)", normalizeRankAndStrata("Serda").pangkat, "Serda");
  assertEq("Rank Sertu preserved (no cross-rank typo drift)", normalizeRankAndStrata("Sertu").pangkat, "Sertu");

  // --- SEMANTIC COLUMN PROFILER & ZERO-SILENT-DROP AUDIT TESTS ---
  const weirdAoa = [
    ["REKAP DATA MENTAH TANPA STANDAR"],
    ["Kol_A", "Kol_B", "Kol_C", "Kol_D", "Kol_E", "Kol_F", "Kol_G"],
    ["531111", "Mayor Budi Santoso", "10-081975", "Avionic", "Sat.Rad 211", "Koopsoud I", "Suspajamen, Sekau"],
    ["531112", "Hendrawan Putra", "10081980", "Komnikasi", "Lanudd Halim", "Kodikaltau", "Sesko-AU"],
    ["531113", "Agus Priyanto", "08/25/1978", "Radr", "Skadorn 11", "Koopsud II", "Stukpa"],
  ];
  const weirdWs = XLSX.utils.aoa_to_sheet(weirdAoa);
  const weirdParsed = parseExcelMatrixWithSubheaders(weirdWs);
  assertEq("Weird header row detected at row 2", weirdParsed.meta.headerRowNumber, 2);

  const semantic = inferSemanticColumnMappings(weirdParsed.headers, weirdParsed.rows);
  assertEq("Semantic detects Kol_A -> NRP", semantic.columnMappings["Kol_A"], "NRP");
  assertEq("Semantic detects Kol_B -> NAMA", semantic.columnMappings["Kol_B"], "NAMA");
  assertEq("Semantic detects Kol_C -> TGL_LAHIR", semantic.columnMappings["Kol_C"], "TGL_LAHIR");
  assertEq("Semantic detects Kol_D -> SUB_KORPS", semantic.columnMappings["Kol_D"], "SUB_KORPS");
  assertEq("Semantic detects Kol_E -> SATUAN", semantic.columnMappings["Kol_E"], "SATUAN");
  assertEq("Semantic detects Kol_F -> KOTAMA", semantic.columnMappings["Kol_F"], "KOTAMA");
  assertEq("Semantic detects Kol_G -> DIKMILTI", semantic.columnMappings["Kol_G"], "DIKMILTI");

  // Map rows explicitly (including combined rank+name when PANGKAT column absent)
  const mappedWeirdRows = weirdParsed.rows.map((r) => applySemanticRowMapping(r, semantic.columnMappings));
  const mappedFirst = normalizePersonnelRecord(mappedWeirdRows[0], { strictNrp: true })!;
  assertEq("Combined Mayor + Budi split into PANGKAT=Mayor", mappedFirst.PANGKAT, "Mayor");
  assertEq("Combined Mayor + Budi split into NAMA=Budi Santoso", mappedFirst.NAMA, "Budi Santoso");
  assertEq("Dirty TGL_LAHIR 10-081975 healed", mappedFirst.TGL_LAHIR, "1975-08-10");
  assertEq("Typo Avionic -> Avionik", mappedFirst.SUB_KORPS, "Avionik");
  assertEq("Typo Sat.Rad 211 -> Satrad 211", mappedFirst.SATUAN, "Satrad 211");
  assertEq("Typo Koopsoud I -> Koopsud I", mappedFirst.KOTAMA, "Koopsud I");
  assertEq("Typo Suspajamen & Sekau normalized", mappedFirst.DIKMILTI, "Suspajemen, Sekkau");
  assertEq("Audit rawSnapshot preserves original Kol_C", mappedFirst._SOURCE_META?.rawSnapshot?.Kol_C, "10-081975");
  assertEq("Audit autoRepairs records self-healed fields", (mappedFirst._SOURCE_META?.autoRepairs?.length || 0) >= 4, true);
  assertEq("Derived age & BUP calculated from healed TGLLAHIR", getSafeBirthAge(mappedFirst.TGL_LAHIR).isValid, true);
  assertEq("Derived BUP date computed", Boolean(calculateBUPAndPensionDate(mappedFirst.TGL_LAHIR, mappedFirst.PANGKAT)?.tglPensiun), true);

  // --- AUTONOMOUS REGULATION PARSER TESTS ---
  const romanDate = extractAutonomousRegulationDate("Surat Edaran Batas Usia Pensiun", "SE/23/VIII/2025");
  assertEq("Roman month SE/23/VIII/2025 -> 2025-08-01", romanDate.isoDate, "2025-08-01");

  const dirtyTextDate = extractAutonomousRegulationDate(
    "Ditetapkan di Jakarta pada tanggal 15 Ags 2025 tentang UKP Perwira.",
    "Perkasau/9/2025"
  );
  assertEq("Indonesian promulgation date 15 Ags 2025 -> 2025-08-15", dirtyTextDate.isoDate, "2025-08-15");

  const resolvedRegs = resolveActiveRegulationsFromDrive([
    {
      id: "reg-old",
      jenis: "Surat Edaran",
      nomorDokumen: "SE/10/III/2025",
      judul: "Pedoman BUP Lama",
      tanggalTerbit: "2025-01-01",
      effectiveDate: "2025-01-01",
      tahun: 2025,
      status: "Berlaku",
      version: 1,
      ringkasan: "Batas usia pensiun Bintara & Tamtama paling tinggi 53 tahun.",
      updatedAt: "2025-03-01T00:00:00Z",
      updatedBy: "Test",
    },
    {
      id: "reg-new",
      jenis: "Surat Edaran",
      nomorDokumen: "SE/23/VIII/2025",
      judul: "Pedoman BUP Terbaru",
      tanggalTerbit: "2025-01-01",
      effectiveDate: "2025-01-01",
      tahun: 2025,
      status: "Berlaku",
      version: 1,
      ringkasan: "Batas usia pensiun Bintara & Tamtama maksimal 55 tahun, Marsekal 63 tahun.",
      updatedAt: "2025-08-05T00:00:00Z",
      updatedBy: "Test",
    },
  ]);
  assertEq("Newer Roman-month regulation wins", resolvedRegs.activeRegulations[0].id, "reg-new");
  assertEq("Extracted BUP Bintara/Tamtama = 55", resolvedRegs.aggregatedRuleSet.parameters.bupAges?.bintaraTamtamaMax, 55);

  console.log("\nALL DEFENSIVE & SELF-HEALING PARSER TESTS PASSED!");
}

run();
