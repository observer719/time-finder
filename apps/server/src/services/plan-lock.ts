import { randomBytes, scrypt } from "node:crypto";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { and, eq, inArray } from "drizzle-orm";
import { planBlocks, plans } from "../db/schema";
import { AppError } from "../lib/errors";
import { hmac, safeEqual, sha256 } from "../lib/crypto";
import { audit } from "./audit";
import type { Actor, Services } from "./context";
import type { PlanRow } from "./plans";

/** A plan's optional password, and people the organiser has removed (A37). */

const derive = (password: string, salt: string) =>
  new Promise<string>((ok, no) => scrypt(password.normalize("NFKC"), salt, 32, (e, key) => (e ? no(e) : ok(key.toString("base64url")))));

/** People choose these, so they get a slow, salted hash. SHA-256 is only for our own random secrets. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("base64url");
  return `${salt}.${await derive(password, salt)}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(".");
  return safeEqual(await derive(password, salt), hash);
}

const pass = (s: Services, p: PlanRow, use: "open" | "feed") => hmac(s.config.sessionSecret, `${use}.${p.id}.${p.passwordVersion}`);
const cookieName = (planId: string) => `tfp_${planId}`;

/** Calendar apps can't type a password, so a locked plan's feed link carries this. It stops working when the password changes. */
export const feedKey = (s: Services, p: PlanRow) => (p.passwordHash ? pass(s, p, "feed") : null);

const blockKeys = (a: { accountId: string | null; deviceToken: string | null }) =>
  [a.deviceToken && `d:${sha256(a.deviceToken)}`, a.accountId && `a:${a.accountId}`].filter((k): k is string => !!k);

function isBlocked(s: Services, p: PlanRow, actor: Actor): boolean {
  const keys = blockKeys({ accountId: actor.accountId ?? null, deviceToken: actor.deviceToken ?? null });
  return keys.length > 0 && !!s.db.select().from(planBlocks).where(and(eq(planBlocks.planId, p.id), inArray(planBlocks.who, keys))).get();
}

function assertNotBlocked(s: Services, p: PlanRow, actor: Actor) {
  if (!actor.admin && isBlocked(s, p, actor)) throw new AppError(403, "removed", "The organiser has removed you from this plan");
}

/** Every plan route goes through here, so a locked plan shows nothing, not even its title. */
export function assertCanOpen(c: Context, s: Services, p: PlanRow, actor: Actor) {
  const v = getCookie(c, cookieName(p.id));
  assertOpen(s, p, actor, !!v && safeEqual(v, pass(s, p, "open")));
}

export function assertOpen(s: Services, p: PlanRow, actor: Actor, unlocked: boolean) {
  if (actor.admin) return;
  assertNotBlocked(s, p, actor);
  if (!p.passwordHash || unlocked) return;
  if (!p.passwordForAll && actor.deviceParticipantIds.length) return;
  throw new AppError(403, "password_needed", "This plan needs a password");
}

export async function checkPassword(s: Services, p: PlanRow, password: string, actor: Actor) {
  assertNotBlocked(s, p, actor);
  if (p.passwordHash && !(await passwordMatches(password, p.passwordHash))) throw new AppError(403, "wrong_password", "That's not the password. Check with the organiser");
}

export async function unlock(c: Context, s: Services, p: PlanRow, password: string, actor: Actor) {
  await checkPassword(s, p, password, actor);
  if (p.passwordHash) setCookie(c, cookieName(p.id), pass(s, p, "open"), { httpOnly: true, sameSite: "Lax", secure: s.config.secureCookies, path: s.config.basePath || "/", maxAge: 365 * 86400 });
}

/** Sets, changes or (with null) turns off the password. Every change ends old unlocks. `forAll` also asks people who've already joined. */
export async function setPassword(s: Services, p: PlanRow, password: string | null, forAll: boolean, actor: Actor) {
  const passwordHash = password === null ? null : await hashPassword(password);
  s.db.update(plans).set({ passwordHash, passwordVersion: p.passwordVersion + 1, passwordForAll: forAll && password !== null, updatedAt: s.now().toISOString() }).where(eq(plans.id, p.id)).run();
  audit(s, p.id, actor, password === null ? "plan.password_off" : p.passwordHash ? "plan.password_change" : "plan.password_on");
}

export function blockedCount(s: Services, planId: string): number {
  return new Set(s.db.select().from(planBlocks).where(eq(planBlocks.planId, planId)).all().map((b) => b.person)).size;
}

export function unblockAll(s: Services, p: PlanRow, actor: Actor) {
  s.db.delete(planBlocks).where(eq(planBlocks.planId, p.id)).run();
  audit(s, p.id, actor, "plan.unblock_all");
}
