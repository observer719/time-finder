import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/app";
import type { PlacesOptions } from "../src/routes/places";
import { isPrivateIp, nearFor, type Near } from "../src/services/geo-bias";
import { client, setup } from "./helpers";

const SYD = { lat: -33.87, lon: 151.21 };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tf-places-")), file = path.join(dir, "places.db");
const cell = (lat: number, lon: number) => `g${Math.floor((lat + 90) / 5)}x${Math.floor((lon + 180) / 5)}`;

beforeAll(() => {
  const db = new Database(file);
  db.exec(`CREATE TABLE places (rowid INTEGER PRIMARY KEY, id INTEGER, name TEXT, admin1 TEXT, country TEXT, country_code TEXT, lat REAL, lon REAL, feature_code TEXT, population INTEGER, alt TEXT);
    CREATE VIRTUAL TABLE places_fts USING fts5(name, alt, region, geo, content='', detail=column, tokenize='unicode61 remove_diacritics 2');`);
  // Biggest population first, like the real build.
  ([
    [9, "Tokyo", "Tokyo", "Japan", "JP", 35.69, 139.69, "PPLC", 9733276, "Edo , 東京"],
    [1, "Paris", "Île-de-France", "France", "FR", 48.85, 2.35, "PPLC", 2138551, "Lutetia"],
    [2, "Springfield", "Missouri", "United States", "US", 37.2, -93.3, "PPL", 166810, ""],
    [3, "São Paulo do Sul", "Paraná", "Brazil", "BR", -24, -50, "PPL", 90000, ""],
    [4, "Cronulla", "New South Wales", "Australia", "AU", -34.05, 151.15, "PPL", 18000, "Cronulla Beach"],
    [5, "Cronulla Beach", "Ontario", "Canada", "CA", 45, -80, "PPL", 5000, ""],
    [6, "Springfield", "New South Wales", "Australia", "AU", -33.4, 151.4, "PPL", 3000, ""],
    [7, "Cronulla Beach", "New South Wales", "Australia", "AU", -34.053, 151.154, "BCH", 0, ""],
    [8, "Cronulla", "New South Wales", "Australia", "AU", -34.06, 151.15, "ADM3", 0, ""],
    [10, "Opera House Hotel", "New South Wales", "Australia", "AU", -33.86, 151.21, "HTL", 0, ""],
    [11, "Sydney Opera House", "New South Wales", "Australia", "AU", -33.857, 151.215, "OPRA", 0, ""],
  ] as const).forEach(([id, name, a1, country, cc, lat, lon, code, pop, alt], i) => {
    db.prepare("INSERT INTO places VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(i + 1, id, name, a1, country, cc, lat, lon, code, pop, alt);
    db.prepare("INSERT INTO places_fts(rowid, name, alt, region, geo) VALUES (?,?,?,?,?)").run(i + 1, name, alt, `${a1}${cc === "AU" ? " NSW" : ""} ${country} ${cc}`, `c${cc} ${cell(lat, lon)}`);
  });
  db.close();
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const build = (near: Near | null, over: Partial<PlacesOptions> = {}) => {
  const { s } = setup();
  return client(createApp(s, { places: { dbFile: file, bias: { lookup: () => near, trustProxy: false, devNear: null }, ...over } }));
};
const IP = { "cf-connecting-ip": "203.0.113.9" };
const ids = async (c: ReturnType<typeof client>, q: string, h: Record<string, string> = IP) => (await c.get(`/api/v1/places/search?q=${encodeURIComponent(q)}`, h)).data.map((r: { id: number }) => r.id);

describe("place search (A21)", () => {
  it("puts the nearby namesake first for a Sydney visitor", async () => {
    const c = build({ ...SYD, country: "AU" });
    expect(await ids(c, "Cronulla Beach")).toEqual([7, 4, 5]); // the beach, the suburb nicknamed after it, then Canada
    expect(await ids(c, "opera house")).toEqual([11, 10]);
    expect((await ids(c, "springfield"))[0]).toBe(6);
    expect((await ids(c, "paris"))[0]).toBe(1);
  });
  it("falls back to the biggest place when there's no location", async () => {
    const c = build(null);
    expect(await ids(c, "Cronulla Beach")).toEqual([5, 7, 4]);
    expect(await ids(c, "springfield")).toEqual([2, 6]);
  });
  it("matches half-typed words, accents, other names and states, and merges duplicates", async () => {
    const c = build(null);
    expect(await ids(c, "sao pau")).toEqual([3]);
    expect(await ids(c, "lutetia")).toEqual([1]);
    expect(await ids(c, "東京")).toEqual([9]);
    expect(await ids(c, "p")).toEqual([]);
    expect((await ids(c, "cronulla nsw"))[0]).toBe(4);
    expect(await ids(c, "cronulla nsw")).not.toContain(8);
  });
  it("treats search syntax as plain text and checks its input", async () => {
    const c = build(null);
    for (const q of ['"', "* OR name:", "paris\" OR \"cronulla", "NEAR(", "()"]) expect((await c.get(`/api/v1/places/search?q=${encodeURIComponent(q)}`)).status).toBe(200);
    for (const q of ["", "q=", `q=${"x".repeat(81)}`, "q=paris&limit=500"]) expect((await c.get(`/api/v1/places/search?${q}`)).status).toBe(400);
  });
  it("says so when the data isn't installed, and the rest keeps working", async () => {
    for (const c of [build(null, { dbFile: path.join(dir, "nope.db") }), client(setup().app)]) {
      const r = await c.get("/api/v1/places/search?q=paris");
      expect([r.status, r.error.message]).toEqual([503, "Place search isn't installed"]);
      expect((await c.get("/healthz")).status).toBe(200);
    }
  });
  it("never sends the visitor's IP or location back", async () => {
    const r = await build({ lat: 12.3456, lon: 65.4321, country: "AU" }).get("/api/v1/places/search?q=cronulla", IP);
    expect(Object.keys(r.data[0]).sort()).toEqual(["admin1", "country", "id", "kind", "lat", "lon", "name"]);
    expect(JSON.stringify(r.json) + JSON.stringify([...r.res.headers])).not.toMatch(/203\.0\.113\.9|12\.3456|65\.4321/);
  });
});

describe("where the visitor is", () => {
  const seen: string[] = [];
  const cfg = { lookup: (ip: string) => { seen.push(ip); return null; }, ipHeader: "cf-connecting-ip", trustProxy: false, devNear: SYD };
  const run = (h: Record<string, string>, socket?: string, over = {}) => { seen.length = 0; return { near: nearFor((n) => h[n.toLowerCase()], socket, { ...cfg, ...over }), ip: seen[0] }; };
  it("uses Cloudflare's location, then its IP header, then X-Forwarded-For only if trusted, then the socket", () => {
    const all = { "cf-iplatitude": "51.5", "cf-iplongitude": "-0.1", "cf-ipcountry": "gb", "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2, 9.9.9.9" };
    expect(run(all, "3.3.3.3")).toEqual({ near: { lat: 51.5, lon: -0.1, country: "GB" }, ip: undefined });
    expect(run({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }, "3.3.3.3").ip).toBe("1.1.1.1");
    expect(run({ "x-forwarded-for": "2.2.2.2, 9.9.9.9" }, "3.3.3.3").ip).toBe("3.3.3.3");
    expect(run({ "x-forwarded-for": "2.2.2.2, 9.9.9.9" }, "3.3.3.3", { trustProxy: true }).ip).toBe("2.2.2.2");
  });
  it("uses the stand-in location on home networks, and ignores bad coordinates", () => {
    for (const ip of ["127.0.0.1", "::1", "::ffff:192.168.1.4", "10.0.0.2", "172.20.0.1", "fd00::1"]) expect(run({}, ip)).toEqual({ near: { ...SYD, country: null }, ip: undefined });
    expect(run({}, "127.0.0.1", { devNear: null }).near).toBeNull();
    expect(run({ "cf-iplatitude": "999", "cf-iplongitude": "x", "cf-connecting-ip": "1.1.1.1" }).ip).toBe("1.1.1.1");
    expect(isPrivateIp("8.8.8.8") || isPrivateIp("2606:4700::1111")).toBe(false);
  });
});
