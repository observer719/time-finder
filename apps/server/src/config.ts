import { z } from "zod";

/** Every setting the server reads, in one place (A29). Nothing else in src/ reads process.env. */
export interface Config {
  baseUrl: string;
  /** Path prefix taken from BASE_URL, e.g. '/k7Qx2mP9vR4tZ8wL' ('' when served at the root). */
  basePath: string;
  port: number;
  host: string;
  dbPath: string;
  production: boolean;
  /** WebAuthn relying-party id (defaults to BASE_URL's host). */
  webauthnRpId: string | null;
  tzDefault: string;
  retentionDays: number;
  adminBootstrapToken: string | null;
  sessionSecret: string;
  trustProxyHeader: string | null;
  /** Place search may also believe X-Forwarded-For. */
  trustForwardedFor: boolean;
  secureCookies: boolean;
  /** Disable in-app rate limits (tests only). */
  rateLimits: boolean;
  /** Optional data files. A feature whose file is missing turns itself off. */
  placesDb: string | null;
  ipDb: string | null;
  /** share-gate, for the codes in A34. Null means only plan codes work. */
  codesUrl: string | null;
  /** Stand-in location for visitors on this computer or home network. */
  devNear: { lat: number; lon: number } | null;
  /** One-click owner sign-in for trying things out. Only ever on when the app is reachable from this computer alone. */
  devLogin: boolean;
}

const LOOPBACK = ["localhost", "127.0.0.1"];
const text = z.string().optional();
const validTz = (tz: string) => { try { new Intl.DateTimeFormat("en-AU", { timeZone: tz }); return true; } catch { return false; } };
const validNear = (v: string) => { const p = v.split(","), [lat, lon] = p.map(Number); return p.length === 2 && p.every((x) => x.trim() !== "") && Math.abs(lat) <= 90 && Math.abs(lon) <= 180; };

// Messages never repeat the value, because some of these are secrets.
const Env = z.object({
  BASE_URL: z.string().url("must be a full address, like https://example.com/path").refine((u) => /^https?:/.test(u), "must start with http:// or https://").default("http://localhost:8787"),
  PORT: z.coerce.number({ error: "must be a number" }).int().min(1).max(65535).default(8787),
  HOST: text,
  DB_PATH: z.string().default("./timefinder.db"),
  NODE_ENV: text,
  WEBAUTHN_RP_ID: text,
  TZ_DEFAULT: z.string().refine(validTz, "must be a time zone, like Australia/Sydney").default("Australia/Sydney"),
  RETENTION_DAYS: z.coerce.number({ error: "must be a number" }).int().min(1).default(90),
  ADMIN_BOOTSTRAP_TOKEN: text,
  SESSION_SECRET: text,
  TRUST_PROXY_HEADER: text,
  TRUST_PROXY: text,
  RATE_LIMITS: text,
  PLACES_DB: text,
  IP_DB: text,
  CODES_URL: z.string().url().optional(),
  TF_DEV_NEAR: z.string().refine(validNear, "must be latitude,longitude").optional(),
  TF_DEV_LOGIN: text,
});
export const SETTINGS = Object.keys(Env.shape);

export function configFromEnv(env: Record<string, string | undefined> = process.env): Config {
  // A blank line in .env means "not set".
  const r = Env.safeParse(Object.fromEntries(SETTINGS.map((k) => [k, env[k] === "" ? undefined : env[k]])));
  if (!r.success) throw new Error(`Check these settings:\n${r.error.issues.map((i) => `- ${String(i.path[0])} ${i.message}`).join("\n")}`);
  const e = r.data;
  const production = e.NODE_ENV === "production";
  if (!e.SESSION_SECRET && production) throw new Error("SESSION_SECRET is required in production");
  const baseUrl = e.BASE_URL.replace(/\/$/, "");
  const [lat, lon] = (e.TF_DEV_NEAR ?? "").split(",").map(Number);
  return {
    baseUrl,
    basePath: new URL(baseUrl).pathname.replace(/\/+$/, ""),
    port: e.PORT,
    host: e.HOST ?? "0.0.0.0",
    dbPath: e.DB_PATH,
    production,
    webauthnRpId: e.WEBAUTHN_RP_ID ?? null,
    tzDefault: e.TZ_DEFAULT,
    retentionDays: e.RETENTION_DAYS,
    adminBootstrapToken: e.ADMIN_BOOTSTRAP_TOKEN ?? null,
    sessionSecret: e.SESSION_SECRET ?? "dev-only-session-secret-change-me",
    // Blank on purpose means "no proxy header", so this one keeps the difference between blank and missing.
    trustProxyHeader: env.TRUST_PROXY_HEADER ?? "CF-Connecting-IP",
    trustForwardedFor: e.TRUST_PROXY === "1",
    secureCookies: baseUrl.startsWith("https://"),
    rateLimits: e.RATE_LIMITS !== "off",
    placesDb: e.PLACES_DB ?? null,
    ipDb: e.IP_DB ?? null,
    codesUrl: e.CODES_URL ?? null,
    devNear: e.TF_DEV_NEAR ? { lat, lon } : null,
    // All must hold: asked for, not production, a localhost address, and listening on this computer only.
    devLogin: e.TF_DEV_LOGIN === "1" && !production && LOOPBACK.includes(new URL(baseUrl).hostname) && LOOPBACK.includes(e.HOST ?? ""),
  };
}
