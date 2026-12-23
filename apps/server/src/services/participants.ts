import { isMadeUpName } from "@timefinder/shared";
import { and, eq, ne, sql } from "drizzle-orm";
import { colourFor, distinctSticker, initialsFor, LIMITS, cleanText, type Join, type PatchParticipant, type Sticker } from "@timefinder/shared";
import { accounts, carpoolSeats, items, itemPledges, notes, proposals, participants, planBlocks, pollVotes, responses } from "../db/schema";
import { newId, newSecret, sha256 } from "../lib/crypto";
import { AppError, forbidden, invalid, notFound } from "../lib/errors";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { assertFriendCanWrite, getPlanDates, type PlanRow, requireFeature, touchPlan } from "./plans";
import { lookupPostcode } from "./postcodes";

export type ParticipantRow = typeof participants.$inferSelect;

export function editLink(s: Services, slug: string, token: string) {
  return `${s.config.baseUrl}/p/${slug}/me/${token}`;
}

function hashes(p: ParticipantRow): string[] {
  try {
    return JSON.parse(p.deviceTokenHashes) as string[];
  } catch {
    return [];
  }
}

/** Participants of a plan signed in on the device that holds `deviceToken`. */
export function participantsForDevice(s: Services, planId: string, deviceToken: string | null): string[] {
  if (!deviceToken) return [];
  const h = sha256(deviceToken);
  return s.db
    .select({ id: participants.id })
    .from(participants)
    .where(and(eq(participants.planId, planId), sql`EXISTS (SELECT 1 FROM json_each(${participants.deviceTokenHashes}) WHERE value = ${h})`))
    .all()
    .map((r) => r.id);
}

export function getParticipant(s: Services, planId: string, id: string): ParticipantRow {
  const p = s.db.select().from(participants).where(and(eq(participants.id, id), eq(participants.planId, planId))).get();
  if (!p) throw notFound("No one by that id on this plan");
  return p;
}

/** A device can edit its own profiles and the ones it added for someone else. */
export function canEdit(actor: Actor, p: ParticipantRow): boolean {
  if (actor.admin) return true;
  if (actor.deviceParticipantIds.includes(p.id)) return true;
  return !!p.addedBy && actor.deviceParticipantIds.includes(p.addedBy);
}

export function editableIds(s: Services, planId: string, actor: Actor): string[] {
  if (!actor.deviceParticipantIds.length) return [];
  const rows = s.db.select().from(participants).where(eq(participants.planId, planId)).all();
  return rows.filter((p) => canEdit({ ...actor, admin: false }, p)).map((p) => p.id);
}

export function assertCanEdit(actor: Actor, p: ParticipantRow) {
  if (!canEdit(actor, p)) throw forbidden("That isn't yours to change");
}

/** Sticker for a new or edited person. New people get a colour and shape nobody on the plan has yet (A15). */
function resolveSticker(name: string, st: Sticker | undefined, current?: ParticipantRow, taken: { colour: string; shape: string }[] = []) {
  let colour = st?.colour ?? (current?.stickerColour as string | undefined);
  let shape = st?.shape ?? (current?.stickerShape as string | undefined);
  if (!current && (!colour || !shape)) {
    const pick = distinctSticker(name, taken, st?.colour);
    colour = colour ?? pick.colour;
    shape = shape ?? pick.shape;
  }
  colour = colour ?? colourFor(name);
  shape = shape ?? "circle";
  if (!st || st.kind === "initials") return { stickerKind: "initials" as const, stickerValue: initialsFor(name), stickerColour: colour, stickerShape: shape };
  return { stickerKind: st.kind, stickerValue: cleanText(st.value ?? ""), stickerColour: colour, stickerShape: shape };
}

function nameTaken(s: Services, planId: string, name: string, exceptId?: string) {
  const row = s.db
    .select({ id: participants.id, name: participants.name })
    .from(participants)
    .where(and(eq(participants.planId, planId), sql`lower(${participants.name}) = lower(${name})`))
    .get();
  return row && row.id !== exceptId ? row : null;
}

export function joinPlan(s: Services, plan: PlanRow, input: Join, actor: Actor) {
  if (plan.lockJoins && !actor.admin) throw new AppError(423, "locked", "The organiser isn't taking new names on this plan");
  assertFriendCanWrite(s, plan, actor);
  const count = s.db.select({ n: sql<number>`count(*)` }).from(participants).where(eq(participants.planId, plan.id)).get()!.n;
  if (count >= LIMITS.participantsPerPlan) throw new AppError(423, "locked", "This plan is full");
  const taken = nameTaken(s, plan.id, input.name);
  if (taken)
    throw new AppError(409, "name_taken", `${taken.name} is already on this plan. Is this you?`, { participant_id: taken.id, name: taken.name });

  let addedBy: string | null = null;
  let deviceToken: string | null = null;
  if (input.on_behalf) {
    if (!actor.admin && !actor.deviceParticipantIds.length) throw forbidden("Add yourself first, then you can add someone else");
    addedBy = actor.deviceParticipantIds[0] ?? null;
  } else {
    deviceToken = actor.deviceToken ?? newSecret();
  }
  // A41: a signed-in person's own spot uses their saved avatar. If sign-up never asked their name, this is it.
  const account = actor.accountId && !input.on_behalf ? s.db.select().from(accounts).where(eq(accounts.id, actor.accountId)).get() : undefined;
  if (account && isMadeUpName(account.displayName)) s.db.update(accounts).set({ displayName: input.name }).where(eq(accounts.id, account.id)).run();
  const editToken = newSecret();
  const id = newId();
  const at = s.now().toISOString();
  s.db
    .insert(participants)
    .values({
      id, planId: plan.id, name: input.name,
      ...resolveSticker(input.name, input.sticker ?? account?.preferredSticker ?? undefined, undefined,
        s.db.select({ colour: participants.stickerColour, shape: participants.stickerShape }).from(participants).where(eq(participants.planId, plan.id)).all()),
      deviceTokenHashes: JSON.stringify(deviceToken ? [sha256(deviceToken)] : []),
      editTokenHash: sha256(editToken), addedBy, createdAt: at, updatedAt: at,
    })
    .run();
  if (input.declined) declineWholePlan(s, plan, id, at);
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, input.on_behalf ? "participant.add_on_behalf" : input.declined ? "participant.join_declined" : "participant.join");
  return { participant: getParticipant(s, plan.id, id), editToken, deviceToken, edit_link: editLink(s, plan.slug, editToken) };
}

/** Opening a personal edit link signs this device in to the profile and drops the "added by" badge. */
export function claimByEditToken(s: Services, plan: PlanRow, token: string, deviceToken: string | null) {
  const p = s.db
    .select()
    .from(participants)
    .where(and(eq(participants.planId, plan.id), eq(participants.editTokenHash, sha256(token))))
    .get();
  if (!p) return null;
  const dev = deviceToken ?? newSecret();
  const h = sha256(dev);
  const list = hashes(p);
  if (!list.includes(h)) list.push(h);
  s.db.update(participants).set({ deviceTokenHashes: JSON.stringify(list.slice(-20)), addedBy: null }).where(eq(participants.id, p.id)).run();
  return { participant: p, deviceToken: dev };
}

export function issueEditLink(s: Services, plan: PlanRow, p: ParticipantRow, actor: Actor) {
  // Only hashes are stored, so a link can't be shown again: every request issues a fresh one and the old one stops working.
  const token = newSecret();
  s.db.update(participants).set({ editTokenHash: sha256(token) }).where(eq(participants.id, p.id)).run();
  audit(s, plan.id, actor, "participant.edit_link");
  return { edit_link: editLink(s, plan.slug, token) };
}

/**
 * "Can't make it" (A10): every day becomes busy, they leave the carpool, and they're marked declined.
 * Undoing only clears the flag; their busy days stay until they change them.
 */
export function declineWholePlan(s: Services, plan: PlanRow, participantId: string, at: string) {
  const dates = getPlanDates(s, plan.id);
  s.db.transaction((tx) => {
    tx.delete(responses).where(eq(responses.participantId, participantId)).run();
    if (dates.length) tx.insert(responses).values(dates.map((date) => ({ participantId, date, slot: null, state: "busy" as const, note: null, updatedAt: at }))).run();
    tx.delete(carpoolSeats).where(eq(carpoolSeats.driverId, participantId)).run();
    tx.delete(carpoolSeats).where(eq(carpoolSeats.riderId, participantId)).run();
    // Anything they said they'd bring goes back on the list for someone else (A24).
    tx.delete(itemPledges).where(eq(itemPledges.participantId, participantId)).run();
    tx.delete(pollVotes).where(eq(pollVotes.participantId, participantId)).run();
    tx.update(participants).set({ declined: true, ride: null, seats: null, postcode: null, updatedAt: at }).where(eq(participants.id, participantId)).run();
  });
}

export function patchParticipant(s: Services, plan: PlanRow, p: ParticipantRow, input: PatchParticipant, actor: Actor) {
  assertCanEdit(actor, p);
  assertFriendCanWrite(s, plan, actor);
  if ((input.name !== undefined || input.must_come !== undefined) && !actor.admin) throw forbidden("Only the organiser can rename people or star them");
  const set: Partial<ParticipantRow> = { updatedAt: s.now().toISOString() };
  if (input.declined === true) {
    declineWholePlan(s, plan, p.id, set.updatedAt!);
    touchPlan(s, plan.id);
    audit(s, plan.id, actor, "participant.decline");
    return getParticipant(s, plan.id, p.id);
  }
  if (input.declined === false) set.declined = false;
  if (input.name !== undefined && input.name !== p.name) {
    if (nameTaken(s, plan.id, input.name, p.id)) throw new AppError(409, "name_taken", "Someone already has that name");
    set.name = input.name;
    if (p.stickerKind === "initials") set.stickerValue = initialsFor(input.name);
  }
  if (input.sticker) Object.assign(set, resolveSticker(set.name ?? p.name, input.sticker, p));
  if (input.must_come !== undefined) set.mustCome = input.must_come;

  if (input.ride !== undefined || input.seats !== undefined || input.postcode !== undefined) {
    if (input.ride) requireFeature(plan, "transport");
    const ride = input.ride !== undefined ? input.ride : p.ride;
    let seats = input.seats !== undefined ? input.seats : p.seats;
    let postcode = input.postcode !== undefined ? input.postcode : p.postcode;
    if (ride === "driving" || ride === "need_lift") {
      if (!postcode) throw invalid("Add your postcode so people know where you're coming from");
      if (!lookupPostcode(s, postcode)) throw invalid("We don't know that postcode");
    } else if (ride === "public_transport" && postcode) {
      // Optional for public transport: only used for their own distance estimate (A9).
      if (!lookupPostcode(s, postcode)) throw invalid("We don't know that postcode");
    } else {
      postcode = null;
    }
    if (ride === "driving") {
      seats = seats ?? 3;
      const riders = s.db.select({ n: sql<number>`count(*)` }).from(carpoolSeats).where(eq(carpoolSeats.driverId, p.id)).get()!.n;
      if (riders > seats) throw new AppError(409, "car_full", `You've already got ${riders} in your car. Take someone out first.`);
    } else {
      seats = null;
    }
    set.ride = ride ?? null;
    set.seats = seats;
    set.postcode = postcode;
    s.db.transaction((tx) => {
      if (ride !== "driving") tx.delete(carpoolSeats).where(eq(carpoolSeats.driverId, p.id)).run();
      if (ride !== "need_lift") tx.delete(carpoolSeats).where(eq(carpoolSeats.riderId, p.id)).run();
      tx.update(participants).set(set).where(eq(participants.id, p.id)).run();
    });
  } else {
    s.db.update(participants).set(set).where(eq(participants.id, p.id)).run();
  }
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, `participant.update:${Object.keys(input).join(",")}`);
  return getParticipant(s, plan.id, p.id);
}

/** With `block`, their devices and account can't come back (A37). Returns false if a device is shared with someone still on the plan. */
export function deleteParticipant(s: Services, plan: PlanRow, p: ParticipantRow, actor: Actor, block = false): boolean {
  if (!actor.admin) {
    assertCanEdit(actor, p);
    assertFriendCanWrite(s, plan, actor);
  }
  const others = block ? s.db.select().from(participants).where(and(eq(participants.planId, plan.id), ne(participants.id, p.id))).all() : [];
  const mine = block ? [...hashes(p).map((h) => `d:${h}`), ...(p.accountId ? [`a:${p.accountId}`] : [])] : [];
  const shared = new Set(others.flatMap((o) => [...hashes(o).map((h) => `d:${h}`), `a:${o.accountId}`]));
  const who = mine.filter((k) => !shared.has(k));
  s.db.transaction((tx) => {
    tx.delete(items).where(and(eq(items.planId, plan.id), eq(items.addedBy, p.id))).run();
    tx.delete(participants).where(eq(participants.id, p.id)).run();
    if (who.length) tx.insert(planBlocks).values(who.map((w) => ({ planId: plan.id, who: w, person: p.id }))).onConflictDoNothing().run();
  });
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, block ? "participant.kick" : "participant.delete");
  return who.length === mine.length;
}

export function mergeParticipants(
  s: Services,
  plan: PlanRow,
  input: { keep_id: string; merge_id: string; keep_name_from?: string; keep_sticker_from?: string },
  actor: Actor,
) {
  if (input.keep_id === input.merge_id) throw invalid("Pick two different people");
  const keep = getParticipant(s, plan.id, input.keep_id);
  const merge = getParticipant(s, plan.id, input.merge_id);
  const nameFrom = input.keep_name_from === merge.id ? merge : keep;
  const stickerFrom = input.keep_sticker_from === merge.id ? merge : keep;
  s.db.transaction((tx) => {
    // Answers: newest wins per day.
    const mine = tx.select().from(responses).where(eq(responses.participantId, keep.id)).all();
    const theirs = tx.select().from(responses).where(eq(responses.participantId, merge.id)).all();
    const byDate = new Map(mine.map((r) => [`${r.date}|${r.slot ?? ""}`, r]));
    for (const r of theirs) {
      const k = `${r.date}|${r.slot ?? ""}`;
      const cur = byDate.get(k);
      if (!cur || r.updatedAt > cur.updatedAt) byDate.set(k, { ...r, participantId: keep.id });
    }
    tx.delete(responses).where(eq(responses.participantId, keep.id)).run();
    tx.delete(responses).where(eq(responses.participantId, merge.id)).run();
    const rows = [...byDate.values()].map((r) => ({ ...r, participantId: keep.id }));
    if (rows.length) tx.insert(responses).values(rows).run();

    // Pledges: move across, adding quantities when both pledged the same item.
    for (const pl of tx.select().from(itemPledges).where(eq(itemPledges.participantId, merge.id)).all()) {
      const existing = tx.select().from(itemPledges).where(and(eq(itemPledges.itemId, pl.itemId), eq(itemPledges.participantId, keep.id))).get();
      if (existing) tx.update(itemPledges).set({ qty: existing.qty + pl.qty }).where(and(eq(itemPledges.itemId, pl.itemId), eq(itemPledges.participantId, keep.id))).run();
      else tx.insert(itemPledges).values({ ...pl, participantId: keep.id }).run();
    }
    tx.delete(itemPledges).where(eq(itemPledges.participantId, merge.id)).run();
    tx.update(proposals).set({ participantId: keep.id }).where(eq(proposals.participantId, merge.id)).run();
    tx.update(notes).set({ participantId: keep.id }).where(eq(notes.participantId, merge.id)).run();
    tx.update(items).set({ addedBy: keep.id }).where(eq(items.addedBy, merge.id)).run();
    tx.update(participants).set({ addedBy: keep.id }).where(eq(participants.addedBy, merge.id)).run();

    // Poll votes: keep's own vote wins (A40).
    for (const v of tx.select().from(pollVotes).where(eq(pollVotes.participantId, merge.id)).all())
      tx.insert(pollVotes).values({ ...v, participantId: keep.id }).onConflictDoNothing().run();

    // Carpool: keep's own seat wins; merge's riders move to keep if keep drives.
    const keepSeat = tx.select().from(carpoolSeats).where(eq(carpoolSeats.riderId, keep.id)).get();
    if (keepSeat) tx.delete(carpoolSeats).where(eq(carpoolSeats.riderId, merge.id)).run();
    else tx.update(carpoolSeats).set({ riderId: keep.id }).where(eq(carpoolSeats.riderId, merge.id)).run();
    if (keep.ride === "driving") tx.update(carpoolSeats).set({ driverId: keep.id }).where(eq(carpoolSeats.driverId, merge.id)).run();
    tx.delete(carpoolSeats).where(eq(carpoolSeats.riderId, carpoolSeats.driverId)).run();

    const devs = [...new Set([...hashes(keep), ...hashes(merge)])];
    tx.delete(participants).where(eq(participants.id, merge.id)).run();
    tx.update(participants)
      .set({
        name: nameFrom.name, stickerKind: stickerFrom.stickerKind, stickerValue: stickerFrom.stickerKind === "initials" ? initialsFor(nameFrom.name) : stickerFrom.stickerValue,
        stickerColour: stickerFrom.stickerColour, deviceTokenHashes: JSON.stringify(devs), mustCome: keep.mustCome || merge.mustCome,
        ride: keep.ride ?? merge.ride, seats: keep.ride ? keep.seats : merge.seats, postcode: keep.ride ? keep.postcode : merge.postcode,
        updatedAt: s.now().toISOString(),
      })
      .where(eq(participants.id, keep.id))
      .run();
  });
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "participant.merge");
  return getParticipant(s, plan.id, keep.id);
}

export function publicParticipant(p: ParticipantRow, nameOf: (id: string) => string | undefined) {
  return {
    id: p.id,
    name: p.name,
    sticker: { kind: p.stickerKind, value: p.stickerValue, colour: p.stickerColour, shape: p.stickerShape },
    ride: p.ride,
    seats: p.seats,
    postcode: p.postcode,
    must_come: p.mustCome,
    declined: p.declined,
    added_by: p.addedBy,
    added_by_sticker: p.addedBy ? nameOf(p.addedBy) ?? null : null,
    updated_at: p.updatedAt,
  };
}
