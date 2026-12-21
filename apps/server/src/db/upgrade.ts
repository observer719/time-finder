import type Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

/** Safe database upgrades (A29): copy first, never let a table rebuild cascade, refuse a database from a newer build. */
interface Step { tag: string; when: number }
const KEEP = 3;

export const steps = (folder: string): Step[] => (JSON.parse(fs.readFileSync(path.join(folder, "meta", "_journal.json"), "utf8")) as { entries: Step[] }).entries;

function lastApplied(sqlite: Database.Database): number {
  if (!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = '__drizzle_migrations'").get()) return 0;
  return Number((sqlite.prepare("SELECT max(created_at) AS at FROM __drizzle_migrations").get() as { at: number | null }).at ?? 0);
}

export function upgrade(sqlite: Database.Database, dbPath: string, folder: string, run: () => void) {
  const all = steps(folder), at = lastApplied(sqlite), pending = all.filter((s) => s.when > at);
  if (at > (all.at(-1)?.when ?? 0)) throw new Error("This database was upgraded by a newer version of Time Finder. Run that version, or restore the copy made before the upgrade.");
  if (!pending.length) return;
  const copy = at && dbPath !== ":memory:" ? saveCopy(sqlite, dbPath, pending[0].tag) : null;
  // Rebuilding a table drops the old one. With foreign keys on, that would also delete every row pointing at it,
  // and SQLite ignores this switch inside the migration's own transaction, so it has to be set here.
  sqlite.pragma("foreign_keys = OFF");
  try {
    run();
    const broken = sqlite.pragma("foreign_key_check") as unknown[];
    if (broken.length) throw new Error(`${broken.length} rows point at something that's gone`);
  } catch (e) {
    throw new Error(`Database upgrade failed: ${(e as Error).message}.${copy ? ` The copy from before is ${copy}` : ""}`, { cause: e });
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
}

function saveCopy(sqlite: Database.Database, dbPath: string, tag: string): string {
  const dir = path.dirname(dbPath), prefix = `${path.basename(dbPath)}.before-`;
  const copy = path.join(dir, `${prefix}${new Date().toISOString().replace(/\D/g, "").slice(0, 17)}-${tag}`);
  sqlite.prepare("VACUUM INTO ?").run(copy);
  fs.chmodSync(copy, 0o600);
  for (const old of fs.readdirSync(dir).filter((f) => f.startsWith(prefix)).sort().slice(0, -KEEP)) fs.rmSync(path.join(dir, old));
  return copy;
}
