import { and, eq } from "drizzle-orm";
import { addDays, isValidDay, todayIn, weekdayOf } from "@timefinder/shared";
import { proposals } from "../db/schema";
import { newId } from "../lib/crypto";
import { AppError, conflict, forbidden, invalid, notFound } from "../lib/errors";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { assertCanEdit, getParticipant } from "./participants";
import { addDates, assertFriendCanWrite, isClosed, requireFeature, touchPlan, type PlanRow } from "./plans";

export function proposalList(s: Services, plan: PlanRow, visible: boolean, mine: Set<string>) {
  return s.db.select().from(proposals).where(eq(proposals.planId, plan.id)).orderBy(proposals.date, proposals.time).all()
    .filter(p => visible || p.accepted || mine.has(p.participantId))
    .map(p => ({ id: p.id, date: p.date, time: p.time, accepted: p.accepted,
      participant_id: visible || mine.has(p.participantId) ? p.participantId : null }));
}

function datesFor(s: Services, plan: PlanRow, date: string) {
  if (isClosed(s, plan) || plan.chosenDate) throw conflict("This event is closed or already confirmed.");
  if (date <= todayIn(plan.tz, s.now())) throw invalid("Choose a future date in the event’s time zone.");
  if (plan.startOn !== null && weekdayOf(date) !== plan.startOn) throw invalid("Choose a start day that matches this trip.");
  const dates = Array.from({length:plan.lengthDays}, (_,i) => addDays(date,i));
  if (!dates.every(isValidDay)) throw invalid("Check the date range.");
  return dates;
}

function find(s: Services, plan: PlanRow, id: string) {
  const proposal = s.db.select().from(proposals).where(and(eq(proposals.planId,plan.id),eq(proposals.id,id))).get();
  if (!proposal) throw notFound("This proposal has been removed.");
  return proposal;
}

export function propose(s: Services, plan: PlanRow, actor: Actor, input: { participant_id: string; date: string; time: string }) {
  assertFriendCanWrite(s, plan, actor);
  requireFeature(plan, "proposals");
  const guest = getParticipant(s, plan.id, input.participant_id);
  assertCanEdit(actor, guest);
  if (guest.declined) throw forbidden("Rejoin the event to propose a time.");
  datesFor(s, plan, input.date);
  const own = s.db.select().from(proposals).where(eq(proposals.participantId,guest.id)).all();
  if (own.some(p => p.date === input.date && p.time === input.time)) throw conflict("You’ve already suggested this time.");
  if (own.filter(p => !p.accepted).length >= 10) throw new AppError(429,"rate_limited","Withdraw a proposal before adding another.");
  const id = newId();
  s.db.insert(proposals).values({ id, planId:plan.id, participantId:guest.id, date:input.date, time:input.time }).run();
  touchPlan(s,plan.id);
  audit(s,plan.id,actor,"proposal.add");
  return {id};
}

export function acceptProposal(s: Services, plan: PlanRow, actor: Actor, id: string) {
  if (!actor.admin) throw forbidden();
  const p = find(s,plan,id);
  if (p.accepted) throw conflict("This time has already been added.");
  const dates = datesFor(s,plan,p.date);
  s.db.transaction(tx => {
    addDates(s,plan,dates,actor);
    tx.update(proposals).set({accepted:true}).where(eq(proposals.id,id)).run();
    audit(s,plan.id,actor,"proposal.accept");
  });
}

export function removeProposal(s: Services, plan: PlanRow, actor: Actor, id: string) {
  const p = find(s,plan,id);
  if (!actor.admin) {
    assertFriendCanWrite(s,plan,actor);
    assertCanEdit(actor,getParticipant(s,plan.id,p.participantId));
    if (p.accepted) throw forbidden("Only the organiser can remove a time from the calendar.");
  }
  s.db.delete(proposals).where(eq(proposals.id,id)).run();
  touchPlan(s,plan.id);
  audit(s,plan.id,actor,"proposal.remove");
}
