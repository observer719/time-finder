// Nightly backup: node dist/backup.mjs [/backup] [keepDays]
// Uses SQLite's online backup API (same as `sqlite3 .backup`), then prunes copies older than keepDays (default 30).
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2] ?? "/backup";
const keep = Number(process.argv[3] ?? 30);
const src = process.env.DB_PATH ?? "/data/timefinder.db";
const stamp = new Date().toISOString().slice(0, 10);
fs.mkdirSync(dir, { recursive: true });
const dest = path.join(dir, `timefinder-${stamp}.db`);
const db = new Database(src, { readonly: true, fileMustExist: true });
await db.backup(dest);
db.close();
const cutoff = Date.now() - keep * 86400_000;
for (const f of fs.readdirSync(dir)) {
  if (/^timefinder-\d{4}-\d{2}-\d{2}\.db$/.test(f) && fs.statSync(path.join(dir, f)).mtimeMs < cutoff) fs.rmSync(path.join(dir, f));
}
console.log(`backed up to ${dest}`);
