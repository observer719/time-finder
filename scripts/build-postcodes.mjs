// Builds apps/server/data/postcodes.json from Matthew Proctor's Australian postcodes dataset
// (https://matthewproctor.com/australian_postcodes, public domain per its author, no accuracy guarantee).
// Usage: download australian_postcodes.csv to data-src/, then `pnpm postcodes`.
import fs from "node:fs";

const src = process.argv[2] ?? "data-src/australian_postcodes.csv";
const out = "apps/server/data/postcodes.json";

function parseCsvLine(line) {
  const cells = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { cells.push(cur); cur = ""; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}

const lines = fs.readFileSync(src, "utf8").split(/\r?\n/).filter(Boolean);
const head = parseCsvLine(lines[0]);
const col = (n) => head.indexOf(n);
const iPc = col("postcode"), iLoc = col("locality"), iState = col("state"), iLat = col("lat"), iLon = col("long"), iType = col("type");

const byPc = new Map();
for (const line of lines.slice(1)) {
  const c = parseCsvLine(line);
  const pc = c[iPc]?.padStart(4, "0");
  const lat = Number(c[iLat]), lon = Number(c[iLon]);
  if (!/^\d{4}$/.test(pc) || !lat || !lon) continue;
  const type = (c[iType] || "").toLowerCase();
  let e = byPc.get(pc);
  if (!e) byPc.set(pc, (e = { state: c[iState], pts: [], all: [], locs: [] }));
  e.all.push([lat, lon]);
  // Post office boxes and large-volume receivers sit on top of a real suburb; skip them for centroids.
  if (!type.includes("post office") && !type.includes("lvr")) e.pts.push([lat, lon]);
  const loc = c[iLoc].trim();
  if (loc && !e.locs.includes(loc)) e.locs.push(loc);
}

const rows = [];
for (const [pc, e] of [...byPc.entries()].sort()) {
  if (!e.pts.length) e.pts = e.all;
  const lat = e.pts.reduce((s, p) => s + p[0], 0) / e.pts.length;
  const lon = e.pts.reduce((s, p) => s + p[1], 0) / e.pts.length;
  const title = (s) => s.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());
  rows.push([pc, e.locs.map(title).join("|"), e.state, Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4]);
}
fs.mkdirSync("apps/server/data", { recursive: true });
fs.writeFileSync(out, JSON.stringify({ source: "Matthew Proctor, Australian Postcodes (public domain), https://matthewproctor.com/australian_postcodes", rows }));
console.log(`wrote ${rows.length} postcodes to ${out}`);
