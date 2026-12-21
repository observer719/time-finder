import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { hmac, safeEqual } from "../lib/crypto";
import type { Services } from "../services/context";

export const ADMIN_COOKIE = "cl_admin";
const SESSION_DAYS = 30;

export function issueAdminSession(c: Context, s: Services) {
  const exp = Math.floor(s.now().getTime() / 1000) + SESSION_DAYS * 86400;
  const value = `${exp}.${hmac(s.config.sessionSecret, `admin.${exp}`)}`;
  setCookie(c, ADMIN_COOKIE, value, { httpOnly: true, sameSite: "Strict", secure: s.config.secureCookies, path: s.config.basePath || "/", maxAge: SESSION_DAYS * 86400 });
}

export function clearAdminSession(c: Context, s: Services) {
  deleteCookie(c, ADMIN_COOKIE, { path: s.config.basePath || "/" });
}

export function hasAdminSession(c: Context, s: Services): boolean {
  const v = getCookie(c, ADMIN_COOKIE);
  if (!v) return false;
  const [exp, sig] = v.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < s.now().getTime()) return false;
  return safeEqual(sig, hmac(s.config.sessionSecret, `admin.${exp}`));
}
