// Bundles the server into dist/index.js and copies migrations, postcode data and the built web app.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

fs.rmSync("dist", { recursive: true, force: true });
await build({
  entryPoints: ["src/index.ts", "src/admin-grant.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outdir: "dist",
  external: ["better-sqlite3"],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  sourcemap: true,
});
fs.cpSync("src/db/migrations", "dist/migrations", { recursive: true });
fs.copyFileSync("healthcheck.mjs", "dist/healthcheck.mjs");
fs.copyFileSync("backup.mjs", "dist/backup.mjs");
fs.mkdirSync("dist/data", { recursive: true });
fs.copyFileSync("data/postcodes.json", "dist/data/postcodes.json");
if (fs.existsSync("../web/dist/index.html")) fs.cpSync("../web/dist", "dist/public", { recursive: true });
// Map tiles are large, so they live outside the repo (Projects/CalLlama/tiles) and are linked in, not copied.
const tiles = path.resolve(process.env.TILES_DIR ?? "../../../tiles");
if (fs.existsSync(path.join(tiles, "basemap.pmtiles")) && fs.existsSync("dist/public")) fs.symlinkSync(tiles, "dist/public/tiles");
console.log("server built");
