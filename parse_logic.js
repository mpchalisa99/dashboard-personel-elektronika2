function toTitleCase(str) {
    return (str || "").toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

const LANUD_STANDARDIZATION = {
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
};

const SKADRON_SKATEK_LANUD = {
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
};

function formatLanudName(rawName) {
  const upper = (rawName || "").toUpperCase().trim();
  for (const [key, std] of Object.entries(LANUD_STANDARDIZATION)) {
    if (upper === key || upper.startsWith(key + " ") || upper.endsWith(" " + key)) {
      return std;
    }
  }
  return toTitleCase(rawName);
}

function parseJabatan(jabatanRaw, kesatuanRaw) {
    let kotama = "Lain-lain";
    let kotas = "Lain-lain";
    let satuan = "Lain-lain";
    
    if (!jabatanRaw && !kesatuanRaw) return { kotama, kotas, satuan };
    
    let j = (jabatanRaw || "").toUpperCase();
    const combinedStr = `${jabatanRaw || ""} ${kesatuanRaw || ""}`.toUpperCase();
    j = j.replace("SKADRON TEKNIK", "SKATEK");
    j = j.replace("SKADRON PENDIDIKAN", "SKADIK");
    j = j.replace("WING PENDIDIKAN", "WINGDIK");
    j = j.replace("KOOPSUDNAS", "KOOPUDNAS");
    j = j.replace("KOOPSUD", "KOOPSAU");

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

    // 1. KOHARMATAU
    if (mSathar) {
        kotama = "Koharmatau";
        if (mDepohar) {
            kotas = toTitleCase(mDepohar[0]);
        } else {
            let numMatch = mSathar[0].match(/\d+/);
            kotas = numMatch ? "Depohar " + (Math.floor(parseInt(numMatch[0]) / 10) * 10) : "Depohar";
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

    // 2. KODIKLATAU
    if (mSkadik) {
        kotama = "Kodiklatau";
        kotas = mWingdik ? toTitleCase(mWingdik[0]) : "Wingdik";
        satuan = toTitleCase(mSkadik[0]);
        return { kotama, kotas, satuan };
    } else if (mWingdik) {
        kotama = "Kodiklatau";
        kotas = toTitleCase(mWingdik[0]);
        satuan = toTitleCase(mWingdik[0]);
        return { kotama, kotas, satuan };
    } else if (j.includes("KODIKLATAU")) {
        kotama = "Kodiklatau";
        kotas = "Kodiklatau";
        satuan = "Kodiklatau";
        return { kotama, kotas, satuan };
    }

    // 3. MABESAU
    if (j.includes("DISKOMLEKAU") || combinedStr.includes("DISKOMLEKAU") || combinedStr.includes("SKOMLEKAU")) {
        kotama = "Mabesau";
        kotas = "Diskomlekau";
        satuan = "Diskomlekau";
        return { kotama, kotas, satuan };
    } else if (j.includes("DISINFOLAHTAAU") || combinedStr.includes("DISINFOLAHTAAU") || combinedStr.includes("DISINFOLAHTA") || j.includes("DISINFOLAHTA")) {
        kotama = "Mabesau";
        kotas = "Disinfolahtaau";
        satuan = "Disinfolahtaau";
        return { kotama, kotas, satuan };
    } else if (j.includes("MABESAU") || j.includes("KASAU")) {
        kotama = "Mabesau";
        kotas = "Mabesau";
        satuan = "Mabesau";
        return { kotama, kotas, satuan };
    }

    // 4. LUAR FORMASI
    if (j.includes("MABES TNI") || j.includes("KEMHAN") || j.includes("KOHANUDNAS") || combinedStr.includes("MABES TNI") || combinedStr.includes("KEMHAN") || combinedStr.includes("KOHANUDNAS") || combinedStr.includes("POPUNAS")) {
        kotama = "Luar Formasi";
        kotas = "Luar Formasi";
        if (combinedStr.includes("KOHANUDNAS") || combinedStr.includes("POPUNAS") || j.includes("KOHANUDNAS")) satuan = "Kohanudnas";
        else satuan = combinedStr.includes("KEMHAN") ? "Kemhan RI" : "Mabes TNI";
        return { kotama, kotas, satuan };
    }

    // 5. LEMBAGA PENDIDIKAN
    if (j.includes("SESKOAU") || /\bAAU\b/.test(j) || combinedStr.includes("SESKOAU") || /\bAAU\b/.test(combinedStr) || combinedStr.includes("LEMHANNAS")) {
        kotama = "Lembaga Pendidikan";
        kotas = "Lembaga Pendidikan";
        satuan = combinedStr.includes("SESKOAU") ? "Seskoau" : (/\bAAU\b/.test(combinedStr) ? "AAU" : "Lembaga Pendidikan");
        return { kotama, kotas, satuan };
    }

    // 6. OPERASIONAL: KOOPUDNAS
    // HIERARKI KOTAS:
    // a. KOOPSAU (didalamnya terdiri Kosek-kosek: Kosek I s.d IV)
    // b. KODAU (didalamnya terdiri Lanud-lanud)
    // c. MAKO KOOPUDNAS (Staf/Denma Markas Komando Koopudnas)

    const isKosekRelated =
        Boolean(mSatrad || mSatrudal) ||
        combinedStr.includes("SATRAD") ||
        combinedStr.includes("SATRUDAL") ||
        combinedStr.includes("KOSEK") ||
        combinedStr.includes("MAKOSEK") ||
        combinedStr.includes("POSEK") ||
        combinedStr.includes("HANUDNAS") ||
        combinedStr.includes("KOOPSAU") ||
        (combinedStr.includes("KOOPSUD") && !combinedStr.includes("KOOPSUDNAS"));

    if (isKosekRelated) {
        kotama = "Koopudnas";
        kotas = "Koopsau";

        let num = "";
        if (
            /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:IV|4|IKN)\b|KOSEK\s*EMPAT)/i.test(combinedStr) ||
            combinedStr.includes("POSEK IV") ||
            combinedStr.includes("MAKOSEK IV") ||
            combinedStr.includes("HANUDNAS I JKT") ||
            /\b(?:SATRAD|SATRUDAL|RADAR)?\s*(?:40[1-6]|421)\b/.test(combinedStr) ||
            combinedStr.includes("401") || combinedStr.includes("402") || combinedStr.includes("403") ||
            combinedStr.includes("404") || combinedStr.includes("405") || combinedStr.includes("406") ||
            combinedStr.includes("421")
        ) {
            num = "IV";
        } else if (
            /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:III|3)\b|KOSEK\s*TIGA)/i.test(combinedStr) ||
            combinedStr.includes("POSEK III") ||
            combinedStr.includes("MAKOSEK III") ||
            combinedStr.includes("HANUDNAS IV BIK") ||
            /\b(?:SATRAD|RADAR)?\s*(?:30[1-9])\b/.test(combinedStr) ||
            combinedStr.includes("301") || combinedStr.includes("302") || combinedStr.includes("303") ||
            combinedStr.includes("308") || combinedStr.includes("309")
        ) {
            num = "III";
        } else if (
            /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:II|2)\b|KOSEK\s*DUA)/i.test(combinedStr) ||
            combinedStr.includes("POSEK II") ||
            combinedStr.includes("MAKOSEK II") ||
            combinedStr.includes("HANUDNAS II MKS") ||
            /\b(?:SATRAD|RADAR)?\s*(?:20[1-7])\b/.test(combinedStr) ||
            combinedStr.includes("201") || combinedStr.includes("204") || combinedStr.includes("205") ||
            combinedStr.includes("207")
        ) {
            num = "II";
        } else if (
            /\b(KOSEK\s*(?:HANUDNAS\s*)?(?:I|1)\b|KOSEK\s*SATU)/i.test(combinedStr) ||
            combinedStr.includes("POSEK I") ||
            combinedStr.includes("MAKOSEK I") ||
            combinedStr.includes("HANUDNAS III MDN") ||
            /\b(?:SATRAD|RADAR)?\s*(?:10[1-6])\b/.test(combinedStr) ||
            combinedStr.includes("101") || combinedStr.includes("102") || combinedStr.includes("103") ||
            combinedStr.includes("104") || combinedStr.includes("106")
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
        return { kotama, kotas, satuan };
    }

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
            const unitKey = (mSkadron || mSkatek)[0];
            satuan = SKADRON_SKATEK_LANUD[unitKey] || "Lanud (" + toTitleCase(unitKey) + ")";
        } else if (mKodau) {
            satuan = toTitleCase(mKodau[0]);
        } else if (mWingUdara) {
            satuan = toTitleCase(mWingUdara[0]);
        } else {
            satuan = "Lanud";
        }
        return { kotama, kotas, satuan };
    }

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

export { parseJabatan, formatLanudName, toTitleCase };
export default { parseJabatan, formatLanudName, toTitleCase };
