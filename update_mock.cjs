const fs = require('fs');
let data = fs.readFileSync('src/mockData.ts', 'utf8');

data = data.replace(/JABATAN: string;/g, 'JABATAN: string;\n  SATUAN?: string;');

let updated = data.replace(/JABATAN: "(.*?)",\n(.*?)STATUS_DINAS/g, (match, p1, p2) => {
    let satuan = "Lain-lain";
    let lowerP1 = p1.toLowerCase();
    
    if (lowerP1.includes('diskomlekau')) satuan = 'Diskomlekau';
    else if (lowerP1.includes('koopsud')) satuan = 'Koopsud';
    else if (lowerP1.includes('lanud')) satuan = 'Lanud';
    else if (lowerP1.includes('skadron') || lowerP1.includes('skatek')) satuan = 'Skadron/Skatek';
    else if (lowerP1.includes('satrad')) satuan = 'Satrad';
    else if (lowerP1.includes('mabes tni')) satuan = 'Mabes TNI';
    else if (lowerP1.includes('kemhan')) satuan = 'Kemhan';
    else if (lowerP1.includes('seskoau') || lowerP1.includes('sesarcab') || lowerP1.includes('sesarcablek') || lowerP1.includes('sekkau')) satuan = 'Lembaga Pendidikan';
    else if (lowerP1.includes('atase pertahanan')) satuan = 'Atase Pertahanan';
    else if (lowerP1.includes('kasau') || lowerP1.includes('mabesau')) satuan = 'Mabesau';

    return `JABATAN: "${p1}",\n  SATUAN: "${satuan}",\n${p2}STATUS_DINAS`;
});

fs.writeFileSync('src/mockData.ts', updated);
console.log("updated mockData.ts");
