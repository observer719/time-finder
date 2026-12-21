import fs from "node:fs";
import Database from "better-sqlite3";
import type { PlaceResult } from "@timefinder/shared";
import type { Near } from "./geo-bias";

interface Row { id: number; name: string; admin1: string | null; country: string | null; country_code: string; lat: number; lon: number; feature_code: string; population: number; alt: string }

const KINDS: Record<string, string> = {
  BCH: "beach", BCHS: "beach", PRK: "park", GDN: "garden", RES: "reserve", RESN: "nature reserve", RESW: "wildlife reserve", FRST: "forest", MNMT: "monument", HSTS: "historic site", CSTL: "castle", PAL: "palace", MUS: "museum", STDM: "stadium", ATHF: "sports field", RECG: "golf course", ZOO: "zoo", AMUS: "amusement park",
  AIRP: "airport", RSTN: "station", BUSTN: "bus station", MALL: "shopping centre", MKT: "market", UNIV: "university", SCHC: "college", PIER: "pier", MRNA: "marina", HBR: "harbour", BAY: "bay", COVE: "cove", LK: "lake", LKS: "lakes", MT: "mountain", PK: "peak", HLL: "hill", CAPE: "headland", PT: "point", ISL: "island", FLLS: "waterfall", VAL: "valley", CAVE: "cave",
  RSRT: "resort", HTL: "hotel", REST: "restaurant", CMP: "camp", CMPG: "camping ground", SQR: "square", THTR: "theatre", OPRA: "opera house", LIBR: "library", BDG: "bridge", LTHSE: "lighthouse", TOWR: "tower", TMPL: "temple", CH: "church", RUIN: "ruins", VIN: "vineyard", VINS: "vineyards", PPLX: "suburb", PPLC: "capital city",
};
const kindOf = (code: string) => KINDS[code] ?? (code.startsWith("PCL") || code === "TERR" ? "country" : code.startsWith("ADM") ? "region" : code.startsWith("PPL") ? "town" : "place");

export const normalise = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** The 5 degree squares around a point, named as scripts/build-places.mjs indexes them. */
function squares(p: { lat: number; lon: number }) {
  const y = Math.min(35, Math.floor((p.lat + 90) / 5)), x = Math.floor(((((p.lon + 180) % 360) + 360) % 360) / 5);
  return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [y + dy, (x + dx + 72) % 72])).filter(([a]) => a >= 0 && a <= 35).map(([a, b]) => `"g${a}x${b}"`).join(" OR ");
}

/** Worldwide place search over GeoNames (CC BY 4.0). Null when the database isn't installed. */
export function openPlaces(file: string | null) {
  if (!file || !fs.existsSync(file)) return null;
  const db = new Database(file, { readonly: true, fileMustExist: true });
  // Rowid order is biggest population first, so a plain LIMIT keeps the best-known matches.
  const find = db.prepare<[string, number], Row>("SELECT p.* FROM (SELECT rowid AS r FROM places_fts WHERE places_fts MATCH ? ORDER BY rowid LIMIT ?) m JOIN places p ON p.rowid = m.r");

  return {
    close: () => db.close(),
    search(q: string, limit: number, near: Near | null): PlaceResult[] {
      const text = normalise(q), words = text.split(" ").filter(Boolean).slice(0, 8);
      // One letter matches a million places and tells us nothing, except in scripts where one character is a word.
      if (!words.length || /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]$/u.test(text)) return [];
      // The first word must be in a name; later ones may be the state or country ("cronulla nsw"). The last may be half typed.
      const match = words.map((w, i) => `({${i ? "name alt region" : "name alt"}} : "${w}"${i === words.length - 1 ? "*" : ""})`).join(" AND ");
      const rows = new Map<number, Row>();
      const take = (m: string, n: number) => { for (const r of find.all(m, n)) rows.set(r.id, r); };
      take(match, 300);
      if (near) take(`${match} AND ({geo} : (${squares(near)}))`, 1500);
      if (near?.country && /^[A-Z]{2}$/.test(near.country)) take(`${match} AND ({geo} : "c${near.country}")`, 300);

      const scored = [...rows.values()].map((r) => {
        const name = normalise(r.name);
        // Other names count nearly in full for cities ("Bombay", "東京"), but a suburb also known as
        // "Cronulla Beach" mustn't beat the beach itself.
        const alias = r.population >= 1000 && r.alt.split(" , ").some((a) => normalise(a) === text);
        let score = name === text ? 4 : alias && r.population >= 100_000 ? 3.5 : name.startsWith(text) ? 1.5 : ` ${name} `.includes(` ${text} `) ? 1.2 : alias || text.startsWith(`${name} `) ? 0.8 : 0;
        score += Math.log10(r.population + 1) * 0.6;
        if (/^(PPL[AC]?|PCLI)/.test(r.feature_code)) score += 0.2;
        if (/^(HTL|REST)$/.test(r.feature_code)) score -= 1.5;
        if (near) {
          const km = distanceKm(near, r);
          score += 4 * Math.exp(-km / 100) + 1.5 * Math.exp(-km / 1000) + (near.country === r.country_code ? 1 : 0);
        }
        return { r, name, score };
      }).sort((a, b) => b.score - a.score || a.r.id - b.r.id);

      const out: typeof scored = [];
      for (const s of scored) {
        // "Cronulla" the suburb and "Cronulla" the council area are one answer to a person.
        if (out.some((o) => o.name === s.name && distanceKm(o.r, s.r) < 15)) continue;
        out.push(s);
        if (out.length >= limit) break;
      }
      return out.map(({ r }) => ({ id: r.id, name: r.name, admin1: r.admin1, country: r.country, lat: r.lat, lon: r.lon, kind: kindOf(r.feature_code) }));
    },
  };
}
