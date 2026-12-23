import { and, eq, inArray, sql, desc } from "drizzle-orm";
import { linkName, DEFAULT_FEATURES, buildDates, uniqueSortedDays, todayIn, MAX_PLAN_DAYS, type CreatePlan, type Feature, type Features, type PatchPlan, type SetDateRange, addDays, runStarts } from "@timefinder/shared";
import { planPictures, proposals, plans, planDates, items, participants, responses } from "../db/schema";
import { newId, newSecret, newSlug, sha256 } from "../lib/crypto";
import { AppError, conflict, invalid, notFound } from "../lib/errors";
import type { Services, Actor } from "./context";
import { audit } from "./audit";

export type PlanRow = typeof plans.$inferSelect;

export function isValidTz(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function planLinks(s: Services, p: { slug: string; title: string; passwordHash: string | null }) {
  const link = `${s.config.baseUrl}/p/${linkName({ slug: p.slug, title: p.title, locked: !!p.passwordHash })}`;
  return {
    public: link,
    // One link for everyone (A7): the organiser sees organiser tools on it once signed in.
    admin: link,
  };
}

export function createPlan(s: Services, input: Omit<CreatePlan, "password">, actor: Actor, passwordHash: string | null = null) {
  let dates: string[];
  try {
    dates = input.dates ? uniqueSortedDays(input.dates) : buildDates(input.start!, input.end!, input.weekdays);
  } catch (e) {
    const code = (e as Error).message;
    throw invalid(code === "too_many_dates" ? `A plan can have at most ${MAX_PLAN_DAYS} days` : "Check the dates");
  }
  if (!dates.length) throw invalid("No days match those dates and weekdays");
  if (dates.length > MAX_PLAN_DAYS) throw invalid(`A plan can have at most ${MAX_PLAN_DAYS} days`);
  if (!runStarts(dates, input.length_days, input.start_on).length) throw invalid(noRun(input.length_days, input.start_on));
  const tz = input.tz ?? s.config.tzDefault;
  if (!isValidTz(tz)) throw invalid("Unknown time zone");
  const id = newId();
  const slug = newSlug();
  const adminSecret = newSecret();
  const at = s.now().toISOString();
  s.db.transaction((tx) => {
    tx.insert(plans)
      .values({
        id, slug, adminSecretHash: sha256(adminSecret), title: input.title, note: input.note || null,
        locationName: input.location_name || null, locationAddress: input.location_address || null,
        locationLat: input.location_pin?.lat ?? null, locationLon: input.location_pin?.lon ?? null,
        tz, wFree: input.w_free, wMaybe: input.w_maybe, minPeople: input.min_people, showResults: input.show_results,
        closeAt: input.close_on ?? null, guests: input.guests?.length ? JSON.stringify([...new Set(input.guests)]) : null,
        ownerAccountId: actor.accountId ?? null,
        features: input.features ? JSON.stringify(input.features) : null,
        passwordHash,
        preview: input.preview ?? "sun",
        lengthDays: input.length_days, startOn: input.length_days > 1 ? input.start_on : null,
        createdAt: at, updatedAt: at,
      })
      .run();
    tx.insert(planDates).values(dates.map((date) => ({ planId: id, date }))).run();
    (input.most_wanted ?? []).forEach((title, i) => {
      tx.insert(items).values({ id: newId(), planId: id, list: "most_wanted", title, sort: i, createdAt: at }).run();
    });
  });
  audit(s, id, actor, "plan.create");
  return { slug, admin_secret: adminSecret, links: planLinks(s, { slug, title: input.title, passwordHash: passwordHash ?? null }) };
}

/** Finds an event by the random end of its link, so "beach-day-<random>" and "<random>" are the same event (A47). */
export function getPlanBySlug(s: Services, link: string): PlanRow {
  const slug = link.slice(link.lastIndexOf("-") + 1);
  const row = s.db.select().from(plans).where(eq(plans.slug, slug)).get();
  if (!row) throw notFound("No plan at this link");
  return row;
}

export function getPlanDates(s: Services, planId: string): string[] {
  return s.db.select({ d: planDates.date }).from(planDates).where(eq(planDates.planId, planId)).orderBy(planDates.date).all().map((r) => r.d);
}

export function isClosed(s: Services, p: PlanRow): boolean {
  return !!p.closeAt && todayIn(p.tz, s.now()) > p.closeAt;
}

/** Friends may write only while the plan is open and edits are unlocked. */
export function assertFriendCanWrite(s: Services, p: PlanRow, actor: Actor) {
  if (actor.admin) return;
  if (isClosed(s, p)) throw new AppError(423, "plan_closed", "This plan is closed");
  if (p.lockEdits) throw new AppError(423, "locked", "The organiser has locked this plan");
}

export function checkIfMatch(current: string, ifMatch: string | undefined | null) {
  if (ifMatch && ifMatch.replace(/^W\//, "").replace(/"/g, "") !== current) throw conflict();
}

/** A13: which parts of the plan are on. */
export function planFeatures(p: PlanRow): Features {
  const off = p.features ? (JSON.parse(p.features) as Partial<Features>) : {};
  return { ...DEFAULT_FEATURES, ...off };
}

export function requireFeature(p: PlanRow, f: Feature) {
  if (!planFeatures(p)[f]) throw new AppError(409, "conflict", "This plan doesn't use that");
}

const noRun = (length: number, startOn: number | null) =>
  startOn !== null && length > 1 ? `There aren't ${length} days in a row starting on that weekday` : `There aren't ${length} days in a row in this event`;
/** The event's last final day, worked out from its first one. Null until it's finalised. */
export const chosenEnd = (p: Pick<PlanRow, "chosenDate" | "lengthDays">) => (p.chosenDate ? addDays(p.chosenDate, p.lengthDays - 1) : null);

export function patchPlan(s: Services, p: PlanRow, input: PatchPlan, actor: Actor, ifMatch?: string | null) {
  checkIfMatch(p.updatedAt, ifMatch);
  const dates = getPlanDates(s, p.id);
  const length = input.length_days ?? p.lengthDays;
  const startOn = length === 1 ? null : input.start_on !== undefined ? input.start_on : p.startOn;
  if ((input.length_days !== undefined || input.start_on !== undefined) && !runStarts(dates, length, startOn).length) throw invalid(noRun(length, startOn));
  const fits = (day: string) => runStarts(dates, length).includes(day);
  if (input.chosen_date && !fits(input.chosen_date)) throw invalid(length > 1 ? `The event is ${length} days long, and not all of those days are in the plan` : "That day isn't in the plan");
  if (input.tz && !isValidTz(input.tz)) throw invalid("Unknown time zone");
  const set: Partial<PlanRow> = { updatedAt: s.now().toISOString() };
  if (input.title !== undefined) set.title = input.title;
  if (input.note !== undefined) set.note = input.note || null;
  if (input.location_name !== undefined) set.locationName = input.location_name || null;
  if (input.location_address !== undefined) set.locationAddress = input.location_address || null;
  const moved = (set.locationName !== undefined && set.locationName !== p.locationName) || (set.locationAddress !== undefined && set.locationAddress !== p.locationAddress);
  // New words without a new pin (an AI edit, say) would leave the pin at the old place, so it goes.
  if (input.location_pin !== undefined || moved) { set.locationLat = input.location_pin?.lat ?? null; set.locationLon = input.location_pin?.lon ?? null; }
  if (input.tz !== undefined) set.tz = input.tz;
  if (input.show_results !== undefined) set.showResults = input.show_results;
  if (input.close_on !== undefined) set.closeAt = input.close_on;
  if (input.min_people !== undefined) set.minPeople = input.min_people;
  if (input.w_free !== undefined) set.wFree = input.w_free;
  if (input.w_maybe !== undefined) set.wMaybe = input.w_maybe;
  set.lengthDays = length;
  set.startOn = startOn;
  if (input.chosen_date !== undefined) set.chosenDate = input.chosen_date;
  // A longer event may no longer fit where it was finalised.
  else if (p.chosenDate && !fits(p.chosenDate)) set.chosenDate = null;
  if (input.lock_joins !== undefined) set.lockJoins = input.lock_joins;
  if (input.lock_edits !== undefined) set.lockEdits = input.lock_edits;
  if (input.preview !== undefined) set.preview = input.preview;
  if (input.features !== undefined) set.features = JSON.stringify({ ...JSON.parse(p.features ?? "{}"), ...input.features });
  if (set.updatedAt === p.updatedAt) set.updatedAt = new Date(Date.parse(p.updatedAt) + 1).toISOString();
  s.db.transaction((tx) => {
    tx.update(plans).set(set).where(eq(plans.id, p.id)).run();
    // Picking a ready-made picture deletes the uploaded one.
    if (input.preview !== undefined) tx.delete(planPictures).where(eq(planPictures.planId, p.id)).run();
  });
  audit(s, p.id, actor, `plan.update:${Object.keys(input).join(",")}`);
  return s.db.select().from(plans).where(eq(plans.id, p.id)).get()!;
}

export function touchPlan(s: Services, planId: string) {
  s.db.update(plans).set({ updatedAt: s.now().toISOString() }).where(eq(plans.id, planId)).run();
}

export function addDates(s: Services, p: PlanRow, dates: string[], actor: Actor) {
  const existing = getPlanDates(s, p.id);
  const merged = uniqueSortedDays([...existing, ...dates]);
  if (merged.length > MAX_PLAN_DAYS) throw invalid(`A plan can have at most ${MAX_PLAN_DAYS} days`);
  const fresh = merged.filter((d) => !existing.includes(d));
  if (fresh.length) s.db.insert(planDates).values(fresh.map((date) => ({ planId: p.id, date }))).run();
  touchPlan(s, p.id);
  audit(s, p.id, actor, `dates.add:${fresh.length}`);
  return merged;
}

/** Change details and add days together: both happen, or neither does. */
export function patchPlanAndDays(s: Services, p: PlanRow, input: PatchPlan, days: string[], actor: Actor) {
  s.db.transaction(() => {
    if (days.length) addDates(s, p, days, actor);
    if (Object.keys(input).length) patchPlan(s, p, input, actor);
  });
}

export function removeDate(s: Services, p: PlanRow, date: string, actor: Actor) {
  const res = s.db.delete(planDates).where(and(eq(planDates.planId, p.id), eq(planDates.date, date))).run();
  if (!res.changes) throw notFound("That day isn't in the plan");
  const ids = s.db.select({ id: participants.id }).from(participants).where(eq(participants.planId, p.id)).all().map((r) => r.id);
  if (ids.length) s.db.delete(responses).where(and(inArray(responses.participantId, ids), eq(responses.date, date))).run();
  s.db.delete(proposals).where(and(eq(proposals.planId, p.id), eq(proposals.date, date), eq(proposals.accepted, true))).run();
  if (p.chosenDate && date >= p.chosenDate && date <= chosenEnd(p)!) s.db.update(plans).set({ chosenDate: null }).where(eq(plans.id, p.id)).run();
  touchPlan(s, p.id);
  audit(s, p.id, actor, "dates.remove");
}

/** What changing the date range would do (and, once confirmed, does). Answers on days that stay are never touched. */
export function setDateRange(s: Services, p: PlanRow, input: SetDateRange, actor: Actor) {
  let next: string[];
  try {
    next = buildDates(input.start, input.end, input.weekdays);
  } catch (e) {
    throw invalid((e as Error).message === "too_many_dates" ? `A plan can have at most ${MAX_PLAN_DAYS} days` : "Check the dates");
  }
  if (!next.length) throw invalid("No days match those dates and weekdays");
  if (!runStarts(next, p.lengthDays, p.startOn).length) throw invalid(noRun(p.lengthDays, p.startOn));
  const existing = getPlanDates(s, p.id);
  const keep = new Set(next);
  const old = new Set(existing);
  const remove = existing.filter((d) => !keep.has(d));
  const add = next.filter((d) => !old.has(d));
  const ids = s.db.select({ id: participants.id }).from(participants).where(eq(participants.planId, p.id)).all().map((r) => r.id);
  const gone = ids.length && remove.length
    ? s.db.select({ who: responses.participantId }).from(responses).where(and(inArray(responses.participantId, ids), inArray(responses.date, remove))).all()
    : [];
  const accepted = remove.length
    ? s.db.select({ id: proposals.id }).from(proposals).where(and(eq(proposals.planId, p.id), eq(proposals.accepted, true), inArray(proposals.date, remove))).all().length
    : 0;
  const end = chosenEnd(p);
  const unfinalise = !!p.chosenDate && remove.some((d) => d >= p.chosenDate! && d <= end!);
  const preview = { add, remove, answers: gone.length, people: new Set(gone.map((g) => g.who)).size, accepted_proposals: accepted, unfinalise };
  if (!input.confirm && (preview.answers || preview.accepted_proposals || unfinalise)) return { applied: false as const, preview, dates: existing };
  if (add.length || remove.length) {
    s.db.transaction(() => {
      if (remove.length) {
        if (ids.length) s.db.delete(responses).where(and(inArray(responses.participantId, ids), inArray(responses.date, remove))).run();
        s.db.delete(proposals).where(and(eq(proposals.planId, p.id), eq(proposals.accepted, true), inArray(proposals.date, remove))).run();
        s.db.delete(planDates).where(and(eq(planDates.planId, p.id), inArray(planDates.date, remove))).run();
      }
      if (add.length) s.db.insert(planDates).values(add.map((date) => ({ planId: p.id, date }))).run();
      if (unfinalise) s.db.update(plans).set({ chosenDate: null }).where(eq(plans.id, p.id)).run();
      touchPlan(s, p.id);
      audit(s, p.id, actor, `dates.range:+${add.length}-${remove.length}`);
    });
  }
  return { applied: true as const, preview, dates: next };
}

export function rotateSlug(s: Services, p: PlanRow, actor: Actor) {
  const slug = newSlug();
  s.db.update(plans).set({ slug, updatedAt: s.now().toISOString() }).where(eq(plans.id, p.id)).run();
  audit(s, p.id, actor, "plan.rotate");
  return { slug, links: planLinks(s, { ...p, slug }) };
}

export function deletePlan(s: Services, p: PlanRow, actor: Actor) {
  s.db.delete(plans).where(eq(plans.id, p.id)).run();
  audit(s, p.id, actor, "plan.delete");
}

/** Plans for the organiser page. Site admin sees all; a free account (A11) sees only its own. */
export function listPlans(s: Services, planId?: string | null, ownerAccountId?: string | null) {
  // plans.id is written out: Drizzle shortens it to "id", which inside these subqueries means the participant's id.
  const rows = s.db
    .select({
      id: plans.id, slug: plans.slug, title: plans.title, passwordHash: plans.passwordHash, chosen_date: plans.chosenDate, length_days: plans.lengthDays, close_on: plans.closeAt,
      created_at: plans.createdAt,
      first: sql<string>`(SELECT min(date) FROM plan_dates WHERE plan_id = plans.id)`,
      last: sql<string>`(SELECT max(date) FROM plan_dates WHERE plan_id = plans.id)`,
      people: sql<number>`(SELECT count(*) FROM participants WHERE plan_id = plans.id)`,
      answered: sql<number>`(SELECT count(DISTINCT p.id) FROM participants p JOIN responses r ON r.participant_id = p.id WHERE p.plan_id = plans.id)`,
    })
    .from(plans)
    .where(planId ? eq(plans.id, planId) : ownerAccountId ? eq(plans.ownerAccountId, ownerAccountId) : undefined)
    .orderBy(desc(plans.createdAt))
    .all();
  return rows.map(({ id: _id, passwordHash, ...r }) => ({ ...r, chosen_end: chosenEnd({ chosenDate: r.chosen_date, lengthDays: r.length_days }), links: planLinks(s, { ...r, passwordHash }) }));
}
