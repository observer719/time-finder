import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "./schema";
import { steps, upgrade } from "./upgrade";

export type DB = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

const here = path.dirname(fileURLToPath(import.meta.url));

function findDir(candidates: string[]): string {
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error(`Not found: ${candidates.join(", ")}`);
}

const migrations = () => findDir([path.join(here, "migrations"), path.join(here, "db", "migrations")]);

/** For the health check. Throws if the database can't be read. Opening it applied every step, so the last one is the live one. */
let schemaTag: string | undefined;
export function dbStatus(db: DB) {
  db.$client.prepare("SELECT 1").get();
  schemaTag ??= steps(migrations()).at(-1)?.tag;
  return { schema: schemaTag };
}

/** Open (and migrate) the SQLite database. ':memory:' works for tests. */
export function openDb(dbPath: string): DB {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");
  const db = drizzle(sqlite, { schema }) as DB;
  const migrationsFolder = migrations();
  upgrade(sqlite, dbPath, migrationsFolder, () => migrate(db, { migrationsFolder }));
  seedPostcodes(sqlite);
  return db;
}

function seedPostcodes(sqlite: Database.Database) {
  const n = sqlite.prepare("SELECT count(*) AS n FROM postcode_centroids").get() as { n: number };
  if (n.n > 0) return;
  const file = findDir([
    path.join(here, "..", "..", "data", "postcodes.json"),
    path.join(here, "..", "data", "postcodes.json"),
    path.join(here, "data", "postcodes.json"),
  ]);
  const { rows } = JSON.parse(fs.readFileSync(file, "utf8")) as { rows: [string, string, string, number, number][] };
  const ins = sqlite.prepare("INSERT INTO postcode_centroids (postcode, locality, state, lat, lon) VALUES (?, ?, ?, ?, ?)");
  sqlite.transaction(() => {
    for (const r of rows) ins.run(...r);
  })();
}
