function toTitleCase(str) {
  return str.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

function parseJabatan(jabatanRaw) {
    let kotas = "Lain-lain";
    let satuan = "Lain-lain";
    
    if (!jabatanRaw) return { kotas, satuan };
    
    let j = jabatanRaw.toUpperCase();
    j = j.replace("SKADRON TEKNIK", "SKATEK");
    
    let mSathar = j.match(/SATHAR\s*\d+/);
    let mDepohar = j.match(/DEPOHAR\s*\d+/);
    let mSatrad = j.match(/SATRAD\s*\d+/);
    let mSatrudal = j.match(/SATRUDAL\s*\d+/);
    let mSkadron = j.match(/SKADRON\s*(UDARA\s*)?\d+/);
    let mSkatek = j.match(/SKATEK\s*\d+/);
    let mLanud = j.match(/LANUD\s*[A-Z]+/);
    let mKoopsud = j.match(/KOOPSUD\s*[A-Z]*/);
    let mKosek = j.match(/KOSEK\s*[A-Z]*/);
    
    if (mSathar) {
        kotas = "Depohar";
        satuan = toTitleCase(mSathar[0]);
    } else if (mSkadron) {
        kotas = "Lanud";
        satuan = toTitleCase(mSkadron[0]);
    } else if (mSkatek) {
        kotas = "Lanud";
        satuan = toTitleCase(mSkatek[0]);
    } else if (mSatrad) {
        kotas = "Kosek";
        satuan = toTitleCase(mSatrad[0]);
    } else if (mSatrudal) {
        kotas = "Kosek";
        satuan = toTitleCase(mSatrudal[0]);
    } else if (mDepohar) {
        kotas = "Depohar";
        satuan = toTitleCase(mDepohar[0]);
    } else if (mLanud) {
        kotas = "Lanud";
        satuan = toTitleCase(mLanud[0]);
    } else if (mKosek) {
        kotas = "Kosek";
        satuan = toTitleCase(mKosek[0]);
    } else if (mKoopsud) {
        kotas = "Koopsud";
        satuan = toTitleCase(mKoopsud[0]);
    } else if (j.includes("DISKOMLEKAU")) {
        kotas = "Diskomlekau";
        satuan = "Diskomlekau";
    } else if (j.includes("MABES TNI") || j.includes("KEMHAN")) {
        kotas = "Luar Formasi";
        satuan = "Luar Formasi";
    } else if (j.includes("MABESAU") || j.includes("KASAU")) {
        kotas = "Mabesau";
        satuan = "Mabesau";
    } else if (j.includes("SESKOAU") || j.includes("KODIKLATAU") || j.includes("AAU") || j.includes("SEKKAU")) {
        kotas = "Lembaga Pendidikan";
        satuan = "Lembaga Pendidikan";
    }
    
    return { kotas, satuan };
}

console.log(parseJabatan("Kasilambangja Sathar 22 Depohar 20"));
console.log(parseJabatan("Paur Avionik Skadron Teknik 043 Lanud Adisutjipto"));
console.log(parseJabatan("Kasi Radar Diskomlekau"));
console.log(parseJabatan("Dansatrad 211 Kosek I"));
console.log(parseJabatan("Satrudal 111 Kosek I"));
console.log(parseJabatan("Danlanud Halim"));
console.log(parseJabatan("Pasis Seskoau"));
