import re

with open("src/components/PersonnelTable.tsx", "r") as f:
    content = f.read()

new_func = """const getRankColorClass = (pangkatStr: string) => {
  const p = String(pangkatStr || "").trim();
  const lower = p.toLowerCase();
  
  const perwiraList = [
    "marsekal", "marsdya", "marsda", "marsma", 
    "kolonel", "letkol", "mayor", 
    "kapten", "lettu", "letda",
    "kol", "may", "kpt"
  ];
  const bintaraList = [
    "peltu", "pembantu letnan satu",
    "pelda", "pembantu letnan dua", "peldau",
    "serma", "sersan mayor",
    "serka", "sersan kepala",
    "sertu", "sersan satu",
    "serda", "sersan dua"
  ];
  const tamtamaList = [
    "kopka", "kopral kepala",
    "koptu", "kopral satu",
    "kopda", "kopral dua",
    "praka", "prajurit kepala",
    "pratu", "prajurit satu",
    "prada", "prajurit dua"
  ];

  if (perwiraList.some(r => lower.includes(r))) {
    return "text-yellow-400 !important";
  } else if (tamtamaList.some(r => lower.includes(r))) {
    return "text-red-500 !important";
  } else {
    // Default to white for Bintara
    return "text-white !important";
  }
};"""

# Replace the existing function
content = re.sub(r'const getRankColorClass = \(pangkatStr: string\) => \{.*?\n\};', new_func, content, flags=re.DOTALL)

# Ensure the span doesn't have text-zinc-200 or something overriding it
old_span = '<span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-zinc-800/80 border border-zinc-700/50 ${getRankColorClass(row.PANGKAT)}`}>'
new_span = '<span style={{ color: getRankColorClass(row.PANGKAT).includes("yellow") ? "#fbbf24" : getRankColorClass(row.PANGKAT).includes("red") ? "#ef4444" : "#ffffff" }} className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-zinc-800/80 border border-zinc-700/50">'

content = content.replace(old_span, new_span)

with open("src/components/PersonnelTable.tsx", "w") as f:
    f.write(content)

