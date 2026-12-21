import { eq } from "drizzle-orm";
import type { Join, ResponseItem } from "@timefinder/shared";
import { participants, responses } from "../db/schema";
import { AppError, invalid } from "../lib/errors";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { assertFriendCanWrite, checkIfMatch, getPlanDates, type PlanRow, touchPlan } from "./plans";
import { assertCanEdit, getParticipant, joinPlan, type ParticipantRow } from "./participants";

/** Replace one person's answers. No row = unknown. If-Match carries the participant's updated_at. */
export function putResponses(s: Services, plan: PlanRow, p: ParticipantRow, list: ResponseItem[], actor: Actor, ifMatch?: string | null) {
  assertCanEdit(actor, p);
  assertFriendCanWrite(s, plan, actor);
  checkIfMatch(p.updatedAt, ifMatch);
  const valid = new Set(getPlanDates(s, plan.id));
  const seen = new Set<string>();
  for (const r of list) {
    if (!valid.has(r.date)) throw invalid(`${r.date} isn't one of this plan's days`);
    if (seen.has(r.date)) throw invalid(`${r.date} is listed twice`);
    seen.add(r.date);
  }
  const at = s.now().toISOString();
  const updatedAt = at > p.updatedAt ? at : new Date(Date.parse(p.updatedAt) + 1).toISOString();
  const before = new Map(
    s.db.select().from(responses).where(eq(responses.participantId, p.id)).all().map((r) => [r.date, r]),
  );
  s.db.transaction((tx) => {
    tx.delete(responses).where(eq(responses.participantId, p.id)).run();
    if (list.length)
      tx.insert(responses)
        .values(
          list.map((r) => {
            const old = before.get(r.date);
            const from = r.state === "busy" ? null : r.from || null, to = r.state === "busy" ? null : r.to || null;
            const same = old && old.state === r.state && (old.note ?? null) === (r.note || null) && (old.fromTime ?? null) === from && (old.toTime ?? null) === to;
            return { participantId: p.id, date: r.date, slot: null, state: r.state, note: r.note || null, fromTime: from, toTime: to, updatedAt: same ? old.updatedAt : updatedAt };
          }),
        )
        .run();
    // Any free or maybe day means they can make it after all (A10).
    const keen = list.some((r) => r.state !== "busy");
    tx.update(participants).set({ updatedAt, ...(keen ? { declined: false } : {}) }).where(eq(participants.id, p.id)).run();
  });
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "responses.put");
  return { updated_at: updatedAt, count: list.length };
}

/**
 * Set some days for one person, found by id or by name, and leave their other days alone.
 * A name that isn't on the plan yet is added. Everything is saved, or nothing is.
 */
export function setDaysFor(s: Services, plan: PlanRow, who: { id: string } | Join, list: ResponseItem[], actor: Actor) {
  return s.db.transaction(() => {
    let person: ParticipantRow | undefined, added = false;
    if ("id" in who) person = getParticipant(s, plan.id, who.id);
    else {
      const same = s.db.select().from(participants).where(eq(participants.planId, plan.id)).all().filter((p) => p.name.toLowerCase() === who.name.toLowerCase());
      if (same.length > 1) throw new AppError(409, "conflict", `More than one person has that name. Use person_id instead: ${same.map((p) => p.id).join(", ")}`);
      person = same[0];
      if (!person) { person = joinPlan(s, plan, who, actor).participant as ParticipantRow; added = true; }
    }
    const days = new Map<string, ResponseItem>(s.db.select().from(responses).where(eq(responses.participantId, person.id)).all().map((r) => [r.date, { date: r.date, state: r.state, note: r.note, from: r.fromTime, to: r.toTime }]));
    for (const r of list) {
      const old = days.get(r.date), keep = old?.state === r.state && !r.from && !r.to;
      days.set(r.date, { ...r, note: r.note ?? old?.note ?? null, from: keep ? old.from : r.from, to: keep ? old.to : r.to });
    }
    putResponses(s, plan, person, [...days.values()], actor);
    return { person, added };
  });
}
