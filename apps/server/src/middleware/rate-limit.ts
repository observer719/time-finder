import type { Context } from "hono";
import { AppError } from "../lib/errors";

/**
 * In-memory fixed-window limiter. Keys (IP addresses, token hashes) live only in memory and are never stored.
 */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(private now: () => number = Date.now) {}

  hit(key: string, limit: number, windowMs: number): boolean {
    const t = this.now();
    if (this.hits.size > 50_000) this.sweep(t);
    const e = this.hits.get(key);
    if (!e || e.reset <= t) {
      this.hits.set(key, { n: 1, reset: t + windowMs });
      return true;
    }
    e.n += 1;
    return e.n <= limit;
  }

  private sweep(t: number) {
    for (const [k, v] of this.hits) if (v.reset <= t) this.hits.delete(k);
  }
}

export const HOUR = 3600_000;

export const RATE_LIMITS = {
  join: { limit: 10, windowMs: HOUR },
  saveResponses: { limit: 60, windowMs: HOUR },
  editLink: { limit: 20, windowMs: HOUR },
  picture: { limit: 20, windowMs: HOUR },
  adminLogin: { limit: 10, windowMs: HOUR },
  apiToken: { limit: 600, windowMs: HOUR },
} as const;

export function clientIp(c: Context, header: string | null): string {
  const h = header ? c.req.header(header) : undefined;
  if (h) return h.trim();
  const xff = c.req.header("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return "local";
}

export function enforce(limiter: RateLimiter, enabled: boolean, key: string, rule: { limit: number; windowMs: number }) {
  if (!enabled) return;
  if (!limiter.hit(key, rule.limit, rule.windowMs)) throw new AppError(429, "rate_limited", "Whoa, slow down a bit and try again later");
}
