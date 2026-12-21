import { and, eq, inArray } from "drizzle-orm";
import { pollLeaders, tallyPoll, type CreatePoll, type PatchPoll } from "@timefinder/shared";
import { pollOptions, polls, pollVotes } from "../db/schema";
import { newId } from "../lib/crypto";
import { AppError, invalid, notFound } from "../lib/errors";
import { audit } from "./audit";
import type { Actor, Services } from "./context";
import { assertCanEdit, getParticipant } from "./participants";
import { assertFriendCanWrite, touchPlan, type PlanRow } from "./plans";

/** Polls on a plan (A40). The organiser makes them and guests vote. Votes go when the person, poll or plan does. */
const MAX_POLLS = 20;

function getPoll(s: Services, plan: PlanRow, id: string) {
  const p = s.db.select().from(polls).where(and(eq(polls.id, id), eq(polls.planId, plan.id))).get();
  if (!p) throw notFound("That poll isn't on this plan");
  return p;
}
const optionsOf = (s: Services, pollId: string) => s.db.select().from(pollOptions).where(eq(pollOptions.pollId, pollId)).orderBy(pollOptions.position).all();

export function createPoll(s: Services, plan: PlanRow, input: CreatePoll, actor: Actor) {
  const all = s.db.select().from(polls).where(eq(polls.planId, plan.id)).all();
  if (all.length >= MAX_POLLS) throw new AppError(423, "locked", `A plan can have at most ${MAX_POLLS} polls`);
  const id = newId();
  s.db.transaction((tx) => {
    tx.insert(polls).values({ id, planId: plan.id, question: input.question, kind: input.kind, position: Math.max(-1, ...all.map((p) => p.position)) + 1, createdAt: s.now().toISOString() }).run();
    tx.insert(pollOptions).values(input.options.map((text, position) => ({ id: newId(), pollId: id, text, position }))).run();
  });
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "poll.create");
  return { id };
}

/** Options keep their votes when reworded. Taking one out also takes it out of everyone's votes. */
export function patchPoll(s: Services, plan: PlanRow, id: string, input: PatchPoll, actor: Actor) {
  const poll = getPoll(s, plan, id), old = optionsOf(s, id);
  if (input.options?.some((o) => o.id && !old.some((x) => x.id === o.id))) throw invalid("That option isn't in this poll");
  s.db.transaction((tx) => {
    tx.update(polls).set({
      question: input.question ?? poll.question,
      closedAt: input.closed === undefined ? poll.closedAt : input.closed ? poll.closedAt ?? s.now().toISOString() : null,
    }).where(eq(polls.id, id)).run();
    if (!input.options) return;
    const keep = new Set(input.options.flatMap((o) => (o.id ? [o.id] : [])));
    const gone = old.filter((o) => !keep.has(o.id)).map((o) => o.id);
    if (gone.length) {
      tx.delete(pollOptions).where(inArray(pollOptions.id, gone)).run();
      for (const v of tx.select().from(pollVotes).where(eq(pollVotes.pollId, id)).all()) {
        const choice = (JSON.parse(v.choice) as string[]).filter((c) => keep.has(c));
        const mine = and(eq(pollVotes.pollId, id), eq(pollVotes.participantId, v.participantId));
        if (choice.length) tx.update(pollVotes).set({ choice: JSON.stringify(choice) }).where(mine).run();
        else tx.delete(pollVotes).where(mine).run();
      }
    }
    input.options.forEach((o, position) => {
      if (o.id) tx.update(pollOptions).set({ text: o.text, position }).where(eq(pollOptions.id, o.id)).run();
      else tx.insert(pollOptions).values({ id: newId(), pollId: id, text: o.text, position }).run();
    });
  });
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "poll.update");
}

export function deletePoll(s: Services, plan: PlanRow, id: string, actor: Actor) {
  getPoll(s, plan, id);
  s.db.delete(polls).where(eq(polls.id, id)).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "poll.delete");
}

/** An empty choice takes the vote back. */
export function votePoll(s: Services, plan: PlanRow, id: string, participantId: string, choice: string[], actor: Actor) {
  const poll = getPoll(s, plan, id), person = getParticipant(s, plan.id, participantId);
  assertCanEdit(actor, person);
  assertFriendCanWrite(s, plan, actor);
  if (poll.closedAt) throw new AppError(423, "locked", "This poll has closed");
  if (person.declined) throw invalid("Say you can make it first, then vote");
  const ids = optionsOf(s, id).map((o) => o.id);
  if (new Set(choice).size !== choice.length || choice.some((c) => !ids.includes(c))) throw invalid("Pick from this poll's options, once each");
  if (poll.kind === "single" && choice.length > 1) throw invalid("Pick one option");
  if (poll.kind === "rank" && choice.length && choice.length !== ids.length) throw invalid("Put every option in order");
  if (!choice.length) s.db.delete(pollVotes).where(and(eq(pollVotes.pollId, id), eq(pollVotes.participantId, participantId))).run();
  else {
    const set = { choice: JSON.stringify(choice), updatedAt: s.now().toISOString() };
    s.db.insert(pollVotes).values({ pollId: id, participantId, ...set }).onConflictDoUpdate({ target: [pollVotes.pollId, pollVotes.participantId], set }).run();
  }
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "poll.vote");
}

/** Like days (A13): when the organiser hides answers, guests see totals and their own votes, never who voted for what. */
export function pollsView(s: Services, plan: PlanRow, canSeeAll: boolean, mine: Set<string>) {
  return s.db.select().from(polls).where(eq(polls.planId, plan.id)).orderBy(polls.position).all().map((p) => {
    const options = optionsOf(s, p.id), ids = options.map((o) => o.id);
    const votes = s.db.select().from(pollVotes).where(eq(pollVotes.pollId, p.id)).all().map((v) => ({ participant_id: v.participantId, choice: JSON.parse(v.choice) as string[] }));
    const tally = tallyPoll(p.kind, ids, votes.map((v) => v.choice));
    return {
      id: p.id, question: p.question, kind: p.kind, closed: !!p.closedAt, voters: votes.length, leaders: pollLeaders(tally),
      options: options.map((o, i) => ({ id: o.id, text: o.text, votes: tally[i].votes, points: tally[i].points, average: tally[i].average })),
      votes: votes.filter((v) => canSeeAll || mine.has(v.participant_id)),
    };
  });
}
