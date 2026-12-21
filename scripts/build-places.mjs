// Builds places.db, the worldwide place search (AMENDMENTS A21), from GeoNames (https://www.geonames.org, CC BY 4.0).
// Usage: put allCountries.zip, admin1CodesASCII.txt and countryInfo.txt from
// https://download.geonames.org/export/dump/ in ../places/src, then `pnpm places`.
// Rows are stored biggest population first, so an FTS search in rowid order returns the best-known places first.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { pathToFileURL } from "node:url";

// Makes the calls do nothing where claude-progress is not installed.
const { claudeProgress } = await import(pathToFileURL(`${process.env.CLAUDE_PROGRESS_DIR}/claude-progress.js`).href).catch(() => ({ claudeProgress() {} }));
const Database = createRequire(new URL("../apps/server/package.json", import.meta.url))("better-sqlite3");

const dir = path.resolve(process.argv[2] ?? "../places");
const src = path.join(dir, "src"), out = path.join(dir, "places.db"), part = `${out}.part`;
const table = (f) => fs.readFileSync(path.join(src, f), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));

const countries = new Map(table("countryInfo.txt").map((r) => [r[0], r[4]]));
const admin1 = new Map(table("admin1CodesASCII.txt").map((r) => [r[0], r[1]]));
const AU = { "01": "ACT", "02": "NSW", "03": "NT", "04": "QLD", "05": "SA", "06": "TAS", "07": "VIC", "08": "WA" };

// Good places to meet, beyond towns and suburbs (feature class P) and regions (ADM1 to ADM3).
const SPOTS = new Set(("BCH BCHS PRK RES RESN RESW MNMT CSTL MUS STDM ZOO AIRP RSTN BUSTN MALL MKT UNIV SCHC PIER MRNA LK LKS MT PK HLL CAPE PT ISL RSRT AMUS GDN HSTS SQR THTR OPRA LIBR " +
  "REST HTL CMP CMPG PAL RUIN RUIN TOWR LTHSE BDG FT TMPL CH CTRS ATHF RECG RECR GRDN WTRF FLLS BAY COVE HBR VAL FRST VIN VINS CAVE SPNG SPNT PLAT OBS HBRX FY FYT").split(" "));
const keep = (cls, code) => (cls === "P" && code !== "PPLH" && code !== "PPLQ" && code !== "PPLW") || (cls === "A" && /^(ADM[123]|PCLI|PCLD|PCLS|TERR)$/.test(code)) || (/[STLHV]/.test(cls) && SPOTS.has(code));

fs.rmSync(part, { force: true });
const db = new Database(part);
db.pragma("journal_mode = OFF"); db.pragma("synchronous = OFF"); db.pragma("cache_size = -1000000"); db.pragma("temp_store = FILE");
db.exec(`
  CREATE TABLE staging (id INTEGER, name TEXT, ascii TEXT, alt TEXT, lat REAL, lon REAL, cc TEXT, a1 TEXT, code TEXT, pop INTEGER);
  CREATE TABLE places (rowid INTEGER PRIMARY KEY, id INTEGER NOT NULL, name TEXT NOT NULL, admin1 TEXT, country TEXT, country_code TEXT, lat REAL NOT NULL, lon REAL NOT NULL, feature_code TEXT NOT NULL, population INTEGER NOT NULL, alt TEXT NOT NULL);
  CREATE VIRTUAL TABLE places_fts USING fts5(name, alt, region, geo, content='', detail=column, prefix='2 3', tokenize='unicode61 remove_diacritics 2');
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
`);

const zip = path.join(src, "allCountries.zip");
const unzip = spawn("unzip", ["-p", zip, "allCountries.txt"], { stdio: ["ignore", "pipe", "inherit"] });
const exit = new Promise((res, rej) => unzip.on("error", rej).on("close", (c) => (c ? rej(new Error(`unzip exited with ${c}`)) : res())));
const add = db.prepare("INSERT INTO staging VALUES (?,?,?,?,?,?,?,?,?,?)");
const TOTAL = 13_400_000; // roughly, for the progress bar
let seen = 0, kept = 0;
db.exec("BEGIN");
for await (const line of readline.createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
  if (++seen % 200_000 === 0) claudeProgress("-n", "Place database", `${Math.min(80, Math.round((seen / TOTAL) * 80))}%`, "reading places");
  const r = line.split("\t");
  if (!r[1] || !keep(r[6], r[7])) continue;
  const pop = Number(r[14]) || 0;
  const own = new Set([r[1].toLowerCase(), r[2].toLowerCase()]);
  const alts = [];
  // Well-known places get more of their other names (other languages and scripts); tiny ones just a few.
  // GeoNames sorts them A to Z, so other scripts get their own allowance or they'd always be cut off.
  const max = pop >= 100_000 ? 40 : pop >= 1000 ? 12 : 4;
  let latin = 0, other = 0;
  for (const a of r[3].split(",")) {
    const k = a.toLowerCase();
    if (!a || a.length > 60 || /^https?:/.test(a) || own.has(k)) continue;
    if (/\p{Script=Latin}/u.test(a) ? latin++ >= max : other++ >= max) continue;
    own.add(k); alts.push(a);
  }
  add.run(Number(r[0]), r[1], r[2], alts.join(" , "), Number(r[4]), Number(r[5]), r[8], r[10], r[7], pop);
  kept++;
}
await exit;
db.exec("COMMIT");

claudeProgress("-n", "Place database", "82%", "sorting and indexing");
db.function("region_of", (cc, a1) => [admin1.get(`${cc}.${a1}`), cc === "AU" ? AU[a1] : /^[A-Z]{2,3}$/.test(a1 ?? "") ? a1 : "", countries.get(cc), cc].filter(Boolean).join(" "));
db.function("a1_of", (cc, a1) => admin1.get(`${cc}.${a1}`) ?? null);
db.function("country_of", (cc) => countries.get(cc) ?? null);
// 5 degree squares, so nearby places can be searched on their own.
db.function("geo_of", (cc, lat, lon) => `c${cc} g${Math.min(35, Math.floor((lat + 90) / 5))}x${Math.floor((((lon + 180) % 360) + 360) % 360 / 5)}`);
db.exec(`
  BEGIN;
  CREATE TEMP TABLE ranked AS SELECT rowid AS s FROM staging ORDER BY pop DESC, CASE WHEN code LIKE 'PPL%' THEN 0 ELSE 1 END, id;
  INSERT INTO places SELECT r.rowid, s.id, s.name, a1_of(s.cc, s.a1), country_of(s.cc), s.cc, s.lat, s.lon, s.code, s.pop, s.alt FROM ranked r CROSS JOIN staging s ON s.rowid = r.s;
  INSERT INTO places_fts(rowid, name, alt, region, geo)
    SELECT r.rowid, CASE WHEN s.ascii = s.name THEN s.name ELSE s.name || ' ' || s.ascii END, s.alt, region_of(s.cc, s.a1), geo_of(s.cc, s.lat, s.lon) FROM ranked r CROSS JOIN staging s ON s.rowid = r.s;
  DROP TABLE ranked;
  DROP TABLE staging;
  COMMIT;
`);
claudeProgress("-n", "Place database", "92%", "optimising");
db.prepare("INSERT INTO meta VALUES ('source', 'GeoNames, CC BY 4.0'), ('built_at', ?)").run(new Date().toISOString());
db.exec("INSERT INTO places_fts(places_fts) VALUES ('optimize')");
db.exec("VACUUM");
const rows = db.prepare("SELECT count(*) n FROM places").get().n;
if (db.pragma("integrity_check", { simple: true }) !== "ok" || rows !== kept) throw new Error(`Check failed: ${rows} rows, expected ${kept}`);
db.close();
fs.renameSync(part, out);
claudeProgress("-n", "Place database", "done");
console.log(`${rows.toLocaleString("en-AU")} places from ${seen.toLocaleString("en-AU")} GeoNames rows, ${(fs.statSync(out).size / 1e9).toFixed(2)} GB in ${out}`);
