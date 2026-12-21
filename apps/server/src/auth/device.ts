import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Services } from "../services/context";

/** First-party device cookie, one per plan (keyed by the plan's internal id so a rotated slug keeps working). */
export const deviceCookieName = (planId: string) => `cld_${planId}`;

export function readDeviceToken(c: Context, planId: string): string | null {
  const h = c.req.header("x-device-token");
  if (h && /^[0-9A-Za-z]{16,64}$/.test(h)) return h;
  const v = getCookie(c, deviceCookieName(planId));
  return v && /^[0-9A-Za-z]{16,64}$/.test(v) ? v : null;
}

export function setDeviceCookie(c: Context, s: Services, planId: string, token: string) {
  setCookie(c, deviceCookieName(planId), token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: s.config.secureCookies,
    path: s.config.basePath || "/",
    maxAge: 365 * 86400,
  });
}
