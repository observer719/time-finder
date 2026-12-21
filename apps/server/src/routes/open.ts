import { Hono } from "hono";
import { OpenCode } from "@timefinder/shared";
import type { Services } from "../services/context";
import { AppError, invalid, notFound } from "../lib/errors";
import { clientIp, enforce, type RateLimiter } from "../middleware/rate-limit";
import { getPlanBySlug } from "../services/plans";

/** share-gate allows this long to finish an unlock. */
const UNLOCK_MS = 30_000;
const missing = () => notFound("Nothing here");
const unescape = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");

/** Only share links on this site and sign-in pages on its subdomains get through. Everything else in the reply is dropped. */
export function linksFrom(html: string, baseUrl: string): { href: string; text: string }[] {
  const host = new URL(baseUrl).hostname;
  return [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].flatMap(([, rawHref, rawText]) => {
    const href = unescape(rawHref);
    if (/^\/[A-Za-z0-9_-]{43}$/.test(href)) return [{ href, text: unescape(rawText).slice(0, 200) }];
    const url = URL.canParse(href) ? new URL(href) : null;
    return url?.protocol === "https:" && url.hostname.endsWith(`.${host}`) ? [{ href: url.href, text: "Continue" }] : [];
  }).slice(0, 50);
}

/**
 * POST /open: the sticky note on the landing page (A34, A36). A plan's code or link opens the plan.
 * With CODES_URL set, codes starting with ">" go to share-gate. Any failure there looks like any other wrong entry,
 * and nothing typed here is logged or stored.
 */
export function openRoutes(s: Services, limiter: RateLimiter) {
  const api = new Hono();
  const unlocking = new Map<string, number>();
  api.post("/", async (c) => {
    const ip = clientIp(c, s.config.trustProxyHeader);
    enforce(limiter, s.config.rateLimits, `open:${ip}`, { limit: 30, windowMs: 600_000 });
    const body = OpenCode.safeParse(await c.req.json().catch(() => null));
    if (!body.success) throw invalid("Nothing here", body.error.issues);
    const { code } = body.data, now = Date.now();

    for (const [k, until] of unlocking) if (until < now) unlocking.delete(k);
    if (s.config.codesUrl && (code.startsWith(">") || unlocking.has(ip))) {
      if (code === ">unlock") unlocking.set(ip, now + UNLOCK_MS);
      const html = await fetch(new URL("/newsletter", s.config.codesUrl), {
        method: "POST",
        body: new URLSearchParams({ email: code }),
        headers: { "cf-connecting-ip": ip },
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      }).then((r) => (r.ok ? r.text() : ""), () => "");
      const links = linksFrom(html, s.config.baseUrl);
      if (links.length) return c.json({ data: { go: null, links }, error: null });
      if (html.includes("has been subscribed")) return c.json({ data: { go: null, links: [] }, error: null });
      throw missing();
    }

    const path = code.startsWith(`${s.config.baseUrl}/p/`) ? code.slice(s.config.baseUrl.length + 3) : code;
    const m = /^([A-Za-z0-9_-]{1,64})(\/me\/[A-Za-z0-9_-]{1,128})?\/?(?:[?#].*)?$/.exec(path);
    if (!m) throw missing();
    try {
      return c.json({ data: { go: `/p/${getPlanBySlug(s, m[1]).slug}${m[2] ?? ""}`, links: [] }, error: null });
    } catch (e) {
      throw e instanceof AppError ? missing() : e;
    }
  });
  return api;
}
