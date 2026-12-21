import fs from "node:fs";
import { Reader, type CityResponse } from "mmdb-lib";

/**
 * Roughly where a visitor is, used only to put nearby places first. Worked out per request:
 * neither the IP nor the location is stored, logged or returned (AMENDMENTS A21).
 */
export interface Near { lat: number; lon: number; country: string | null; region?: string | null }
export type IpLookup = (ip: string) => Near | null;

/** DB-IP Lite City (CC BY 4.0, https://db-ip.com). Loaded on first use; null when the file is missing. */
export function ipLookupFrom(file: string | null): IpLookup {
  let reader: Reader<CityResponse> | null | undefined;
  return (ip) => {
    if (reader === undefined) reader = file && fs.existsSync(file) ? new Reader<CityResponse>(fs.readFileSync(file)) : null;
    const r = reader?.get(ip);
    if (r?.location?.latitude === undefined || r.location.longitude === undefined) return null;
    return { lat: r.location.latitude, lon: r.location.longitude, country: r.country?.iso_code ?? null, region: r.subdivisions?.[0]?.names?.en ?? null };
  };
}

export function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^::ffff:/, "");
  if (v.includes(":")) return v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  const [a, b] = v.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

export function parseLatLon(lat: string | undefined, lon: string | undefined): { lat: number; lon: number } | null {
  if (!lat?.trim() || !lon?.trim()) return null;
  const p = { lat: Number(lat), lon: Number(lon) };
  return Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? p : null;
}

export interface BiasConfig {
  lookup: IpLookup;
  /** Header set by the proxy in front of us, e.g. CF-Connecting-IP. */
  ipHeader: string | null;
  /** Only believe X-Forwarded-For when we're told a proxy sets it. */
  trustProxy: boolean;
  /** Stand-in location for local and home-network visitors. */
  devNear: { lat: number; lon: number } | null;
}

export function nearFor(header: (name: string) => string | undefined, socketIp: string | undefined, cfg: BiasConfig): Near | null {
  const cf = parseLatLon(header("cf-iplatitude"), header("cf-iplongitude"));
  if (cf) return { ...cf, country: header("cf-ipcountry")?.toUpperCase() ?? null };
  const ip = ((cfg.ipHeader && header(cfg.ipHeader)) || (cfg.trustProxy && header("x-forwarded-for")?.split(",")[0]) || socketIp || "").trim();
  if (!ip || isPrivateIp(ip)) return cfg.devNear ? { ...cfg.devNear, country: null } : null;
  try { return cfg.lookup(ip); } catch { return null; }
}
