/**
 * A11: free accounts. Passkey only (no passwords), optional email, delete anytime.
 * An account saves a guest's spots across devices and can own plans of its own.
 */
import { isMadeUpName, type Sticker } from "@timefinder/shared";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { accountDeleteAt } from "@timefinder/shared";
import { accountPasskeys, accounts, participants, plans } from "../db/schema";
import { hmac, newId, safeEqual, sha256 } from "../lib/crypto";
import { invalid, unauthorised, AppError } from "../lib/errors";
import type { Services } from "../services/context";
import { b64u, rp, stashChallenge, takeChallenge } from "./passkeys";

export const ACCOUNT_COOKIE = "tf_acct";
const SESSION_DAYS = 90;

/** The one dummy account for local demos (A32). Only the local-only /dev/account route uses it. It has no passkey. */
export function demoAccount(s: Services): string {
  const id = "demo-account";
  s.db.insert(accounts).values({ id, displayName: "Demo Organiser", email: null, createdAt: s.now().toISOString() }).onConflictDoNothing().run();
  return id;
}

export function issueAccountSession(c: Context, s: Services, accountId: string) {
  s.db.update(accounts).set({ lastLoginAt: s.now().toISOString() }).where(eq(accounts.id, accountId)).run();
  const exp = Math.floor(s.now().getTime() / 1000) + SESSION_DAYS * 86400;
  const payload = `${accountId}.${exp}`;
  setCookie(c, ACCOUNT_COOKIE, `${payload}.${hmac(s.config.sessionSecret, `acct.${payload}`)}`, {
    httpOnly: true, sameSite: "Lax", secure: s.config.secureCookies, path: s.config.basePath || "/", maxAge: SESSION_DAYS * 86400,
  });
}

export function clearAccountSession(c: Context, s: Services) {
  deleteCookie(c, ACCOUNT_COOKIE, { path: s.config.basePath || "/" });
}

/** The signed-in account's id, or null. Checks the account still exists. */
export function accountIdFrom(c: Context, s: Services): string | null {
  const v = getCookie(c, ACCOUNT_COOKIE);
  const parts = v?.split(".") ?? [];
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 < s.now().getTime()) return null;
  if (!safeEqual(sig, hmac(s.config.sessionSecret, `acct.${id}.${exp}`))) return null;
  return s.db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, id)).get()?.id ?? null;
}

export function getAccount(s: Services, id: string) {
  const a = s.db.select().from(accounts).where(eq(accounts.id, id)).get();
  if (!a) throw unauthorised("Sign in to your account first");
  return a;
}

/**
 * Save every spot this browser holds (one device cookie per plan) to the account, so they follow
 * the person to other devices. Spots already saved to a different account are left alone.
 */
export function claimDeviceSpots(c: Context, s: Services, accountId: string): number {
  const cookies = getCookie(c);
  const hashes: string[] = [];
  for (const [k, v] of Object.entries(cookies)) if (k.startsWith("cld_") && /^[0-9A-Za-z]{16,64}$/.test(v)) hashes.push(sha256(v));
  if (!hashes.length) return 0;
  const rows = s.db
    .select({ id: participants.id })
    .from(participants)
    .where(and(isNull(participants.accountId), sql`EXISTS (SELECT 1 FROM json_each(${participants.deviceTokenHashes}) WHERE value IN (${sql.join(hashes.map((h) => sql`${h}`), sql`, `)}))`))
    .all();
  if (!rows.length) return 0;
  s.db.update(participants).set({ accountId }).where(inArray(participants.id, rows.map((r) => r.id))).run();
  return rows.length;
}

/** Plans the account made, and plans it has a saved spot in. */
export function accountHome(s: Services, accountId: string) {
  const a = getAccount(s, accountId);
  const joined = s.db
    .select({
      slug: plans.slug, title: plans.title, chosen_date: plans.chosenDate, length_days: plans.lengthDays, participant_id: participants.id, name: participants.name,
      declined: participants.declined,
      first: sql<string>`(SELECT min(date) FROM plan_dates WHERE plan_id = ${plans.id})`,
      last: sql<string>`(SELECT max(date) FROM plan_dates WHERE plan_id = ${plans.id})`,
    })
    .from(participants)
    .innerJoin(plans, eq(plans.id, participants.planId))
    .where(eq(participants.accountId, accountId))
    .all();
  return {
    account: { id: a.id, display_name: a.displayName, needs_name: isMadeUpName(a.displayName), preferred_sticker: a.preferredSticker, email: a.email, created_at: a.createdAt, last_login_at: a.lastLoginAt ?? a.createdAt, kept: a.keepForever, delete_at: a.keepForever ? null : accountDeleteAt(a.lastLoginAt ?? a.createdAt) },
    joined,
  };
}

export function updateAccount(s: Services, accountId: string, input: { display_name?: string; email?: string | null; preferred_sticker?: Sticker | null }) {
  const set: Partial<typeof accounts.$inferInsert> = {};
  if (input.display_name !== undefined) set.displayName = input.display_name;
  if (input.email !== undefined) set.email = input.email;
  if (input.preferred_sticker !== undefined) set.preferredSticker = input.preferred_sticker;
  if (Object.keys(set).length) s.db.update(accounts).set(set).where(eq(accounts.id, accountId)).run();
}

/** Delete the account, its passkeys and the plans it made. Saved spots stay on their plans, unlinked. */
export function deleteAccount(s: Services, accountId: string) {
  s.db.transaction((tx) => {
    tx.update(participants).set({ accountId: null }).where(eq(participants.accountId, accountId)).run();
    tx.delete(plans).where(eq(plans.ownerAccountId, accountId)).run();
    tx.delete(accountPasskeys).where(eq(accountPasskeys.accountId, accountId)).run();
    tx.delete(accounts).where(eq(accounts.id, accountId)).run();
  });
}

// ---- passkeys ----

export async function accountRegistrationOptions(c: Context, s: Services, displayName: string, existingAccountId: string | null) {
  const { rpID } = rp(s);
  // A new account gets its id now; it rides in the signed challenge cookie until the passkey is verified.
  const id = existingAccountId ?? newId();
  const existing = existingAccountId ? s.db.select().from(accountPasskeys).where(eq(accountPasskeys.accountId, id)).all() : [];
  const opts = await generateRegistrationOptions({
    rpName: "Time Finder",
    rpID,
    userName: displayName,
    userDisplayName: displayName,
    userID: new TextEncoder().encode(`acct:${id}`),
    attestationType: "none",
    excludeCredentials: existing.map((k) => ({ id: k.id, transports: k.transports ? JSON.parse(k.transports) : undefined })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  stashChallenge(c, s, `areg-${id}`, opts.challenge);
  return { ...opts, account_id: id };
}

export async function verifyAccountRegistration(
  c: Context, s: Services, response: any, input: { account_id: string; display_name: string; email?: string | null; label?: string }, signedInId: string | null,
) {
  if (!/^[0-9A-Za-z_-]{8,40}$/.test(input.account_id)) throw invalid("Something went wrong. Try again.");
  if (signedInId && signedInId !== input.account_id) throw invalid("You're signed in to a different account");
  const { rpID, origin } = rp(s);
  const expectedChallenge = takeChallenge(c, s, `areg-${input.account_id}`);
  let v;
  try {
    v = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
  } catch (e) {
    throw invalid(`That passkey didn't work: ${(e as Error).message}`);
  }
  if (!v.verified || !v.registrationInfo) throw invalid("That passkey didn't work");
  const cred = v.registrationInfo.credential;
  const at = s.now().toISOString();
  s.db.transaction((tx) => {
    if (!signedInId) tx.insert(accounts).values({ id: input.account_id, displayName: input.display_name, email: input.email ?? null, createdAt: at }).run();
    tx.insert(accountPasskeys).values({
      id: cred.id, accountId: input.account_id, publicKey: b64u.enc(cred.publicKey), counter: cred.counter,
      transports: cred.transports ? JSON.stringify(cred.transports) : null, label: (input.label ?? "Passkey").slice(0, 60) || "Passkey", createdAt: at,
    }).run();
  });
  return input.account_id;
}

export async function accountAuthenticationOptions(c: Context, s: Services) {
  const { rpID } = rp(s);
  const opts = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  stashChallenge(c, s, "aauth", opts.challenge);
  return opts;
}

export async function verifyAccountAuthentication(c: Context, s: Services, response: any): Promise<string> {
  const { rpID, origin } = rp(s);
  const expectedChallenge = takeChallenge(c, s, "aauth");
  const key = s.db.select().from(accountPasskeys).where(eq(accountPasskeys.id, String(response?.id ?? ""))).get();
  if (!key) throw unauthorised("That passkey isn't linked to a Time Finder account");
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
  s.db.update(accountPasskeys).set({ counter: v.authenticationInfo.newCounter, lastUsedAt: s.now().toISOString() }).where(eq(accountPasskeys.id, key.id)).run();
  return key.accountId;
}

export function listAccountPasskeys(s: Services, accountId: string) {
  return s.db
    .select({ id: accountPasskeys.id, label: accountPasskeys.label, created_at: accountPasskeys.createdAt, last_used_at: accountPasskeys.lastUsedAt })
    .from(accountPasskeys).where(eq(accountPasskeys.accountId, accountId)).all();
}

export function deleteAccountPasskey(s: Services, accountId: string, id: string) {
  const n = listAccountPasskeys(s, accountId).length;
  if (n <= 1) throw new AppError(409, "conflict", "That's your only passkey. Add another first, or delete the account.");
  s.db.delete(accountPasskeys).where(and(eq(accountPasskeys.id, id), eq(accountPasskeys.accountId, accountId))).run();
}

/** A43: is this account one of the site's organisers? */
export const isAdminAccount = (s: Services, accountId: string) => !!s.db.select({ on: accounts.isAdmin }).from(accounts).where(eq(accounts.id, accountId)).get()?.on;
