import Database from "better-sqlite3";
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configFromEnv, SETTINGS } from "../src/config";
import { openDb } from "../src/db/client";
import * as schema from "../src/db/schema";
import { upgrade } from "../src/db/upgrade";

const root = path.join(__dirname, "..", "..", "..");
let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "tf-")); });
afterEach(() => fs.rmSync(dir, { recursive: true }));

describe("settings (A29)", () => {
  it("names each bad setting without repeating its value", () => {
    const bad = { BASE_URL: "sekrit", PORT: "abc", RETENTION_DAYS: "-1", TZ_DEFAULT: "Mars/Base", TF_DEV_NEAR: "91,0" };
    let message = "";
    try { configFromEnv(bad); } catch (e) { message = (e as Error).message; }
    for (const [k, v] of Object.entries(bad)) { expect(message).toContain(k); expect(message).not.toContain(v); }
    expect(() => configFromEnv({ NODE_ENV: "production" })).toThrow("SESSION_SECRET");
  });
  it("treats blank as not set, and reads everything else", () => {
    expect(configFromEnv({ PORT: "", HOST: "", PLACES_DB: "", TF_DEV_NEAR: "" })).toMatchObject({ port: 8787, host: "0.0.0.0", placesDb: null, devNear: null, trustProxyHeader: "CF-Connecting-IP" });
    expect(configFromEnv({ PORT: "9000", DB_PATH: "x.db", TRUST_PROXY: "1", TRUST_PROXY_HEADER: "", TF_DEV_NEAR: "-33.87,151.21" })).toMatchObject({ port: 9000, dbPath: "x.db", trustForwardedFor: true, trustProxyHeader: "", devNear: { lat: -33.87, lon: 151.21 } });
  });
  it(".env.example lists every setting, and its values are valid", () => {
    const example = Object.fromEntries(fs.readFileSync(path.join(root, ".env.example"), "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
    expect(Object.keys(example).filter((k) => k !== "TUNNEL_TOKEN").sort()).toEqual([...SETTINGS].sort());
    expect(configFromEnv({ ...example, SESSION_SECRET: "x" }).devLogin).toBe(false);
  });
});

describe("database upgrades (A29)", () => {
  it("the upgrade steps build exactly the tables in schema.ts", () => {
    const db = openDb(":memory:").$client;
    for (const table of Object.values(schema).filter((t) => is(t, SQLiteTable))) {
      const t = getTableConfig(table as SQLiteTable);
      const live = (db.pragma(`table_info(${t.name})`) as { name: string; notnull: number }[]).map((c) => `${c.name}:${c.notnull}`).sort();
      expect(live, t.name).toEqual(t.columns.map((c) => `${c.name}:${c.notNull ? 1 : 0}`).sort());
    }
  });

  // A pretend next release: one plan with one answer, then a step that rebuilds the parent table.
  const folder = (tags: string[]) => {
    const f = path.join(dir, "steps"); fs.mkdirSync(path.join(f, "meta"), { recursive: true });
    fs.writeFileSync(path.join(f, "meta", "_journal.json"), JSON.stringify({ entries: tags.map((tag, i) => ({ tag, when: i + 1 })) }));
    return f;
  };
  const old = () => {
    const file = path.join(dir, "t.db"), db = new Database(file);
    db.pragma("foreign_keys = ON");
    db.exec("CREATE TABLE plan (id TEXT PRIMARY KEY); CREATE TABLE answer (plan TEXT REFERENCES plan(id) ON DELETE CASCADE); CREATE TABLE __drizzle_migrations (created_at INT); INSERT INTO plan VALUES ('p'); INSERT INTO answer VALUES ('p'); INSERT INTO __drizzle_migrations VALUES (1);");
    return { file, db };
  };
  const answers = (db: Database.Database) => (db.prepare("SELECT count(*) AS n FROM answer").get() as { n: number }).n;
  const rebuild = (db: Database.Database, done = 2) => () => db.exec(`BEGIN; CREATE TABLE plan2 (id TEXT PRIMARY KEY, extra TEXT); INSERT INTO plan2 (id) SELECT id FROM plan; DROP TABLE plan; ALTER TABLE plan2 RENAME TO plan; INSERT INTO __drizzle_migrations VALUES (${done}); COMMIT;`);
  const copies = () => fs.readdirSync(dir).filter((f) => f.startsWith("t.db.before-")).sort();

  it("saves a copy first and keeps answers when a table is rebuilt", () => {
    const { file, db } = old();
    upgrade(db, file, folder(["0000_a", "0001_b"]), rebuild(db));
    expect(answers(db)).toBe(1);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(copies()).toHaveLength(1);
    expect(copies()[0]).toMatch(/-0001_b$/);
    expect(fs.statSync(path.join(dir, copies()[0])).mode & 0o777).toBe(0o600);
    const before = new Database(path.join(dir, copies()[0]), { readonly: true });
    expect([answers(before), (before.pragma("table_info(plan)") as unknown[]).length]).toEqual([1, 1]);
    before.close();
    upgrade(db, file, folder(["0000_a", "0001_b"]), () => { throw new Error("nothing to do"); });
    expect(copies()).toHaveLength(1);
    db.close();
  });
  it("keeps the last 3 copies, and says where the copy is when a step fails", () => {
    const { file, db } = old();
    for (const t of ["1", "2", "3"]) fs.writeFileSync(`${file}.before-2020010${t}-x`, "");
    expect(() => upgrade(db, file, folder(["0000_a", "0001_b"]), () => { throw new Error("boom"); })).toThrow(/boom\. The copy from before is .*0001_b/);
    expect(copies()).toHaveLength(3);
    expect(copies()[0]).toContain("20200102");
    expect(answers(db)).toBe(1);
    db.close();
  });
  it("refuses a database from a newer build without touching it", () => {
    const { file, db } = old();
    expect(() => upgrade(db, file, folder([]), () => { throw new Error("ran"); })).toThrow("newer version");
    expect([answers(db), copies()]).toEqual([1, []]);
    db.close();
  });
});
