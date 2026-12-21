import { and, eq, sql } from "drizzle-orm";
import { LIMITS } from "@timefinder/shared";
import { notes } from "../db/schema";
import { AppError, forbidden, invalid, notFound } from "../lib/errors";
import { newId } from "../lib/crypto";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { assertFriendCanWrite, getPlanDates, type PlanRow, touchPlan } from "./plans";
import { assertCanEdit, getParticipant } from "./participants";

export function addNote(
  s: Services,
  plan: PlanRow,
  input: { date?: string | null; text: string; colour: string; participant_id?: string },
  actor: Actor,
) {
  assertFriendCanWrite(s, plan, actor);
  let writer: string | null = null;
  if (input.participant_id) {
    assertCanEdit(actor, getParticipant(s, plan.id, input.participant_id));
    writer = input.participant_id;
  } else if (!actor.admin) {
    writer = actor.deviceParticipantIds[0] ?? null;
    if (!writer) throw forbidden("Add your name first");
  }
  if (input.date && !getPlanDates(s, plan.id).includes(input.date)) throw invalid("That day isn't in the plan");
  if (writer) {
    const n = s.db.select({ n: sql<number>`count(*)` }).from(notes).where(eq(notes.participantId, writer)).get()!.n;
    if (n >= LIMITS.notesPerPerson) throw new AppError(429, "rate_limited", `That's ${LIMITS.notesPerPerson} notes already. Remove one first.`);
  }
  const id = newId();
  s.db.insert(notes).values({ id, planId: plan.id, participantId: writer, date: input.date ?? null, text: input.text, colour: input.colour, createdAt: s.now().toISOString() }).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "note.add");
  const n = s.db.select().from(notes).where(eq(notes.id, id)).get()!;
  return { id: n.id, participant_id: n.participantId, date: n.date, text: n.text, colour: n.colour, created_at: n.createdAt };
}

export function deleteNote(s: Services, plan: PlanRow, id: string, actor: Actor) {
  const n = s.db.select().from(notes).where(and(eq(notes.id, id), eq(notes.planId, plan.id))).get();
  if (!n) throw notFound("That note's gone");
  if (!actor.admin) {
    if (!n.participantId) throw forbidden("Only the organiser can remove that note");
    assertCanEdit(actor, getParticipant(s, plan.id, n.participantId));
    assertFriendCanWrite(s, plan, actor);
  }
  s.db.delete(notes).where(eq(notes.id, id)).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "note.delete");
}
