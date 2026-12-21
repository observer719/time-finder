import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { configFromEnv } from "./config";
import { openDb } from "./db/client";
import { startCleanup } from "./services/cleanup";
import { Usage } from "./services/usage";
import { placesFrom } from "./routes/places";

const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = [path.join(here, "public"), path.join(here, "..", "..", "web", "dist")].find((d) => fs.existsSync(path.join(d, "index.html")));

const config = configFromEnv();
const db = openDb(config.dbPath);
const pages = new Map<string, string>();
function pageFile(name: string): string | null {
  if (!webDist) return null;
  let html = pages.get(name);
  if (!html || !config.production) pages.set(name, (html = fs.readFileSync(path.join(webDist, name), "utf8")));
  return html;
}
const services = { db, config, now: () => new Date() };
const usage = new Usage(services);
const stopUsage = usage.start();
const stopCleanup = startCleanup(services);
const app = createApp(
  services,
  {
    indexHtml: () => pageFile("index.html"),
    homeHtml: () => pageFile("home.html"),
    places: placesFrom(config),
    usage,
    assets: webDist
      ? serveStatic({ root: path.relative(process.cwd(), webDist), rewriteRequestPath: (p) => (config.basePath && p.startsWith(config.basePath) ? p.slice(config.basePath.length) : p) })
      : undefined,
  },
);

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(`Time Finder listening on :${info.port}${webDist ? "" : " (API only: web not built)"}`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    stopUsage();
    stopCleanup();
    db.$client.close();
    process.exit(0);
  });
}
