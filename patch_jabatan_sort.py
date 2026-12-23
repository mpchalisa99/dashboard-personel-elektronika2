import re

with open("src/components/PersonnelTable.tsx", "r") as f:
    content = f.read()

old_logic = """        // fallback to Name if same rank
        const nameA = String(a.NAMA || "").toLowerCase();
        const nameB = String(b.NAMA || "").toLowerCase();
        if (nameA < nameB) return sortDirection === "asc" ? -1 : 1;
        if (nameA > nameB) return sortDirection === "asc" ? 1 : -1;
        return 0;"""

new_logic = """        // fallback to Structural Role (Jabatan) if same rank
        const getJabatanIndex = (jabatanStr: string) => {
          const lower = String(jabatanStr).toLowerCase();
          if (lower.match(/^kadis|kepala dinas/)) return 1;
          if (lower.includes("sesdis") || lower.includes("sekretaris dinas")) return 2;
          if (lower.includes("kasat komlek") || lower.includes("kasatkomlek")) return 3;
          if (lower.includes("kasubdis")) return 4;
          if (lower.includes("pamen diskomlek") || lower.includes("pamen") && lower.includes("diskomlek")) return 5;
          if (lower.includes("pamen")) return 6;
          return 99;
        };
        
        const jabA = getJabatanIndex(a.JABATAN);
        const jabB = getJabatanIndex(b.JABATAN);
        if (jabA < jabB) return sortDirection === "asc" ? -1 : 1;
        if (jabA > jabB) return sortDirection === "asc" ? 1 : -1;

        // fallback to Name if same rank and structural role
        const nameA = String(a.NAMA || "").toLowerCase();
        const nameB = String(b.NAMA || "").toLowerCase();
        if (nameA < nameB) return sortDirection === "asc" ? -1 : 1;
        if (nameA > nameB) return sortDirection === "asc" ? 1 : -1;
        return 0;"""

content = content.replace(old_logic, new_logic)

with open("src/components/PersonnelTable.tsx", "w") as f:
    f.write(content)

