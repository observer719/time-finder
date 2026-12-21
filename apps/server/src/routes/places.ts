import { Hono } from "hono";
import { PlaceSearchQuery } from "@timefinder/shared";
import type { Config } from "../config";
import { invalid } from "../lib/errors";
import { clientIp, enforce, type RateLimiter } from "../middleware/rate-limit";
import { ipLookupFrom, nearFor, type BiasConfig } from "../services/geo-bias";
import { openPlaces } from "../services/places";

export interface PlacesOptions { dbFile: string | null; bias: Omit<BiasConfig, "ipHeader"> }

export function placesFrom(c: Config): PlacesOptions {
  return { dbFile: c.placesDb, bias: { lookup: ipLookupFrom(c.ipDb), trustProxy: c.trustForwardedFor, devNear: c.devNear } };
}

/** GET /places/search?q=&limit= : no sign-in needed, nothing about the visitor is kept or returned. */
export function placesRoutes(opts: PlacesOptions | undefined, limiter: RateLimiter, cfg: { rateLimits: boolean; ipHeader: string | null }) {
  const api = new Hono();
  let places: ReturnType<typeof openPlaces> | undefined;
  api.get("/search", (c) => {
    c.header("Cache-Control", "private, no-store");
    enforce(limiter, cfg.rateLimits, `places:${clientIp(c, cfg.ipHeader)}`, { limit: 600, windowMs: 600_000 });
    const q = PlaceSearchQuery.safeParse(c.req.query());
    if (!q.success) throw invalid("Type a place to search for", q.error.issues);
    places ??= openPlaces(opts?.dbFile ?? null);
    if (!places || !opts) return c.json({ data: null, error: { code: "not_installed", message: "Place search isn't installed" } }, 503);
    const socket = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
    return c.json({ data: places.search(q.data.q, q.data.limit, nearFor((h) => c.req.header(h), socket, { ...opts.bias, ipHeader: cfg.ipHeader })), error: null });
  });
  return api;
}
