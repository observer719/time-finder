import { desc, eq } from "drizzle-orm";
import { PREVIEW_VERSION, formatRange, isMadeUpName } from "@timefinder/shared";
import { accounts, planPictures, plans } from "../db/schema";
import { newSecret } from "../lib/crypto";
import { cleanPicture } from "../lib/jpeg";
import { AppError, notFound } from "../lib/errors";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { getPlanDates, type PlanRow } from "./plans";

const ASK = "Chuck your sticker on the days you're free.";
const GENERIC = "sun";
export interface Preview { title: string; description: string; image: string; alt: string; big: boolean; jpeg: boolean }

const asset = (id: string) => (id === "logo" ? "assets/icon-512.png" : `assets/preview-${id}-${PREVIEW_VERSION}.png`);

/** Where the event's own picture is, or null when it uses a ready-made one. The random id changes with every upload. */
export function ownPicture(s: Services, p: PlanRow): string | null {
  const own = p.preview === "own" ? s.db.select({ id: planPictures.id }).from(planPictures).where(eq(planPictures.planId, p.id)).get() : undefined;
  return own ? `preview/${own.id}.jpg` : null;
}

/**
 * What a chat app shows for an event's link (A47). Apps keep a copy, so it's only what rarely changes: never who's
 * coming, counts or the place. Events with a password give nothing away.
 */
export function planPreview(s: Services, p: PlanRow): Preview {
  const alt = "Time Finder: when are you free?";
  if (p.passwordHash) return { title: "You're invited", description: `Who's keen? ${ASK}`, image: asset(GENERIC), alt, big: true, jpeg: false };
  const host = p.ownerAccountId ? s.db.select({ name: accounts.displayName }).from(accounts).where(eq(accounts.id, p.ownerAccountId)).get()?.name : undefined;
  const dates = getPlanDates(s, p.id);
  const who = host && !isMadeUpName(host) ? `${host}'s invite` : "You're invited";
  const own = ownPicture(s, p);
  return {
    title: p.title,
    description: `${[who, p.lengthDays > 1 ? `${p.lengthDays} days` : "", dates.length ? formatRange(dates[0], dates[dates.length - 1]) : ""].filter(Boolean).join(" · ")}. ${ASK}`,
    image: own ?? asset(p.preview === "own" ? GENERIC : p.preview),
    alt: own ? "A picture the organiser chose" : alt,
    big: p.preview !== "logo",
    jpeg: !!own,
  };
}

/** Keeps one picture per event, in the database so it's backed up and deleted along with the event. */
export function savePicture(s: Services, p: PlanRow, bytes: Uint8Array, actor: Actor): string {
  const jpeg = cleanPicture(bytes);
  if (!jpeg) throw new AppError(400, "validation_failed", "That picture didn't work. Try a different photo.");
  const id = newSecret();
  const at = s.now().toISOString();
  s.db.transaction((tx) => {
    tx.delete(planPictures).where(eq(planPictures.planId, p.id)).run();
    tx.insert(planPictures).values({ id, planId: p.id, jpeg: Buffer.from(jpeg), createdAt: at }).run();
    tx.update(plans).set({ preview: "own", updatedAt: at }).where(eq(plans.id, p.id)).run();
  });
  audit(s, p.id, actor, "plan.picture");
  return `preview/${id}.jpg`;
}

/** The bytes behind a picture's address. A password set later hides a picture that was already shared. */
export function readPicture(s: Services, id: string): Uint8Array {
  const row = s.db.select({ jpeg: planPictures.jpeg, locked: plans.passwordHash }).from(planPictures).innerJoin(plans, eq(plans.id, planPictures.planId)).where(eq(planPictures.id, id)).get();
  if (!row || row.locked) throw notFound("No picture here");
  return new Uint8Array(row.jpeg as Buffer);
}

/** For the site's admin: every uploaded picture, newest first. */
export const listPictures = (s: Services) =>
  s.db.select({ id: planPictures.id, title: plans.title, created_at: planPictures.createdAt, locked: plans.passwordHash }).from(planPictures).innerJoin(plans, eq(plans.id, planPictures.planId)).orderBy(desc(planPictures.createdAt)).limit(200).all()
    .map(({ locked, ...r }) => ({ ...r, url: locked ? null : `preview/${r.id}.jpg` }));

export function removePicture(s: Services, id: string, actor: Actor) {
  const row = s.db.select({ planId: planPictures.planId }).from(planPictures).where(eq(planPictures.id, id)).get();
  if (!row) throw notFound("No picture here");
  s.db.transaction((tx) => {
    tx.delete(planPictures).where(eq(planPictures.id, id)).run();
    tx.update(plans).set({ preview: GENERIC, updatedAt: s.now().toISOString() }).where(eq(plans.id, row.planId)).run();
  });
  audit(s, row.planId, actor, "plan.picture_removed");
}
