import * as XLSX from "xlsx";
import { parseExcelMatrixWithSubheaders, extractStrictSixDigitNrp } from "../src/utils/excelMatrixParser";
import {
  normalizePersonnelList,
  normalizeDikumti,
  normalizeRankAndStrata,
  normalizeSumberMasuk,
  parseDateDetailed,
} from "../src/utils/personnelNormalizer";
import { detectPersonnelAnomalies } from "../src/utils/anomalyDetector";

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

  console.log("\nALL DEFENSIVE PARSER TESTS PASSED!");
}

run();
