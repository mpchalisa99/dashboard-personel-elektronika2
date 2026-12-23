import re

with open("src/components/PersonnelTable.tsx", "r") as f:
    content = f.read()

rank_color_helper = """
const getRankColorClass = (pangkatStr: string) => {
  const p = (pangkatStr || "").toLowerCase();
  if (
    p.includes("marsekal") || p.includes("marsdya") || p.includes("marsda") || p.includes("marsma") ||
    p.includes("kolonel") || p.includes("letkol") || p.includes("mayor") ||
    p.includes("kapten") || p.includes("lettu") || p.includes("letda") ||
    p === "kol" || p === "may" || p === "kpt"
  ) {
    return "text-yellow-400 border-yellow-500/30 bg-yellow-500/10";
  } else if (
    p.includes("kopka") || p.includes("koptu") || p.includes("kopda") || p.includes("kopral") ||
    p.includes("praka") || p.includes("pratu") || p.includes("prada") || p.includes("prajurit")
  ) {
    return "text-red-400 border-red-500/30 bg-red-500/10";
  } else {
    return "text-white border-zinc-500/50 bg-zinc-700/50";
  }
};
"""

# Insert the helper before `export default function PersonnelTable`
content = content.replace("export default function PersonnelTable", rank_color_helper + "\nexport default function PersonnelTable")

# Replace the rank rendering class
old_span = '<span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-800 text-zinc-200 border border-zinc-750 uppercase">'
new_span = '<span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase ${getRankColorClass(row.PANGKAT)}`}>'

content = content.replace(old_span, new_span)

with open("src/components/PersonnelTable.tsx", "w") as f:
    f.write(content)

