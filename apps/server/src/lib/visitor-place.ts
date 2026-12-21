import type { Context } from "hono";
import { isPrivateIp, type IpLookup } from "../services/geo-bias";
import type { Place } from "../services/usage";

const CODE = /^[A-Z]{2}$/;
const clean = (v: string | null | undefined) => { const t = (v ?? "").trim(); return /^[\p{L}\p{M}][\p{L}\p{M} .'-]{0,59}$/u.test(t) ? t : ""; };

/**
 * Country and state for the analytics totals (A30). Cloudflare's headers first, then the location file on this server.
 * Headers only count with TRUST_PROXY=1 and a connection from this machine or network (cloudflared), because anyone can make them up.
 * The address is used here and dropped: it's never stored, logged or returned.
 */
export function visitorPlace(c: Context, cfg: { ipHeader: string | null; trustProxy: boolean }, lookup?: IpLookup): Place {
  const socket = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
  const trusted = cfg.trustProxy && (!socket || isPrivateIp(socket));
  const header = (name: string) => (trusted ? c.req.header(name) : undefined);
  const ip = ((cfg.ipHeader && header(cfg.ipHeader)) || header("x-forwarded-for")?.split(",")[0] || socket || "").trim();
  const code = header("cf-ipcountry")?.toUpperCase() ?? "", known = CODE.test(code) && code !== "XX";
  if (known && header("cf-region")) return { country: code, region: clean(header("cf-region")) };
  if (!known && ip && isPrivateIp(ip)) return { country: "local", region: "" };
  let near: ReturnType<IpLookup> = null;
  try { near = ip && !isPrivateIp(ip) ? lookup?.(ip) ?? null : null; } catch { near = null; }
  if (known) return { country: code, region: near?.country === code ? clean(near.region) : "" };
  return near?.country && CODE.test(near.country) ? { country: near.country, region: clean(near.region) } : { country: "unknown", region: "" };
}
