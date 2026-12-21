import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { LIMITS, PREVIEW_MAX_BYTES } from "@timefinder/shared";
import { AppError } from "../lib/errors";

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("Content-Security-Policy", CSP);
  c.header("Referrer-Policy", "no-referrer");
  // Only the public start page lifts this, and only when it's at the domain root (A35).
  c.header("X-Robots-Tag", c.get("searchable" as never) ? "noarchive" : "noindex, nofollow, noarchive, nosnippet, noimageindex");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  c.header("Cross-Origin-Opener-Policy", "same-origin");
  if (c.req.path.startsWith("/api/")) c.header("Cache-Control", "no-store");
};

const cap = (maxSize: number) => bodyLimit({
  maxSize,
  onError: () => {
    throw new AppError(413, "too_large", "That's too much in one go");
  },
});
const textCap = cap(LIMITS.bodyBytes), pictureCap = cap(PREVIEW_MAX_BYTES);
/** Only a link preview picture (A47) may be bigger than ordinary text. */
export const bodyCap: MiddlewareHandler = (c, next) => (c.req.method === "PUT" && /\/plans\/[^/]+\/picture$/.test(c.req.path) ? pictureCap : textCap)(c, next);

/** Cookie-authenticated writes must come from our own origin (CSRF guard on top of SameSite cookies). */
export function sameOrigin(baseUrl: string): MiddlewareHandler {
  const own = new URL(baseUrl).origin;
  return async (c, next) => {
    const m = c.req.method;
    if (m !== "GET" && m !== "HEAD" && m !== "OPTIONS") {
      const origin = c.req.header("origin");
      if (origin && origin !== own && origin !== new URL(c.req.url).origin) throw new AppError(403, "forbidden", "Cross-site request blocked");
    }
    await next();
  };
}
