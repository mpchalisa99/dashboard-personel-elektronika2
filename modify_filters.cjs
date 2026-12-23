const fs = require('fs');
let code = fs.readFileSync('src/components/PersonnelTable.tsx', 'utf8');

// Add KOTAS to visibleColumns
if (!code.includes('KOTAS: false')) {
    code = code.replace('JABATAN: true,', 'JABATAN: true,\n    KOTAS: false,');
}

// Add KOTAS to columnLabels Perwira
if (!code.includes('KOTAS: "Kotas"')) {
    code = code.replace('JABATAN: "Jabatan",', 'JABATAN: "Jabatan",\n        KOTAS: "Kotas",');
}

// Add kotasFilter state
if (!code.includes('const [kotasFilter')) {
    code = code.replace('const [satuanFilter, setSatuanFilter] = useState<string[]>([]);', 'const [satuanFilter, setSatuanFilter] = useState<string[]>([]);\n  const [kotasFilter, setKotasFilter] = useState<string[]>([]);');
}

fs.writeFileSync('src/components/PersonnelTable.tsx', code);
