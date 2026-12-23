import re

with open("src/components/PersonnelTable.tsx", "r") as f:
    content = f.read()

# 1. Expand availablePangkat to include ALL ranks for proper sorting
rank_order = '["Marsdya", "Marsda", "Marsma", "Kolonel", "Letkol", "Mayor", "Kapten", "Lettu", "Letda", "Peltu", "Pembantu Letnan Satu", "Pelda", "Pembantu Letnan Dua", "Serma", "Sersan Mayor", "Serka", "Sersan Kepala", "Sertu", "Sersan Satu", "Serda", "Sersan Dua", "Kopka", "Kopral Kepala", "Koptu", "Kopral Satu", "Kopda", "Kopral Dua", "Praka", "Prajurit Kepala", "Pratu", "Prajurit Satu", "Prada", "Prajurit Dua"]'
content = content.replace('["Marsdya", "Marsda", "Marsma", "Kolonel", "Letkol", "Mayor", "Kapten", "Lettu", "Letda"]', rank_order)


# 2. Change default sorting column to PANGKAT
content = content.replace('useState<keyof Personnel | "TGL_PENSIUN" | "UKP_ELIGIBLE_DATE">("NAMA");', 'useState<keyof Personnel | "TGL_PENSIUN" | "UKP_ELIGIBLE_DATE">("PANGKAT");')
# No wait, we need to make sure the rank string comparison is actually based on the index!

# 3. Enhance sorting function for PANGKAT
old_sort_logic = """
      if (valA < valB) return sortDirection === "asc" ? -1 : 1;
      if (valA > valB) return sortDirection === "asc" ? 1 : -1;
      return 0;
"""

new_sort_logic = """
      if (sortColumn === "PANGKAT") {
        const getRankIndex = (rankStr: string) => {
          const lower = String(rankStr).toLowerCase();
          const ranks = ["marsdya", "marsda", "marsma", "kolonel", "letkol", "mayor", "kapten", "lettu", "letda", "peltu", "pembantu letnan satu", "pelda", "pembantu letnan dua", "serma", "sersan mayor", "serka", "sersan kepala", "sertu", "sersan satu", "serda", "sersan dua", "kopka", "kopral kepala", "koptu", "kopral satu", "kopda", "kopral dua", "praka", "prajurit kepala", "pratu", "prajurit satu", "prada", "prajurit dua"];
          const index = ranks.findIndex(r => r === lower || lower.includes(r));
          return index === -1 ? 999 : index;
        };
        const idxA = getRankIndex(valA);
        const idxB = getRankIndex(valB);
        if (idxA < idxB) return sortDirection === "asc" ? -1 : 1;
        if (idxA > idxB) return sortDirection === "asc" ? 1 : -1;
        // fallback to Name if same rank
        const nameA = String(a.NAMA || "").toLowerCase();
        const nameB = String(b.NAMA || "").toLowerCase();
        if (nameA < nameB) return sortDirection === "asc" ? -1 : 1;
        if (nameA > nameB) return sortDirection === "asc" ? 1 : -1;
        return 0;
      }

      if (valA < valB) return sortDirection === "asc" ? -1 : 1;
      if (valA > valB) return sortDirection === "asc" ? 1 : -1;
      return 0;
"""
content = content.replace(old_sort_logic, new_sort_logic)

with open("src/components/PersonnelTable.tsx", "w") as f:
    f.write(content)
