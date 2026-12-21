import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { eq } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { adminPasskeys } from "../db/schema";
import { hmac, safeEqual } from "../lib/crypto";
import { forbidden, invalid, unauthorised } from "../lib/errors";
import type { Services } from "../services/context";

const CHALLENGE_COOKIE = "cl_wa";
export const b64u = {
  enc: (b: Uint8Array) => Buffer.from(b).toString("base64url"),
  dec: (s: string) => new Uint8Array(Buffer.from(s, "base64url")),
};

export function rp(s: Services) {
  const u = new URL(s.config.baseUrl);
  return { rpID: s.config.webauthnRpId ?? u.hostname, origin: u.origin };
}

/** The challenge rides in a short-lived signed cookie, so no server-side session store is needed. */
export function stashChallenge(c: Context, s: Services, kind: string, challenge: string) {
  const exp = Math.floor(s.now().getTime() / 1000) + 300;
  const payload = `${kind}.${challenge}.${exp}`;
  setCookie(c, CHALLENGE_COOKIE, `${payload}.${hmac(s.config.sessionSecret, payload)}`, {
    httpOnly: true, sameSite: "Strict", secure: s.config.secureCookies, path: s.config.basePath || "/", maxAge: 300,
  });
}

export function takeChallenge(c: Context, s: Services, kind: string): string {
  const v = getCookie(c, CHALLENGE_COOKIE);
  deleteCookie(c, CHALLENGE_COOKIE, { path: s.config.basePath || "/" });
  const parts = v?.split(".") ?? [];
  if (parts.length !== 4) throw unauthorised("Passkey sign-in timed out. Try again.");
  const [k, challenge, exp, sig] = parts;
  if (k !== kind || !safeEqual(sig, hmac(s.config.sessionSecret, `${k}.${challenge}.${exp}`)) || Number(exp) * 1000 < s.now().getTime())
    throw unauthorised("Passkey sign-in timed out. Try again.");
  return challenge;
}

export function listPasskeys(s: Services) {
  return s.db.select({ id: adminPasskeys.id, label: adminPasskeys.label, created_at: adminPasskeys.createdAt, last_used_at: adminPasskeys.lastUsedAt }).from(adminPasskeys).all();
}

export async function registrationOptions(c: Context, s: Services) {
  const { rpID } = rp(s);
  const existing = s.db.select().from(adminPasskeys).all();
  const opts = await generateRegistrationOptions({
    rpName: "Time Finder",
    rpID,
    userName: "organiser",
    userDisplayName: "Organiser",
    userID: new TextEncoder().encode("timefinder-organiser"),
    attestationType: "none",
    excludeCredentials: existing.map((k) => ({ id: k.id, transports: k.transports ? JSON.parse(k.transports) : undefined })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  stashChallenge(c, s, "reg", opts.challenge);
  return opts;
}

export async function verifyRegistration(c: Context, s: Services, response: any, label: string) {
  const { rpID, origin } = rp(s);
  const expectedChallenge = takeChallenge(c, s, "reg");
  let v;
  try {
    v = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
  } catch (e) {
    throw invalid(`That passkey didn't work: ${(e as Error).message}`);
  }
  if (!v.verified || !v.registrationInfo) throw invalid("That passkey didn't work");
  const cred = v.registrationInfo.credential;
  s.db.insert(adminPasskeys).values({
    id: cred.id, publicKey: b64u.enc(cred.publicKey), counter: cred.counter,
    transports: cred.transports ? JSON.stringify(cred.transports) : null, label: label.slice(0, 60) || "Passkey", createdAt: s.now().toISOString(),
  }).run();
  return { id: cred.id };
}

export async function authenticationOptions(c: Context, s: Services) {
  const { rpID } = rp(s);
  if (!s.db.select().from(adminPasskeys).all().length) throw forbidden("No passkey set up yet. Sign in with the admin token first.");
  const opts = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  stashChallenge(c, s, "auth", opts.challenge);
  return opts;
}

export async function verifyAuthentication(c: Context, s: Services, response: any) {
  const { rpID, origin } = rp(s);
  const expectedChallenge = takeChallenge(c, s, "auth");
  const key = s.db.select().from(adminPasskeys).where(eq(adminPasskeys.id, String(response?.id ?? ""))).get();
  if (!key) throw unauthorised("That passkey isn't registered here");
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: key.id, publicKey: b64u.dec(key.publicKey), counter: key.counter, transports: key.transports ? JSON.parse(key.transports) : undefined },
    });
  } catch (e) {
    throw unauthorised(`Passkey check failed: ${(e as Error).message}`);
  }
  if (!v.verified) throw unauthorised("Passkey check failed");
  s.db.update(adminPasskeys).set({ counter: v.authenticationInfo.newCounter, lastUsedAt: s.now().toISOString() }).where(eq(adminPasskeys.id, key.id)).run();
}

export function deletePasskey(s: Services, id: string) {
  s.db.delete(adminPasskeys).where(eq(adminPasskeys.id, id)).run();
}
