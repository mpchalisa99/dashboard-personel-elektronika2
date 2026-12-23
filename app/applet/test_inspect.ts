import XLSX from "xlsx";

async function inspect() {
  const url = "https://docs.google.com/spreadsheets/d/1KdFRJC4w4wB9wuQM5WhEwAZO9uT8jXro/export?format=xlsx";
  const res = await fetch(url);
  const buf = await res.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows: any[] = XLSX.utils.sheet_to_json(sheet);
  console.log("Total rows:", rows.length);

  // Check rows where THN is "00" or ttl includes "2000"
  const r2000 = rows.filter(r => String(r.THN) === "00" || String(r["TTL/LULUS/TMT PA"]).includes("2000"));
  console.log("Year 2000 count:", r2000.length);
  if (r2000.length > 0) {
    console.log("Sample 2000:", r2000[0].NAMA, r2000[0].THN, r2000[0].LLS, r2000[0]["TTL/LULUS/TMT PA"]);
  }

  // Check 2010
  const r2010 = rows.filter(r => String(r.THN) === "10" || String(r["TTL/LULUS/TMT PA"]).includes("2010"));
  console.log("Year 2010 count in Excel:", r2010.length);

  // Check all distinct THN values in Excel
  const thnSet = new Set<string>();
  rows.forEach(r => thnSet.add(String(r.THN)));
  console.log("Distinct THN values:", Array.from(thnSet).sort());
}

inspect();
